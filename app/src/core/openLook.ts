/**
 * How the open part of a storey is drawn (E-113): where it has no ground, and from the heights of the
 * storeys how wide the edge's shadow falls on the one below. The storey below itself is not darkened
 * (DM 2026-12-04; `shade` stays in the look for the views, at 0). The DM's side only
 * (it reads the storeys); the table gets the result in its frame. Pure.
 */
import { rimShadow } from './land';
import type { Polygon } from './poly/types';
import type { MapAside } from './sidecar';
import { depthBelow, storeyHeights } from './storeys';
import type { Brink, Drop } from './lookDown';
import { intersectAreas } from './poly/fast-clip';
import { drawnStoreys } from './roughLand';
import { openAreas } from './terrainSteps';

/** What a view draws of a storey's open part: where it is open, how dark the storey below shows and how wide the edge's shadow falls. */
export interface OpenLook {
  readonly areas: readonly Polygon[];
  readonly shade: number;
  readonly rimPx: number;
}

const NO_LOOK: OpenLook = Object.freeze({ areas: Object.freeze([]) as readonly Polygon[], shade: 0, rimPx: 0 });
/** By the ground of the storey shown: the look as last worked out for it. */
const looks = new WeakMap<object, { key: string; buildings: unknown; look: OpenLook }>();

/**
 * The open part of the storey `aside` shows, on a map of `size` with `grid` – the same object while
 * nothing it follows from changed, so a view can tell by identity. Along the ground's outline as it is
 * drawn: rough (`drawnStoreys`). Clipping that fails: closed.
 */
export function openLook(aside: MapAside | undefined, grid: { cellWidth: number; feetPerCell: number }, size: { widthPx: number; heightPx: number }): OpenLook {
  const index = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  const storey = index >= 0 ? aside!.storeys[index]! : undefined;
  if (!aside || !storey?.land) return NO_LOOK;
  const depth = depthBelow(aside, aside.storey);
  const key = `${aside.storey}|${depth}|${grid.cellWidth}|${grid.feetPerCell}|${size.widthPx}x${size.heightPx}`;
  const had = looks.get(storey.land);
  if (had?.key === key && had.buildings === storey.buildings) return had.look;
  let areas: Polygon[] = [];
  try {
    areas = openAreas(drawnStoreys(aside.storeys, size, grid.cellWidth), index, size.widthPx, size.heightPx);
  } catch {
    // Fail closed: nothing of the storey below shows.
  }
  const look = areas.length ? { areas, shade: 0, rimPx: rimShadow(depth, grid.cellWidth, grid.feetPerCell) } : NO_LOOK;
  looks.set(storey.land, { key, buildings: storey.buildings, look });
  return look;
}

/** By the storeys of a map: the brink of each, as last worked out. */
const brinks = new WeakMap<object, Map<string, Brink | null>>();

/**
 * What a figure on the storey `aside` shows looks down over (DM 2026-12-05): the storey's ground as it
 * is drawn, and the storeys below with where one sees down to each – through every storey between –
 * and how deep it lies. Null: the storey is closed everywhere, or the lowest. The same object while the
 * map's storeys are the same. Clipping that fails: no further down.
 */
export function brinkOf(aside: MapAside | undefined, grid: { cellWidth: number; feetPerCell: number }, size: { widthPx: number; heightPx: number }): Brink | null {
  const index = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  if (!aside || index <= 0 || !aside.storeys[index]!.land) return null;
  let made = brinks.get(aside.storeys);
  if (!made) brinks.set(aside.storeys, (made = new Map()));
  const key = `${aside.storey}|${grid.cellWidth}|${grid.feetPerCell}|${size.widthPx}x${size.heightPx}`;
  const had = made.get(key);
  if (had !== undefined) return had;
  const heights = storeyHeights(aside.storeys);
  const drops: Drop[] = [];
  let through: readonly Polygon[] = [];
  for (let n = 1; index - n >= 0; n++) {
    const open = openLook({ ...aside, storey: aside.storeys[index - n + 1]!.id }, grid, size).areas;
    try {
      through = n === 1 ? open : intersectAreas(through, open);
    } catch {
      through = [];
    }
    if (!through.length) break;
    drops.push({ storey: aside.storeys[index - n]!.id, through, depthFt: Math.max(0, heights[index]! - heights[index - n]!) });
  }
  const drawn = drawnStoreys(aside.storeys, size, grid.cellWidth)[index]!;
  const brink = drops.length ? { solid: [...(drawn.land ?? []).flatMap((l) => l.shape), ...drawn.buildings.flatMap((b) => b.shape)], drops, nearPx: grid.cellWidth / 2, stepPx: grid.cellWidth } : null;
  made.set(key, brink);
  return brink;
}
