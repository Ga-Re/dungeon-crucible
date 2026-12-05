/**
 * Several storeys of a map (DC-160, E-109): showing another one, adding, renaming, removing and
 * ordering them (from the bottom up), which storey the TV shows in a scene (moving a figure to another
 * storey is the store's: a transition does it too). The map and the scene are documents with all storeys; the view shows one of them.
 */
import type { LandLook } from '../core/land';
import { rimStart } from './land';
import { atStorey, withMapFloor, withMapStep, shownStoreyOf, storeysOf, withStoreyAdded, withStoreyRemoved, withStoreyRenamed, withStoreyValues, type StoreyInfo, withStoreyAt } from '../core/storeys';
import { newId } from '../core/documents';
import type { Point } from '../core/geometry';
import type { Polygon } from '../core/poly/types';
import { pictureUrlOf } from './campaign';
import { selectShape, checkpoint, clearHistory, commitView, emit, freshId, log, markDirty, partyStoreyNow, refreshView, setStoreyPictureResolver, showStepDraft, state } from './store';
export { moveTokenToStorey } from './store';

/** The map as the view has it (undo changes the view first; the documents follow it on the next step). */
const viewMap = () => (state.mapDoc ? { ...state.mapDoc, aside: state.scene.mapAside ?? state.mapDoc.aside } : null);

/** The storeys of the map shown, from the bottom up. */
export function shownStoreys(): StoreyInfo[] {
  return storeysOf(viewMap());
}

/** The storey the view shows. */
export function shownStorey(): string {
  return shownStoreyOf(viewMap());
}

/** The storey the TV shows in the scene shown: the one set by hand, else the party's (DC-202) – never the DM's looking at another. */
export function tvStorey(): string {
  return state.scene.sceneAside?.tvStorey ?? partyStoreyNow() ?? shownStoreys()[0]?.id ?? shownStorey();
}

/** Whether the TV follows the party in the scene shown (DC-202): no storey set by hand. */
export function tvFollowsParty(): boolean {
  return state.scene.sceneAside?.tvStorey === undefined;
}

/**
 * Shows storey `id`: the map and the scene on it (its walls, ground, figures and fog). Undo starts
 * afresh (a step back must not mix storeys).
 */
export async function showStorey(id: string): Promise<void> {
  if (!state.mapDoc || shownStorey() === id || !shownStoreys().some((x) => x.id === id)) return;
  commitView();
  const at = atStorey(state.mapDoc, state.sceneDoc, id);
  const url = at.map.resource ? await pictureUrlOf(at.map.resource) : null;
  state.mapDoc = at.map;
  state.sceneDoc = at.ov;
  state.mapResource = at.map.resource;
  state.scene.map.imageUrl = url ?? '';
  refreshView();
  clearHistory();
  state.sceneVersion++;
  emit();
}

/** The storeys changed by `change` (one undo step); the view shows the same storey after. */
function changeStoreys(change: (map: NonNullable<typeof state.mapDoc>) => NonNullable<typeof state.mapDoc>): void {
  if (!state.mapDoc) return;
  checkpoint('storeys.step');
  commitView();
  state.mapDoc = change(state.mapDoc);
  refreshView();
  markDirty();
  emit();
}

/**
 * A new storey named `name`, shown at once: on top (empty until ground is raised onto it), or with
 * `below` under the bottom one (ground everywhere: it is hollowed out, E-113). Its id never taken before.
 */
export async function addStorey(name: string, below = false): Promise<void> {
  const taken = new Set(shownStoreys().map((x) => x.id));
  const id = newId('st', (x) => taken.has(x));
  changeStoreys((m) => withStoreyAdded(m, id, name.trim() || id, below));
  await showStorey(id);
}

/**
 * `part` raised (`dir` 1) or lowered (-1) one step from the place `start` (E-113): ground of the storey
 * above that place, or taken out of the ground there – a storey named by `names` is made when there is
 * none. The storey shown stays shown, or – a setting (E-114) – the rise's storey is shown. One undo step; false: nothing to change there (said in the log).
 */
export function makeStep(dir: 1 | -1, start: Point, part: Polygon, names: { above: string; below: string }): boolean {
  if (!state.mapDoc) return false;
  showStepDraft(null);
  commitView();
  let made: ReturnType<typeof withMapStep> = null;
  try {
    made = stepOn(state.mapDoc, dir, start, part, names);
  } catch (e) {
    log('log.stepFailed', { error: String(e) });
    emit();
    return false;
  }
  if (!made) {
    log(dir === 1 ? 'log.raiseNothing' : 'log.lowerNothing');
    emit();
    return false;
  }
  checkpoint(dir === 1 ? 'tool.raise' : 'tool.lower');
  state.mapDoc = made.map;
  refreshView();
  markDirty();
  emit();
  // The rise is worked on where it lies (E-114, a setting): its storey is shown.
  if (state.stepFollows && made.target && made.target !== shownStorey()) void showStorey(made.target);
  return true;
}

/** `map` with the step made: a new rise starts as a cliff, with the look set in the tool (DM 2026-12-04; the strip: the library's for a cliff, DC-206). */
function stepOn(map: NonNullable<typeof state.mapDoc>, dir: 1 | -1, start: Point, part: Polygon, names: { above: string; below: string }, landId: () => string = () => freshId('land')): ReturnType<typeof withMapStep> {
  const taken = new Set(storeysOf(map).map((x) => x.id));
  const o = state.stepOptions;
  const strip = o.rimTexture === 'auto' ? rimStart('cliff') : o.rimTexture;
  const look: LandLook = {
    ...(strip ? { rimTexture: strip, rimWidth: o.rimWidth * state.scene.map.grid.cellWidth } : {}),
    ...(o.rockTexture ? { rockTexture: o.rockTexture } : {}),
    ...(o.rockColor ? { rockColor: o.rockColor } : {}),
    roughness: o.roughness, shadow: o.shadow, darken: o.darken,
  };
  return withMapStep(map, dir, start, part, { land: landId, storey: { id: newId('st', (x) => taken.has(x)), name: dir === 1 ? names.above : names.below } }, look);
}

/**
 * The step `makeStep` would make, shown while it is drawn (DM 2026-12-04): the rise or pit as it will
 * look instead of a mask. The view only (`showStepDraft`); null `part`, or nothing to change there: the
 * map as it is.
 */
export function previewStep(dir: 1 | -1, start: Point, part: Polygon | null, names: { above: string; below: string }): void {
  if (!state.mapDoc) return;
  showStepDraft(null);
  if (!part) return;
  const map = viewMap();
  if (!map) return;
  try {
    let n = 0;
    const made = stepOn(map, dir, start, part, names, () => `draft-${String(n++)}`);
    if (made) showStepDraft(made.map.aside);
  } catch {
    // The clipping library failed: nothing shown; letting go says so.
  }
}

/**
 * Building `buildingId` of the storey shown gets a floor above (`dir` 1) or below (DC-201, E-112):
 * its outline and look on the neighbouring storey – a new one named `name` when there is none –,
 * which is shown then with the floor chosen. A floor that is there already is only shown.
 */
export async function addBuildingFloor(buildingId: string, dir: 1 | -1, name: string): Promise<void> {
  if (!state.mapDoc) return;
  const taken = new Set(shownStoreys().map((x) => x.id));
  let made: ReturnType<typeof withMapFloor> = null;
  changeStoreys((m) => {
    made = withMapFloor(m, buildingId, dir, { group: freshId('house'), building: freshId('building'), storey: { id: newId('st', (x) => taken.has(x)), name: name.trim() || 'Level' } });
    return made?.map ?? m;
  });
  const done = made as ReturnType<typeof withMapFloor>;
  if (done) await showBuildingFloor(done.storey, done.building);
}

/** Shows storey `storey` with its building `buildingId` chosen (a floor of the building, DC-201). */
export async function showBuildingFloor(storey: string, buildingId: string): Promise<void> {
  await showStorey(storey);
  selectShape({ kind: 'building', id: buildingId });
  emit();
}

export function renameStorey(id: string, name: string): void {
  const n = name.trim();
  if (n && shownStoreys().find((x) => x.id === id)?.name !== n) changeStoreys((m) => withStoreyRenamed(m, id, n));
}

/** Storey `id`'s own values changed (DC-198): its height in feet, whether the sun casts shadows on it; one undo step. */
export function setStoreyValues(id: string, patch: { height?: number | null; sunShadows?: boolean }): void {
  changeStoreys((m) => (m.aside ? { ...m, aside: withStoreyValues(m.aside, id, patch) } : m));
}

/** Storey `id` put at place `index` (0: the lowest) – dragged in the browser (E-110); one undo step. */
export function moveStoreyTo(id: string, index: number): void {
  const at = shownStoreys().findIndex((x) => x.id === id);
  if (at < 0 || at === index) return;
  changeStoreys((m) => withStoreyAt(m, id, index));
}

/** Storey `id` removed with everything on it (one undo step); the shown one: another is shown first. The last one stays. */
export async function removeStorey(id: string): Promise<void> {
  const list = shownStoreys();
  if (list.length < 2) return;
  if (shownStorey() === id) await showStorey(list.find((x) => x.id !== id)!.id);
  changeStoreys((m) => withStoreyRemoved(m, id));
}

/** The TV shows storey `id` in the scene shown, or (null) follows the party (DC-202); saved with the scene. */
export function setTvStorey(id: string | null): void {
  const aside = state.scene.sceneAside;
  if (!aside || !state.sceneDoc || aside.tvStorey === (id ?? undefined)) return;
  const { tvStorey: _was, ...rest } = aside;
  state.scene = { ...state.scene, sceneAside: id === null ? rest : { ...rest, tvStorey: id } };
  commitView();
  markDirty();
  emit();
}

setStoreyPictureResolver(pictureUrlOf);
