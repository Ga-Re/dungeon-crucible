/**
 * A map in the library (E-104, DC-169): a folder `library/maps/<…>/<map>/` holding the map file
 * `map.json` and the map's own files beside it – a storey's picture or video (`<storey>.ground.<ext>`),
 * its painted ground's weights (`<storey>.weights.png`, slots 5–8 in `.weights2.png`) and the picture
 * of what is built on it, made on saving (`<storey>.render.webp`, DC-152). A folder with a `map.json`
 * is a map; every other folder under `library/maps/` only sorts. Shared by the page and the main
 * process; no imports.
 */

export const MAPS_DIR = 'library/maps';
export const MAP_FILE_NAME = 'map.json';

/** Folder levels allowed between `library/maps/` and a map's folder. */
export const MAP_DEPTH_MAX = 8;

/** The map types' folders (E-104: English and fixed, shown translated): where a new map of that type goes. */
export const MAP_TYPE_FOLDERS = { dungeon: 'dungeons', building: 'buildings', region: 'regions', world: 'worlds', arena: 'arenas' } as const;
export type MapTypeFolder = (typeof MAP_TYPE_FOLDERS)[keyof typeof MAP_TYPE_FOLDERS];

/**
 * Where the app's built-in maps get their map files: no map the DM makes or loads goes there (new
 * maps go into a type folder), so a built-in map never takes a DM's map for itself.
 */
export const BUILTIN_MAPS_FOLDER = 'builtin';

export function isMapTypeFolder(name: unknown): name is MapTypeFolder {
  return typeof name === 'string' && (Object.values(MAP_TYPE_FOLDERS) as string[]).includes(name);
}

/** A storey's weights file: slots 1–4 (`.weights.png`) and 5–8 (`.weights2.png`). */
export const WEIGHTS_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.weights2?\.png$/;

/** A storey's picture of what is built on it (DC-152), drawn on the TV over the map's own picture. */
export const RENDER_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.render\.webp$/;

/** A storey's own picture or video (the ground of a picture map). */
export const GROUND_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.ground\.(png|jpe?g|webp|mp4|webm)$/;

/** The files a page writes into a map's folder: weights and render pictures – nothing else. */
export function isMapDataFile(name: string): boolean {
  return WEIGHTS_FILE.test(name) || RENDER_FILE.test(name);
}

/** Every file that belongs to a map beside its map file: copied, exported and imported with it. */
export function isMapOwnFile(name: string): boolean {
  return isMapDataFile(name) || GROUND_FILE.test(name);
}

/** The picture file of storey `storey`. */
export function renderFileOf(storey: string): string {
  return `${storey}.render.webp`;
}

/** The ground picture's file name of storey `storey` for a file with extension `ext` (lowercase, without dot). */
export function groundFileOf(storey: string, ext: string): string {
  return `${storey}.ground.${ext.toLowerCase()}`;
}

/** The largest data file written or taken from an archive. */
export const MAP_DATA_MAX_BYTES = 128 * 1024 * 1024;

/** A folder or file name inside the library as the app accepts it: no separators, not hidden, nothing a system refuses. */
function plainName(part: string): boolean {
  return part.length > 0 && part.length <= 120 && !part.startsWith('.') && !/[\\/:*?"<>|\u0000-\u001f]/.test(part) && !/[. ]$/.test(part);
}

/** Whether `rel` (relative to the root folder) is a map file: `library/maps/<folders…>/<map>/map.json`. */
export function isMapFile(rel: string): boolean {
  if (!rel.startsWith(`${MAPS_DIR}/`) || !rel.endsWith(`/${MAP_FILE_NAME}`)) return false;
  const folders = rel.slice(MAPS_DIR.length + 1, -(MAP_FILE_NAME.length + 1)).split('/');
  // A folder that sorts maps is never a map itself: a map file there would hide every map in it.
  if (folders.length === 1 && (isMapTypeFolder(folders[0]) || folders[0] === BUILTIN_MAPS_FOLDER)) return false;
  return folders.length >= 1 && folders.length <= MAP_DEPTH_MAX + 1 && folders.every(plainName);
}

/** The folder of map file `mapFile`; null for anything that is no map file. */
export function mapDirOf(mapFile: string): string | null {
  return isMapFile(mapFile) ? mapFile.slice(0, -(MAP_FILE_NAME.length + 1)) : null;
}

/** The map file of the map in folder `dir`. */
export function mapFileIn(dir: string): string {
  return `${dir}/${MAP_FILE_NAME}`;
}

/**
 * A map's name as its folder's name (E-104: readable): what no system refuses, at most 80
 * characters; `Map` when nothing is left.
 */
export function mapFolderName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+/, '').slice(0, 80).replace(/[.\s]+$/, '');
  return clean || 'Map';
}
