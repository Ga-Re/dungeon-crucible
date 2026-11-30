/**
 * The global library in the root folder (`library/`, flat): maps with their sidecars. Lists them
 * for the Map Forge, finds which campaigns use one, opens one in a scene, moves one to the trash.
 */
import { readDocument } from '../core/documents';
import { mapSidecarPath } from '../core/persistence';
import { CampaignManifestSchema, MapSidecarSchema, SceneOverrideSchema, type MapSidecar } from '../core/sidecar';
import { readMapFile, readSceneFile } from '../core/storeys';
import { asideIds } from '../core/persistence';
import type { MapType } from '../core/scene';
import type { MapFilter } from '../core/mapCatalog';
import { importDropped, importToLibrary, isDesktop, listCampaignFolders, listFiles, listLibrary, readText, trashFile } from '../platform/bridge';
import { campaignPath, freshMapSidecar, openMapTab, readDoc, saveCampaign, writeDoc } from './campaign';
import { builtMap, duplicateMap, mapFileFor } from '../core/mapCopy';
import { biomeSlots, type TerrainBiome } from '../core/terrain';
import { copyMapData } from './terrainFiles';
import { pictureIdle } from './mapPicture';
import { mapDataDirOf, renderFileOf } from '../platform/map-data';
import type { LibraryEntry } from '../platform/desktop-api';
import { newId } from '../core/documents';
import { emit, latestMap, log, state } from './store';

const MAP_FILE = /\.(png|jpe?g|webp|mp4|webm)$/i;

export interface LibraryMap {
  /** The map's own file (E-32): the picture's sidecar, or a copy's `library/<name>.map.json`. */
  mapFile: string;
  /** Its picture, `library/<file>`, relative to the root folder. */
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
  /** A copy with its own map file (on a picture other maps may use too). */
  copy: boolean;
  /** The picture's file size and time (thumbnails). */
  size: number;
  mtimeMs: number;
  /** From its sidecar, if it has one yet. */
  widthPx: number | null;
  heightPx: number | null;
  cellPx: number | null;
  feetPerCell: number | null;
  hasSidecar: boolean;
  /** The picture of what is built on its first storey (DC-152), if there is one: for the thumbnail. */
  picture: { rel: string; size: number; mtimeMs: number } | null;
  /** Used by a scene of the open campaign. */
  used: boolean;
}

/** The scenes of the open campaign by the map sidecar they use (E-32): shown in the catalog's details. */
export type MapScenes = Record<string, { path: string; name: string }[]>;

export interface MapUsage {
  campaign: string;
  scene: string;
}

/** Maps of the library with their catalog data (from the sidecar; file name without one). */
export async function refreshLibraryMaps(): Promise<void> {
  if (!isDesktop() || !state.root?.root) return;
  const scenes = await campaignMapScenes();
  const maps: LibraryMap[] = [];
  const entries = await listLibrary();
  libraryNames = new Set(entries.map((e) => `library/${e.name}`));
  unreadableCopies = 0;
  const pictures = new Map(entries.map((e) => [`library/${e.name}`, e]));
  for (const e of entries) {
    // Copies (E-32): their own map files, on a picture of the library.
    if (e.name.endsWith(MAP_COPY_SUFFIX)) {
      const mapFile = `library/${e.name}`;
      const side = await readDoc(mapFile, 'map', MapSidecarSchema, { quiet: true });
      // A map built without a picture (DC-163): its file stands for it.
      const pic = side ? (side.resource ? pictures.get(side.resource) : e) : undefined;
      if (!side || !pic) {
        log('log.mapUnreadable', { file: e.name });
        unreadableCopies++;
        continue;
      }
      maps.push(catalogEntry(mapFile, side.resource, side, pic, true, scenes, null, e.pictures));
      continue;
    }
    if (!MAP_FILE.test(e.name)) continue;
    const resource = `library/${e.name}`;
    const text = e.sidecar;
    // Files the Asset Vault holds (an asset sidecar) are no maps (E-27).
    if (text !== null && isAssetSidecar(text)) continue;
    let side: MapSidecar | null = null;
    // A map file of an earlier development version counts as none (E-103): a new one replaces it.
    let current = text;
    if (text !== null) {
      const r = readMapFile(text);
      if (r.ok) side = r.value;
      else if (r.reason === 'older') current = null;
    }
    maps.push(catalogEntry(mapSidecarPath(resource), resource, side, e, false, scenes, current, e.pictures));
  }
  state.libraryMaps = maps.sort((a, b) => a.name.localeCompare(b.name));
  state.mapScenes = scenes;
  if (state.mapSelected && !maps.some((m) => m.mapFile === state.mapSelected)) state.mapSelected = null;
  emit();
}

const MAP_COPY_SUFFIX = '.map.json';
/** Every file of the library as last listed: a new copy never takes one's name, read or not. */
let libraryNames = new Set<string>();
/** Copies that could not be read: their pictures are unknown, so no picture goes to the trash meanwhile. */
let unreadableCopies = 0;

function catalogEntry(mapFile: string, resource: string, side: MapSidecar | null, pic: { name: string; size: number; mtimeMs: number }, copy: boolean, scenes: MapScenes, sidecarText: string | null = null, pictures: LibraryEntry['pictures'] = {}): LibraryMap {
  // The first storey's picture (the one the TV shows until storeys can be chosen, DC-160).
  const name = renderFileOf(side?.aside?.storey ?? 'eg');
  const stat = side ? pictures[name] : undefined;
  return {
    picture: stat ? { rel: `${mapDataDirOf(mapFile) ?? `${mapFile}.data`}/${name}`, size: stat.size, mtimeMs: stat.mtimeMs } : null,
    mapFile,
    resource,
    copy,
    name: side?.name ?? pic.name.replace(/\.[^.]+$/, ''),
    tags: side?.tags ?? [],
    region: side?.biome ?? '',
    mapType: side?.mapType ?? 'dungeon',
    subtype: side?.subtype ?? '',
    mapBiome: side?.mapBiome ?? '',
    isVideo: /\.(mp4|webm)$/i.test(resource),
    size: pic.size,
    mtimeMs: pic.mtimeMs,
    widthPx: side?.widthPx ?? null,
    heightPx: side?.heightPx ?? null,
    cellPx: side?.grid.cellWidth ?? null,
    feetPerCell: side?.grid.feetPerCell ?? null,
    // A map file there but unreadable counts as there: it is never replaced by a new one.
    hasSidecar: side !== null || sidecarText !== null,
    used: (scenes[mapFile] ?? []).length > 0,
  };
}

/** The scenes of the open campaign, by the map sidecar each uses. */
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
  // A picture loaded before maps got their file on loading: its file now (E-100).
  const entry = state.libraryMaps.find((m) => m.mapFile === mapFile);
  if (entry && !entry.hasSidecar && !entry.copy && !(await createMapFile(entry.resource))) return false;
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

function isAssetSidecar(text: string): boolean {
  try {
    const kind = (JSON.parse(text) as { kind?: unknown }).kind;
    return kind === 'asset';
  } catch {
    return false;
  }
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

/** Why a map cannot go to the trash (E-32): a copy scenes use, or a picture copies still use. */
export function trashBlocked(m: LibraryMap, usage: readonly MapUsage[]): 'copyUsed' | 'pictureShared' | null {
  if (m.copy) return usage.length > 0 ? 'copyUsed' : null;
  return unreadableCopies > 0 || state.libraryMaps.some((x) => x.copy && x.resource === m.resource) ? 'pictureShared' : null;
}

/**
 * Moves a library map to the trash. A copy: its map file (only while no scene uses it). A
 * picture's map: unused, with its sidecar; still used, only the picture – the scenes keep its
 * grid, walls and areas and show the map as missing until it is restored.
 */
export async function trashLibraryMap(mapFile: string): Promise<void> {
  const m = state.libraryMaps.find((x) => x.mapFile === mapFile);
  if (!m) return;
  const usage = await mapUsage(mapFile);
  if (trashBlocked(m, usage)) return;
  if (m.copy) {
    await trashFile(mapFile, false);
    await refreshLibraryMaps();
    return;
  }
  const used = usage.length > 0;
  await trashFile(m.resource, !used);
  if (used && state.mapResource === m.resource) {
    // The open scene keeps working; only its picture is gone.
    state.scene.map.imageUrl = null;
  }
  await refreshLibraryMaps();
}

/** Whether a map file that cannot be read may be replaced: none there, or one of an earlier development version (E-103). */
async function replaceable(rel: string): Promise<boolean> {
  let text: string;
  try {
    text = await readText(rel);
  } catch {
    return true;
  }
  const r = readMapFile(text);
  return !r.ok && r.reason === 'older';
}

/**
 * The map file of library picture or video `resource` (E-100): made at once, so its catalog data
 * can be set before it is ever opened. An existing one stays – a broken one or one of a newer app
 * is never replaced, one of an earlier development version goes to the trash first (in `writeDoc`);
 * false if the picture cannot be read.
 */
async function createMapFile(resource: string): Promise<boolean> {
  const mapFile = mapSidecarPath(resource);
  if (await readDoc(mapFile, 'map', MapSidecarSchema, { quiet: true })) return true;
  if (!(await replaceable(mapFile))) return false;
  try {
    await writeDoc(mapFile, MapSidecarSchema, await freshMapSidecar(resource));
    return true;
  } catch {
    log('log.mapUnreadable', { file: resource.replace(/^library\//, '') });
    return false;
  }
}

/**
 * "Neue Karte → Kartendatei laden" (E-100): a picture or video into the library, picked in the
 * catalog; no campaign needed. Its map file, or null when nothing was loaded.
 */
export async function importLibraryMap(): Promise<string | null> {
  if (!isDesktop()) return null;
  const f = await importToLibrary('map');
  if (!f) return null;
  await createMapFile(f.relPath);
  await refreshLibraryMaps();
  const mapFile = mapSidecarPath(f.relPath);
  state.mapSelected = mapFile;
  log(f.reused ? 'log.mapReused' : 'log.mapImported', { file: f.relPath });
  emit();
  return mapFile;
}

/**
 * Map files dropped on the catalog from the Finder or Explorer (E-100): pictures and videos go into
 * the library as their bytes (never as paths, as on the Vault), the last one picked; other files are
 * left out and said so. Its map file, or null when none went in.
 */
export async function importDroppedMaps(files: readonly File[]): Promise<string | null> {
  if (!isDesktop()) return null;
  let last: string | null = null;
  for (const f of files) {
    if (!MAP_FILE.test(f.name)) {
      log('log.notAMapFile', { file: f.name });
      continue;
    }
    try {
      const r = await importDropped(f.name, new Uint8Array(await f.arrayBuffer()));
      await createMapFile(r.relPath);
      last = mapSidecarPath(r.relPath);
      log(r.reused ? 'log.mapReused' : 'log.mapImported', { file: r.relPath });
    } catch {
      log('log.mapImportFailed', { file: f.name });
    }
  }
  await refreshLibraryMaps();
  if (last) state.mapSelected = last;
  emit();
  return last;
}

/** Opens a library map in the open campaign (its scene, or a new one). */
export const openLibraryMap = openMapTab;

/**
 * A free map file for `name`: no file of the library has it, and no data folder is left of one
 * (from a map deleted outside the app, or trashed before maps took their data folder along – a new
 * map must not take its painted ground over).
 */
async function freeMapFile(name: string): Promise<string> {
  const taken = new Set([...libraryNames, ...state.libraryMaps.map((m) => m.mapFile)]);
  for (;;) {
    const file = mapFileFor(name, taken);
    if ((await listFiles(`${file.slice(0, -'.json'.length)}.data`)).length === 0) return file;
    taken.add(file);
  }
}

/**
 * "Neue Karte" (E-102, DC-163): a map without a picture, `cols` × `rows` cells, its
 * ground filled with the biome's first texture. The new map is picked in the catalog.
 */
export async function createBuiltMap(name: string, cols: number, rows: number, biome: TerrainBiome): Promise<string | null> {
  if (!isDesktop() || !state.root?.root) return null;
  const title = name.trim();
  if (!title) return null;
  await saveCampaign();
  const file = await freeMapFile(title);
  await writeDoc(file, MapSidecarSchema, builtMap(title, cols, rows, biomeSlots(biome)));
  log('log.mapBuilt', { name: title });
  await refreshLibraryMaps();
  state.mapSelected = file;
  emit();
  return file;
}

/**
 * Duplicates a map (E-32, DC-118) as a map file of its own on the same picture: "only the map"
 * (picture, grid, type, tags, landscape) or "with everything" (also its content, under new ids).
 * Changes not yet saved are saved first. The copy is picked in the catalog.
 */
export async function duplicateLibraryMap(mapFile: string, name: string, withContent: boolean): Promise<string | null> {
  await saveCampaign();
  // The storey picture as it is now (DC-152), before its files are copied.
  await pictureIdle();
  // A picture loaded before maps got their file on loading: its file first (E-100).
  const entry = state.libraryMaps.find((m) => m.mapFile === mapFile);
  if (entry && !entry.hasSidecar && !entry.copy && !(await createMapFile(entry.resource))) return null;
  const doc = latestMap(mapFile) ?? (await readDoc(mapFile, 'map', MapSidecarSchema));
  if (!doc) return null;
  const ids = new Set([...[...doc.walls, ...doc.zones, ...doc.lights, ...doc.sounds, ...doc.assets, ...doc.pois].map((x) => x.id), ...asideIds({ mapAside: (doc as MapSidecar).aside })]);
  const fresh = (prefix: string) => {
    const id = newId(prefix, (x) => ids.has(x));
    ids.add(id);
    return id;
  };
  const file = await freeMapFile(name.trim() || doc.name);
  await writeDoc(file, MapSidecarSchema, duplicateMap(doc, name.trim() || doc.name, withContent, fresh));
  // With everything: the painted ground too (storeys keep their ids, so their files their names).
  // The copy is made either way; what could not come along is said.
  if (withContent) {
    try {
      await copyMapData(mapFile, file);
    } catch (e) {
      log('log.mapDataCopyFailed', { name: name.trim() || doc.name, error: String(e) });
    }
  }
  log('log.mapDuplicated', { name: name.trim() || doc.name });
  await refreshLibraryMaps();
  state.mapSelected = file;
  emit();
  return file;
}
