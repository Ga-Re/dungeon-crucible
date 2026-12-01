/**
 * The library's index (E-107, DC-170): which path each id's thing has now – a map's `map.json`, a
 * single file – built from the library's listing (it brings the maps' and sidecars' texts) and kept in
 * the app's data folder, so references find their things wherever the DM moved them. A thing gets its
 * id when something first refers to it; an id two things carry (copied in the Finder) is resolved.
 */
import { newId } from '../core/documents';
import { STARTER_PACK, withMovedPackRefs } from '../core/packs';
import { STARTER_MOVED } from '../textures/builtin';
import { buildIndex, holderOf, libraryPathsIn, pathsToRefs, refOf, refsToPaths, resolveRef, type Identified, type LibraryIndex } from '../core/refs';
import { isMapFile } from '../platform/map-data';
import { ASSET_MAIN, isAssetPackageFile } from '../platform/library-layout';
import { assetDefaults } from '../core/assets';
import { ASSET_VERSION, MAP_VERSION } from '../core/sidecar';
import type { LibraryEntry } from '../platform/desktop-api';
import { isDesktop, listFiles, listLibrary, readText, writeText } from '../platform/bridge';
import { deviceStorage } from './deviceStorage';
import { emit, log, state } from './store';

const STORE_KEY = 'dc.libraryIndex';
const EMPTY: LibraryIndex = { byId: new Map(), byPath: new Map() };

let index: LibraryIndex = EMPTY;
/** The library's paths as last listed (maps, their pictures, assets, sounds, handouts); null: not listed yet. */
let present: Set<string> | null = null;
/** The root folder the index was last built from this session (none: built from the device's copy at most). */
let scanned: string | null = null;
/** The asset packages' folders as last listed (DC-172): a variant's id is in its package's `asset.json`. */
let packages = new Set<string>();

const fromPairs = (pairs: readonly (readonly [string, string])[]): LibraryIndex => ({ byId: new Map(pairs), byPath: new Map(pairs.map(([id, p]) => [p, id])) });

/** The index kept on this device for the root folder shown, if any. */
function stored(root: string): LibraryIndex {
  try {
    const s = JSON.parse(deviceStorage()?.getItem(STORE_KEY) ?? 'null') as { root?: string; ids?: [string, string][] } | null;
    return s?.root === root && Array.isArray(s.ids) ? fromPairs(s.ids) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function keep(): void {
  const root = state.root?.root;
  if (!root) return;
  try {
    deviceStorage()?.setItem(STORE_KEY, JSON.stringify({ root, ids: [...index.byId] }));
  } catch {
    /* no device storage: built anew next time */
  }
}

/** The index as it is now (without reading the library). */
export function currentIndex(): LibraryIndex {
  const root = state.root?.root;
  if (root && scanned !== root && index === EMPTY) index = stored(root);
  return index;
}

/** The index read anew from the library (a campaign opens: things may have moved meanwhile). */
export async function rescanIndex(): Promise<LibraryIndex> {
  scanned = null;
  return ensureIndex();
}

/** The index, built from the library once per root folder and session. */
export async function ensureIndex(): Promise<LibraryIndex> {
  const root = state.root?.root;
  if (!isDesktop() || !root) return index;
  if (scanned !== root) await noteListing(await listLibrary());
  return index;
}

/** The id a listed thing's file holds, if any. */
function idIn(text: string | null): string | undefined {
  if (text === null) return undefined;
  try {
    const id = (JSON.parse(text) as { id?: unknown }).id;
    return typeof id === 'string' && id ? id : undefined;
  } catch {
    return undefined;
  }
}

/** The ids a package's text gives its variants, by file name. */
function variantIds(text: string | null): { file: string; id: string }[] {
  try {
    const vs = (JSON.parse(text ?? '') as { variants?: unknown }).variants;
    if (!Array.isArray(vs)) return [];
    return vs.flatMap((v: { file?: unknown; id?: unknown }) => (typeof v?.file === 'string' && typeof v.id === 'string' && v.id ? [{ file: v.file, id: v.id }] : []));
  } catch {
    return [];
  }
}

/**
 * The index from a listing of the library (every caller of `listLibrary` passes it here): an id two
 * things carry stays with the one the index had, else the older; the other gets a new one, said in
 * the log.
 */
export async function noteListing(entries: readonly LibraryEntry[]): Promise<void> {
  const root = state.root?.root;
  if (!root) return;
  const things: Identified[] = [];
  const there = new Set<string>();
  const pkgs = new Set<string>();
  for (const e of entries) {
    if (e.badName) continue;
    there.add(`library/${e.name}`);
    // A map's pictures are there too: another map may lie on one.
    const dir = e.name.endsWith('/map.json') ? `library/${e.name.slice(0, -'map.json'.length)}` : null;
    if (dir) for (const name of Object.keys(e.pictures ?? {})) there.add(`${dir}${name}`);
    // A package (DC-172): its own id, and each variant's by its file.
    if (isAssetPackageFile(`library/${e.name}`)) {
      const dir = `library/${e.name.slice(0, e.name.lastIndexOf('/'))}`;
      pkgs.add(dir);
      for (const name of Object.keys(e.pictures ?? {})) there.add(`${dir}/${name}`);
      // Only those whose files are there: a missing one never holds an id another file has now.
      for (const v of variantIds(e.sidecar)) if (e.pictures?.[v.file]) things.push({ path: `${dir}/${v.file}`, id: v.id, mtimeMs: e.mtimeMs });
    }
    const id = idIn(e.sidecar);
    if (id) things.push({ path: `library/${e.name}`, id, mtimeMs: e.sidecarMtimeMs ?? e.mtimeMs });
  }
  packages = pkgs;
  const { index: built, duplicates } = buildIndex(things, currentIndex());
  index = built;
  present = there;
  scanned = root;
  for (const d of duplicates) {
    try {
      await giveId(d.path, freshId());
      log('log.duplicateId', { file: d.path.replace(/^library\//, '') });
    } catch {
      /* unreadable: left as it is, found by its path */
    }
  }
  keep();
  if (duplicates.length) emit();
}

const freshId = () => newId('l', (x) => index.byId.has(x));

/**
 * Writes id `id` into the file of thing `path` (a map's `map.json`, a package's `asset.json` – for the
 * package or one of its variants –, else the file's sidecar, made if there is none) and notes it.
 */
async function giveId(path: string, id: string): Promise<void> {
  const dir = path.slice(0, path.lastIndexOf('/'));
  if (packages.has(dir) && !isAssetPackageFile(path)) return giveVariantId(path, id);
  const file = isMapFile(path) || isAssetPackageFile(path) ? path : `${path}.dm.json`;
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(await readText(file)) as Record<string, unknown>;
  } catch (e) {
    // A single file there without a sidecar gets one; anything else keeps its path only.
    if (isMapFile(path)) throw e;
    const files = await listFiles(path.slice(0, path.lastIndexOf('/')));
    if (!files.includes(path) || files.includes(file)) throw e;
    doc = { kind: 'asset', schemaVersion: ASSET_VERSION, ...assetDefaults(path), ...(path.startsWith('library/textures/') ? { assetKind: 'texture' } : {}) };
  }
  // Only a file of this app's version (E-103: others are not read, so never written).
  if (doc.schemaVersion !== (isMapFile(path) ? MAP_VERSION : ASSET_VERSION)) throw new Error(`Not of this version: ${file}`);
  await writeText(file, JSON.stringify({ ...doc, id }, null, 2));
  noteId(path, id);
  // The Vault's copy of the sidecar keeps it too: a later write must not drop it.
  const item = state.vault.items.find((i) => i.relPath === path);
  if (item) {
    item.asset = { ...item.asset, id };
    if (item.raw) item.raw = { ...item.raw, id };
  }
}

/** A package's variant `path` gets id `id` in its package's `asset.json` (DC-172). */
async function giveVariantId(path: string, id: string): Promise<void> {
  const file = `${path.slice(0, path.lastIndexOf('/'))}/${ASSET_MAIN}`;
  const doc = JSON.parse(await readText(file)) as { schemaVersion?: unknown; variants?: unknown };
  if (doc.schemaVersion !== ASSET_VERSION || !Array.isArray(doc.variants)) throw new Error(`Not of this version: ${file}`);
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (!doc.variants.some((v: { file?: unknown }) => v?.file === name)) throw new Error(`Not a variant: ${path}`);
  await writeText(file, JSON.stringify({ ...doc, variants: doc.variants.map((v: { file?: unknown }) => (v?.file === name ? { ...v, id } : v)) }, null, 2));
  noteId(path, id);
  const item = state.vault.items.find((i) => i.relPath === path);
  if (item) item.asset = { ...item.asset, id };
}

/** Notes that thing `path` has id `id` now. */
function noteId(path: string, id: string): void {
  const byId = new Map(index.byId);
  const old = index.byPath.get(path);
  if (old && byId.get(old) === path) byId.delete(old);
  byId.set(id, path);
  index = fromPairs([...byId]);
}

/** A new id for thing `path` (a package or a variant written by the Vault, DC-172): noted at once, so no other thing gets it. */
export function newLibraryId(path: string): string {
  const id = freshId();
  noteId(path, id);
  keep();
  return id;
}

/**
 * Ids for the things `paths` refer to that have none yet (E-107: given at the first reference). A
 * map's own id is given when it is written (`campaign.ts`); `except` is the document being written.
 */
export async function ensureIds(paths: readonly string[], except?: string): Promise<void> {
  await ensureIndex();
  let changed = false;
  for (const path of new Set(paths.map(holderOf))) {
    if (path === except || index.byPath.has(path)) continue;
    try {
      await giveId(path, freshId());
      changed = true;
    } catch {
      /* not there or unreadable: referred to by its path */
    }
  }
  if (changed) keep();
}

/**
 * Whether `path` is in the library as last listed: a map file, a picture in a map's folder, an
 * asset, sound or handout. Not listed yet: taken as there.
 */
export function isPresent(path: string): boolean {
  return present === null || present.has(path);
}

/** The id of thing `path` (a map's `map.json`, a file) if it has one. */
export function idOf(path: string): string | undefined {
  return currentIndex().byPath.get(path);
}

/**
 * A map file's own id when it is written: the index's for it, else the one its document holds (unless
 * another thing has it), else a new one – noted.
 */
export function mapIdFor(mapFile: string, held?: string): string {
  const known = currentIndex().byPath.get(mapFile);
  if (known) return known;
  const id = held && !index.byId.has(held) ? held : freshId();
  index = fromPairs([...index.byId, [id, mapFile]]);
  keep();
  return id;
}

/**
 * A file's text with its references as paths now (not JSON: as it is) – the starter set's textures
 * where they lie since its new layout too (DC-173).
 */
export function pathsText(text: string): string {
  try {
    return JSON.stringify(withMovedPackRefs(refsToPaths(JSON.parse(text), (r) => resolveRef(r, currentIndex())), STARTER_PACK, STARTER_MOVED));
  } catch {
    return text;
  }
}

/** A document with its library paths as references where their things have ids. */
export function withRefs(json: unknown): unknown {
  return pathsToRefs(json, (p) => refOf(p, currentIndex()));
}

export { libraryPathsIn };
