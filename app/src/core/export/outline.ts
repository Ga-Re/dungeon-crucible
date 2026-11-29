/**
 * Outlines of a mask (E-98): where points are on, as closed polygons round their squares (point
 * (x, y) covers x…x+1, y…y+1), outer outlines and holes apart, straightened within a tolerance –
 * the regions of an export (deep or rushing water). Pure.
 */
import type { Point } from '../geometry';
import { simplify } from './walls';

export interface Mask {
  readonly width: number;
  readonly height: number;
  at(x: number, y: number): boolean;
}

export interface Outline {
  readonly points: Point[];
  /** A hole in an outline round it. */
  readonly hole: boolean;
}

/**
 * The outlines of `mask` in its own units; `tolerance` straightens them; outlines round fewer than
 * `minPoints` points are left out (specks a region need not have).
 */
export function maskOutlines(mask: Mask, tolerance: number, minPoints = 1): Outline[] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < mask.width && y < mask.height && mask.at(x, y);
  // Edges with the inside on their left (y down: clockwise round what is on), from corner to corner.
  const next = new Map<string, string[]>();
  const add = (ax: number, ay: number, bx: number, by: number) => {
    const k = `${ax},${ay}`;
    next.set(k, [...(next.get(k) ?? []), `${bx},${by}`]);
  };
  for (let y = 0; y < mask.height; y++)
    for (let x = 0; x < mask.width; x++) {
      if (!on(x, y)) continue;
      if (!on(x, y - 1)) add(x, y, x + 1, y);
      if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!on(x - 1, y)) add(x, y + 1, x, y);
    }
  const out: Outline[] = [];
  const parse = (k: string): Point => {
    const [x, y] = k.split(',').map(Number) as [number, number];
    return { x, y };
  };
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const loop: Point[] = [];
      let at = start;
      let prev: Point | null = null;
      do {
        const here = parse(at);
        const options = next.get(at)!;
        // Where two outlines touch at a corner, turn the sharpest way so each stays apart.
        let pick = 0;
        if (options.length > 1 && prev) {
          const din = { x: here.x - prev.x, y: here.y - prev.y };
          pick = options.findIndex((o) => {
            const p = parse(o);
            return din.x * (p.y - here.y) - din.y * (p.x - here.x) < 0;
          });
          if (pick < 0) pick = 0;
        }
        const to = options.splice(pick, 1)[0]!;
        if (!options.length) next.delete(at);
        loop.push(here);
        prev = here;
        at = to;
      } while (at !== start);
      // Corners where the outline goes straight on are no corners.
      const corners = loop.filter((p, i) => {
        const a = loop[(i + loop.length - 1) % loop.length]!;
        const b = loop[(i + 1) % loop.length]!;
        return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0;
      });
      const doubled = (corners.reduce((s, p, i) => {
        const q = corners[(i + 1) % corners.length]!;
        return s + p.x * q.y - q.x * p.y;
      }, 0));
      if (Math.abs(doubled) / 2 < minPoints) continue;
      const closed = simplify([...corners, corners[0]!], tolerance);
      closed.pop();
      // Outer outlines run clockwise on a map whose y points down (positive area), holes the other way.
      out.push({ points: closed.length >= 3 ? closed : corners, hole: doubled < 0 });
    }
  }
  return out;
}
