/**
 * The global library's maps (E-106): each a folder `library/maps/<category …>/<map>/` with its
 * `map.json`. Lists them for the Map Forge, finds which campaigns use one, makes new ones (built,
 * from a picture, as a copy), opens one in a scene, moves one to the trash.
 */
import { readDocument } from '../core/documents';
import { CampaignManifestSchema, MapSidecarSchema, SceneOverrideSchema, type MapSidecar } from '../core/sidecar';
import { groundsOf, readMapFile, readSceneFile } from '../core/storeys';
import { asideIds } from '../core/persistence';
import type { MapType } from '../core/scene';
import type { MapFilter } from '../core/mapCatalog';
import { createMapFolder, importDroppedMapGround, importMapGround, isDesktop, moveInLibrary, listCampaignFolders, listFiles, listLibrary, readText, trashFile } from '../platform/bridge';
import { campaignPath, freshMapSidecar, openMapTab, readDoc, saveCampaign, writeDoc } from './campaign';
import { builtMap, duplicateMap } from '../core/mapCopy';
import { biomeSlots, type TerrainBiome } from '../core/terrain';
import { copyMapData } from './terrainFiles';
import { pictureIdle } from './mapPicture';
import { GROUND_EXTENSIONS, MAP_MAIN, mapCategoryOf, mapDataDirOf, mediaFromFile, renderFileOf } from '../platform/map-data';
import { newId } from '../core/documents';
import { emit, latestMap, log, state } from './store';
import { ensureIndex, noteListing, pathsText } from './libraryIndex';

const GROUND = new RegExp(`\\.(${GROUND_EXTENSIONS.join('|')})$`, 'i');

export interface LibraryMap {
  /** The map's `map.json` (E-106), relative to the root folder. */
  mapFile: string;
  /** Its folders below `library/maps/`; '' at the top. */
  category: string;
  /** Its picture, relative to the root folder; '' for a map built without one. */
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
  /** On the picture of another map (E-32): its picture lies in that map's folder. */
  copy: boolean;
  /** Every storey's picture, relative to the root folder (a storey may lie on another map's picture). */
  grounds: string[];
  /** The size and time of its picture, or of its file without one (thumbnails). */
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

/** Maps of the library with their catalog data, from the listing (its `map.json` texts come along). */
export async function refreshLibraryMaps(): Promise<void> {
  if (!isDesktop() || !state.root?.root) return;
  const listed = await listLibrary();
  // The index of ids follows every listing (E-107) – before the scenes are read, so they find moved maps.
  await noteListing(listed);
  const scenes = await campaignMapScenes();
  const maps: LibraryMap[] = [];
  const entries = listed.filter((e) => e.name.startsWith('maps/') && e.name.endsWith(`/${MAP_MAIN}`));
  // The pictures of every map folder: a copy's picture lies in another one.
  const files = new Map<string, { size: number; mtimeMs: number }>();
  for (const e of entries) for (const [name, st] of Object.entries(e.pictures ?? {})) files.set(`library/${e.name.slice(0, -MAP_MAIN.length)}${name}`, st);
  unreadableMaps = 0;
  // Folders the app cannot take as maps (capitals, spaces): said once each, never read.
  const bad = entries.filter((e) => e.badName).map((e) => e.name.slice(0, -MAP_MAIN.length - 1));
  for (const name of bad.filter((n) => !saidBad.has(n))) log('log.mapFolderName', { folder: name });
  saidBad = new Set(bad);
  for (const e of entries.filter((x) => !x.badName)) {
    const mapFile = `library/${e.name}`;
    const r = e.sidecar === null ? null : readMapFile(pathsText(e.sidecar), (stored) => mediaFromFile(stored, mapFile));
    if (!r?.ok) {
      // Unreadable, or from another app version: left out, said once; never replaced.
      if (r?.reason !== 'older') log('log.mapUnreadable', { file: e.name });
      unreadableMaps++;
      continue;
    }
    // The sample crypt's map lives in the library too, but is no map of the catalog.
    if (r.value.resource.startsWith('builtin:')) continue;
    maps.push(catalogEntry(mapFile, r.value, files, { size: e.size, mtimeMs: e.mtimeMs }, scenes));
  }
  state.libraryMaps = maps.sort((a, b) => a.name.localeCompare(b.name));
  state.mapScenes = scenes;
  if (state.mapSelected && !maps.some((m) => m.mapFile === state.mapSelected)) state.mapSelected = null;
  emit();
}

/** Maps that could not be read: their pictures are unknown, so none goes to the trash meanwhile. */
let unreadableMaps = 0;
/** Map folders whose names were said already. */
let saidBad = new Set<string>();

function catalogEntry(mapFile: string, side: MapSidecar, files: ReadonlyMap<string, { size: number; mtimeMs: number }>, own: { size: number; mtimeMs: number }, scenes: MapScenes): LibraryMap {
  const dir = mapDataDirOf(mapFile)!;
  // The first storey's picture (the one the TV shows until storeys can be chosen, DC-160).
  const render = `${dir}/${renderFileOf(side.aside?.storey ?? 'eg')}`;
  const stat = files.get(render);
  const pic = side.resource ? files.get(side.resource) : undefined;
  return {
    picture: stat ? { rel: render, ...stat } : null,
    mapFile,
    category: mapCategoryOf(mapFile),
    resource: side.resource,
    copy: !!side.resource && !side.resource.startsWith(`${dir}/`),
    grounds: groundsOf(side),
    name: side.name,
    tags: side.tags,
    region: side.biome,
    mapType: side.mapType,
    subtype: side.subtype ?? '',
    mapBiome: side.mapBiome ?? '',
    isVideo: /\.(mp4|webm)$/i.test(side.resource),
    size: pic?.size ?? own.size,
    mtimeMs: pic?.mtimeMs ?? own.mtimeMs,
    widthPx: side.widthPx,
    heightPx: side.heightPx,
    cellPx: side.grid.cellWidth,
    feetPerCell: side.grid.feetPerCell,
    used: (scenes[mapFile] ?? []).length > 0,
  };
}

/** The categories the catalog offers (E-106): the app's suggestions and every folder holding maps, sorted. */
export function mapCategories(suggested: readonly string[]): string[] {
  const all = new Set<string>(suggested);
  for (const m of state.libraryMaps) {
    const parts = m.category.split('/').filter(Boolean);
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join('/'));
  }
  return [...all].sort((a, b) => a.localeCompare(b));
}

/** Whether `category` (folder names) is a map's folder or lies inside one: no map goes in there. Said in the log. */
function inAMap(category: string): boolean {
  const map = state.libraryMaps.find((m) => {
    const dir = mapDataDirOf(m.mapFile)!.slice('library/maps/'.length);
    return category === dir || category.startsWith(`${dir}/`);
  });
  if (map) log('log.categoryIsMap', { category, name: map.name });
  return !!map;
}

/** A category as typed, as folder names (E-106): each part in lower case, plain letters, digits and dashes; '' none. */
export function categoryFolder(typed: string): string {
  return typed
    .split('/')
    .map((p) => p.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60))
    .filter(Boolean)
    .slice(0, 6)
    .join('/');
}

/** The scenes of the open campaign, by the map file each uses. */
async function campaignMapScenes(): Promise<MapScenes> {
  const out: MapScenes = {};
  if (!state.campaign) return out;
  for (const path of state.scenes) {
    const ov = await readDoc(campaignPath(path), 'scene', SceneOverrideSchema, { quiet: true });
    if (ov) (out[ov.map] ??= []).push({ path, name: ov.name });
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
  const doc = await readDoc(mapFile, 'map', MapSidecarSchema);
  if (!doc) return false;
  // An emptied subtype or biome leaves the file.
  const next: MapSidecar = { ...doc, ...patch };
  if (!next.subtype) delete next.subtype;
  if (!next.mapBiome) delete next.mapBiome;
  await writeDoc(mapFile, MapSidecarSchema, next);
  await refreshLibraryMaps();
  return true;
}

/** Every scene, in any campaign of the root folder, that uses map file `mapFile`. */
export async function mapUsage(mapFile: string): Promise<MapUsage[]> {
  await ensureIndex();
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
        const r = readSceneFile(pathsText(await readText(f)));
        if (r.ok && r.value.map === mapFile) out.push({ campaign, scene: r.value.name });
      } catch {
        /* unreadable scene: not counted */
      }
    }
  }
  return out;
}

/**
 * Why a map cannot go to the trash: scenes use it, or other maps lie on its picture (E-32) – or
 * a map could not be read, so that is unknown.
 */
export function trashBlocked(m: LibraryMap, usage: readonly MapUsage[]): 'copyUsed' | 'pictureShared' | null {
  if (usage.length > 0) return 'copyUsed';
  const dir = mapDataDirOf(m.mapFile)!;
  return unreadableMaps > 0 || state.libraryMaps.some((x) => x !== m && x.grounds.some((g) => g.startsWith(`${dir}/`))) ? 'pictureShared' : null;
}

/** Moves a library map to the trash: its whole folder (E-106) – only while nothing uses it. */
export async function trashLibraryMap(mapFile: string): Promise<void> {
  const m = state.libraryMaps.find((x) => x.mapFile === mapFile);
  if (!m) return;
  if (trashBlocked(m, await mapUsage(mapFile))) return;
  await trashFile(mapDataDirOf(mapFile)!, false);
  await refreshLibraryMaps();
}

/** Writes the map file of a new map folder holding picture `resource`, named `name` (none: after its folder): its size, the default grid, nothing on it. */
async function writePictureMap(resource: string, name?: string): Promise<string> {
  const mapFile = `${resource.slice(0, resource.lastIndexOf('/'))}/${MAP_MAIN}`;
  await writeDoc(mapFile, MapSidecarSchema, await freshMapSidecar(resource, name));
  return mapFile;
}

/**
 * "Neue Karte → Kartendatei laden" (E-100, E-106): a picture or video picked in the system dialog
 * becomes a new map in `category` – a folder of its own, named after the file. Its map file, or
 * null when nothing was loaded.
 */
export async function importLibraryMap(category: string): Promise<string | null> {
  if (!isDesktop() || inAMap(category)) return null;
  let f: Awaited<ReturnType<typeof importMapGround>>;
  try {
    f = await importMapGround(category, 'eg');
  } catch {
    log('log.mapImportFailed', { file: category || 'maps' });
    emit();
    return null;
  }
  if (!f) return null;
  let mapFile: string;
  try {
    mapFile = await writePictureMap(f.relPath, f.name);
  } catch {
    // No folder without its map file stays behind.
    await trashFile(f.relPath.slice(0, f.relPath.lastIndexOf('/')), false).catch(() => undefined);
    log('log.mapUnreadable', { file: f.relPath.replace(/^library\//, '') });
    await refreshLibraryMaps();
    return null;
  }
  log('log.mapImported', { file: f.relPath });
  await refreshLibraryMaps();
  state.mapSelected = mapFile;
  emit();
  return mapFile;
}

/**
 * Map pictures and videos dropped on the catalog from the Finder or Explorer (E-100, E-106): each
 * a new map in `category`, sent as its bytes (never as a path); other files are left out and said
 * so. The last map file, or null when none went in.
 */
export async function importDroppedMaps(files: readonly File[], category: string): Promise<string | null> {
  if (!isDesktop() || inAMap(category)) return null;
  let last: string | null = null;
  for (const f of files) {
    if (!GROUND.test(f.name)) {
      log('log.notAMapFile', { file: f.name });
      continue;
    }
    let folder: string | null = null;
    try {
      const name = f.name.replace(/\.[^.]+$/, '');
      folder = await createMapFolder(category, name);
      const r = await importDroppedMapGround(folder, 'eg', f.name, new Uint8Array(await f.arrayBuffer()));
      last = await writePictureMap(r.relPath, name);
      log('log.mapImported', { file: r.relPath });
    } catch {
      // No folder without its map file stays behind.
      if (folder) await trashFile(folder, false).catch(() => undefined);
      log('log.mapImportFailed', { file: f.name });
    }
  }
  await refreshLibraryMaps();
  if (last) state.mapSelected = last;
  emit();
  return last;
}

/**
 * Moves a map into category `category` (E-107, DC-170 c): its folder with everything in it, under a
 * free name. Scenes and maps on its picture find it by its id. Not while it – or a map on its picture
 * – is open in a tab (their open documents hold its path): said in the log. Its new map file, or null.
 */
export async function moveLibraryMap(mapFile: string, category: string): Promise<string | null> {
  if (!isDesktop() || inAMap(category)) return null;
  const dir = mapDataDirOf(mapFile)!;
  const using = state.libraryMaps.filter((m) => m.mapFile === mapFile || m.grounds.some((g) => g.startsWith(`${dir}/`)));
  const open = using.find((m) => mapIsOpen(m.mapFile));
  if (open) {
    log('log.moveOpenMap', { name: open.name });
    emit();
    return null;
  }
  if (mapCategoryOf(mapFile) === category) return mapFile;
  await saveCampaign();
  let moved: string;
  try {
    moved = await moveInLibrary(dir, category ? `library/maps/${category}` : 'library/maps');
  } catch (e) {
    log('log.moveFailed', { file: mapFile.replace(/^library\//, ''), error: String(e) });
    emit();
    return null;
  }
  const file = `${moved}/${MAP_MAIN}`;
  await refreshLibraryMaps();
  state.mapSelected = file;
  log('log.mapMoved', { name: state.libraryMaps.find((m) => m.mapFile === file)?.name ?? file, category: category || 'maps' });
  emit();
  return file;
}

/** Opens a library map in the open campaign (its scene, or a new one). */
export const openLibraryMap = openMapTab;

/**
 * "Neue Karte" (E-102, DC-163): a map without a picture in `category`, `cols` × `rows` cells, its
 * ground filled with the biome's first texture. The new map is picked in the catalog.
 */
export async function createBuiltMap(name: string, cols: number, rows: number, biome: TerrainBiome, category = ''): Promise<string | null> {
  if (!isDesktop() || !state.root?.root) return null;
  const title = name.trim();
  if (!title || inAMap(category)) return null;
  await saveCampaign();
  const file = `${await createMapFolder(category, title)}/${MAP_MAIN}`;
  await writeDoc(file, MapSidecarSchema, builtMap(title, cols, rows, biomeSlots(biome)));
  log('log.mapBuilt', { name: title });
  await refreshLibraryMaps();
  state.mapSelected = file;
  emit();
  return file;
}

/**
 * Duplicates a map (E-32, DC-118) as a map folder of its own in `category`, on the same picture
 * (which stays in the first map's folder): "only the map" (picture, grid, type, tags, landscape) or
 * "with everything" (also its content, under new ids). Changes not yet saved are saved first. The
 * copy is picked in the catalog.
 */
export async function duplicateLibraryMap(mapFile: string, name: string, withContent: boolean, category = mapCategoryOf(mapFile)): Promise<string | null> {
  if (inAMap(category)) return null;
  await saveCampaign();
  // The storey picture as it is now (DC-152), before its files are copied.
  await pictureIdle();
  const doc = latestMap(mapFile) ?? (await readDoc(mapFile, 'map', MapSidecarSchema));
  if (!doc) return null;
  const ids = new Set([...[...doc.walls, ...doc.zones, ...doc.lights, ...doc.sounds, ...doc.assets, ...doc.pois].map((x) => x.id), ...asideIds({ mapAside: (doc as MapSidecar).aside })]);
  const fresh = (prefix: string) => {
    const id = newId(prefix, (x) => ids.has(x));
    ids.add(id);
    return id;
  };
  const title = name.trim() || doc.name;
  const file = `${await createMapFolder(category, title)}/${MAP_MAIN}`;
  await writeDoc(file, MapSidecarSchema, duplicateMap(doc, title, withContent, fresh));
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
