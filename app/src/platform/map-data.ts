/**
 * A map is a folder (E-106, DC-169): `library/maps/<category …>/<map>/` holding `map.json`, each
 * storey's ground picture or video (`<storey>.ground.<ext>`), its painted ground's weights
 * (`<storey>.weights.png`, `.weights2.png`), its cave's mask (`<storey>.cave.png`, DC-155) and the picture
 * made on saving (`<storey>.render.webp`, DC-152). Shared by the page and the main process; no imports.
 */

/** The folder of all maps, relative to the root folder. */
export const MAPS_DIR = 'library/maps';
/** A map folder's main file. */
export const MAP_MAIN = 'map.json';

/** A storey's weights file: slots 1–4 (`.weights.png`) and 5–8 (`.weights2.png`). */
export const WEIGHTS_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.weights2?\.png$/;

/** A storey's cave mask (DC-155, E-108). */
export const CAVE_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.cave\.png$/;

/** A storey's picture of what is built on it (DC-152), drawn on the TV over the map's own picture. */
export const RENDER_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.render\.webp$/;

/** A storey's own picture or video, the map's ground (E-106). */
export const GROUND_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.ground\.(png|jpe?g|webp|mp4|webm)$/;

/** The picture and video types a map's ground may be. */
export const GROUND_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm'] as const;

/** Every file a page may write into a map folder besides `map.json`: weights, the cave's mask and the storey picture. */
export function isMapDataFile(name: string): boolean {
  return WEIGHTS_FILE.test(name) || CAVE_FILE.test(name) || RENDER_FILE.test(name);
}

/** Every file a map folder holds and takes along (copied, exported, imported): nothing else. */
export function isMapFolderFile(name: string): boolean {
  return name === MAP_MAIN || isMapDataFile(name) || GROUND_FILE.test(name);
}

/** The picture file of storey `storey`. */
export function renderFileOf(storey: string): string {
  return `${storey}.render.webp`;
}

/** The ground file of storey `storey` with extension `ext` (lower case). */
export function groundFileOf(storey: string, ext: string): string {
  return `${storey}.ground.${ext.toLowerCase()}`;
}

/** The largest data file written or taken from an archive. */
export const MAP_DATA_MAX_BYTES = 128 * 1024 * 1024;

/** One folder name of a map's path: no hidden, empty or dotted part, no separators. */
const SEGMENT = /^[a-z0-9][a-z0-9_-]{0,79}$/;

/** Whether `rel` is a map's main file: `library/maps/<category …>/<map>/map.json`, every part a plain folder name. */
export function isMapFile(rel: string): boolean {
  if (!rel.startsWith(`${MAPS_DIR}/`) || !rel.endsWith(`/${MAP_MAIN}`)) return false;
  const parts = rel.slice(MAPS_DIR.length + 1, -(MAP_MAIN.length + 1)).split('/');
  return parts.length >= 1 && parts.length <= 8 && parts.every((p) => SEGMENT.test(p));
}

/** Whether `name` may be a folder name of a map's path (category or map). */
export function isMapSegment(name: string): boolean {
  return SEGMENT.test(name);
}

/** The folder of map file `mapFile` (`…/krypta/map.json` → `…/krypta`); none for other files. */
export function mapDataDirOf(mapFile: string): string | null {
  return isMapFile(mapFile) ? mapFile.slice(0, -(MAP_MAIN.length + 1)) : null;
}

/** The category of a map file: the folders between `library/maps/` and its own ('' at the top). */
export function mapCategoryOf(mapFile: string): string {
  const dir = mapDataDirOf(mapFile);
  if (!dir) return '';
  const parts = dir.slice(MAPS_DIR.length + 1).split('/');
  return parts.slice(0, -1).join('/');
}

/**
 * A ground picture as the map file stores it (E-106): in the map's own folder by its name alone,
 * so the folder may move; another map's (several maps on one picture) by its path from the root.
 */
export function mediaInFile(resource: string, mapFile: string): string {
  const dir = mapDataDirOf(mapFile);
  if (dir && resource.startsWith(`${dir}/`) && !resource.slice(dir.length + 1).includes('/')) return resource.slice(dir.length + 1);
  return resource;
}

/** A ground picture as stored back to its path from the root (`builtin:` stays). */
export function mediaFromFile(stored: string, mapFile: string): string {
  if (stored.includes('/') || stored.includes(':')) return stored;
  const dir = mapDataDirOf(mapFile);
  return dir ? `${dir}/${stored}` : stored;
}
