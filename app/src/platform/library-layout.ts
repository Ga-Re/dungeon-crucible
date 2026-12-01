/**
 * The library's folders (E-106, DC-169): one folder per type, its second level the kind within it
 * (suggested here, the DM may add own ones), anything deeper only sorts. Maps are folders of their
 * own (`map-data.ts`); assets, sounds and handouts single files with an optional `<file>.dm.json` – an
 * asset with variants or a sound of its own a package (a folder with `asset.json`, DC-172).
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

/** An asset package's main file (DC-172): a folder of `assets/` holding one is that asset, with its files. */
export const ASSET_MAIN = 'asset.json';

/** Whether `rel` is a package's main file: `library/assets/…/<asset>/asset.json`. */
export function isAssetPackageFile(rel: string): boolean {
  const parts = rel.split('/');
  return parts[0] === 'library' && parts[1] === 'assets' && parts.length >= 4 && parts.at(-1) === ASSET_MAIN;
}

/** Whether `rel` lies among the assets, sounds or handouts. */
export function isContentFile(rel: string): boolean {
  return CONTENT_DIRS.some((d) => rel.startsWith(`${d}/`));
}

/** The main files of creatures, characters and players (E-106, DC-171): a folder holding one is that thing. */
export const CREATURE_MAIN = 'creature.json';
export const CHARACTER_MAIN = 'character.json';
export const PLAYER_MAIN = 'player.json';

/** Where characters without a player lie (shown as "ohne Spieler"). */
export const UNASSIGNED_PLAYER = '_unassigned';

/** A creature's or character's own pictures: its token and its portrait. */
export const THING_IMAGE = /^(token|portrait)\.(png|jpe?g|webp)$/;

/** A folder name the app makes below creatures and players: lower case, digits, dashes (`_unassigned` too). */
export const THING_SEGMENT = /^(?:[a-z0-9][a-z0-9_-]{0,79}|_unassigned)$/;

/**
 * Whether `rel` (from the root) is a thing's main file of the creatures and players: a monster's or
 * NPC's `creatures/<monsters|npcs>/…/<kreatur>/creature.json`, a character's
 * `players/<spieler>/<charakter>/character.json`, a player's `players/<spieler>/player.json`.
 */
export function thingKindOf(rel: string): 'creature' | 'character' | 'player' | null {
  const parts = rel.split('/');
  if (parts[0] !== 'library' || parts.slice(2, -1).some((p) => !THING_SEGMENT.test(p))) return null;
  const main = parts.at(-1);
  if (parts[1] === 'creatures' && main === CREATURE_MAIN && parts.length >= 5 && parts.length <= 12 && (parts[2] === 'monsters' || parts[2] === 'npcs')) return 'creature';
  if (parts[1] === 'players' && main === CHARACTER_MAIN && parts.length === 5) return 'character';
  if (parts[1] === 'players' && main === PLAYER_MAIN && parts.length === 4 && parts[2] !== UNASSIGNED_PLAYER) return 'player';
  return null;
}
