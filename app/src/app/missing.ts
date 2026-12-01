/**
 * What a map or scene refers to that is not in the library (E-107, DC-170 b): found by neither its id
 * nor its path. It shows as a placeholder (an asset as a marked box, a sound silent, a picture not at
 * all); when the map or scene opens, a dialog lists it, and "Zuordnen …" puts something of the library
 * in its place – every reference to it at once; "Später" leaves the placeholders. A reference stays as
 * it was until assigned anew: the thing found again, it shows again.
 */
import { holderOf, libraryPathsIn, replacePath } from '../core/refs';
import { isMapFile } from '../platform/map-data';
import { isPresent, rescanIndex } from './libraryIndex';
import { pictureUrlOf } from './campaign';
import { renameAmbience } from './soundboard';
import { commitView, emit, log, markDirty, refreshView, state } from './store';

export type MissingKind = 'map' | 'picture' | 'asset' | 'sound' | 'texture';

export interface Missing {
  path: string;
  kind: MissingKind;
}

/** What the open map or scene lacks, and – for a scene whose map is gone – that scene (`scene`, its map the one entry). */
export interface MissingAsk {
  items: Missing[];
  scene: string | null;
}

const AUDIO = /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i;

/** What a missing path was: a map, a picture of a map, a texture of the DM's own, a sound, an asset. */
export function kindOfPath(path: string): MissingKind {
  if (isMapFile(path)) return 'map';
  if (holderOf(path) !== path) return 'picture';
  if (path.startsWith('library/textures/')) return 'texture';
  return AUDIO.test(path) ? 'sound' : 'asset';
}

/** The library paths the open map and scene refer to that are not there. */
function missingInOpen(): Missing[] {
  const paths = libraryPathsIn([state.mapDoc, state.sceneDoc, state.mapResource]);
  // The map open is there, written or not yet (a new campaign's sample map).
  return paths.filter((p) => p !== state.mapFile && !isPresent(p)).map((path) => ({ path, kind: kindOfPath(path) }));
}

/**
 * After a map or scene opened: what it lacks is asked about (the library listed anew first, so
 * nothing just added counts as missing).
 */
export async function checkMissing(): Promise<void> {
  if (missingInOpen().length === 0) return;
  await rescanIndex();
  const items = missingInOpen();
  if (items.length === 0) return;
  for (const m of items) log('log.missingRef', { file: m.path.replace(/^library\//, '') });
  state.missing = { items, scene: null };
  emit();
}

/** A scene whose map is in the library neither by its id nor its path: asked about, the scene not shown. */
export function askMissingMap(scenePath: string, mapFile: string): void {
  log('log.missingRef', { file: mapFile.replace(/^library\//, '') });
  state.missing = { items: [{ path: mapFile, kind: 'map' }], scene: scenePath };
  emit();
}

/** "Später": the placeholders stay. */
export function closeMissing(): void {
  state.missing = null;
  emit();
}

/**
 * "Zuordnen": `to` in the place of missing `from` – every reference of the open map and scene to it
 * (saved with the next save). The ask closes when nothing is left in it.
 */
export function assignMissing(from: string, to: string): void {
  const ask = state.missing;
  if (!ask || !state.mapDoc) return;
  // The soundboard's track too: the live scene takes its ambience from it.
  void renameAmbience(from, to);
  commitView();
  state.mapDoc = replacePath(state.mapDoc, from, to);
  if (state.sceneDoc) state.sceneDoc = replacePath(state.sceneDoc, from, to);
  const picture = state.mapResource === from;
  if (picture) state.mapResource = to;
  refreshView();
  // The map's own picture: loaded anew.
  if (picture) void pictureUrlOf(to).then((url) => {
    state.scene.map.imageUrl = url;
    emit();
  });
  markDirty();
  const items = ask.items.filter((m) => m.path !== from);
  state.missing = items.length ? { ...ask, items } : null;
  emit();
}
