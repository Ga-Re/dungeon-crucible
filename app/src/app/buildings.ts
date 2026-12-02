/**
 * The building tool (E-102, DC-154), as Dungeondraft's: a rectangle, circle or freeform outline gets a
 * floor and walls along its edges (centred, DM 2026-11-30); overlapping a building or sharing an edge
 * with it, it melts into it and gives it its look (DM 2026-12-01); Alt cuts out of every building it touches. Every shape is one
 * undo step. Buildings live in the storey shown; their walls are wall lines (`core/buildings.ts`).
 */
import { addBuilding, buildingFloor, buildingsWallLines, cutBuildings, type BuildingLook } from '../core/buildings';
import { keepBuildingOpenings, openingBuilding } from '../core/buildingOpenings';
import type { Polygon } from '../core/poly/types';
import type { Building, Pattern } from '../core/sidecar';
import { buildingsOf, roofsOf, withBuildings, withOpenings, withRoofs } from '../core/storeys';
import { withoutOrphanRoofs } from '../core/roofs';
import { addNewRooms, checkpoint, emit, freshId, log, recomputeVision, roomsBefore, setTool, state } from './store';

export type BuildingOptions = typeof state.buildingOptions;

export function shownBuildings(): readonly Building[] {
  return buildingsOf(state.scene.mapAside);
}

/** The floors of the buildings shown, drawn as patterns under the pattern areas. */
const floors = new WeakMap<readonly Building[], Pattern[]>();
export function shownFloors(): readonly Pattern[] {
  const list = shownBuildings();
  let out = floors.get(list);
  if (!out) {
    out = list.flatMap((b) => buildingFloor(b) ?? []);
    floors.set(list, out);
  }
  return out;
}

/** Changes an option; any change makes the building tool the one in use (E-102). */
export function setBuildingOption(patch: Partial<BuildingOptions>): void {
  if (state.tool !== 'buildings') setTool('buildings');
  const o = { ...state.buildingOptions, ...patch };
  o.thickness = Math.max(1 / 16, Math.min(1, o.thickness));
  o.floorRotation = ((o.floorRotation % 360) + 360) % 360;
  state.buildingOptions = o;
  emit();
}

/** How the next building looks; null while the library has no floor or wall to give it. */
export function lookNow(): BuildingLook | null {
  const o = state.buildingOptions;
  const first = (art: 'patterns' | 'walls') => state.textures.entries.find((e) => e.art === art)?.ref ?? null;
  const floor = o.floor === 'none' ? null : (o.floor ?? first('patterns'));
  const wall = o.wall === 'none' ? null : (o.wall ?? first('walls'));
  if (!floor && !wall) return null;
  const cell = state.scene.map.grid.cellWidth;
  return {
    floor, wall, thickness: o.thickness * cell,
    ...(o.floorRotation ? { floorRotation: o.floorRotation } : {}),
    ...(o.floorColor ? { floorColor: o.floorColor } : {}),
    ...(o.wallColor ? { wallColor: o.wallColor } : {}),
    ...(o.rounded ? { rounded: true } : {}),
    ...(o.shadow ? { shadow: true } : {}),
    ...(o.shadow && o.height > 0 ? { height: o.height } : {}),
  };
}

/** The buildings after `change`, as one undo step; openings on walls that are gone go too. */
function changeBuildings(change: (before: readonly Building[]) => readonly Building[]): void {
  const before = shownBuildings();
  let after: readonly Building[];
  try {
    after = change(before);
  } catch (e) {
    log('log.buildingFailed', { error: String(e) });
    emit();
    return;
  }
  if (after.length === before.length && after.every((b, i) => b === before[i])) return;
  checkpoint('tool.building');
  // A building closes a room: an area of its own, if the DM has that on (DC-189).
  const roomsWere = roomsBefore();
  setBuildings(after);
  addNewRooms(roomsWere);
  emit();
}

/**
 * The buildings shown replaced. `final` false while dragging: sight is a preview, and the outline
 * keeps its rings, so openings stay on theirs. Else openings on building walls are found again where
 * they were (`keepBuildingOpenings`: rings are numbered anew) – except when `moved` (dragged whole:
 * they move with it, their rings unchanged).
 */
export function setBuildings(next: readonly Building[], final = true, moved = false): void {
  const before = shownBuildings();
  const all = state.scene.mapAside?.openings ?? [];
  const kept = new Set(buildingsWallLines(next).map((w) => w.id));
  const openings = final && !moved
    ? keepBuildingOpenings(all, before, next, state.scene.map.grid.cellWidth)
    : all.filter((o) => !openingBuilding(o) || kept.has(o.wall!));
  // Roofs on buildings that are gone go with them (DC-160).
  const aside = withOpenings(withBuildings(state.scene.mapAside, next), openings);
  const roofs = roofsOf(aside);
  const roofsKept = withoutOrphanRoofs(roofs, next);
  state.scene = { ...state.scene, mapAside: roofsKept === roofs ? aside : withRoofs(aside, roofsKept) };
  recomputeVision(final);
}

/** A shape drawn: a building – melted into every one it overlaps or shares an edge with – or, with `cut` (Alt), cut out of every one it touches. */
export function drawBuildingPart(part: Polygon, cut: boolean): void {
  if (cut) {
    changeBuildings((before) => cutBuildings(before, part));
    return;
  }
  const look = lookNow();
  if (!look) {
    log('log.buildingNoLook');
    emit();
    return;
  }
  const id = freshId('building');
  changeBuildings((before) => addBuilding(before, part, look, id));
}
