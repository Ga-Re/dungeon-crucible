/**
 * Walls drawn as lines (E-102, DC-148): each wall's body filled with its style's texture, tiled
 * across the map (one tile per cell), tinted by its colour, with a soft dark shadow around it if
 * it has one. Walls that look the same are drawn as one shape, so where they meet – corners, T and
 * X junctions – they join without a seam. "Under" walls are drawn before the others. Walls without
 * a style (sight only) are not drawn here.
 */
import { BlurFilter, Container, FillPattern, Graphics, ImageSource, Matrix, Rectangle, Sprite, Texture, type Renderer } from "pixi.js";
import type { Polygon } from "../../core/poly/types";

export type WallImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

/** Walls of one look, their bodies joined. */
export interface WallGroup {
  /** What the group looks like and holds (a group with the same key is not built again). */
  readonly key: string;
  readonly shape: readonly Polygon[];
  readonly image: WallImage | null;
  readonly color: string | null;
  readonly shadow: boolean;
  /** The shadow's reach, in map px (the same at every zoom). */
  readonly shadowPx: number;
  /** How far and where the shadow is cast, in map px (a wall with a height, DC-191); none or zero: evenly round the wall. */
  readonly shadowCast?: { readonly x: number; readonly y: number } | undefined;
  readonly tilePx: number;
}

/** An opening's picture in its gap (DC-149): `length` along the wall, as deep as the picture is. */
export interface OpeningPicture {
  readonly key: string;
  readonly image: WallImage | null;
  readonly x: number;
  readonly y: number;
  /** Along the wall, radians; turned round by half a turn when flipped. */
  readonly angle: number;
  readonly length: number;
}

export interface WallLayer {
  readonly container: Container;
  /** The groups in drawing order (under walls first), then the openings' pictures over them. */
  set(groups: readonly WallGroup[], openings: readonly OpeningPicture[]): void;
  destroy(): void;
}

const flat = (ring: readonly (readonly [number, number])[]) => ring.flatMap(([x, y]) => [x, y]);
/** The shadow is made once at a lower resolution: it is blurred anyway. */
const SHADOW_RESOLUTION = 0.5;

interface Built {
  readonly node: Container;
  /** The baked shadow, freed with the node. */
  readonly shadow: Texture | null;
}

export function createWallLayer(renderer: Renderer): WallLayer {
  const container = new Container();
  container.label = "walls";
  const built = new Map<string, Built>();
  const pictures = new Map<string, Sprite>();
  const textures = new Map<WallImage, Texture>();

  const textureOf = (image: WallImage): Texture => {
    let t = textures.get(image);
    if (!t) {
      t = new Texture({ source: new ImageSource({ resource: image, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: true }) });
      textures.set(image, t);
    }
    return t;
  };

  const fillShape = (g: Graphics, shape: readonly Polygon[], fill: () => void) => {
    for (const polygon of shape) {
      g.poly(flat(polygon.outer));
      fill();
      for (const hole of polygon.holes) {
        g.poly(flat(hole));
        g.cut();
      }
    }
  };

  const build = (group: WallGroup): Built => {
    const node = new Container();
    let shadow: Texture | null = null;
    if (group.shadow) {
      // Blurred once, in map pixels (the same reach at every zoom), not on every frame.
      // A wall with a height casts its shadow away from the sun: the shape drawn along that way,
      // step by step, before it is blurred. Solid here and see-through as a whole (the steps overlap).
      const cast = group.shadowCast ?? { x: 0, y: 0 };
      const reach = Math.hypot(cast.x, cast.y);
      const steps = reach > 0 ? Math.min(48, Math.max(1, Math.ceil(reach / Math.max(2, group.shadowPx)))) : 0;
      const shade = new Container();
      for (let i = 0; i <= steps; i++) {
        const g = new Graphics();
        fillShape(g, group.shape, () => g.fill({ color: 0x000000 }));
        if (steps) g.position.set((cast.x * i) / steps, (cast.y * i) / steps);
        shade.addChild(g);
      }
      const b = shade.getLocalBounds();
      const pad = Math.ceil(group.shadowPx * 2);
      const blur = new BlurFilter({ strength: group.shadowPx * SHADOW_RESOLUTION, quality: 3, resolution: SHADOW_RESOLUTION });
      shade.filters = [blur];
      const holder = new Container();
      holder.addChild(shade);
      const frame = new Rectangle(b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad);
      shadow = renderer.generateTexture({ target: holder, frame, resolution: SHADOW_RESOLUTION, clearColor: [0, 0, 0, 0] });
      holder.destroy({ children: true });
      blur.destroy();
      const sprite = new Sprite(shadow);
      sprite.alpha = 0.55;
      sprite.position.set(frame.x, frame.y);
      node.addChild(sprite);
    }
    const g = new Graphics();
    if (group.image) {
      const texture = textureOf(group.image);
      const fill = new FillPattern(texture, "repeat");
      fill.setTransform(new Matrix().scale(group.tilePx / texture.width, group.tilePx / texture.height));
      fillShape(g, group.shape, () => g.fill({ fill }));
      // A pattern fill is always white in PixiJS: the colour tints the whole graphic.
      if (group.color) g.tint = group.color;
    } else {
      // Its picture not loaded yet: a plain dark wall meanwhile.
      fillShape(g, group.shape, () => g.fill({ color: group.color ?? 0x3a3530 }));
    }
    node.addChild(g);
    return { node, shadow };
  };

  const drop = (b: Built) => {
    container.removeChild(b.node);
    b.node.destroy({ children: true });
    b.shadow?.destroy(true);
  };

  return {
    container,
    set(groups, openings) {
      const keep = new Set(groups.map((x) => x.key));
      for (const [key, b] of built) {
        if (!keep.has(key)) {
          drop(b);
          built.delete(key);
        }
      }
      groups.forEach((group, index) => {
        let b = built.get(group.key);
        if (!b) {
          b = build(group);
          built.set(group.key, b);
        }
        container.addChildAt(b.node, Math.min(index, container.children.length));
      });
      // The openings' pictures, over the walls.
      const keepPictures = new Set(openings.filter((o) => o.image).map((o) => o.key));
      for (const [key, sprite] of pictures) {
        if (!keepPictures.has(key)) {
          container.removeChild(sprite);
          sprite.destroy();
          pictures.delete(key);
        }
      }
      for (const o of openings) {
        if (!o.image) continue;
        let sprite = pictures.get(o.key);
        if (!sprite) {
          const texture = textureOf(o.image);
          sprite = new Sprite({ texture, anchor: 0.5 });
          sprite.width = o.length;
          sprite.height = (o.length * texture.height) / texture.width;
          sprite.position.set(o.x, o.y);
          sprite.rotation = o.angle;
          pictures.set(o.key, sprite);
        }
        container.addChild(sprite);
      }
      const used = new Set([...groups.map((x) => x.image), ...openings.map((o) => o.image)]);
      for (const [image, t] of textures) {
        if (!used.has(image)) {
          t.destroy(true);
          textures.delete(image);
        }
      }
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      for (const sprite of pictures.values()) sprite.destroy();
      pictures.clear();
      for (const t of textures.values()) t.destroy(true);
      textures.clear();
      container.destroy();
    },
  };
}
