/**
 * How a storey's cutouts are drawn (DC-199): their areas, and from the heights of the storeys how
 * dark the one below shows and how wide the edge's shadow falls. The DM's side only (it reads the
 * storeys); the table gets the result in its frame. Pure.
 */
import { cutoutAreas, depthShade, rimShadow } from './cutouts';
import type { Polygon } from './poly/types';
import type { Cutout, MapAside } from './sidecar';
import { cutoutsOf, depthBelow } from './storeys';

/** What a view draws of a storey's cutouts: where it is open, how dark the storey below shows and how wide the edge's shadow falls. */
export interface CutoutLook {
  readonly areas: readonly Polygon[];
  readonly shade: number;
  readonly rimPx: number;
}

const NO_LOOK: CutoutLook = Object.freeze({ areas: Object.freeze([]) as readonly Polygon[], shade: 0, rimPx: 0 });
const looks = new WeakMap<readonly Cutout[], { key: string; look: CutoutLook }>();

/**
 * `cutouts` of the storey `aside` shows, as drawn on a map with `grid` – the same object while
 * nothing changed, so a view can tell by identity.
 */
export function cutoutLook(cutouts: readonly Cutout[], aside: MapAside | undefined, grid: { cellWidth: number; feetPerCell: number }): CutoutLook {
  if (!cutouts.length) return NO_LOOK;
  const depth = depthBelow(aside, aside?.storey ?? '');
  const key = `${aside?.storey ?? ''}|${depth}|${grid.cellWidth}|${grid.feetPerCell}`;
  const had = looks.get(cutouts);
  if (had?.key === key) return had.look;
  const look = { areas: cutoutAreas(cutouts), shade: depthShade(depth), rimPx: rimShadow(depth, grid.cellWidth, grid.feetPerCell) };
  looks.set(cutouts, { key, look });
  return look;
}

/** The cutouts of the storey `aside` shows, as drawn. */
export function shownCutoutLookOf(aside: MapAside | undefined, grid: { cellWidth: number; feetPerCell: number }): CutoutLook {
  return cutoutLook(cutoutsOf(aside), aside, grid);
}
