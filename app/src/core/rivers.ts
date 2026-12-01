/**
 * Rivers (E-105, DC-157): a path of kind "river" is water along its line – as wide as the path,
 * flowing the way it was drawn, with a water look of its own. Where it ends in a lake or the sea it
 * stops at the shore (no water lies twice) and its current runs on into the lake for two cells; the
 * shore lines of both leave out where they meet. Pure; the table window may import it.
 */
import { difference, intersection, union } from 'polyclip-ts';
import type { Point } from './geometry';
import { pathMiddle, pathWidth } from './pathLines';
import { isInside } from './poly/fog';
import { asGeom, fromClip } from './poly/polygon-clip';
import { strokeArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { PathLine, Water } from './sidecar';

export type RiverLook = NonNullable<PathLine['water']>;

/** A river's current for the waves: its middle (downstream), how wide, and whether it ends in water. */
export interface RiverFlow {
  points: Point[];
  width: number;
  mouth: boolean;
}

/**
 * Where a river flows into a lake (E-105): its colour runs on into the lake from `from` to `to`,
 * fading out over `shape` (the river's width, inside the lake), so no edge shows between them.
 */
export interface RiverMouth {
  id: string;
  shape: Polygon[];
  from: Point;
  to: Point;
  color: string;
}

/** How far a river's current runs on into the water it ends in, in cells. */
const MOUTH_CELLS = 2;

export function isRiver(p: PathLine): p is PathLine & { water: RiverLook } {
  return p.kind === 'river' && !!p.water;
}

/** The water a river can end in: lakes and seas, not lava. */
const plainWater = (waters: readonly Water[]) => waters.filter((w) => w.kind !== 'lava');

/** The whole area of a river: its middle widened to its width, round at the ends. */
export function riverOutline(p: PathLine, cellPx: number): Polygon | null {
  const middle = pathMiddle(p, cellPx);
  return strokeArea(middle.map((q) => [q.x, q.y] as [number, number]), pathWidth(p, cellPx) / 2);
}

/**
 * The rivers among `paths` as water to draw (`<path id>~river`, less the lakes they end in) and
 * their currents. Water of `waters` is what they may end in.
 */
export function riverParts(paths: readonly PathLine[], waters: readonly Water[], cellPx: number): { waters: Water[]; flows: RiverFlow[]; mouths: RiverMouth[] } {
  const lakes = plainWater(waters).flatMap((w) => w.shape);
  const lakeGeom = lakes.length ? asGeom(lakes) : null;
  const out: Water[] = [];
  const flows: RiverFlow[] = [];
  const mouths: RiverMouth[] = [];
  for (const p of paths) {
    if (!isRiver(p)) continue;
    const outline = riverOutline(p, cellPx);
    if (!outline) continue;
    const shape = lakeGeom ? fromClip(difference(asGeom([outline]), lakeGeom)) : [outline];
    if (shape.length) out.push({ id: `${p.id}~river`, shape, ...p.water });
    const width = pathWidth(p, cellPx);
    const points = pathMiddle(p, cellPx);
    const end = points.at(-1)!;
    const mouth = !p.closed && points.length >= 2 && isInside(lakes, [end.x, end.y]);
    const into = lakeGeom ? enteringAt(points, lakes, cellPx) : null;
    if (into && lakeGeom) {
      const to = { x: into.at.x + into.dir.x * MOUTH_CELLS * cellPx, y: into.at.y + into.dir.y * MOUTH_CELLS * cellPx };
      const band = strokeArea([[into.at.x, into.at.y], [to.x, to.y]], width / 2);
      const shape = band ? fromClip(intersection(asGeom([band]), lakeGeom)) : [];
      if (shape.length) mouths.push({ id: `${p.id}~mouth`, shape, from: into.at, to, color: p.water.shallowColor });
    }
    if (mouth) {
      // On into the lake, the way the river last ran.
      const before = points.at(-2)!;
      const len = Math.hypot(end.x - before.x, end.y - before.y) || 1;
      points.push({ x: end.x + ((end.x - before.x) / len) * MOUTH_CELLS * cellPx, y: end.y + ((end.y - before.y) / len) * MOUTH_CELLS * cellPx });
    }
    flows.push({ points, width, mouth });
  }
  return { waters: out, flows, mouths };
}

/** Where a river's middle first enters the lakes, a quarter cell exact, and the way it runs there; null: it never does. */
function enteringAt(points: readonly Point[], lakes: readonly Polygon[], cellPx: number): { at: Point; dir: Point } | null {
  const step = cellPx / 4;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len === 0) continue;
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    for (let d = 0; d <= len; d += step) {
      const q = { x: a.x + dir.x * d, y: a.y + dir.y * d };
      if (isInside(lakes, [q.x, q.y])) return i === 1 && d === 0 ? null : { at: q, dir };
    }
  }
  return null;
}

/**
 * A shore line as an area: a band `width` wide along every edge of `shape`, less `others` – where
 * a river meets a lake neither draws its shore across the other.
 */
export function shoreBands(shape: readonly Polygon[], width: number, others: readonly Polygon[]): Polygon[] {
  const bands = shape.flatMap((p) => [p.outer, ...p.holes]).flatMap((ring) => strokeArea([...ring, ring[0]!], width / 2) ?? []);
  if (bands.length === 0) return [];
  // The bands of all rings as one area (they overlap at corners), less the other water.
  return fromClip(others.length ? difference(asGeom(bands), asGeom(others)) : union(asGeom(bands)));
}
