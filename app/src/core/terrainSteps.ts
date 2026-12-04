/**
 * Terrain in steps (E-113, `docs/EBENEN-KONZEPT.md` §10): every place of a map lies on a step, every
 * step is a storey. A storey says only where it has ground (`land`; none: everywhere – and its
 * buildings are ground too); from that follow where it is open to the storey below and where the
 * storey above lies over it. Raising and lowering go one step from where the drawing starts. Pure.
 */
import { areaContains } from './areas';
import { addLand, cutLand } from './land';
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
 * Where rock stands on storey `index` when its cave's rock is `under` (DC-205): under the ground of the
 * storey above – everywhere under a storey with ground everywhere, nowhere without a storey above.
 */
export function rockUnder(storeys: readonly Level[], index: number, width: number, height: number): Polygon[] {
  const above = storeys[index + 1];
  if (!storeys[index] || !above) return [];
  return above.land ? above.land.flatMap((l) => l.shape) : [mapArea(width, height)];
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
export function raised(storeys: readonly Storey[], shown: number, start: Point, part: Polygon, ids: StepIds, fill?: string): { storeys: Storey[]; target: string } | null {
  const to = levelAt(storeys, start, shown) + 1;
  const list = to < storeys.length ? [...storeys] : [...storeys, { ...ids.storey, land: [] }];
  const target = list[to]!;
  if (!target.land) return null;
  list[to] = { ...target, land: addLand(target.land, part, ids.land(), fill) };
  return { storeys: list, target: target.id };
}

/**
 * `part` lowered: it lies one step below the place `start` – taken out of the ground of that storey and
 * of those above it up to the one shown (a storey with ground everywhere gets its ground as a piece
 * first). Lowered on the bottom storey, a storey is added below it (ground everywhere: to be hollowed
 * out). Null: there is no ground at `start`, or nothing changed.
 */
export function lowered(storeys: readonly Storey[], shown: number, start: Point, part: Polygon, ids: StepIds, width: number, height: number): { storeys: Storey[] } | null {
  const from = levelAt(storeys, start, shown);
  if (from < 0) return null;
  let changed = false;
  const list = storeys.map((s, k) => {
    if (k < from || k > shown) return s;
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
