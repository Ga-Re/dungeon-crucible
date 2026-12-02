// Areas as shapes the graphics card fills (DC-184): fog, memory and light are lists of polygons of
// which most stay as they are from one change to the next – the explored map – while a few change
// with every step of a dragged figure. Each polygon is cut into triangles once and kept; whoever
// draws it again (the next fog layer, its mask, the other view in the same window) shares that.
import { Container, Graphics, GraphicsContext } from "pixi.js";
import { polygonKey } from "../../core/poly/key";
import type { Polygon, Ring } from "../../core/poly/types";

export { areasKey, polygonKey } from "../../core/poly/key";

/** Shapes nobody shows are kept up to this many, the longest unused go first. */
const KEPT_UNUSED = 48;

interface Shape {
  readonly context: GraphicsContext;
  users: number;
}

const shapes = new Map<string, Shape>();
/** Graphics drawing a kept shape: destroyed, they must leave it (`disposeFog`). */
const sharing = new WeakSet<Graphics>();

/** Whether `graphics` draws a shape kept here: its context is not its own to destroy. */
export function sharesShape(graphics: Graphics): boolean {
  return sharing.has(graphics);
}

const flat = (ring: Ring) => {
  const out = new Array<number>(ring.length * 2);
  for (let i = 0; i < ring.length; i++) {
    out[i * 2] = ring[i]![0];
    out[i * 2 + 1] = ring[i]![1];
  }
  return out;
};

function tidy(): void {
  let unused = 0;
  for (const shape of shapes.values()) if (shape.users === 0) unused++;
  if (unused <= KEPT_UNUSED) return;
  // A Map keeps the order of use (`shapeOf` moves a shape used again to the end).
  for (const [key, shape] of shapes) {
    if (shape.users > 0) continue;
    shape.context.destroy(true);
    shapes.delete(key);
    if (--unused <= KEPT_UNUSED) return;
  }
}

function shapeOf(polygon: Polygon): Shape {
  const key = polygonKey(polygon);
  let shape = shapes.get(key);
  if (shape) shapes.delete(key);
  else {
    const context = new GraphicsContext().poly(flat(polygon.outer)).fill({ color: 0xffffff });
    for (const hole of polygon.holes) context.poly(flat(hole)).cut();
    shape = { context, users: 0 };
  }
  shapes.set(key, shape);
  return shape;
}

/**
 * `polygons` filled white, each on its own (holes cut only from their own outer ring; where they
 * overlap they add up), as a container of one graphics per polygon. Its graphics share the kept
 * shapes: free it with `disposeFog` or a plain `destroy({ children: true })`, never with `context`.
 */
export function drawAreas(polygons: readonly Polygon[]): Container {
  const holder = new Container();
  for (const polygon of polygons) {
    if (polygon.outer.length < 3) continue;
    const shape = shapeOf(polygon);
    const graphics = new Graphics(shape.context);
    sharing.add(graphics);
    shape.users++;
    graphics.once("destroyed", () => {
      shape.users--;
      if (shape.users === 0) tidy();
    });
    holder.addChild(graphics);
  }
  return holder;
}

/** For tests: how many shapes are kept, and how many of them are in use. */
export function keptShapes(): { kept: number; used: number } {
  let used = 0;
  for (const shape of shapes.values()) if (shape.users > 0) used++;
  return { kept: shapes.size, used };
}
