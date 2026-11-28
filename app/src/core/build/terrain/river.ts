/**
 * The source tool's river (E-93, Teil B §12.2): from the point clicked it runs down the steepest
 * way, step by step turning towards the slope with some inertia and a meander of noise (the seed
 * picks it, an offset from its course, so it does not curl up). Over a cliff it runs on below – a
 * waterfall there comes by itself. Where it would run uphill it takes the lowest point next to it;
 * with none lower it lies in a hollow: filled by a priority flood up to its spill point (Barnes et
 * al.) as a lake – lakes filled before count at their level, so hollows next to each other fill as
 * one –, it runs on from there. It stops at the map's edge, at water there is, or at its longest. Its
 * width grows a little along it. A proposal only: `riverWater` gives the water to paint. Pure.
 */
import { fromCellSpace, toCellSpace, type GridConfig } from '../../grid';
import type { Pt } from '../geom/contours';
import { noise2 } from '../handDrawn';
import { SUBDIVISIONS } from './block';
import type { CliffSource } from './cliffs';
import { brushWeights } from './groundTool';
import { reader, WATER_ON } from './water';

export interface RiverOptions {
  readonly grid: GridConfig;
  readonly stepFt: number;
  /** Its width at the source (cells). */
  readonly widthCells: number;
  /** Picks the meander. */
  readonly seed: number;
  /** The map's area (map px): it stops at its edge. */
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** How long it runs at most (cells); none: `MAX_CELLS`. */
  readonly maxCells?: number;
}

export interface River {
  /** Its course (map px). */
  readonly path: readonly Pt[];
  /** Its width at each point of the course (cells). */
  readonly widths: readonly number[];
  /** The hollows it filled (support points). */
  readonly lakes: readonly (readonly [number, number])[];
  /** Why it ended: the map's edge, water there is, its length, a hollow too large to fill. */
  readonly end: 'edge' | 'water' | 'length' | 'lake';
}

/** How long a river runs at most (cells). */
export const MAX_CELLS = 200;
/** How a step turns (Teil B §12.2): down the slope, on as it went; the meander turns it off that course by at most `MEANDER` radians. */
const DOWNHILL = 1;
const INERTIA = 0.6;
const MEANDER = 0.45;
/** How far along it (cells) the meander turns once. */
const MEANDER_CELLS = 2.5;
/** How much wider it gets over `WIDEN_CELLS`. */
const WIDEN = 0.6;
const WIDEN_CELLS = 60;
/** The most support points a lake fills, and how many lakes one river fills. */
const LAKE_MAX = 6000;
const LAKES_MAX = 20;
/** How far (cells) from its source water there is stops it. */
const NEAR_SOURCE_CELLS = 1;

export function riverFrom(source: CliffSource, start: Pt, o: RiverOptions): River {
  const read = reader(source, o.stepFt);
  // Lakes filled so far stand at their level: the river and later floods see that.
  const raised = new Map<string, number>();
  const hAt = (x: number, y: number) => raised.get(`${x}_${y}`) ?? read(x, y)?.h ?? Number.NaN;
  // Height between support points, blended from the four around.
  const height = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const a = hAt(x0, y0);
    const b = hAt(x0 + 1, y0);
    const c = hAt(x0, y0 + 1);
    const d = hAt(x0 + 1, y0 + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
  const slope = (x: number, y: number): [number, number] => [(height(x + 1, y) - height(x - 1, y)) / 2, (height(x, y + 1) - height(x, y - 1)) / 2];
  const toPx = (x: number, y: number) => fromCellSpace(o.grid, { x: x / SUBDIVISIONS, y: y / SUBDIVISIONS });
  const inside = (x: number, y: number) => {
    const p = toPx(x, y);
    return p.x >= o.area.x && p.y >= o.area.y && p.x <= o.area.x + o.area.width && p.y <= o.area.y + o.area.height;
  };
  const wet = (x: number, y: number) => (read(Math.round(x), Math.round(y))?.water ?? 0) >= WATER_ON;

  const s = toCellSpace(o.grid, start);
  let x = s.x * SUBDIVISIONS;
  let y = s.y * SUBDIVISIONS;
  const path: Pt[] = [toPx(x, y)];
  const widths: number[] = [o.widthCells];
  const lakes: [number, number][] = [];
  const inLake = new Set<string>();
  if (!inside(x, y)) return { path, widths, lakes, end: 'edge' };
  const steps = (o.maxCells ?? MAX_CELLS) * SUBDIVISIONS;
  const width = (n: number) => o.widthCells * (1 + WIDEN * Math.min(1, n / SUBDIVISIONS / WIDEN_CELLS));
  // Its course without the meander: down the slope, on flat ground the way the seed says.
  let [cx, cy] = (() => {
    const [gx, gy] = slope(x, y);
    const g = Math.hypot(gx, gy);
    if (g > 1e-4) return [-gx / g, -gy / g];
    const a = noise2(o.seed * 0.37, 0.5, o.seed) * Math.PI * 2;
    return [Math.cos(a), Math.sin(a)];
  })();
  let floods = 0;
  for (let n = 1; n <= steps; n++) {
    const [gx, gy] = slope(x, y);
    const g = Math.hypot(gx, gy);
    let bx = cx * INERTIA + (g > 1e-4 ? (-gx / g) * DOWNHILL : 0);
    let by = cy * INERTIA + (g > 1e-4 ? (-gy / g) * DOWNHILL : 0);
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl;
    by /= bl;
    // The meander: an angle off the course, not a turn that adds up.
    const turn = noise2(n / SUBDIVISIONS / MEANDER_CELLS, o.seed * 13.1, o.seed) * MEANDER;
    let nx = bx * Math.cos(turn) - by * Math.sin(turn);
    let ny = bx * Math.sin(turn) + by * Math.cos(turn);
    const here = height(x, y);
    if (height(x + nx, y + ny) > here + 0.02) {
      // Uphill: the lowest point next to it, if one is lower.
      let best: [number, number] | null = null;
      let low = here - 0.02;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const len = Math.hypot(dx, dy);
          const h = height(x + dx / len, y + dy / len);
          if (h < low) {
            low = h;
            best = [dx / len, dy / len];
          }
        }
      if (best) {
        [nx, ny] = best;
      } else {
        // None: a hollow – filled to its spill point, it runs on from there.
        const filled = flood(Math.round(x), Math.round(y), hAt, inside);
        for (const [px, py] of filled.lake) {
          const k = `${px}_${py}`;
          if (!inLake.has(k)) {
            inLake.add(k);
            lakes.push([px, py]);
          }
        }
        for (const [px, py] of filled.filled) raised.set(`${px}_${py}`, filled.level);
        if (filled.lake.length && ++floods > LAKES_MAX) return { path, widths, lakes, end: 'lake' };
        if (filled.end) return { path, widths, lakes, end: filled.end };
        const [sx, sy] = filled.spill!;
        const ax = sx - x;
        const ay = sy - y;
        const al = Math.hypot(ax, ay);
        if (al > 0) {
          cx = ax / al;
          cy = ay / al;
        }
        x = sx;
        y = sy;
        path.push(toPx(x, y));
        widths.push(width(n));
        continue;
      }
    }
    cx = bx;
    cy = by;
    x += nx;
    y += ny;
    if (!inside(x, y)) return { path, widths, lakes, end: 'edge' };
    // Only every other step is kept: a point per half cell.
    if (n % 2 === 0) {
      path.push(toPx(x, y));
      widths.push(width(n));
    }
    if (n > NEAR_SOURCE_CELLS * SUBDIVISIONS && wet(x, y)) {
      path.push(toPx(x, y));
      widths.push(width(n));
      return { path, widths, lakes, end: 'water' };
    }
  }
  return { path, widths, lakes, end: 'length' };
}

/** A binary heap of support points by height, lowest first. */
class Lowest {
  private readonly items: [number, number, number][] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: [number, number, number]): void {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p]![2] <= a[i]![2]) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): [number, number, number] {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l]![2] < a[m]![2]) m = l;
        if (r < a.length && a[r]![2] < a[m]![2]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}

/**
 * The hollow at support point (x, y) filled (priority flood): from the lowest point of its rim on,
 * rising, until a point lower than the level so far is reached – the spill point. `filled`: every
 * point taken, `lake` those under the level. `end` when it reaches the map's edge or grows too large.
 */
function flood(x: number, y: number, hAt: (x: number, y: number) => number, inside: (x: number, y: number) => boolean): { lake: [number, number][]; filled: [number, number][]; level: number; spill?: [number, number]; end?: 'edge' | 'lake' } {
  const seen = new Set<string>([`${x}_${y}`]);
  const heap = new Lowest();
  heap.push([x, y, hAt(x, y)]);
  let level = -Infinity;
  const taken: [number, number, number][] = [];
  const done = (rest: { spill?: [number, number]; end?: 'edge' | 'lake' }) => ({
    lake: taken.filter(([, , h]) => h < level - 0.05).map(([px, py]) => [px, py] as [number, number]),
    filled: taken.map(([px, py]) => [px, py] as [number, number]),
    level,
    ...rest,
  });
  while (heap.size) {
    const [px, py, h] = heap.pop();
    if (h < level - 1e-6) return done({ spill: [px, py] });
    level = Math.max(level, h);
    taken.push([px, py, h]);
    if (taken.length > LAKE_MAX) return done({ end: 'lake' });
    for (const [ex, ey] of [[px - 1, py], [px + 1, py], [px, py - 1], [px, py + 1]] as const) {
      const key = `${ex}_${ey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // Over the map's edge: it spills out there.
      if (!inside(ex, ey)) return done({ end: 'edge' });
      const eh = hAt(ex, ey);
      if (!Number.isNaN(eh)) heap.push([ex, ey, eh]);
    }
  }
  return done({ end: 'lake' });
}

/** The water of `river` to paint ([x, y, strength] per support point): its course as wide as it is there, softly edged, and its lakes. */
export function riverWater(river: River, grid: GridConfig): [number, number, number][] {
  const out = new Map<string, [number, number, number]>();
  const add = ([x, y, w]: [number, number, number]) => {
    const k = `${x}_${y}`;
    const old = out.get(k);
    if (!old || old[2] < w) out.set(k, [x, y, w]);
  };
  // In pieces of a few points, each as wide as it is at its start.
  const PIECE = 6;
  for (let i = 0; i < river.path.length; i += PIECE) {
    const piece = river.path.slice(i, i + PIECE + 1);
    for (const p of brushWeights(piece, river.widths[i]!, 0.25, grid)) add(p);
  }
  for (const [x, y] of river.lakes) add([x, y, 1]);
  return [...out.values()];
}
