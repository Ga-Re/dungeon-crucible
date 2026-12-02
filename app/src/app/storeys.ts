/**
 * Several storeys of a map (DC-160, E-109): showing another one, adding, renaming, removing and
 * ordering them (from the bottom up), which storey the TV shows in a scene, and moving a figure to
 * another storey. The map and the scene are documents with all storeys; the view shows one of them.
 */
import { atStorey, shownStoreyOf, storeysOf, withStoreyAdded, withStoreyMoved, withStoreyRemoved, withStoreyRenamed, type StoreyInfo } from '../core/storeys';
import { newId } from '../core/documents';
import { pictureUrlOf } from './campaign';
import { checkpoint, clearHistory, commitView, emit, markDirty, recomputeVision, refreshView, setStoreyPictureResolver, state } from './store';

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

/** The storey the TV shows in the scene shown (none set: the one shown). */
export function tvStorey(): string {
  return state.scene.sceneAside?.tvStorey ?? shownStorey();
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

/** A new storey on top, named `name`; shown at once. Its id never taken before. */
export async function addStorey(name: string): Promise<void> {
  const taken = new Set(shownStoreys().map((x) => x.id));
  const id = newId('st', (x) => taken.has(x));
  changeStoreys((m) => withStoreyAdded(m, id, name.trim() || id));
  await showStorey(id);
}

export function renameStorey(id: string, name: string): void {
  const n = name.trim();
  if (n && shownStoreys().find((x) => x.id === id)?.name !== n) changeStoreys((m) => withStoreyRenamed(m, id, n));
}

/** Storey `id` one up (`1`) or down (`-1`). */
export function moveStorey(id: string, dir: 1 | -1): void {
  changeStoreys((m) => withStoreyMoved(m, id, dir));
}

/** Storey `id` removed with everything on it (one undo step); the shown one: another is shown first. The last one stays. */
export async function removeStorey(id: string): Promise<void> {
  const list = shownStoreys();
  if (list.length < 2) return;
  if (shownStorey() === id) await showStorey(list.find((x) => x.id !== id)!.id);
  changeStoreys((m) => withStoreyRemoved(m, id));
}

/** The TV shows storey `id` in the scene shown (saved with the scene). */
export function setTvStorey(id: string): void {
  const aside = state.scene.sceneAside;
  if (!aside || !state.sceneDoc || aside.tvStorey === id) return;
  state.scene = { ...state.scene, sceneAside: { ...aside, tvStorey: id } };
  commitView();
  markDirty();
  emit();
}

/** Figure `tokenId` (of the storey shown) put on storey `storey`, where it stands (one undo step). */
export function moveTokenToStorey(tokenId: string, storey: string): void {
  const aside = state.scene.sceneAside;
  const t = state.scene.tokens.find((x) => x.id === tokenId);
  if (!aside || !t || storey === shownStorey() || !shownStoreys().some((x) => x.id === storey)) return;
  checkpoint('storeys.tokenStep');
  const moved = { ...t, storey };
  const start = state.layer === 'start';
  state.scene = {
    ...state.scene,
    tokens: state.scene.tokens.filter((x) => x.id !== tokenId),
    sceneAside: start ? { ...aside, startTokens: [...(aside.startTokens ?? []), moved] } : { ...aside, tokens: [...aside.tokens, moved] },
  };
  if (state.selectedTokenId === tokenId) state.selectedTokenId = null;
  recomputeVision();
  markDirty();
  emit();
}

setStoreyPictureResolver(pictureUrlOf);
