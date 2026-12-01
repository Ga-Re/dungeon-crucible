/**
 * References into the library by id (E-106, E-107, DC-170): in the files a reference is
 * `{ "id": "…", "path": "…" }` – the thing's fixed id and its last known path, readable by people and
 * the fallback. In the app a reference stays a path from the root folder: files are turned from
 * references into paths when read and back when written. Pure.
 *
 * What refers: a scene to its map (`map`), placed assets (`assetPath`), sounds (`sound`, the
 * ambience's `path`), a storey's picture lying in another map's folder (`resource`) and the DM's own
 * textures (`slots`, `texture`, `style`, `floor`, `wall`, `crust`, an opening's `look`, DC-173; a cave's `rockTexture`, `floorTexture`, `edgeTexture`, DC-155). A map's id is in its
 * `map.json`, a single file's in its sidecar. Built-in (`builtin:`) and pack (`pack:`) references
 * stay as they are.
 */
import { isMapFile, MAP_MAIN, mapDataDirOf } from '../platform/map-data';

export interface LibraryRef {
  id: string;
  path: string;
}

/** The fields that may hold a reference into the library (`path`: an ambience's sound only). */
const REF_KEYS = new Set(['map', 'assetPath', 'sound', 'path', 'resource', 'texture', 'style', 'floor', 'wall', 'crust', 'look', 'rockTexture', 'floorTexture', 'edgeTexture']);
/** The fields that hold a list of references: a ground's texture slots. */
const REF_LIST_KEYS = new Set(['slots']);

/** A path into the library (not built in, not of a pack, not a map's own picture named alone). */
export const isLibraryPath = (v: unknown): v is string => typeof v === 'string' && v.startsWith('library/');

/** Whether `v` is a reference: exactly an id and a path. */
export function isRef(v: unknown): v is LibraryRef {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  const r = v as Record<string, unknown>;
  return keys.length === 2 && typeof r.id === 'string' && typeof r.path === 'string';
}

/** `json` with every value of a reference field passed through `at` (a copy; the rest as it is). */
function walk(json: unknown, at: (v: unknown) => unknown): unknown {
  if (Array.isArray(json)) return json.map((x) => walk(x, at));
  if (!json || typeof json !== 'object') return json;
  const out: Record<string, unknown> = {};
  // `path` refers only as an ambience's sound (with its volume).
  const isAmbience = 'volume' in json;
  for (const [k, v] of Object.entries(json)) {
    if (REF_LIST_KEYS.has(k) && Array.isArray(v)) {
      out[k] = v.map((x) => at(x));
      continue;
    }
    const changed = REF_KEYS.has(k) && (k !== 'path' || isAmbience) ? at(v) : v;
    out[k] = changed === v ? walk(v, at) : changed;
  }
  return out;
}

/** A file's references as paths, each found by `resolve` (by id, the path as fallback). */
export function refsToPaths(json: unknown, resolve: (ref: LibraryRef) => string): unknown {
  return walk(json, (v) => (isRef(v) ? resolve(v) : v));
}

/** A document's library paths as references where `ref` knows the thing's id; the others stay paths. */
export function pathsToRefs(json: unknown, ref: (path: string) => LibraryRef | null): unknown {
  return walk(json, (v) => (isLibraryPath(v) ? (ref(v) ?? v) : v));
}

/** Every library path a document refers to (to give them their ids before it is written). */
export function libraryPathsIn(json: unknown): string[] {
  const out = new Set<string>();
  walk(json, (v) => {
    if (isLibraryPath(v)) out.add(v);
    return v;
  });
  return [...out];
}

/** A document with every reference to `from` turned into one to `to` (something missing, assigned anew). */
export function replacePath<T>(json: T, from: string, to: string): T {
  return walk(json, (v) => (v === from ? to : v)) as T;
}

/**
 * What a path refers to by id: a map file itself, a picture in a map's folder its map (several maps
 * on one picture, E-32), any other file itself.
 */
export function holderOf(path: string): string {
  if (isMapFile(path)) return path;
  const dir = path.slice(0, path.lastIndexOf('/'));
  return isMapFile(`${dir}/${MAP_MAIN}`) ? `${dir}/${MAP_MAIN}` : path;
}

/** An id's thing found: a path from the root folder. */
export interface LibraryIndex {
  readonly byId: ReadonlyMap<string, string>;
  readonly byPath: ReadonlyMap<string, string>;
}

/** A thing listed with the id its file holds. */
export interface Identified {
  /** Its path from the root folder (a map's `map.json`, a file itself). */
  path: string;
  id: string;
  /** When its file was last written: the older keeps an id two things carry. */
  mtimeMs: number;
}

/**
 * The index of the things listed (E-107). An id two things carry (one copied in the Finder) stays
 * with the one the previous index had for it, else with the older; the others are returned to get a
 * new id.
 */
export function buildIndex(things: readonly Identified[], previous?: LibraryIndex): { index: LibraryIndex; duplicates: Identified[] } {
  const byId = new Map<string, Identified>();
  const duplicates: Identified[] = [];
  for (const t of [...things].sort((a, b) => a.mtimeMs - b.mtimeMs || a.path.localeCompare(b.path))) {
    const had = byId.get(t.id);
    if (!had) {
      byId.set(t.id, t);
      continue;
    }
    // The one the index knew keeps it; it was referred to there.
    if (previous?.byId.get(t.id) === t.path) {
      duplicates.push(had);
      byId.set(t.id, t);
    } else duplicates.push(t);
  }
  const ids = new Map([...byId].map(([id, t]) => [id, t.path]));
  return { index: { byId: ids, byPath: new Map([...ids].map(([id, p]) => [p, id])) }, duplicates };
}

/**
 * A reference's path now: the thing of its id where it lies now – for a picture in another map's
 * folder, its name in that map's folder now – else the path it was written with.
 */
export function resolveRef(ref: LibraryRef, index: LibraryIndex): string {
  const now = index.byId.get(ref.id);
  if (now === undefined) return ref.path;
  if (holderOf(ref.path) === ref.path) return now;
  const dir = mapDataDirOf(now);
  return dir ? `${dir}/${ref.path.slice(ref.path.lastIndexOf('/') + 1)}` : ref.path;
}

/** The reference a library path is written as: its thing's id where known. */
export function refOf(path: string, index: LibraryIndex): LibraryRef | null {
  const id = index.byPath.get(holderOf(path));
  return id === undefined ? null : { id, path };
}
