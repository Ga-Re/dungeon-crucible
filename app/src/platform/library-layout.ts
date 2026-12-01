/**
 * The library's folders (E-106, DC-169): one folder per type, its second level the kind within it
 * (suggested here, the DM may add own ones), anything deeper only sorts. Maps are folders of their
 * own (`map-data.ts`); assets, sounds and handouts single files with an optional `<file>.dm.json`.
 * Shared by the page and the main process; no imports.
 */

/** The library's top folders, relative to the root folder; the app creates them. */
export const LIBRARY_DIRS = {
  maps: 'library/maps',
  assets: 'library/assets',
  audio: 'library/audio',
  textures: 'library/textures',
  creatures: 'library/creatures',
  players: 'library/players',
  handouts: 'library/handouts',
  packs: 'library/packs',
} as const;

/** The kinds the app suggests within a type (second level, L-9); folder names are English and fixed. */
export const SUBKIND_DIRS = {
  maps: ['dungeons', 'buildings', 'regions', 'world', 'arenas'],
  assets: ['objects', 'buildings', 'effects'],
  audio: ['ambient', 'music', 'sfx'],
} as const;

/** The folders whose files the Vault and the soundboard list: assets, sounds and handouts. */
export const CONTENT_DIRS = [LIBRARY_DIRS.assets, LIBRARY_DIRS.audio, LIBRARY_DIRS.handouts] as const;

const IMAGE = /\.(png|jpe?g|webp)$/i;
const VIDEO = /\.(webm|mp4)$/i;
const AUDIO = /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i;

/**
 * Where a file added to the library lands, by its type: a picture is an object, a video an effect,
 * a sound ambience – `sfx` puts a sound with the sound effects. Null: no file the library takes.
 */
export function importDirFor(fileName: string, sfx = false): string | null {
  if (IMAGE.test(fileName)) return `${LIBRARY_DIRS.assets}/objects`;
  if (VIDEO.test(fileName)) return `${LIBRARY_DIRS.assets}/effects`;
  if (AUDIO.test(fileName)) return `${LIBRARY_DIRS.audio}/${sfx ? 'sfx' : 'ambient'}`;
  return null;
}

/** The second-level folder of `rel` within its type (`library/assets/effects/x.webm` → `effects`); '' at the top. */
export function subkindDirOf(rel: string): string {
  const parts = rel.split('/');
  return parts.length > 3 ? parts[2]! : '';
}

/** Whether `rel` lies among the assets, sounds or handouts. */
export function isContentFile(rel: string): boolean {
  return CONTENT_DIRS.some((d) => rel.startsWith(`${d}/`));
}
