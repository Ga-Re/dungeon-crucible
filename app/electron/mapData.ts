/**
 * Files of a map that do not belong in its JSON (E-102, DC-146, E-106): beside `map.json` in the
 * map's folder – the ground's weights per storey and the picture made on saving (DC-152). The only
 * binary write from a page, kept narrow: a map file of the library that exists, fixed names, a size
 * limit, the folder really inside the library, written atomically.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isMapDataFile, isMapFile, MAP_DATA_MAX_BYTES, mapDataDirOf } from '../src/platform/map-data';
import { isInside, safeJoin, SIDECAR_SUFFIX, writeAtomic } from './files';

export { MAP_DATA_MAX_BYTES };

/**
 * What moves to the trash with `rel`: a file and its sidecar (unless told not to), a folder as a
 * whole – a map folder takes its picture, painted ground and storey pictures along (E-106); a map
 * file alone (`map.json`, replaced when it is of an earlier version) has no sidecar.
 */
export function trashPaths(rel: string, withSidecar: boolean): string[] {
  return withSidecar && !isMapFile(rel) ? [rel, `${rel}${SIDECAR_SUFFIX}`] : [rel];
}

/** The data file's path relative to the root; anything else is an error. */
export function mapDataRel(mapFile: string, name: string): string {
  if (!isMapFile(mapFile)) throw new Error(`Not a map file: ${mapFile}`);
  if (!isMapDataFile(name)) throw new Error(`Not a map data name: ${name}`);
  return `${mapDataDirOf(mapFile)!}/${name}`;
}

/** Writes `data` as `name` into the folder of `mapFile` (relative to `root`). */
export async function writeMapData(root: string, mapFile: string, name: string, data: Uint8Array): Promise<void> {
  if (data.byteLength > MAP_DATA_MAX_BYTES) throw new Error('Map data too large');
  const rel = mapDataRel(mapFile, name);
  const realRoot = await fs.promises.realpath(root);
  const library = path.join(realRoot, 'library');
  // The library itself must be no link: nothing is written outside the root.
  if ((await fs.promises.realpath(library)) !== library) throw new Error('Library folder is a link');
  // The map file must be there – a regular file, its folder really in the library (no link out of it).
  const map = await fs.promises.lstat(safeJoin(realRoot, mapFile));
  if (!map.isFile()) throw new Error(`Not a map file: ${mapFile}`);
  const file = safeJoin(realRoot, rel);
  if (!isInside(library, await fs.promises.realpath(path.dirname(file)))) throw new Error('Map folder outside the library');
  await writeAtomic(file, data);
}
