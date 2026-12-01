/**
 * Which map file has which id (E-104): a map that takes its picture from another map names it by
 * its id, and this finds its folder. Filled from the library's maps whenever they are listed, and
 * looked up afresh once when an id is not known.
 */
import { mediaPath, mediaRef } from '../core/mapMedia';
import { isDesktop, listMaps } from '../platform/bridge';
import type { MapFolder } from '../platform/desktop-api';

const byId = new Map<string, string>();

function idOf(text: string): string | null {
  try {
    const id = (JSON.parse(text) as { id?: unknown }).id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

/** The maps as just listed: the index is theirs. */
export function noteMaps(maps: readonly MapFolder[]): void {
  byId.clear();
  for (const m of maps) {
    const id = idOf(m.text);
    if (id && !byId.has(id)) byId.set(id, m.mapFile);
  }
}

/** A map written by the app: known at once, without listing again. */
export function noteMap(id: string, mapFile: string): void {
  byId.set(id, mapFile);
}

export function mapFileOfId(id: string): string | null {
  return byId.get(id) ?? null;
}

export function forgetMaps(): void {
  byId.clear();
}

/**
 * Where the picture `resource` of the map in `mapFile` lies, relative to the root folder; null:
 * none, built in, or the map it is taken from is not in the library.
 */
export async function pictureFile(resource: string, mapFile: string, opts: { listed?: boolean } = {}): Promise<string | null> {
  const ref = mediaRef(resource);
  // `listed`: the maps were listed just now – a map not among them is not there.
  if (ref.kind === 'other' && !byId.has(ref.map) && !opts.listed && isDesktop()) noteMaps(await listMaps());
  return mediaPath(resource, mapFile, mapFileOfId);
}
