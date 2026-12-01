/**
 * A map's own picture or video (E-104, DC-169). In the map file a storey's ground names it as
 * `media`: a file in the map's own folder (`{ file }`), a file in the folder of another map
 * (`{ map: <its id>, file }` – several maps on one picture, the picture lies with the map it came
 * with), or a built-in picture (`{ builtin }`). The flat form carries it as one text, `resource`:
 * `file:<name>`, `map:<id>/<name>`, `builtin:<key>`, or `''` for a map built without a picture. Pure.
 */
import { GROUND_FILE, mapDirOf } from '../platform/map-data';

export const BUILTIN_PREFIX = 'builtin:';
const FILE_PREFIX = 'file:';
const MAP_PREFIX = 'map:';

export type MapMedia = { file: string; map?: string | undefined; isVideo: boolean } | { builtin: string; isVideo: boolean };

export type MediaRef = { kind: 'none' } | { kind: 'builtin'; key: string } | { kind: 'own'; file: string } | { kind: 'other'; map: string; file: string };

/** What a flat map's `resource` names; text of no known form is an error (it is never written as it stands). */
export function mediaRef(resource: string): MediaRef {
  if (!resource) return { kind: 'none' };
  if (resource.startsWith(BUILTIN_PREFIX) && resource.length > BUILTIN_PREFIX.length) return { kind: 'builtin', key: resource.slice(BUILTIN_PREFIX.length) };
  if (resource.startsWith(FILE_PREFIX)) {
    const file = resource.slice(FILE_PREFIX.length);
    if (GROUND_FILE.test(file)) return { kind: 'own', file };
  }
  if (resource.startsWith(MAP_PREFIX)) {
    const [map, file, ...more] = resource.slice(MAP_PREFIX.length).split('/');
    if (map && file && more.length === 0 && GROUND_FILE.test(file)) return { kind: 'other', map, file };
  }
  throw new Error(`Not a map picture: ${resource}`);
}

/** A file in the map's own folder, as the flat form names it. */
export function ownResource(file: string): string {
  return `${FILE_PREFIX}${file}`;
}

/** The flat form's `resource` of a storey's media in the file; none: `''`. */
export function resourceOfMedia(media: MapMedia | undefined): string {
  if (!media) return '';
  if ('builtin' in media) return `${BUILTIN_PREFIX}${media.builtin}`;
  return media.map ? `${MAP_PREFIX}${media.map}/${media.file}` : ownResource(media.file);
}

/** A storey's media in the file for the flat form's `resource`; none for a map without a picture. */
export function mediaOfResource(resource: string, isVideo: boolean): MapMedia | undefined {
  const ref = mediaRef(resource);
  if (ref.kind === 'none') return undefined;
  if (ref.kind === 'builtin') return { builtin: ref.key, isVideo };
  return ref.kind === 'own' ? { file: ref.file, isVideo } : { map: ref.map, file: ref.file, isVideo };
}

/**
 * The same picture as map `id` in another folder sees it: its own file becomes a file of that map
 * (a copy of a map takes its picture from it); anything else stays.
 */
export function resourceFrom(resource: string, id: string): string {
  const ref = mediaRef(resource);
  return ref.kind === 'own' ? `${MAP_PREFIX}${id}/${ref.file}` : resource;
}

/**
 * Where the picture lies, relative to the root folder: in the folder of `mapFile`, or of the map
 * with the id it names (`mapFileOf`). Null: built-in or none, or a map that is not there.
 */
export function mediaPath(resource: string, mapFile: string, mapFileOf: (id: string) => string | null): string | null {
  const ref = mediaRef(resource);
  if (ref.kind !== 'own' && ref.kind !== 'other') return null;
  const owner = ref.kind === 'own' ? mapFile : mapFileOf(ref.map);
  const dir = owner ? mapDirOf(owner) : null;
  return dir ? `${dir}/${ref.file}` : null;
}

/** Whether a picture's file name is a video's. */
export function isVideoFile(name: string): boolean {
  return /\.(mp4|webm)$/i.test(name);
}
