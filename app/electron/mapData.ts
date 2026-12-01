/**
 * Maps in the library (E-104, DC-169), run in the main process: each a folder
 * `library/maps/<…>/<map>/` with its map file and its own files (`src/platform/map-data.ts`).
 * Listing them, making a new map's folder, putting a picture or video into one, the one narrow
 * binary write from a page (weights and render pictures), moving a map to the trash. Every folder
 * touched must really lie inside `library/maps/` – never through a link out of it.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  GROUND_FILE, groundFileOf, isMapDataFile, isMapFile, isMapOwnFile, isMapTypeFolder, MAP_DATA_MAX_BYTES, MAP_DEPTH_MAX, MAP_FILE_NAME, mapDirOf, mapFolderName, MAPS_DIR,
} from '../src/platform/map-data';
import type { MapFolder, MapImport } from '../src/platform/desktop-api';
import { isInside, safeJoin, toRel, writeAtomic } from './files';

export { MAP_DATA_MAX_BYTES };

const MAP_MEDIA = /\.(png|jpe?g|webp|mp4|webm)$/i;
/** A dropped map picture or video may be at most this large. */
const MAX_DROP_BYTES = 1024 * 1024 * 1024;
/** The storey a picture map starts with. */
const FIRST_STOREY = 'eg';

/** `library/maps` in `root`, made if missing – and no link: nothing is read or made outside the root. */
async function mapsRoot(root: string): Promise<string> {
  const realRoot = await fs.promises.realpath(root);
  const dir = safeJoin(realRoot, MAPS_DIR);
  await fs.promises.mkdir(dir, { recursive: true });
  if ((await fs.promises.realpath(dir)) !== dir) throw new Error('The maps folder is a link');
  return dir;
}

/** The real folder of map file `mapFile` – a regular file there, its folder inside `library/maps`. */
async function mapFolder(root: string, mapFile: string): Promise<string> {
  const rel = mapDirOf(mapFile);
  if (!rel) throw new Error(`Not a map file: ${mapFile}`);
  const maps = await mapsRoot(root);
  const realRoot = path.dirname(path.dirname(maps));
  const file = await fs.promises.lstat(safeJoin(realRoot, mapFile));
  if (!file.isFile()) throw new Error(`Not a map file: ${mapFile}`);
  const dir = safeJoin(realRoot, rel);
  if (!isInside(maps, await fs.promises.realpath(dir))) throw new Error('Map folder outside the library');
  return dir;
}

/**
 * The maps of the library: every folder under `library/maps/` with a map file, at any depth, with
 * the map file's text and the files beside it. Hidden folders and links are not followed; a folder
 * with a map file is not searched further (a map holds no maps).
 */
export async function listMaps(root: string): Promise<MapFolder[]> {
  const maps = await mapsRoot(root);
  const realRoot = path.dirname(path.dirname(maps));
  const out: MapFolder[] = [];
  const walk = async (dir: string, depth: number): Promise<void> => {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      // Gone meanwhile (a sync client): one folder, not the whole list.
      return;
    }
    if (dir !== maps && entries.some((e) => e.isFile() && e.name === MAP_FILE_NAME)) {
      const mapFile = toRel(realRoot, path.join(dir, MAP_FILE_NAME));
      if (!isMapFile(mapFile)) return;
      try {
        const text = await fs.promises.readFile(path.join(dir, MAP_FILE_NAME), 'utf8');
        const mtimeMs = (await fs.promises.stat(path.join(dir, MAP_FILE_NAME))).mtimeMs;
        const files: MapFolder['files'] = {};
        for (const e of entries) {
          if (!e.isFile() || !isMapOwnFile(e.name)) continue;
          const st = await fs.promises.lstat(path.join(dir, e.name));
          files[e.name] = { size: st.size, mtimeMs: st.mtimeMs };
        }
        out.push({ mapFile, text, mtimeMs, files });
      } catch {
        /* unreadable meanwhile: left out */
      }
      return;
    }
    if (depth >= MAP_DEPTH_MAX + 1) return;
    for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.')) await walk(path.join(dir, e.name), depth + 1);
  };
  await walk(maps, 0);
  return out.sort((a, b) => a.mapFile.localeCompare(b.mapFile));
}

/** A free folder name for `name` in `dir`: names differing only in case count as taken (macOS, Windows). */
async function freeFolder(dir: string, name: string): Promise<string> {
  const taken = new Set((await fs.promises.readdir(dir)).map((n) => n.toLowerCase()));
  const base = mapFolderName(name);
  let free = base;
  for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${base} ${String(i)}`;
  return free;
}

/**
 * Makes the folder of a new map named `name` in the folder of its type: `library/maps/<type>/<name>/`
 * (a free, readable name). Returns it relative to the root; the page writes its map file.
 */
export async function newMapFolder(root: string, typeFolder: string, name: string): Promise<string> {
  if (!isMapTypeFolder(typeFolder)) throw new Error(`Not a map type folder: ${typeFolder}`);
  const maps = await mapsRoot(root);
  const parent = path.join(maps, typeFolder);
  await fs.promises.mkdir(parent, { recursive: true });
  if (!isInside(maps, await fs.promises.realpath(parent))) throw new Error('Map folder outside the library');
  const dir = path.join(parent, await freeFolder(parent, name));
  await fs.promises.mkdir(dir);
  return toRel(path.dirname(path.dirname(maps)), dir);
}

function mediaExt(fileName: string): string {
  const base = path.basename(fileName);
  if (fileName !== base || base.startsWith('.') || !MAP_MEDIA.test(base)) throw new Error('Not a map picture or video');
  return path.extname(base).slice(1).toLowerCase();
}

/**
 * A picture or video becomes a new map's ground: a new folder named after the file, the file in it
 * as `eg.ground.<ext>`. `put` writes the file; if it fails the folder goes again.
 */
async function importInto(root: string, typeFolder: string, fileName: string, put: (dest: string) => Promise<void>): Promise<MapImport> {
  const ext = mediaExt(fileName);
  const name = path.basename(fileName, path.extname(fileName));
  const dir = await newMapFolder(root, typeFolder, name);
  const file = groundFileOf(FIRST_STOREY, ext);
  const abs = safeJoin(await fs.promises.realpath(root), dir);
  try {
    await put(path.join(abs, file));
  } catch (e) {
    await fs.promises.rm(abs, { recursive: true, force: true });
    throw e;
  }
  return { dir, file, name, isVideo: ext === 'mp4' || ext === 'webm' };
}

/** A file picked in the native dialog (`src`, absolute) as a new map's ground. */
export function importMapFile(root: string, typeFolder: string, src: string): Promise<MapImport> {
  return importInto(root, typeFolder, path.basename(src), (dest) => fs.promises.copyFile(src, dest, fs.constants.COPYFILE_EXCL));
}

/** A file dropped on the DM window (its bytes, under its own name) as a new map's ground. */
export function importMapBytes(root: string, typeFolder: string, fileName: string, bytes: Uint8Array): Promise<MapImport> {
  if (bytes.byteLength > MAX_DROP_BYTES) throw new Error('File too large');
  return importInto(root, typeFolder, fileName, (dest) => fs.promises.writeFile(dest, bytes, { flag: 'wx' }));
}

/** Writes `data` as `name` (weights, render picture) into the folder of map file `mapFile`. */
export async function writeMapData(root: string, mapFile: string, name: string, data: Uint8Array): Promise<void> {
  if (data.byteLength > MAP_DATA_MAX_BYTES) throw new Error('Map data too large');
  if (!isMapDataFile(name)) throw new Error(`Not a map data name: ${name}`);
  const dir = await mapFolder(root, mapFile);
  await writeAtomic(path.join(dir, name), data);
}

/**
 * Moves ground file `name` from the folder of map `from` into the folder of map `to` (E-104: a map
 * whose picture other maps use goes to the trash – its picture stays with the next one). Never
 * over a file there.
 */
export async function moveGroundFile(root: string, from: string, name: string, to: string): Promise<void> {
  if (!GROUND_FILE.test(name)) throw new Error(`Not a ground file: ${name}`);
  const src = path.join(await mapFolder(root, from), name);
  const dest = path.join(await mapFolder(root, to), name);
  if (!(await fs.promises.lstat(src)).isFile()) throw new Error(`Not a ground file: ${name}`);
  if (await exists(dest)) throw new Error(`Already there: ${name}`);
  await fs.promises.rename(src, dest);
}

/** Moves the folder of map file `mapFile` – the map with everything of it – to `.trash/<time>/<same path>`. */
export async function trashMap(root: string, mapFile: string): Promise<void> {
  const dir = await mapFolder(root, mapFile);
  const realRoot = await fs.promises.realpath(root);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = safeJoin(path.join(realRoot, '.trash', stamp), mapDirOf(mapFile)!);
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  await fs.promises.rename(dir, dest);
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.promises.lstat(p);
    return true;
  } catch {
    return false;
  }
}
