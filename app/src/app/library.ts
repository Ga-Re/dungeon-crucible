/**
 * The maps of the library (E-104): each a folder `library/maps/<…>/<map>/` with its map file and its
 * own files. Lists them for the Map Forge, finds which campaigns use one, makes, duplicates and
 * opens them, moves one to the trash.
 */
import { readDocument } from '../core/documents';
import { CampaignManifestSchema, MapSidecarSchema, SceneOverrideSchema, type MapSidecar } from '../core/sidecar';
import { readMapFile, readSceneFile } from '../core/storeys';
import { asideIds } from '../core/persistence';
import type { MapType } from '../core/scene';
import type { MapFilter } from '../core/mapCatalog';
import { importDroppedMap, importMap, isDesktop, listCampaignFolders, listFiles, listMaps, moveGroundFile, newMapFolder, readText, trashMap } from '../platform/bridge';
import { campaignPath, forgetDoc, openMapTab, readDoc, saveCampaign, writeDoc, writeImportedMap } from './campaign';
import { builtMap, duplicateMap } from '../core/mapCopy';
import { mediaRef, ownResource, resourceFrom } from '../core/mapMedia';
import { biomeSlots, type TerrainBiome } from '../core/terrain';
import { copyMapData } from './terrainFiles';
import { pictureIdle } from './mapPicture';
import { MAP_TYPE_FOLDERS, mapDirOf, mapFileIn, renderFileOf } from '../platform/map-data';
import type { MapFolder } from '../platform/desktop-api';
import { newId } from '../core/documents';
import { noteMaps, pictureFile } from './mapIndex';
import { emit, latestMap, log, state } from './store';

const MAP_MEDIA = /\.(png|jpe?g|webp|mp4|webm)$/i;

export interface LibraryMap {
  /** The map's file, `library/maps/<…>/<map>/map.json`. */
  mapFile: string;
  /** Its id (E-104); none until its file was written by this app. */
  id: string | null;
  /** Where its picture or video lies, relative to the root folder; '' for a map built without one (or one whose picture is gone). */
  resource: string;
  name: string;
  tags: string[];
  /** Landscape/theme, free text. */
  region: string;
  mapType: MapType;
  /** Free text within its type (E-100); '' none. */
  subtype: string;
  /** A built-in biome key or the DM's own text (E-100); '' none. */
  mapBiome: string;
  isVideo: boolean;
  /** It takes its picture from another map (several maps on one picture, E-104). */
  copy: boolean;
  /** The picture's file size and time (thumbnails); the map file's when it has no picture. */
  size: number;
  mtimeMs: number;
  widthPx: number | null;
  heightPx: number | null;
  cellPx: number | null;
  feetPerCell: number | null;
  /** The picture of what is built on its first storey (DC-152), if there is one: for the thumbnail. */
  picture: { rel: string; size: number; mtimeMs: number } | null;
  /** Used by a scene of the open campaign. */
  used: boolean;
}

/** The scenes of the open campaign by the map file they use (E-32): shown in the catalog's details. */
export type MapScenes = Record<string, { path: string; name: string }[]>;

export interface MapUsage {
  campaign: string;
  scene: string;
}

/** What each map names as its picture, as in its file (to find the maps that take theirs from another). */
let pictures = new Map<string, string>();
/** Ids of maps that a map file this app cannot read (broken, older, newer) takes a picture from: those pictures are not moved or trashed. */
let unreadableUses = new Set<string>();

/** The ids of other maps a map file names for its pictures, read from its text without the app's schema. */
function mapsNamedIn(text: string): string[] {
  try {
    const storeys: unknown = (JSON.parse(text) as { storeys?: unknown }).storeys;
    if (!Array.isArray(storeys)) return [];
    return storeys.flatMap((s: unknown) => {
      const id = (s as { ground?: { media?: { map?: unknown } } } | null)?.ground?.media?.map;
      return typeof id === 'string' ? [id] : [];
    });
  } catch {
    return [];
  }
}

/** The maps of the library with their catalog data. A map file that cannot be read is said in the log and left out. */
export async function refreshLibraryMaps(): Promise<void> {
  if (!isDesktop() || !state.root?.root) return;
  const scenes = await campaignMapScenes();
  const folders = await listMaps();
  noteMaps(folders);
  const byFile = new Map(folders.map((f) => [f.mapFile, f]));
  const maps: LibraryMap[] = [];
  pictures = new Map();
  unreadableUses = new Set();
  for (const f of folders) {
    const r = readMapFile(f.text);
    if (!r.ok) {
      for (const id of mapsNamedIn(f.text)) unreadableUses.add(id);
      log(r.reason === 'older' ? 'log.olderFile' : r.reason === 'newer' ? 'log.newerFile' : 'log.mapUnreadable', { file: f.mapFile });
      continue;
    }
    pictures.set(f.mapFile, r.value.resource);
    maps.push(await catalogEntry(f, r.value, byFile, scenes));
  }
  state.libraryMaps = maps.sort((a, b) => a.name.localeCompare(b.name));
  state.mapScenes = scenes;
  if (state.mapSelected && !maps.some((m) => m.mapFile === state.mapSelected)) state.mapSelected = null;
  emit();
}

async function catalogEntry(f: MapFolder, side: MapSidecar, byFile: ReadonlyMap<string, MapFolder>, scenes: MapScenes): Promise<LibraryMap> {
  // The first storey's picture (the one the TV shows until storeys can be chosen, DC-160).
  const render = renderFileOf(side.aside?.storey ?? 'eg');
  const stat = f.files[render];
  const dir = mapDirOf(f.mapFile)!;
  let resource = '';
  let own = { size: f.text.length, mtimeMs: f.mtimeMs };
  let copy = false;
  try {
    const ref = mediaRef(side.resource);
    copy = ref.kind === 'other';
    const file = await pictureFile(side.resource, f.mapFile, { listed: true });
    // Its picture's file as listed: of its own folder, or of the folder of the map it takes it from.
    const owner = file ? byFile.get(mapFileIn(file.slice(0, file.lastIndexOf('/')))) : undefined;
    const st = file && owner ? owner.files[file.slice(file.lastIndexOf('/') + 1)] : undefined;
    if (file && st) {
      resource = file;
      own = st;
    }
  } catch {
    /* a picture named in no known way: shown as a map without one */
  }
  return {
    picture: stat ? { rel: `${dir}/${render}`, size: stat.size, mtimeMs: stat.mtimeMs } : null,
    mapFile: f.mapFile,
    id: side.id ?? null,
    resource,
    copy,
    name: side.name,
    tags: side.tags,
    region: side.biome,
    mapType: side.mapType,
    subtype: side.subtype ?? '',
    mapBiome: side.mapBiome ?? '',
    isVideo: side.isVideo,
    size: own.size,
    mtimeMs: own.mtimeMs,
    widthPx: side.widthPx,
    heightPx: side.heightPx,
    cellPx: side.grid.cellWidth,
    feetPerCell: side.grid.feetPerCell,
    used: (scenes[f.mapFile] ?? []).length > 0,
  };
}

/** The scenes of the open campaign, by the map file each uses. */
async function campaignMapScenes(): Promise<MapScenes> {
  const out: MapScenes = {};
  if (!state.campaign) return out;
  for (const path of state.scenes) {
    const ov = await readDoc(campaignPath(path), 'scene', SceneOverrideSchema, { quiet: true });
    if (ov) (out[ov.mapSidecar] ??= []).push({ path, name: ov.name });
  }
  return out;
}

/* ---------- The catalog in the Map Forge (E-32, DC-117) ---------- */

/** Shows the map catalog in the Map Forge (the "Maps" tab). */
export function showMapCatalog(): void {
  state.forgeCatalog = true;
  emit();
  void refreshLibraryMaps();
}

export function selectCatalogMap(resource: string | null): void {
  state.mapSelected = resource;
  emit();
}

export function setMapFilter(patch: Partial<MapFilter>): void {
  state.mapFilter = { ...state.mapFilter, ...patch };
  emit();
}

/** Whether a map is open in a tab (its own or a scene's): its catalog data are then changed in the editor. */
export function mapIsOpen(mapFile: string): boolean {
  return state.mapFile === mapFile || state.tabs.some((t) => t.id === `map:${mapFile}`) || (state.mapScenes[mapFile] ?? []).some((s) => state.tabs.some((t) => t.id === s.path));
}

/** Changes a map's name, type or tags in its map file (file rules: unknown fields stay; never one from a newer app). */
export async function updateLibraryMap(mapFile: string, patch: Partial<Pick<MapSidecar, 'name' | 'mapType' | 'tags' | 'subtype' | 'mapBiome'>>): Promise<boolean> {
  if (mapIsOpen(mapFile)) return false;
  const path = mapFile;
  const doc = await readDoc(path, 'map', MapSidecarSchema);
  if (!doc) return false;
  // An emptied subtype or biome leaves the file.
  const next: MapSidecar = { ...doc, ...patch };
  if (!next.subtype) delete next.subtype;
  if (!next.mapBiome) delete next.mapBiome;
  await writeDoc(path, MapSidecarSchema, next);
  await refreshLibraryMaps();
  return true;
}

/** Every scene, in any campaign of the root folder, that uses map file `mapFile`. */
export async function mapUsage(mapFile: string): Promise<MapUsage[]> {
  const sidecar = mapFile;
  const out: MapUsage[] = [];
  for (const c of await listCampaignFolders()) {
    let campaign = c.slug;
    try {
      const m = readDocument('campaign', CampaignManifestSchema, await readText(`campaigns/${c.slug}/campaign.dm.json`));
      if (m.ok) campaign = m.value.name;
    } catch {
      /* name unknown: slug */
    }
    for (const f of (await listFiles(`campaigns/${c.slug}/scenes`)).filter((x) => x.endsWith('.scene.json'))) {
      try {
        const r = readSceneFile(await readText(f));
        if (r.ok && r.value.mapSidecar === sidecar) out.push({ campaign, scene: r.value.name });
      } catch {
        /* unreadable scene: not counted */
      }
    }
  }
  return out;
}

/** The maps that take their picture from the map in `mapFile` (E-104), as last listed. */
function sharers(m: LibraryMap): LibraryMap[] {
  if (!m.id) return [];
  return state.libraryMaps.filter((x) => {
    try {
      const ref = mediaRef(pictures.get(x.mapFile) ?? '');
      return ref.kind === 'other' && ref.map === m.id;
    } catch {
      return false;
    }
  });
}

/**
 * Why a map cannot go to the trash: a scene uses it (the scene would lose its map), or a map that
 * takes its picture from it is open (the picture moves to that map first, which must not be
 * written over by its tab) or cannot be read by this app (it could not be told where its picture went).
 */
export function trashBlocked(m: LibraryMap, usage: readonly MapUsage[]): 'copyUsed' | 'pictureShared' | null {
  if (usage.length > 0) return 'copyUsed';
  if (m.id && unreadableUses.has(m.id)) return 'pictureShared';
  return sharers(m).some((x) => mapIsOpen(x.mapFile)) ? 'pictureShared' : null;
}

/**
 * Moves a library map – its folder with everything in it – to the trash. Its own picture stays in
 * the library while other maps use it (E-104): it moves into the folder of the first of them, and
 * the others take it from there.
 */
export async function trashLibraryMap(mapFile: string): Promise<void> {
  const m = state.libraryMaps.find((x) => x.mapFile === mapFile);
  if (!m) return;
  await saveCampaign();
  if (trashBlocked(m, await mapUsage(mapFile))) return;
  const [heir, ...others] = sharers(m);
  if (heir && m.id) {
    const from = mediaRef(pictures.get(mapFile) ?? '');
    const heirDoc = await readDoc(heir.mapFile, 'map', MapSidecarSchema);
    // Only the picture that is this map's own goes along; what it takes from elsewhere stays where it is.
    const heirId = heirDoc?.id;
    if (from.kind === 'own' && heirDoc && heirId) {
      const fromHeir = resourceFrom(ownResource(from.file), heirId);
      await moveGroundFile(mapFile, from.file, heir.mapFile);
      try {
        await writeDoc(heir.mapFile, MapSidecarSchema, { ...heirDoc, resource: ownResource(from.file) });
      } catch (e) {
        // The heir does not know of the picture: it goes back, and the map stays.
        await moveGroundFile(heir.mapFile, from.file, mapFile);
        throw e;
      }
      for (const o of others) {
        const doc = await readDoc(o.mapFile, 'map', MapSidecarSchema);
        if (doc) await writeDoc(o.mapFile, MapSidecarSchema, { ...doc, resource: fromHeir });
      }
      // The map itself too: restored from the trash, it finds its picture with the heir.
      const own = await readDoc(mapFile, 'map', MapSidecarSchema);
      if (own) await writeDoc(mapFile, MapSidecarSchema, { ...own, resource: fromHeir });
    }
  }
  await trashMap(mapFile);
  forgetDoc(mapFile);
  await refreshLibraryMaps();
}

/**
 * "Neue Karte → Kartendatei laden" (E-100): a picture or video becomes a new map of the library,
 * picked in the catalog; no campaign needed. Its map file, or null when nothing was loaded.
 */
export async function importLibraryMap(): Promise<string | null> {
  if (!isDesktop()) return null;
  const f = await importMap(MAP_TYPE_FOLDERS.dungeon);
  if (!f) return null;
  const mapFile = await writeImportedMap(f);
  await refreshLibraryMaps();
  if (mapFile) {
    state.mapSelected = mapFile;
    log('log.mapImported', { file: f.dir });
  }
  emit();
  return mapFile;
}

/**
 * Map files dropped on the catalog from the Finder or Explorer (E-100): each picture or video
 * becomes a new map (its bytes go in, never its path), the last one picked; other files are left
 * out and said so. Its map file, or null when none went in.
 */
export async function importDroppedMaps(files: readonly File[]): Promise<string | null> {
  if (!isDesktop()) return null;
  let last: string | null = null;
  for (const f of files) {
    if (!MAP_MEDIA.test(f.name)) {
      log('log.notAMapFile', { file: f.name });
      continue;
    }
    try {
      const r = await importDroppedMap(MAP_TYPE_FOLDERS.dungeon, f.name, new Uint8Array(await f.arrayBuffer()));
      const mapFile = await writeImportedMap(r);
      if (mapFile) {
        last = mapFile;
        log('log.mapImported', { file: r.dir });
      }
    } catch {
      log('log.mapImportFailed', { file: f.name });
    }
  }
  await refreshLibraryMaps();
  if (last) state.mapSelected = last;
  emit();
  return last;
}

/** Opens a library map in a tab of the Map Forge. */
export const openLibraryMap = openMapTab;

/**
 * "Neue Karte" (E-102, DC-163): a map without a picture, `cols` × `rows` cells, its ground filled
 * with the biome's first texture, in the folder of its type. The new map is picked in the catalog.
 */
export async function createBuiltMap(name: string, cols: number, rows: number, biome: TerrainBiome): Promise<string | null> {
  if (!isDesktop() || !state.root?.root) return null;
  const title = name.trim();
  if (!title) return null;
  await saveCampaign();
  const doc = builtMap(title, cols, rows, biomeSlots(biome));
  const file = mapFileIn(await newMapFolder(MAP_TYPE_FOLDERS[doc.mapType], title));
  await writeDoc(file, MapSidecarSchema, doc);
  log('log.mapBuilt', { name: title });
  await refreshLibraryMaps();
  state.mapSelected = file;
  emit();
  return file;
}

/**
 * Duplicates a map (E-32, DC-118) as a map of its own on the same picture – it takes the picture
 * from the map it was copied from (E-104): "only the map" (picture, grid, type, tags, landscape) or
 * "with everything" (also its content, under new ids). Changes not yet saved are saved first. The
 * copy is picked in the catalog.
 */
export async function duplicateLibraryMap(mapFile: string, name: string, withContent: boolean): Promise<string | null> {
  await saveCampaign();
  // The storey picture as it is now (DC-152), before its files are copied.
  await pictureIdle();
  let doc: MapSidecar | null = latestMap(mapFile) ?? (await readDoc(mapFile, 'map', MapSidecarSchema));
  if (!doc) return null;
  // A map never saved by this app has no id yet: it gets one, so the copy can name it.
  if (!doc.id) {
    await writeDoc(mapFile, MapSidecarSchema, doc);
    doc = (await readDoc(mapFile, 'map', MapSidecarSchema)) ?? doc;
  }
  if (!doc.id) return null;
  const ids = new Set([...[...doc.walls, ...doc.zones, ...doc.lights, ...doc.sounds, ...doc.assets, ...doc.pois].map((x) => x.id), ...asideIds({ mapAside: doc.aside })]);
  const fresh = (prefix: string) => {
    const id = newId(prefix, (x) => ids.has(x));
    ids.add(id);
    return id;
  };
  const title = name.trim() || doc.name;
  const file = mapFileIn(await newMapFolder(MAP_TYPE_FOLDERS[doc.mapType], title));
  const copy = duplicateMap(doc, title, withContent, fresh);
  await writeDoc(file, MapSidecarSchema, { ...copy, resource: resourceFrom(doc.resource, doc.id) });
  // With everything: the painted ground too (storeys keep their ids, so their files their names).
  // The copy is made either way; what could not come along is said.
  if (withContent) {
    try {
      await copyMapData(mapFile, file);
    } catch (e) {
      log('log.mapDataCopyFailed', { name: title, error: String(e) });
    }
  }
  log('log.mapDuplicated', { name: title });
  await refreshLibraryMaps();
  state.mapSelected = file;
  emit();
  return file;
}
