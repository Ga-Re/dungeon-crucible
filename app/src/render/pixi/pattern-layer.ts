/**
 * Pattern areas (E-102, DC-147): each pattern a shape (with holes) filled with its texture, tiled
 * across the map at a fixed size and turned by its rotation, tinted by its colour, at its opacity,
 * with a dark outline if it has one and a soft edge if asked (a blurred mask). Drawn in the order
 * given – the later on top. A pattern is built again only when it or its picture changes.
 */
import { BlurFilter, Container, FillPattern, Graphics, ImageSource, Matrix, Rectangle, Sprite, Texture, type Renderer } from "pixi.js";
import type { Polygon } from "../../core/poly/types";

export type PatternImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface PatternShape {
  /** The pattern as stored (an unchanged object is not built again). */
  readonly pattern: {
    readonly id: string;
    readonly shape: readonly Polygon[];
    readonly rotation: number;
    readonly color?: string | undefined;
    readonly opacity: number;
    readonly outline: boolean;
    readonly softEdge: number;
  };
  /** Its texture's picture; null: not loaded yet (drawn as a plain grey area meanwhile). */
  readonly image: PatternImage | null;
  /** One texture tile, in map pixels. */
  readonly tilePx: number;
}

/**
 * A brush stroke while it is painted (DC-168): a band of the texture along the pointer's way – drawn
 * at once; the exact area it makes is worked out only when the stroke ends.
 */
export interface PatternStroke {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  /** The brush's diameter in map pixels. */
  readonly widthPx: number;
  readonly image: PatternImage | null;
  readonly tilePx: number;
  readonly rotation: number;
  readonly color?: string | undefined;
  readonly opacity: number;
}

export interface PatternLayer {
  readonly container: Container;
  set(patterns: readonly PatternShape[]): void;
  /** Shows the stroke being painted above the patterns; null: none. */
  setStroke(stroke: PatternStroke | null): void;
  destroy(): void;
}

const OUTLINE = { color: 0x14110e, alpha: 0.85, width: 4 };
/** The soft edge's mask is made at a lower resolution: it is blurred anyway. */
const MASK_RESOLUTION = 0.5;

interface Built {
  readonly input: PatternShape;
  readonly node: Container;
  readonly mask: Texture | null;
}

const flat = (ring: readonly (readonly [number, number])[]) => ring.flatMap(([x, y]) => [x, y]);

export function createPatternLayer(renderer: Renderer): PatternLayer {
  const container = new Container();
  container.label = "patterns";
  const built = new Map<string, Built>();
  const textures = new Map<PatternImage, Texture>();

  const textureOf = (image: PatternImage): Texture => {
    let t = textures.get(image);
    if (!t) {
      t = new Texture({ source: new ImageSource({ resource: image, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: true }) });
      textures.set(image, t);
    }
    return t;
  };

  /** The stroke being painted, above everything; its picture stays loaded while it shows. */
  let strokeNode: Graphics | null = null;
  let strokeImage: PatternImage | null = null;

  const tileFill = (image: PatternImage, tilePx: number, rotation: number): FillPattern => {
    const texture = textureOf(image);
    const fill = new FillPattern(texture, "repeat");
    // One tile `tilePx` wide, turned about the map's origin (tiles line up across patterns).
    fill.setTransform(new Matrix().scale(tilePx / texture.width, tilePx / texture.height).rotate((rotation * Math.PI) / 180));
    return fill;
  };

  const drawShape = (g: Graphics, shape: readonly Polygon[], fill: () => void) => {
    for (const polygon of shape) {
      g.poly(flat(polygon.outer));
      fill();
      for (const hole of polygon.holes) {
        g.poly(flat(hole));
        g.cut();
      }
    }
  };

  const build = (input: PatternShape): Built => {
    const p = input.pattern;
    const node = new Container();
    const g = new Graphics();
    if (input.image) {
      const fill = tileFill(input.image, input.tilePx, p.rotation);
      drawShape(g, p.shape, () => g.fill({ fill, alpha: p.opacity }));
      // A pattern fill is always white in PixiJS: the colour tints the whole graphic instead.
      if (p.color) g.tint = p.color;
    } else {
      drawShape(g, p.shape, () => g.fill({ color: 0x808080, alpha: 0.35 * p.opacity }));
    }
    if (p.outline) for (const polygon of p.shape) for (const ring of [polygon.outer, ...polygon.holes]) g.poly(flat(ring)).stroke(OUTLINE);
    node.addChild(g);
    let mask: Texture | null = null;
    if (p.softEdge > 0) {
      // A white copy of the shape, blurred, as the alpha mask: the edge fades over `softEdge` pixels.
      const shapeMask = new Graphics();
      drawShape(shapeMask, p.shape, () => shapeMask.fill({ color: 0xffffff }));
      const pad = Math.ceil(p.softEdge * 2);
      const b = shapeMask.getLocalBounds();
      // The blur at the mask's own (lower) resolution; the frame takes in the halo around the shape.
      shapeMask.filters = [new BlurFilter({ strength: p.softEdge * MASK_RESOLUTION, quality: 4, resolution: MASK_RESOLUTION })];
      const holder = new Container();
      holder.addChild(shapeMask);
      const frame = new Rectangle(b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad);
      mask = renderer.generateTexture({ target: holder, frame, resolution: MASK_RESOLUTION, clearColor: [0, 0, 0, 0] });
      const sprite = new Sprite(mask);
      // The texture covers the frame in map pixels (its resolution only thins it out).
      sprite.position.set(frame.x, frame.y);
      holder.destroy({ children: true });
      node.addChild(sprite);
      node.mask = sprite;
    }
    return { input, node, mask };
  };

  const drop = (b: Built) => {
    container.removeChild(b.node);
    b.node.destroy({ children: true });
    b.mask?.destroy(true);
  };

  return {
    container,
    set(patterns) {
      const keep = new Set(patterns.map((p) => p.pattern.id));
      for (const [id, b] of built) {
        if (!keep.has(id)) {
          drop(b);
          built.delete(id);
        }
      }
      patterns.forEach((input, index) => {
        let b = built.get(input.pattern.id);
        if (b && (b.input.pattern !== input.pattern || b.input.image !== input.image || b.input.tilePx !== input.tilePx)) {
          drop(b);
          b = undefined;
        }
        if (!b) {
          b = build(input);
          built.set(input.pattern.id, b);
        }
        container.addChildAt(b.node, Math.min(index, container.children.length));
      });
      if (strokeNode) container.addChild(strokeNode);
      // Pictures no pattern uses any more.
      const used = new Set(patterns.map((p) => p.image));
      used.add(strokeImage);
      for (const [image, t] of textures) {
        if (!used.has(image)) {
          t.destroy(true);
          textures.delete(image);
        }
      }
    },
    setStroke(stroke) {
      const first = stroke?.points[0];
      if (!stroke || !first) {
        strokeNode?.destroy();
        strokeNode = null;
        strokeImage = null;
        return;
      }
      const g = strokeNode ?? new Graphics();
      g.clear();
      strokeImage = stroke.image;
      const paint = stroke.image ? { fill: tileFill(stroke.image, stroke.tilePx, stroke.rotation), alpha: stroke.opacity } : { color: 0x808080, alpha: 0.35 * stroke.opacity };
      // A pattern fill is always white in PixiJS: the colour tints the whole graphic instead.
      g.tint = stroke.image && stroke.color ? stroke.color : 0xffffff;
      if (stroke.points.length === 1) {
        g.circle(first.x, first.y, stroke.widthPx / 2).fill(paint);
      } else {
        g.moveTo(first.x, first.y);
        for (const p of stroke.points.slice(1)) g.lineTo(p.x, p.y);
        g.stroke({ ...paint, width: stroke.widthPx, cap: "round", join: "round" });
      }
      strokeNode = g;
      container.addChild(g);
    },
    destroy() {
      strokeNode?.destroy();
      strokeNode = null;
      for (const b of built.values()) drop(b);
      built.clear();
      for (const t of textures.values()) t.destroy(true);
      textures.clear();
      container.destroy();
    },
  };
}
