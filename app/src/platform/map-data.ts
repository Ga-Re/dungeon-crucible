/**
 * A map's data folder (E-102, DC-146): `<map file without .json>.data/` beside the map file, holding
 * the painted ground's weights per storey. Shared by the page and the main process; no imports.
 */

/** A storey's weights file: slots 1–4 (`.weights.png`) and 5–8 (`.weights2.png`). */
export const WEIGHTS_FILE = /^[a-z0-9][a-z0-9_-]{0,63}\.weights2?\.png$/;

/** The largest weights file written or taken from an archive. */
export const MAP_DATA_MAX_BYTES = 128 * 1024 * 1024;

/** The data folder of a map file (`x.map.json` → `x.map.data`); none for other files. */
export function mapDataDirOf(mapFile: string): string | null {
  return mapFile.endsWith('.json') ? `${mapFile.slice(0, -'.json'.length)}.data` : null;
}
