/**
 * Library files for the Asset Vault and the Map Forge (E-27, DC-040, E-106), run in the main
 * process: listing the library's folders in one go, adding files where their type belongs (a file
 * the library already has there, by content, is not copied again; a taken name gets a free one),
 * a map's own picture into its folder, and the thumbnail cache in the app's data folder.
 *
 * Dropped files arrive as bytes, not as paths: the DM window never makes the main process read a
 * path outside the root folder.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LibraryEntry } from '../src/platform/desktop-api';
import { freeName, sha256 } from './archive';
import { isInside, mkdirInside, SIDECAR_SUFFIX, toRel } from './files';
import { GROUND_EXTENSIONS, GROUND_FILE, groundFileOf, isMapFile, MAP_MAIN, MAPS_DIR, RENDER_FILE } from '../src/platform/map-data';
import { ASSET_MAIN, CHARACTER_MAIN, CONTENT_DIRS, CREATURE_MAIN, importDirFor, LIBRARY_DIRS, PLAYER_MAIN, THING_IMAGE, THING_SEGMENT, thingKindOf, UNASSIGNED_PLAYER } from '../src/platform/library-layout';

export const ASSET_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'webm', 'mp4', 'mp3', 'ogg', 'oga', 'opus', 'wav', 'm4a', 'aac', 'flac'];
export const AUDIO_EXTENSIONS = ['mp3', 'ogg', 'oga', 'opus', 'wav', 'm4a', 'aac', 'flac'];

/** A dropped file may be at most this large. */
const MAX_DROP_BYTES = 1024 * 1024 * 1024;

/** How deep the library's folders are listed: deeper ones are left out. */
const MAX_DEPTH = 10;

/** `library/…` relative to the root → the part after `library/`. */
const inLibrary = (rel: string) => rel.slice('library/'.length);

/**
 * The library's maps, assets, sounds and handouts (E-106): each map folder's `map.json` with its
 * storey pictures, and every file among the assets, sounds, handouts and the DM's own textures with its
 * sidecar. Hidden
 * files and folders, links and sidecars are left out; so is a map folder's content.
 */
export async function listLibrary(library: string): Promise<LibraryEntry[]> {
  const out: LibraryEntry[] = [];
  await walk(library, inLibrary(MAPS_DIR), 0, async (rel, dirents) => {
    if (!dirents.some((d) => d.isFile() && d.name === MAP_MAIN)) return true;
    const mapFile = `${rel}/${MAP_MAIN}`;
    // A folder named otherwise (capitals, spaces – made in the Finder) is said, not read.
    if (!isMapFile(`library/${mapFile}`)) {
      out.push({ name: mapFile, size: 0, mtimeMs: 0, sidecar: null, badName: true });
      return false;
    }
    const st = await fs.promises.lstat(path.join(library, mapFile)).catch(() => null);
    // Its text comes along: the catalog needs no read per map.
    const text = st?.isFile() ? await fs.promises.readFile(path.join(library, mapFile), 'utf8').catch(() => null) : null;
    if (st && text !== null) out.push({ name: mapFile, size: st.size, mtimeMs: st.mtimeMs, sidecar: text, pictures: await storeyPictures(path.join(library, rel), dirents) });
    // A map folder is one thing: nothing inside it is listed on its own.
    return false;
  });
  // Creatures, characters and players (DC-171): each main file with its text and its pictures.
  for (const dir of [LIBRARY_DIRS.creatures, LIBRARY_DIRS.players]) {
    await walk(library, inLibrary(dir), 0, async (rel, dirents) => {
      for (const main of [CREATURE_MAIN, CHARACTER_MAIN, PLAYER_MAIN]) {
        if (!dirents.some((d) => d.isFile() && d.name === main)) continue;
        const file = `${rel}/${main}`;
        if (!thingKindOf(`library/${file}`)) {
          out.push({ name: file, size: 0, mtimeMs: 0, sidecar: null, badName: true });
          continue;
        }
        const st = await fs.promises.lstat(path.join(library, file)).catch(() => null);
        const text = st?.isFile() ? await fs.promises.readFile(path.join(library, file), 'utf8').catch(() => null) : null;
        if (st && text !== null) out.push({ name: file, size: st.size, mtimeMs: st.mtimeMs, sidecar: text, pictures: await thingPictures(path.join(library, rel), dirents) });
      }
      // A creature's or character's folder is one thing; a player's holds characters.
      return !dirents.some((d) => d.isFile() && (d.name === CREATURE_MAIN || d.name === CHARACTER_MAIN));
    });
  }
  // The DM's own textures (DC-173): their pictures with their sidecars.
  await walk(library, inLibrary(LIBRARY_DIRS.textures), 0, async (rel, dirents) => {
    for (const d of dirents) {
      if (!d.isFile() || !TEXTURE_FILE.test(d.name)) continue;
      const name = `${rel}/${d.name}`;
      const st = await fs.promises.lstat(path.join(library, name)).catch(() => null);
      if (!st?.isFile()) continue;
      out.push({ name, size: st.size, mtimeMs: st.mtimeMs, ...(await sidecarOf(library, name)) });
    }
    return true;
  });
  for (const dir of CONTENT_DIRS) {
    await walk(library, inLibrary(dir), 0, async (rel, dirents) => {
      // An asset package (DC-172): its `asset.json` with its text and its files; nothing inside it on its own.
      if (dir === LIBRARY_DIRS.assets && rel !== inLibrary(dir) && dirents.some((d) => d.isFile() && d.name === ASSET_MAIN)) {
        const file = `${rel}/${ASSET_MAIN}`;
        const st = await fs.promises.lstat(path.join(library, file)).catch(() => null);
        const text = st?.isFile() ? await fs.promises.readFile(path.join(library, file), 'utf8').catch(() => null) : null;
        if (st && text !== null) out.push({ name: file, size: st.size, mtimeMs: st.mtimeMs, sidecar: text, pictures: await packageFiles(path.join(library, rel), dirents) });
        return false;
      }
      for (const d of dirents) {
        if (!d.isFile() || d.name.endsWith(SIDECAR_SUFFIX) || d.name.endsWith(TEMP_SUFFIX)) continue;
        const name = `${rel}/${d.name}`;
        const st = await fs.promises.lstat(path.join(library, name)).catch(() => null);
        // Gone meanwhile (a sync client): one file, not the whole list.
        if (!st?.isFile()) continue;
        out.push({ name, size: st.size, mtimeMs: st.mtimeMs, ...(await sidecarOf(library, name)) });
      }
      return true;
    });
  }
  return out;
}

/** A texture's picture (DC-173). */
const TEXTURE_FILE = /\.(png|jpe?g|webp)$/i;

/** The text of file `name`'s sidecar and when it was written, if there is one. */
async function sidecarOf(library: string, name: string): Promise<{ sidecar: string | null; sidecarMtimeMs?: number }> {
  try {
    const sidecar = await fs.promises.readFile(path.join(library, name + SIDECAR_SUFFIX), 'utf8');
    return { sidecar, sidecarMtimeMs: (await fs.promises.stat(path.join(library, name + SIDECAR_SUFFIX))).mtimeMs };
  } catch {
    return { sidecar: null };
  }
}

/**
 * Visits folder `rel` (inside `library`) and, while `visit` says so, its subfolders – never a hidden
 * one, never through a link, at most `MAX_DEPTH` deep. A folder that is not there is none.
 */
async function walk(library: string, rel: string, depth: number, visit: (rel: string, dirents: fs.Dirent[]) => Promise<boolean>): Promise<void> {
  let dirents: fs.Dirent[];
  try {
    dirents = (await fs.promises.readdir(path.join(library, rel), { withFileTypes: true })).filter((d) => !d.name.startsWith('.'));
  } catch {
    return;
  }
  if (!(await visit(rel, dirents)) || depth >= MAX_DEPTH) return;
  for (const d of dirents.filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) await walk(library, `${rel}/${d.name}`, depth + 1, visit);
}

/** A map folder's pictures: its grounds and storey pictures (DC-152), regular files of the fixed names, not links. */
async function storeyPictures(dir: string, dirents: readonly fs.Dirent[]): Promise<NonNullable<LibraryEntry['pictures']>> {
  const out: NonNullable<LibraryEntry['pictures']> = {};
  for (const d of dirents) {
    if (!d.isFile() || !(RENDER_FILE.test(d.name) || GROUND_FILE.test(d.name))) continue;
    const st = await fs.promises.lstat(path.join(dir, d.name)).catch(() => null);
    if (st?.isFile()) out[d.name] = { size: st.size, mtimeMs: st.mtimeMs };
  }
  return out;
}

/** A package's files (DC-172): its pictures, videos and sounds, regular files, not links. */
async function packageFiles(dir: string, dirents: readonly fs.Dirent[]): Promise<NonNullable<LibraryEntry['pictures']>> {
  const out: NonNullable<LibraryEntry['pictures']> = {};
  for (const d of dirents) {
    if (!d.isFile() || !ASSET_EXTENSIONS.includes(path.extname(d.name).slice(1).toLowerCase())) continue;
    const st = await fs.promises.lstat(path.join(dir, d.name)).catch(() => null);
    if (st?.isFile()) out[d.name] = { size: st.size, mtimeMs: st.mtimeMs };
  }
  return out;
}

/** A creature's or character's pictures: its token and portrait, regular files, not links. */
async function thingPictures(dir: string, dirents: readonly fs.Dirent[]): Promise<NonNullable<LibraryEntry['pictures']>> {
  const out: NonNullable<LibraryEntry['pictures']> = {};
  for (const d of dirents) {
    if (!d.isFile() || !THING_IMAGE.test(d.name)) continue;
    const st = await fs.promises.lstat(path.join(dir, d.name)).catch(() => null);
    if (st?.isFile()) out[d.name] = { size: st.size, mtimeMs: st.mtimeMs };
  }
  return out;
}

/** Every file (not sidecar) under folder `rel` of the library, at any depth, relative to the library. */
async function filesUnder(library: string, rel: string): Promise<{ name: string; size: number }[]> {
  const out: { name: string; size: number }[] = [];
  await walk(library, rel, 0, async (here, dirents) => {
    for (const d of dirents) {
      if (!d.isFile() || d.name.endsWith(SIDECAR_SUFFIX) || d.name.endsWith(TEMP_SUFFIX)) continue;
      const st = await fs.promises.lstat(path.join(library, here, d.name)).catch(() => null);
      if (st?.isFile()) out.push({ name: `${here}/${d.name}`, size: st.size });
    }
    return true;
  });
  return out;
}

/** The type folder a destination lies in (`assets/objects` → `assets`). */
const typeDirOf = (dest: string) => dest.split('/')[0]!;

/** A file of the same type with the same content (same size first, then the hash), if any. */
async function sameContent(library: string, dest: string, size: number, hash: () => Promise<string>): Promise<string | null> {
  for (const f of await filesUnder(library, typeDirOf(dest))) {
    if (f.size !== size) continue;
    if ((await sha256(path.join(library, f.name))) === (await hash())) return f.name;
  }
  return null;
}

function once<T>(fn: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= fn());
}

/** Where a file of this name goes in the library (relative to it); an error for one the library does not take. */
function destinationOf(fileName: string, sfx: boolean): string {
  const dir = importDirFor(fileName, sfx);
  if (!dir) throw new Error('Not an asset file');
  return inLibrary(dir);
}

/**
 * Copies a file (picked in the native dialog) into the library, where its type belongs (`sfx`: a
 * sound among the sound effects). Its name relative to the library.
 */
export async function addFileToLibrary(library: string, src: string, sfx = false): Promise<{ name: string; reused: boolean }> {
  const dest = destinationOf(path.basename(src), sfx);
  const size = (await fs.promises.stat(src)).size;
  const existing = await sameContent(library, dest, size, once(() => sha256(src)));
  if (existing) return { name: existing, reused: true };
  const dir = await mkdirInside(library, dest);
  return { name: `${dest}/${await copyIn(dir, src, path.basename(src))}`, reused: false };
}

/** Writes a dropped file's bytes into the library under its own (base) name, for supported types only. */
export async function addBytesToLibrary(library: string, fileName: string, bytes: Uint8Array, sfx = false): Promise<{ name: string; reused: boolean }> {
  const ext = path.extname(fileName).slice(1).toLowerCase();
  if (fileName !== path.basename(fileName) || fileName.startsWith('.') || !ASSET_EXTENSIONS.includes(ext)) throw new Error('Not an asset file');
  if (bytes.byteLength > MAX_DROP_BYTES) throw new Error('File too large');
  const dest = destinationOf(fileName, sfx);
  const existing = await sameContent(library, dest, bytes.byteLength, once(async () => crypto.createHash('sha256').update(bytes).digest('hex')));
  if (existing) return { name: existing, reused: true };
  const dir = await mkdirInside(library, dest);
  const tmp = tempPath(dir);
  await fs.promises.writeFile(tmp, bytes);
  return { name: `${dest}/${await settle(dir, tmp, fileName)}`, reused: false };
}

/**
 * A name as a folder name of a map's path: lower case, plain letters and digits, dashes; never the
 * sample map's `builtin-…` (`core/persistence.ts`).
 */
function folderSlug(name: string, fallback = 'map'): string {
  const s = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return /^[a-z0-9]/.test(s) && !s.startsWith('builtin-') ? s : `${fallback}-${s}`.replace(/-+$/, '');
}

/**
 * A new, empty map folder (E-106) for `name` in category `category` (relative to the maps folder,
 * '' for none): a free name, made at once so no other map takes it. Its path relative to the library.
 */
export async function newMapFolder(library: string, category: string, name: string): Promise<string> {
  const base = category ? `${inLibrary(MAPS_DIR)}/${category}` : inLibrary(MAPS_DIR);
  const slug = folderSlug(name);
  if (!isMapFile(`library/${base}/${slug}/${MAP_MAIN}`)) throw new Error(`Not a map category: ${category}`);
  // A category is no map: a map inside another would be lost with it.
  const parts = base.split('/');
  for (let i = 2; i <= parts.length; i++) {
    if (fs.existsSync(path.join(library, ...parts.slice(0, i), MAP_MAIN))) throw new Error(`A map, not a category: ${category}`);
  }
  // Made part by part, no folder on the way a link out of the library.
  const parent = await mkdirInside(library, base);
  for (let i = 1; ; i++) {
    const folder = i === 1 ? slug : `${slug}-${i}`;
    try {
      await fs.promises.mkdir(path.join(parent, folder));
      return `${base}/${folder}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
}

/**
 * A map's own picture or video (E-106): into map folder `folder` (relative to the library) as
 * `<storey>.ground.<ext>`, from a picked file or dropped bytes – never over a file there. Its name
 * relative to the library.
 */
export async function addMapGround(library: string, folder: string, storey: string, from: { src: string } | { fileName: string; bytes: Uint8Array }): Promise<string> {
  const fileName = 'src' in from ? path.basename(from.src) : from.fileName;
  const ext = path.extname(fileName).slice(1).toLowerCase();
  if (!(GROUND_EXTENSIONS as readonly string[]).includes(ext) || fileName !== path.basename(fileName)) throw new Error('Not a map picture');
  if (!isMapFile(`library/${folder}/${MAP_MAIN}`)) throw new Error(`Not a map folder: ${folder}`);
  // The storey names the file: a plain id only, never a path.
  const name = groundFileOf(storey, ext);
  if (!GROUND_FILE.test(name)) throw new Error(`Not a storey: ${storey}`);
  if ('bytes' in from && from.bytes.byteLength > MAX_DROP_BYTES) throw new Error('File too large');
  // The folder must be there already (`newMapFolder`), really inside the library.
  const dir = await fs.promises.realpath(path.join(library, ...folder.split('/')));
  if (!isInside(await fs.promises.realpath(library), dir)) throw new Error('Map folder outside the library');
  const tmp = tempPath(dir);
  try {
    if ('src' in from) await fs.promises.copyFile(from.src, tmp);
    else await fs.promises.writeFile(tmp, from.bytes);
  } catch (e) {
    await fs.promises.rm(tmp, { force: true });
    throw e;
  }
  // A picture there is never replaced.
  await place(tmp, path.join(dir, name));
  return `${folder}/${name}`;
}

/** A folder name the app makes below the asset, sound and handout folders: lower case, digits, dashes. */
const CONTENT_SEGMENT = /^[a-z0-9][a-z0-9_-]{0,79}$/;

/**
 * Moves a thing of the library into another folder of its type (E-107, DC-170 c): a map folder
 * (`maps/…/<map>`) into another category, or an asset, sound or handout (with its sidecar) or an asset
 * package (DC-172) into another folder of its type; a file also into or out of a package – under a free
 * name, never over anything, never through a link out of the library. Its new path relative to the
 * library.
 */
export async function moveInLibrary(library: string, from: string, toDir: string): Promise<string> {
  const realLibrary = await fs.promises.realpath(library);
  // Plain folder names only; and the thing really lies at `from` – no `..`, no link on the way.
  if (from.split('/').some((p) => p === '' || p === '.' || p === '..' || p.includes('\\'))) throw new Error(`Path not allowed: ${from}`);
  const source = path.join(realLibrary, ...from.split('/'));
  const st = await fs.promises.lstat(source);
  if (st.isSymbolicLink() || toRel(realLibrary, await fs.promises.realpath(source)) !== from) throw new Error(`Not in the library: ${from}`);
  const map = st.isDirectory() && isMapFile(`library/${from}/${MAP_MAIN}`) && fs.existsSync(path.join(source, MAP_MAIN));
  const creature = st.isDirectory() && !map && [CREATURE_MAIN, CHARACTER_MAIN].some((m) => thingKindOf(`library/${from}/${m}`) && fs.existsSync(path.join(source, m)));
  const pkg = st.isDirectory() && from.startsWith('assets/') && fs.existsSync(path.join(source, ASSET_MAIN));
  if (creature) {
    // A creature or character into another folder of creatures, a player's folder or `_unassigned` (DC-171).
    const parts = toDir.split('/');
    const ok = (parts[0] === 'creatures' && (parts[1] === 'monsters' || parts[1] === 'npcs') && parts.length <= 9) || (parts[0] === 'players' && parts.length === 2);
    if (!ok || parts.slice(1).some((p) => !THING_SEGMENT.test(p))) throw new Error(`Not a folder for creatures: ${toDir}`);
    for (let i = 2; i <= parts.length; i++) {
      const at = path.join(realLibrary, ...parts.slice(0, i));
      if (fs.existsSync(path.join(at, CREATURE_MAIN)) || fs.existsSync(path.join(at, CHARACTER_MAIN))) throw new Error(`A creature, not a folder: ${toDir}`);
    }
    if (parts[0] === 'players' && parts[1] !== UNASSIGNED_PLAYER && !fs.existsSync(path.join(realLibrary, ...parts, PLAYER_MAIN))) throw new Error(`Not a player: ${toDir}`);
  } else if (map) {
    // Into a category: a folder of maps, never a map, never the map itself.
    const parts = toDir.split('/');
    if (!isMapFile(`library/${toDir}/x/${MAP_MAIN}`) && toDir !== inLibrary(MAPS_DIR)) throw new Error(`Not a map category: ${toDir}`);
    if (toDir === from || toDir.startsWith(`${from}/`)) throw new Error('A map cannot go into itself');
    for (let i = 2; i <= parts.length; i++) if (fs.existsSync(path.join(library, ...parts.slice(0, i), MAP_MAIN))) throw new Error(`A map, not a category: ${toDir}`);
  } else {
    const top = from.split('/')[0]!;
    if (!(st.isFile() || pkg) || !CONTENT_DIRS.some((d) => d === `library/${top}`) || from.endsWith(SIDECAR_SUFFIX) || from.endsWith(`/${ASSET_MAIN}`)) throw new Error(`Not a file to move: ${from}`);
    const parts = toDir.split('/');
    if (parts[0] !== top || parts.slice(1).some((p) => !CONTENT_SEGMENT.test(p)) || parts.length > 10) throw new Error(`Not a folder of its type: ${toDir}`);
    if (pkg && (toDir === from || toDir.startsWith(`${from}/`))) throw new Error('A package cannot go into itself');
    // Into a package (DC-172) only a file, and only into the package itself – never below it.
    for (let i = 2; i <= parts.length; i++) {
      if (!fs.existsSync(path.join(realLibrary, ...parts.slice(0, i), ASSET_MAIN))) continue;
      if (pkg || i < parts.length) throw new Error(`A package, not a folder: ${toDir}`);
    }
  }
  const dir = await mkdirInside(library, toDir);
  const base = path.basename(source);
  // A free name: the file's and its sidecar's both free.
  const folder = map || creature || pkg;
  const name = freeName(dir, base, (n) => fs.existsSync(path.join(dir, n)) || (!folder && fs.existsSync(path.join(dir, n + SIDECAR_SUFFIX))));
  const dest = path.join(dir, name);
  // Already there: nothing moves.
  if (path.dirname(source) === dir) return from;
  await fs.promises.rename(source, dest);
  if (!folder && fs.existsSync(source + SIDECAR_SUFFIX)) {
    try {
      await fs.promises.rename(source + SIDECAR_SUFFIX, dest + SIDECAR_SUFFIX);
    } catch (e) {
      // Never a file without its sidecar (its id): back where it was.
      await fs.promises.rename(dest, source);
      throw e;
    }
  }
  return `${toDir}/${name}`;
}

/**
 * A new, empty folder for a creature or character (DC-171) in `parent` (relative to the library: a
 * folder of `creatures/monsters`, `creatures/npcs`, or a player's folder or `players/_unassigned`), for
 * a player (`parent` `players`), or for an asset package (a folder of `assets/`, DC-172): named after
 * `name`, free, made at once. Never inside a creature's or character's folder or a package, never
 * through a link out of the library. Its path relative to the library.
 */
export async function newThingFolder(library: string, parent: string, name: string): Promise<string> {
  const parts = parent.split('/');
  if (parts[0] === 'assets') return newPackageFolder(library, parts, name);
  const okParent =
    (parts[0] === 'creatures' && (parts[1] === 'monsters' || parts[1] === 'npcs') && parts.length <= 9) ||
    (parts[0] === 'players' && parts.length <= 2);
  if (!okParent || parts.slice(1).some((p) => !THING_SEGMENT.test(p))) throw new Error(`Not a folder for creatures or players: ${parent}`);
  for (let i = 2; i <= parts.length; i++) {
    const at = path.join(library, ...parts.slice(0, i));
    if (fs.existsSync(path.join(at, CREATURE_MAIN)) || fs.existsSync(path.join(at, CHARACTER_MAIN))) throw new Error(`A creature, not a folder: ${parent}`);
  }
  return freeFolder(library, parent, folderSlug(name, parts[0] === 'players' ? 'player' : 'creature'));
}

/** A new folder for an asset package (DC-172) in folder `parts` of the assets: never inside a package. */
async function newPackageFolder(library: string, parts: readonly string[], name: string): Promise<string> {
  if (parts.length > 9 || parts.slice(1).some((p) => !CONTENT_SEGMENT.test(p))) throw new Error(`Not a folder for assets: ${parts.join('/')}`);
  for (let i = 2; i <= parts.length; i++) if (fs.existsSync(path.join(library, ...parts.slice(0, i), ASSET_MAIN))) throw new Error(`A package, not a folder: ${parts.join('/')}`);
  return freeFolder(library, parts.join('/'), folderSlug(name, 'asset'));
}

/** A new folder `<slug>` (or `<slug>-2` …) in `parent`, made at once; never through a link out of the library. */
async function freeFolder(library: string, parent: string, slug: string): Promise<string> {
  const dir = await mkdirInside(library, parent);
  for (let i = 1; ; i++) {
    const folder = i === 1 ? slug : `${slug}-${i}`;
    try {
      await fs.promises.mkdir(path.join(dir, folder));
      return `${parent}/${folder}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
}

/**
 * A creature's or character's token or portrait (DC-171): into its folder (relative to the library) as
 * `token.<ext>` / `portrait.<ext>`, from a picked file – replacing the one it had. Its file name.
 */
export async function setThingImage(library: string, folder: string, which: 'token' | 'portrait', src: string): Promise<string> {
  const ext = path.extname(src).slice(1).toLowerCase();
  const name = `${which}.${ext}`;
  if (!THING_IMAGE.test(name)) throw new Error('Not a picture');
  const main = fs.existsSync(path.join(library, ...folder.split('/'), CREATURE_MAIN)) ? CREATURE_MAIN : CHARACTER_MAIN;
  if (!['creature', 'character'].includes(thingKindOf(`library/${folder}/${main}`) ?? '')) throw new Error(`Not a creature folder: ${folder}`);
  const dir = await fs.promises.realpath(path.join(library, ...folder.split('/')));
  if (!isInside(await fs.promises.realpath(library), dir)) throw new Error('Creature folder outside the library');
  const tmp = tempPath(dir);
  try {
    await fs.promises.copyFile(src, tmp);
    // The one it had, of any type, goes; the new one takes its place.
    for (const d of await fs.promises.readdir(dir)) if (d !== name && d.startsWith(`${which}.`) && THING_IMAGE.test(d)) await fs.promises.rm(path.join(dir, d), { force: true });
    await fs.promises.rename(tmp, path.join(dir, name));
  } finally {
    await fs.promises.rm(tmp, { force: true });
  }
  return name;
}

/**
 * A sound of an asset package's own (DC-172): copied from a picked file into the package's folder
 * (relative to the library) under a free name. Its file name.
 */
export async function addPackageSound(library: string, folder: string, src: string): Promise<string> {
  const parts = folder.split('/');
  if (parts[0] !== 'assets' || parts.length < 2 || parts.slice(1).some((p) => !CONTENT_SEGMENT.test(p))) throw new Error(`Not a package: ${folder}`);
  const ext = path.extname(src).slice(1).toLowerCase();
  if (!AUDIO_EXTENSIONS.includes(ext)) throw new Error('Not a sound');
  const dir = await fs.promises.realpath(path.join(library, ...parts));
  if (!isInside(await fs.promises.realpath(library), dir) || !(await fs.promises.lstat(path.join(dir, ASSET_MAIN))).isFile()) throw new Error(`Not a package: ${folder}`);
  const tmp = tempPath(dir);
  try {
    await fs.promises.copyFile(src, tmp);
    return await settle(dir, tmp, path.basename(src));
  } finally {
    await fs.promises.rm(tmp, { force: true });
  }
}

/** A hidden file name in a library folder for a copy being written (random: imports may run at once). */
function tempPath(dir: string): string {
  return path.join(dir, `.dc-import-${crypto.randomUUID()}${TEMP_SUFFIX}`);
}

const TEMP_SUFFIX = '.tmp';

/**
 * Gives a finished copy its free name: linked (never replaces a file), or – where the volume has
 * no hard links (exFAT, FAT, many network shares) – renamed after checking the name is free.
 * The copy is never left half in the library, and the temporary file goes in either case.
 */
async function settle(dir: string, tmp: string, fileName: string): Promise<string> {
  const name = freeName(dir, fileName);
  await place(tmp, path.join(dir, name));
  return name;
}

/** Puts finished copy `tmp` at `dest`, never over a file there; the temporary file goes in either case. */
async function place(tmp: string, dest: string): Promise<void> {
  try {
    await fs.promises.link(tmp, dest);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== 'ENOTSUP' && code !== 'EPERM' && code !== 'EXDEV' && code !== 'EOPNOTSUPP' && code !== 'ENOSYS') {
      await fs.promises.rm(tmp, { force: true });
      throw e;
    }
    if (fs.existsSync(dest)) {
      await fs.promises.rm(tmp, { force: true });
      throw new Error('The name was taken meanwhile');
    }
    await fs.promises.rename(tmp, dest);
    return;
  }
  await fs.promises.rm(tmp, { force: true });
}

/** Temporary files a crashed import left in folder `dir` (hidden, so they never showed). */
export async function sweepTemporary(dir: string): Promise<void> {
  const names = await fs.promises.readdir(dir).catch(() => [] as string[]);
  await Promise.all(names.filter((n) => n.startsWith('.dc-import-') && n.endsWith(TEMP_SUFFIX)).map((n) => fs.promises.rm(path.join(dir, n), { force: true })));
}

const KEY = /^[a-f0-9]{16,64}$/;
const MAX_THUMB_BYTES = 512 * 1024;

function isThumbImage(b: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  const png = b[0] === 0x89 && ascii(1, 4) === 'PNG';
  const webp = ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  return b.byteLength >= 12 && (png || webp);
}

/**
 * Thumbnails of library files, on this device only (app data folder, E-27): made by the DM
 * window, stored and read here by key. Only PNG and WebP images of limited size are kept.
 */
export class ThumbCache {
  constructor(private readonly dir: string) {}

  private file(key: string): string {
    if (!KEY.test(key)) throw new Error('Bad thumbnail key');
    return path.join(this.dir, `${key}.img`);
  }

  async read(key: string): Promise<Uint8Array | null> {
    const file = this.file(key);
    try {
      return new Uint8Array(await fs.promises.readFile(file));
    } catch {
      return null;
    }
  }

  async write(key: string, bytes: Uint8Array): Promise<void> {
    const file = this.file(key);
    if (bytes.byteLength > MAX_THUMB_BYTES || !isThumbImage(bytes)) throw new Error('Not a thumbnail');
    await fs.promises.mkdir(this.dir, { recursive: true });
    // Written aside, then renamed: a broken thumbnail is never kept.
    await fs.promises.writeFile(`${file}.tmp`, bytes);
    await fs.promises.rename(`${file}.tmp`, file);
  }
}

/* ---------- Pack import (DC-040b) ---------- */

export interface PackFolder {
  /** Path inside the pack, `/`-separated; '' is the pack folder itself. */
  path: string;
  /** Asset files directly in it. */
  files: number;
  bytes: number;
}

export interface PackScan {
  name: string;
  folders: PackFolder[];
}

interface PackEntry {
  folder: string;
  packPath: string;
  abs: string;
  size: number;
}

/**
 * Every folder of a pack and its asset files. Hidden files and folders, sidecars, other file
 * types and links are left out – a link could lead out of the pack.
 */
async function walkPack(dir: string): Promise<{ folders: PackFolder[]; files: PackEntry[] }> {
  const folders: PackFolder[] = [];
  const files: PackEntry[] = [];
  const visit = async (rel: string): Promise<void> => {
    const here: PackFolder = { path: rel, files: 0, bytes: 0 };
    folders.push(here);
    const abs = rel ? path.join(dir, ...rel.split('/')) : dir;
    const names = (await fs.promises.readdir(abs)).sort();
    for (const name of names) {
      if (name.startsWith('.')) continue;
      const full = path.join(abs, name);
      const st = await fs.promises.lstat(full).catch(() => null);
      if (!st || st.isSymbolicLink()) continue;
      const childRel = rel ? `${rel}/${name}` : name;
      if (st.isDirectory()) await visit(childRel);
      else if (st.isFile() && !name.endsWith(SIDECAR_SUFFIX) && ASSET_EXTENSIONS.includes(path.extname(name).slice(1).toLowerCase())) {
        here.files++;
        here.bytes += st.size;
        files.push({ folder: rel, packPath: childRel, abs: full, size: st.size });
      }
    }
  };
  await visit('');
  folders.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { folders, files };
}

/** What the DM chooses from: the pack's name and its folders with their asset files. */
export async function scanPack(dir: string): Promise<PackScan> {
  return { name: path.basename(dir), folders: (await walkPack(dir)).folders };
}

/** The library's files of the asset and sound folders by size, with their hashes once needed: finds equal files fast in large imports. */
class LibraryIndex {
  private bySize = new Map<number, string[]>();
  private hashes = new Map<string, string>();

  private constructor(private readonly library: string) {}

  static async load(library: string): Promise<LibraryIndex> {
    const index = new LibraryIndex(library);
    for (const dir of CONTENT_DIRS) for (const f of await filesUnder(library, inLibrary(dir))) index.note(f.name, f.size);
    return index;
  }

  note(name: string, size: number, hash?: string): void {
    this.bySize.set(size, [...(this.bySize.get(size) ?? []), name]);
    if (hash) this.hashes.set(name, hash);
  }

  async find(size: number, hash: () => Promise<string>): Promise<string | null> {
    for (const name of this.bySize.get(size) ?? []) {
      let h = this.hashes.get(name);
      if (!h) {
        h = await sha256(path.join(this.library, name));
        this.hashes.set(name, h);
      }
      if (h === (await hash())) return name;
    }
    return null;
  }
}

/** Copies a file into folder `dir` under a free name: aside first, then linked, so a crash or cancel leaves no half file. */
async function copyIn(dir: string, src: string, fileName: string): Promise<string> {
  const tmp = tempPath(dir);
  try {
    await fs.promises.copyFile(src, tmp);
  } catch (e) {
    await fs.promises.rm(tmp, { force: true });
    throw e;
  }
  return settle(dir, tmp, fileName);
}

export interface PackFile {
  /** Path inside the pack. */
  packPath: string;
  /** Path relative to the library. */
  name: string;
  reused: boolean;
}

export interface PackRun {
  onProgress(done: number, total: number, packPath: string): void;
  /** Asked before each file: true stops the import (files already copied stay). */
  cancelled(): boolean;
}

/**
 * Copies the asset files of the chosen folders (only folders the scan found) into the library,
 * one by one, each where its type belongs: an equal file is reused, a taken name gets a free one.
 * On an error it stops and says which file failed – the files copied before it are returned (they
 * are in the library).
 */
export async function importPack(dir: string, library: string, chosen: readonly string[], run: PackRun): Promise<{ files: PackFile[]; failed: string | null }> {
  const { folders, files } = await walkPack(dir);
  const known = new Set(folders.map((f) => f.path));
  for (const f of chosen) if (!known.has(f)) throw new Error('Not a folder of the pack');
  const wanted = new Set(chosen);
  const todo = files.filter((f) => wanted.has(f.folder)).sort((a, b) => (a.packPath < b.packPath ? -1 : 1));
  const index = await LibraryIndex.load(library);
  const swept = new Set<string>();
  const out: PackFile[] = [];
  for (const f of todo) {
    if (run.cancelled()) break;
    let hashed: string | null = null;
    const hash = once(async () => (hashed = await sha256(f.abs)));
    try {
      const existing = await index.find(f.size, hash);
      if (existing) out.push({ packPath: f.packPath, name: existing, reused: true });
      else {
        const dest = destinationOf(path.basename(f.abs), false);
        const dir = await mkdirInside(library, dest);
        if (!swept.has(dest)) {
          await sweepTemporary(dir);
          swept.add(dest);
        }
        const name = `${dest}/${await copyIn(dir, f.abs, path.basename(f.abs))}`;
        // Hashed only when an equal size made it necessary: no second read of every new file.
        index.note(name, f.size, hashed ?? undefined);
        out.push({ packPath: f.packPath, name, reused: false });
      }
    } catch {
      return { files: out, failed: f.packPath };
    }
    run.onProgress(out.length, todo.length, f.packPath);
  }
  return { files: out, failed: null };
}
