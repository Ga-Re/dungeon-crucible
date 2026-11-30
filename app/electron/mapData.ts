/**
 * Files of a map that do not belong in its JSON (E-102, DC-146): `<map file without .json>.data/`
 * next to the map file in the library – the ground's weights per storey, later its render picture
 * (DC-152). The only binary write from a page, kept narrow: a map file directly in the library that
 * exists, fixed names, a size limit, the folder really inside the library, written atomically.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isInside, safeJoin, SIDECAR_SUFFIX, writeAtomic } from './files';

/** A storey's weights: slots 1–4 and 5–8. */
export const DATA_NAME = /^[a-z0-9][a-z0-9_-]{0,63}\.weights2?\.png$/;

/** The data folder of a map file (`x.map.json` → `x.map.data`); none for other files. */
export function mapDataDirOf(rel: string): string | null {
  return rel.endsWith('.json') ? `${rel.slice(0, -'.json'.length)}.data` : null;
}

/**
 * What moves to the trash with `rel` (E-102): the file, its sidecar unless told not to, and the data
 * folder of each that is a map file – a map's painted ground goes and comes back with it.
 */
export function trashPaths(rel: string, withSidecar: boolean): string[] {
  const files = withSidecar ? [rel, `${rel}${SIDECAR_SUFFIX}`] : [rel];
  return files.flatMap((f) => [f, mapDataDirOf(f)].filter((x): x is string => x !== null));
}
/** A map file directly in the library (the library is flat). */
const MAP_FILE = /^library\/[^/\\]+\.json$/;
export const MAP_DATA_MAX_BYTES = 128 * 1024 * 1024;

/** The data file's path relative to the root; anything else is an error. */
export function mapDataRel(mapFile: string, name: string): string {
  if (!MAP_FILE.test(mapFile) || mapFile.split('/')[1]!.startsWith('.')) throw new Error(`Not a map file: ${mapFile}`);
  if (!DATA_NAME.test(name)) throw new Error(`Not a map data name: ${name}`);
  return `${mapFile.slice(0, -'.json'.length)}.data/${name}`;
}

/** Writes `data` as `name` into the data folder of `mapFile` (relative to `root`). */
export async function writeMapData(root: string, mapFile: string, name: string, data: Uint8Array): Promise<void> {
  if (data.byteLength > MAP_DATA_MAX_BYTES) throw new Error('Map data too large');
  const rel = mapDataRel(mapFile, name);
  const realRoot = await fs.promises.realpath(root);
  const library = path.join(realRoot, 'library');
  // The map file must be there – a regular file in the library, not a link out of it.
  const map = await fs.promises.lstat(safeJoin(realRoot, mapFile));
  if (!map.isFile()) throw new Error(`Not a map file: ${mapFile}`);
  // The library itself must be no link: nothing is created outside the root, not even a folder.
  if ((await fs.promises.realpath(library)) !== library) throw new Error('Library folder is a link');
  const file = safeJoin(realRoot, rel);
  const dir = path.dirname(file);
  await fs.promises.mkdir(dir, { recursive: true });
  if (!isInside(library, await fs.promises.realpath(dir))) throw new Error('Map data folder outside the library');
  await writeAtomic(file, data);
}
