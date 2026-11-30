/**
 * Walls drawn as lines (E-102, DC-148): each wall's body filled with its style's texture, tiled
 * across the map (one tile per cell), tinted by its colour, with a soft dark shadow around it if
 * it has one. Walls that look the same are drawn as one shape, so where they meet – corners, T and
 * X junctions – they join without a seam. "Under" walls are drawn before the others. Walls without
 * a style (sight only) are not drawn here.
 */
import { BlurFilter, Container, FillPattern, Graphics, ImageSource, Matrix, Texture } from "pixi.js";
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
  /** The shadow's reach, in map px. */
  readonly shadowPx: number;
  readonly tilePx: number;
}

export interface WallLayer {
  readonly container: Container;
  /** The groups in drawing order (under walls first). */
  set(groups: readonly WallGroup[]): void;
  destroy(): void;
}

const flat = (ring: readonly (readonly [number, number])[]) => ring.flatMap(([x, y]) => [x, y]);

export function createWallLayer(): WallLayer {
  const container = new Container();
  container.label = "walls";
  const built = new Map<string, Container>();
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

  const build = (group: WallGroup): Container => {
    const node = new Container();
    if (group.shadow) {
      const shade = new Graphics();
      fillShape(shade, group.shape, () => shade.fill({ color: 0x000000, alpha: 0.55 }));
      shade.filters = [new BlurFilter({ strength: group.shadowPx, quality: 3 })];
      node.addChild(shade);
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
    return node;
  };

  return {
    container,
    set(groups) {
      const keep = new Set(groups.map((x) => x.key));
      for (const [key, node] of built) {
        if (!keep.has(key)) {
          container.removeChild(node);
          node.destroy({ children: true });
          built.delete(key);
        }
      }
      groups.forEach((group, index) => {
        let node = built.get(group.key);
        if (!node) {
          node = build(group);
          built.set(group.key, node);
        }
        container.addChildAt(node, Math.min(index, container.children.length));
      });
      const used = new Set(groups.map((x) => x.image));
      for (const [image, t] of textures) {
        if (!used.has(image)) {
          t.destroy(true);
          textures.delete(image);
        }
      }
    },
    destroy() {
      for (const node of built.values()) node.destroy({ children: true });
      built.clear();
      for (const t of textures.values()) t.destroy(true);
      textures.clear();
      container.destroy();
    },
  };
}
