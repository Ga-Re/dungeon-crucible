/**
 * Water (E-104, DC-157), as Dungeondraft draws it: each water see-through in its shallow colour, the
 * deep colour coming in from `depth` px off the shore (a blurred mask of the shape with its edge
 * erased half the depth wide – drawn, not clipped, so a ragged shape costs nothing) and less
 * see-through, and a shore line along its edge; lava opaque. Still for now (DM 2026-12-01). The
 * storey picture takes the same water. A water is built again only when it changes.
 */
import { BlurFilter, Container, Graphics, Rectangle, Sprite, Texture, type Renderer } from "pixi.js";
import type { Polygon } from "../../core/poly/types";

export interface WaterShape {
  /** The water as stored (an unchanged object is not built again). */
  readonly water: {
    readonly id: string;
    readonly shape: readonly Polygon[];
    readonly shallowColor: string;
    readonly deepColor: string;
    readonly depth: number;
    readonly shore: { readonly width: number; readonly color: string } | null;
    /** Lava (E-105): opaque. */
    readonly kind?: "lava" | undefined;
    /** Lava: its crust is a path texture, drawn with the paths. */
    readonly crust?: string | undefined;
  };
}

export interface WaterLayer {
  readonly container: Container;
  /** The water in drawing order. */
  set(waters: readonly WaterShape[]): void;
  destroy(): void;
}

/** The depth mask is made coarse: it is blurred over half the depth anyway. */
const MASK_RESOLUTION = 0.25;
/** How see-through water is: the ground shows through the shallows, less through the deep (Dungeondraft). */
const SHALLOW_ALPHA = 0.55;
const DEEP_ALPHA = 0.8;

const flat = (ring: readonly (readonly [number, number])[]) => ring.flatMap(([x, y]) => [x, y]);

/** `shape` drawn into `g`, each polygon filled by `fill`, its holes cut. */
function drawShape(g: Graphics, shape: readonly Polygon[], fill: () => void): void {
  for (const polygon of shape) {
    g.poly(flat(polygon.outer));
    fill();
    for (const hole of polygon.holes) {
      g.poly(flat(hole));
      g.cut();
    }
  }
}

interface Built {
  readonly input: WaterShape;
  readonly node: Container;
  readonly mask: Texture | null;
}

export function createWaterLayer(renderer: Renderer): WaterLayer {
  const container = new Container();
  container.label = "water";
  const built = new Map<string, Built>();

  const build = (input: WaterShape): Built => {
    const w = input.water;
    const node = new Container();
    const shallow = new Graphics();
    // Lava is opaque; water lets the ground show through.
    const lava = w.kind === "lava";
    drawShape(shallow, w.shape, () => shallow.fill({ color: w.shallowColor, alpha: lava ? 1 : SHALLOW_ALPHA }));
    node.addChild(shallow);
    let mask: Texture | null = null;
    if (w.depth <= 0) {
      // No shallows: deep from the shore.
      const deep = new Graphics();
      drawShape(deep, w.shape, () => deep.fill({ color: w.deepColor, alpha: lava ? 1 : DEEP_ALPHA }));
      node.addChild(deep);
    } else {
      // The deep colour over a blurred core – the shape with its edge erased half the depth in: half
      // deep at half the depth, fully at the depth.
      const deep = new Graphics();
      drawShape(deep, w.shape, () => deep.fill({ color: w.deepColor, alpha: lava ? 1 : DEEP_ALPHA }));
      const core = new Graphics();
      drawShape(core, w.shape, () => core.fill({ color: 0xffffff }));
      const edge = new Graphics();
      for (const polygon of w.shape) for (const ring of [polygon.outer, ...polygon.holes]) edge.poly(flat(ring)).stroke({ color: 0xffffff, width: w.depth, join: "round" });
      edge.blendMode = "erase";
      const eroded = new Container();
      eroded.addChild(core, edge);
      const pad = Math.ceil(w.depth);
      const cb = core.getLocalBounds();
      eroded.filters = [new BlurFilter({ strength: (w.depth / 2) * MASK_RESOLUTION, quality: 4, resolution: MASK_RESOLUTION })];
      const holder = new Container();
      holder.addChild(eroded);
      const frame = new Rectangle(cb.x - pad, cb.y - pad, cb.width + 2 * pad, cb.height + 2 * pad);
      mask = renderer.generateTexture({ target: holder, frame, resolution: MASK_RESOLUTION, clearColor: [0, 0, 0, 0] });
      holder.destroy({ children: true });
      const sprite = new Sprite(mask);
      sprite.position.set(frame.x, frame.y);
      sprite.width = frame.width;
      sprite.height = frame.height;
      const deepHolder = new Container();
      deepHolder.addChild(deep, sprite);
      deepHolder.mask = sprite;
      node.addChild(deepHolder);
    }
    // Lava's crust drawn with a path texture comes with the paths instead (DM 2026-12-01).
    if (w.shore && !w.crust) {
      const line = new Graphics();
      for (const polygon of w.shape) for (const ring of [polygon.outer, ...polygon.holes]) line.poly(flat(ring)).stroke({ color: w.shore.color, width: w.shore.width, alpha: 0.85, join: "round" });
      node.addChild(line);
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
    set(waters) {
      const keep = new Set(waters.map((w) => w.water.id));
      for (const [id, b] of built) {
        if (!keep.has(id)) {
          drop(b);
          built.delete(id);
        }
      }
      waters.forEach((input, index) => {
        let b = built.get(input.water.id);
        if (b && b.input.water !== input.water) {
          drop(b);
          b = undefined;
        }
        if (!b) {
          b = build(input);
          built.set(input.water.id, b);
        }
        container.addChildAt(b.node, Math.min(index, container.children.length));
      });
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      container.destroy();
    },
  };
}
