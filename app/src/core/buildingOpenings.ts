/**
 * Doors and windows on a building's walls (DC-154). A building wall is ring `n` of its outline
 * (`<building>~<n>`) and an opening lies `at` px from where that ring starts – but rings are numbered
 * and started anew whenever the outline is clipped (a melt, a cut, a point dragged). So an opening is
 * found again where it was on the map, on the walls the building has now; one where no wall is left
 * goes. Pure.
 */
import { buildingWallLines } from './buildings';
import { openingFrame, wallPlaceAt } from './openings';
import type { Building, Opening, WallLine } from './sidecar';
import { wallMiddle, wallThickness } from './wallLines';

/** The building whose wall an opening lies in, or null (free-standing or in a wall drawn as a line). */
export function openingBuilding(o: Opening): string | null {
  const i = o.wall?.indexOf('~') ?? -1;
  return i > 0 ? o.wall!.slice(0, i) : null;
}

/** How close a wall must still be to where an opening was, besides half its thickness (px). */
const FIND_TOL = 1;

/**
 * `openings` after the buildings changed from `before` to `after`: each one on a building wall put
 * where it was – on its own building's walls, else (melted into another) on any building's – or
 * left out when no wall is there any more. Openings elsewhere stay as they are.
 */
export function keepBuildingOpenings(openings: readonly Opening[], before: readonly Building[], after: readonly Building[], cellPx: number): Opening[] {
  const old = new Map(before.flatMap(buildingWallLines).map((l) => [l.id, l]));
  const now = after.flatMap(buildingWallLines);
  const thick = (l: WallLine) => wallThickness(l, cellPx);
  return openings.flatMap((o) => {
    const owner = openingBuilding(o);
    if (!owner) return [o];
    const line = old.get(o.wall!);
    const frame = line ? openingFrame(o, wallMiddle(line, thick(line)), cellPx) : null;
    if (!frame) return [];
    const own = now.filter((l) => l.id.startsWith(`${owner}~`));
    const spot = wallPlaceAt(own, frame.center, FIND_TOL, thick) ?? wallPlaceAt(now, frame.center, FIND_TOL, thick);
    return spot ? [{ ...o, wall: spot.wall.id, at: spot.at }] : [];
  });
}
