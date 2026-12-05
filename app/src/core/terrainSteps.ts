/**
 * Terrain in steps (E-113, `docs/EBENEN-KONZEPT.md` §10): every place of a map lies on a step, every
 * step is a storey. A storey says only where it has ground (`land`; none: everywhere – and its
 * buildings are ground too); from that follow where it is open to the storey below and where the
 * storey above lies over it. Raising and lowering go one step from where the drawing starts. Pure.
 */
import { areaContains } from './areas';
import { addLand, cutLand, rimBlocks, type LandLook } from './land';
import type { Wall } from './scene';
import { belowCliff } from './scene';
import { opensSight } from './ways';
import { subtractAreas, uniteAreas } from './poly/fast-clip';
import type { Point } from './geometry';
import type { Polygon } from './poly/types';
import type { Building, Land, Roof, Storey } from './sidecar';

/** What of a storey says where its ground is. */
export interface Level {
  readonly id: string;
  readonly land?: readonly Land[] | undefined;
  readonly buildings: readonly Building[];
}

const mapArea = (width: number, height: number): Polygon => ({ outer: [[0, 0], [width, 0], [width, height], [0, height]], holes: [] });

/** Whether `level` has ground at `p`. */
export function groundAt(level: Level, p: Point): boolean {
  return !level.land || level.land.some((l) => areaContains(l.shape, p)) || level.buildings.some((b) => areaContains(b.shape, p));
}

/** The highest storey up to `upTo` with ground at `p`; -1: none (a pit through all of them). */
export function levelAt(storeys: readonly Level[], p: Point, upTo: number): number {
  for (let k = Math.min(upTo, storeys.length - 1); k >= 0; k--) if (groundAt(storeys[k]!, p)) return k;
  return -1;
}

/**
 * Where storey `index` is open on a map `width` × `height` px: everywhere it has neither ground nor a
 * building. A storey with ground everywhere: nowhere.
 */
export function openAreas(storeys: readonly Level[], index: number, width: number, height: number): Polygon[] {
  const level = storeys[index];
  if (!level?.land) return [];
  const solid = [...level.land.map((l) => l.shape), ...level.buildings.map((b) => b.shape)].reduce<Polygon[]>((all, shape) => uniteAreas(all, shape), []);
  return subtractAreas([mapArea(width, height)], solid);
}

/**
 * What lies over storey `index`: the ground of the storey above, as ceilings (they show that storey and
 * open as roofs do). Not in the file – worked out from the ground. A building above covers by its
 * floors (`coverRoofs`), not here.
 */
export function massRoofs(storeys: readonly Level[], index: number, width: number, height: number): Roof[] {
  const above = storeys[index + 1];
  if (!storeys[index] || !above) return [];
  const ceiling = (id: string, shape: Polygon[]): Roof => ({ id, shape, form: 'flat', texture: null, overhang: 0, ridge: 0, ceiling: true });
  if (!above.land) return [ceiling(`mass-${above.id}`, [mapArea(width, height)])];
  return above.land.map((l) => ceiling(`mass-${l.id}`, l.shape));
}

/**
 * Everything that lies over storey `index` (E-114): the ground of every storey above it as ceilings, the
 * nearest first – each with the storey whose ground it is (and whose picture it shows).
 */
export function massAbove(storeys: readonly Level[], index: number, width: number, height: number): { roof: Roof; storey: string }[] {
  const out: { roof: Roof; storey: string }[] = [];
  for (let j = index + 1; j < storeys.length; j++) for (const roof of massRoofs(storeys, j - 1, width, height)) out.push({ roof, storey: storeys[j]!.id });
  return out;
}

/**
 * Where rock stands on storey `index` when its cave's rock is `under` (DC-205): under the ground of the
 * storey above – everywhere under a storey with ground everywhere, nowhere without a storey above.
 */
export function rockUnder(storeys: readonly Level[], index: number, width: number, height: number): Polygon[] {
  const above = storeys[index + 1];
  if (!storeys[index] || !above) return [];
  return above.land ? above.land.flatMap((l) => l.shape) : [mapArea(width, height)];
}

/**
 * The edges of the rises above storey `index` as cliffs for sight on it (DC-206): who stands below a
 * rise does not see up onto it, who stands on it sees down. Only rises whose edge blocks (`rimBlocks`).
 * With `open` (map px → whether the rock under the rise is dug there), an edge is cut into pieces of
 * `step` px (half a cell) and those where a cave comes out stay open – its mouth is seen and walked through –,
 * as those at a ramp or stairs do.
 */
export function riseCliffs(storeys: readonly Level[], index: number, step: number, open?: (p: Point) => boolean): Wall[] {
  const above = storeys[index + 1];
  if (!storeys[index] || !above?.land) return [];
  const out: Wall[] = [];
  for (const l of above.land) {
    if (!rimBlocks(l)) continue;
    l.shape.forEach((poly, pi) => [poly.outer, ...poly.holes].forEach((ring, ri) => {
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]!;
        const [bx, by] = ring[(i + 1) % ring.length]!;
        const len = Math.hypot(bx - ax, by - ay);
        if (!len) continue;
        // In pieces where something may open the edge: a cave coming out, or a ramp or stairs (`ways.ts`).
        const gaps = (l.ways ?? []).filter(opensSight);
        const n = open || gaps.length ? Math.max(1, Math.ceil(len / step)) : 1;
        // The side of the rise: one of the two normals points into it.
        const nx = -(by - ay) / len;
        const ny = (bx - ax) / len;
        const mid = { x: (ax + bx) / 2, y: (ay + by) / 2 };
        const side = areaContains(l.shape, { x: mid.x + nx, y: mid.y + ny }) ? 1 : -1;
        for (let k = 0; k < n; k++) {
          const p = { x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n };
          const q = { x: ax + ((bx - ax) * (k + 1)) / n, y: ay + ((by - ay) * (k + 1)) / n };
          const inside = (d: number) => ({ x: (p.x + q.x) / 2 + nx * side * d, y: (p.y + q.y) / 2 + ny * side * d });
          if (open?.(inside(step / 2))) continue;
          // (`step` is half a cell: a way `width` cells wide opens `width` × `step` to each side.)
          if (gaps.some((g) => Math.hypot((p.x + q.x) / 2 - g.x, (p.y + q.y) / 2 - g.y) <= g.width * step)) continue;
          const w: Wall = { id: `rise~${l.id}~${String(pi)}~${String(ri)}~${String(i)}~${String(k)}`, kind: 'cliff', x1: p.x, y1: p.y, x2: q.x, y2: q.y };
          // Its upper side is the rise: who stands in it is not below.
          out.push(belowCliff(w, inside(1)) ? { ...w, x1: q.x, y1: q.y, x2: p.x, y2: p.y } : w);
        }
      }
    }));
  }
  return out;
}

/** What a step needs that the core cannot make: fresh ids, and the storey to add when there is none yet. */
export interface StepIds {
  /** A fresh id for a piece of ground, every time. */
  readonly land: () => string;
  /** The storey added above the top one (raising) or below the bottom one (lowering); its `land` is set here. */
  readonly storey: Storey;
}

/**
 * `part` raised: it lies one step above the place `start` (the highest storey with ground there, up to
 * the one shown, `shown`) – ground of that storey, melted into what it meets, with surface `fill` when
 * it is a new piece. A storey is added on top when there is none. Null: nothing to raise (the storey
 * above has ground everywhere).
 */
export function raised(storeys: readonly Storey[], shown: number, start: Point, part: Polygon, ids: StepIds, look?: LandLook): { storeys: Storey[]; target: string } | null {
  const to = levelAt(storeys, start, shown) + 1;
  const list = to < storeys.length ? [...storeys] : [...storeys, { ...ids.storey, land: [] }];
  const target = list[to]!;
  if (!target.land) return null;
  list[to] = { ...target, land: addLand(target.land, part, ids.land(), look) };
  return { storeys: list, target: target.id };
}

/** Whether `l` is a storey's ground all over a map `width` × `height` px (what lowering makes of a storey with ground everywhere): no rise. */
export function wholeGround(l: Land, width: number, height: number): boolean {
  return l.shape.some((p) => {
    const xs = p.outer.map((q) => q[0]);
    const ys = p.outer.map((q) => q[1]);
    return Math.min(...xs) <= 0 && Math.min(...ys) <= 0 && Math.max(...xs) >= width && Math.max(...ys) >= height;
  });
}

/**
 * `part` lowered: it lies one step below the place `start` – taken out of the ground of that storey and
 * of those above it up to the one shown (a storey with ground everywhere gets its ground as a piece
 * first). Started on a rise standing on the storey shown, it is taken out of that rise (DM 2026-12-04:
 * a rise is worked on where it stands – what is dug under it shows). Lowered on the bottom storey, a
 * storey is added below it (ground everywhere: to be hollowed out). Null: there is no ground at
 * `start`, or nothing changed.
 */
export function lowered(storeys: readonly Storey[], shown: number, start: Point, part: Polygon, ids: StepIds, width: number, height: number): { storeys: Storey[] } | null {
  const onRise = storeys[shown + 1]?.land?.some((l) => !wholeGround(l, width, height) && areaContains(l.shape, start)) ?? false;
  const top = onRise ? shown + 1 : shown;
  const from = levelAt(storeys, start, top);
  if (from < 0) return null;
  let changed = false;
  const list = storeys.map((s, k) => {
    if (k < from || k > top) return s;
    const before: readonly Land[] = s.land ?? [{ id: ids.land(), shape: [mapArea(width, height)] }];
    const after = cutLand(before, part);
    if (after === before) return s;
    changed = true;
    return { ...s, land: [...after] };
  });
  if (!changed) return null;
  if (from > 0) return { storeys: list };
  const { land: _all, ...below } = ids.storey;
  return { storeys: [below, ...list] };
}
