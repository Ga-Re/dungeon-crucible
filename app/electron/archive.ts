/**
 * Campaigns as archives (.zip), streamed so large maps and videos never sit in memory whole.
 *
 * Layout:
 *   campaign/…                          the campaign folder (campaign.dm.json, scenes/, …)
 *   library/<file>                      optional: library files the campaign uses (flat, sidecars included)
 *   library/maps/<…>/<map>/<file>       optional: its maps, each a folder (E-104): the map file and the
 *                                       map's own files – pictures, weights, render pictures
 * Older archives (the campaign folder at the top, or in one top-level folder) are read as
 * campaign-only archives.
 *
 * An archive is untrusted: `planExtraction` accepts only plain files with relative paths (no
 * absolute paths, no `..`, no symbolic links), within size and count limits, and only when it
 * holds a campaign.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import yazl from 'yazl';
import { isInside, SIDECAR_SUFFIX, writeAtomic } from './files';
import { isMapFile, isMapOwnFile, MAP_FILE_NAME, mapDirOf, mapFileIn, mapFolderName, MAPS_DIR } from '../src/platform/map-data';

/** The campaign manifest (same name as `CAMPAIGN_FILE` in `src/core/sidecar.ts`). */
export const CAMPAIGN_FILE_NAME = 'campaign.dm.json';

export const ARCHIVE_LIMITS = {
  /** Total size of all files once extracted. */
  maxBytes: 32 * 1024 ** 3,
  maxEntries: 50_000,
};

export interface ArchiveEntryInfo {
  fileName: string;
  uncompressedSize: number;
  /** Unix mode from the archive (0 if unknown). */
  mode: number;
}

export interface ExtractionPlan {
  /** Archive file name → path inside the campaign folder. */
  campaign: Map<string, string>;
  /** Archive file name → file name in the library (flat). */
  library: Map<string, string>;
  /** Archive file name → a file of a map's folder: the folder (relative to the root, `library/maps/…`) and the file's name. */
  maps: Map<string, { dir: string; file: string }>;
  totalBytes: number;
}

export class ArchiveError extends Error {
  constructor(readonly code: 'notCampaign' | 'unsafe' | 'tooLarge' | 'targetNotEmpty') {
    super(code);
  }
}

/** Files that are packed by operating systems, not part of a campaign. */
function isJunk(rel: string): boolean {
  const parts = rel.split('/');
  return parts[0] === '__MACOSX' || parts.some((p) => p === '.DS_Store' || p === 'Thumbs.db');
}

const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;

/** Checks every entry and decides where each file goes. Throws `ArchiveError`. */
export function planExtraction(entries: readonly ArchiveEntryInfo[]): ExtractionPlan {
  if (entries.length > ARCHIVE_LIMITS.maxEntries) throw new ArchiveError('tooLarge');
  const files: { name: string; rel: string; size: number }[] = [];
  for (const e of entries) {
    const rel = e.fileName.replace(/\\/g, '/');
    if (rel.endsWith('/')) continue; // directory
    if (isJunk(rel)) continue;
    if (rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) throw new ArchiveError('unsafe');
    const parts = rel.split('/');
    if (parts.some((p) => p === '..' || p === '' || p === '.')) throw new ArchiveError('unsafe');
    if ((e.mode & S_IFMT) === S_IFLNK) throw new ArchiveError('unsafe');
    files.push({ name: e.fileName, rel, size: e.uncompressedSize });
  }
  const totalBytes = files.reduce((s, f) => s + f.size, 0);
  if (totalBytes > ARCHIVE_LIMITS.maxBytes) throw new ArchiveError('tooLarge');

  const campaign = new Map<string, string>();
  const library = new Map<string, string>();
  const maps = new Map<string, { dir: string; file: string }>();
  if (files.some((f) => f.rel === `campaign/${CAMPAIGN_FILE_NAME}`)) {
    for (const f of files) {
      if (f.rel.startsWith('campaign/')) campaign.set(f.name, f.rel.slice('campaign/'.length));
      // Library files are flat; deeper only maps – their map file and their own files (fixed names). Anything else is not ours and is left out.
      else if (/^library\/[^/]+$/.test(f.rel)) library.set(f.name, f.rel.slice('library/'.length));
      else if (f.rel.startsWith(`${MAPS_DIR}/`)) {
        const dir = f.rel.slice(0, f.rel.lastIndexOf('/'));
        const file = f.rel.slice(dir.length + 1);
        if (isMapFile(mapFileIn(dir)) && (file === MAP_FILE_NAME || isMapOwnFile(file))) maps.set(f.name, { dir, file });
      }
    }
    // A folder without its map file is no map: its files are left out.
    const withMapFile = new Set([...maps.values()].filter((m) => m.file === MAP_FILE_NAME).map((m) => m.dir));
    for (const [name, m] of maps) if (!withMapFile.has(m.dir)) maps.delete(name);
    return { campaign, library, maps, totalBytes };
  }
  // Older archives: the campaign at the top or in one top-level folder.
  let prefix: string | null = null;
  if (files.some((f) => f.rel === CAMPAIGN_FILE_NAME)) prefix = '';
  else {
    const tops = new Set(files.map((f) => f.rel.split('/')[0]!));
    const top = [...tops][0];
    if (tops.size === 1 && top && files.some((f) => f.rel === `${top}/${CAMPAIGN_FILE_NAME}`)) prefix = `${top}/`;
  }
  if (prefix === null) throw new ArchiveError('notCampaign');
  for (const f of files) if (f.rel.startsWith(prefix)) campaign.set(f.name, f.rel.slice(prefix.length));
  return { campaign, library, maps, totalBytes };
}

/* ---------------------------------------------------------------- zip reading */

function openZip(file: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false, decodeStrings: true, validateEntrySizes: true, strictFileNames: false }, (err, zip) => (err || !zip ? reject(err ?? new Error('zip')) : resolve(zip)));
  });
}

function readEntries(zip: yauzl.ZipFile): Promise<yauzl.Entry[]> {
  return new Promise((resolve, reject) => {
    const list: yauzl.Entry[] = [];
    zip.on('entry', (e: yauzl.Entry) => {
      list.push(e);
      if (list.length > ARCHIVE_LIMITS.maxEntries) {
        reject(new ArchiveError('tooLarge'));
        return;
      }
      zip.readEntry();
    });
    zip.on('end', () => resolve(list));
    zip.on('error', reject);
    zip.readEntry();
  });
}

function entryStream(zip: yauzl.ZipFile, e: yauzl.Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolve, reject) => zip.openReadStream(e, (err, s) => (err || !s ? reject(err ?? new Error('zip')) : resolve(s))));
}

function toInfo(e: yauzl.Entry): ArchiveEntryInfo {
  return { fileName: e.fileName, uncompressedSize: e.uncompressedSize, mode: (e.externalFileAttributes >>> 16) & 0xffff };
}

export async function sha256(file: string): Promise<string> {
  const h = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file) as AsyncIterable<Buffer>) h.update(chunk);
  return h.digest('hex');
}

/* ---------------------------------------------------------------- import */

export interface ImportResult {
  /** Folder name under `campaigns/`. */
  slug: string;
  library: { added: number; reused: number; renamed: number; kept: number };
}

/** A campaign name as a folder name (lowercase, see `documents.ts`). */
export function campaignSlug(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return s || 'campaign';
}

export function freeName(dir: string, name: string, taken: (name: string) => boolean = (n) => fs.existsSync(path.join(dir, n))): string {
  if (!taken(name)) return name;
  const ext = name.endsWith(SIDECAR_SUFFIX) ? '' : path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) if (!taken(`${stem}-${i}${ext}`)) return `${stem}-${i}${ext}`;
}

/** Whether anything (a file, a folder, a link) is at `p`. */
function present(p: string): boolean {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** A map's content: its map file and every file of its own – two maps are the same only when all of it is. */
async function mapContent(dir: string): Promise<string> {
  const parts: string[] = [];
  for (const f of await mapFolderFiles(dir)) parts.push(`${f}:${await sha256(path.join(dir, f))}`);
  return parts.join('|');
}

/** Media files are renamed on a clash (their references are rewritten); other files keep the library's copy. */
const MEDIA = /\.(png|jpe?g|webp|gif|mp4|webm|mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i;

/** The id in a map file, if it has one. */
async function mapIdIn(dir: string): Promise<string | null> {
  try {
    const id: unknown = JSON.parse(await fs.promises.readFile(path.join(dir, MAP_FILE_NAME), 'utf8'))?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

/** Every map folder under `dir` (absolute), by its path relative to `base` with `/`. */
async function mapFoldersUnder(dir: string, base: string): Promise<string[]> {
  const out: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  if (entries.some((e) => e.isFile() && e.name === MAP_FILE_NAME)) return [path.relative(base, dir).split(path.sep).join('/')];
  for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.')) out.push(...(await mapFoldersUnder(path.join(dir, e.name), base)));
  return out.sort();
}

function freshMapId(taken: (id: string) => boolean): string {
  for (;;) {
    const id = `map-${crypto.randomBytes(6).toString('hex').slice(0, 8)}`;
    if (!taken(id)) return id;
  }
}

/**
 * Imports a campaign archive into the root folder: the campaign into `campaigns/<free slug>/`,
 * library files into `library/` (same content: not copied again; a media file with the same name
 * but other content: renamed, and the campaign's references to it rewritten; other files: the
 * library's own copy wins). A map comes as its folder (E-104): one the library has with the same
 * content is not copied again; one with the same folder name but other content gets a free name –
 * and a new id, if a map of the library has its id – and the campaign and the maps that take their
 * picture from it follow.
 */
export async function importArchive(zipFile: string, rootDir: string): Promise<ImportResult> {
  const zip = await openZip(zipFile);
  const work = path.join(rootDir, `.import-${crypto.randomBytes(4).toString('hex')}`);
  try {
    const entries = await readEntries(zip);
    const plan = planExtraction(entries.map(toInfo));
    const extract = async (e: yauzl.Entry, dest: string) => {
      if (!dest.startsWith(work + path.sep)) throw new ArchiveError('unsafe');
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await pipeline(await entryStream(zip, e), fs.createWriteStream(dest, { flags: 'wx' }));
    };
    for (const e of entries) {
      const c = plan.campaign.get(e.fileName);
      if (c !== undefined) await extract(e, path.join(work, 'campaign', ...c.split('/')));
      const l = plan.library.get(e.fileName);
      if (l !== undefined) await extract(e, path.join(work, 'library', l));
      const m = plan.maps.get(e.fileName);
      if (m !== undefined) await extract(e, path.join(work, 'maps', ...m.dir.split('/'), m.file));
    }

    // Library files: media first, so their sidecars can follow them.
    const libraryDir = path.join(rootDir, 'library');
    await fs.promises.mkdir(libraryDir, { recursive: true });
    const result: ImportResult['library'] = { added: 0, reused: 0, renamed: 0, kept: 0 };
    const renames = new Map<string, string>();
    const reused = new Set<string>();
    const names = [...plan.library.values()];
    const media = names.filter((n) => !n.endsWith(SIDECAR_SUFFIX));
    for (const name of media) {
      const src = path.join(work, 'library', name);
      const dest = path.join(libraryDir, name);
      if (!present(dest)) {
        await fs.promises.rename(src, dest);
        result.added++;
      } else if (fs.statSync(dest).isFile() && (await sha256(src)) === (await sha256(dest))) {
        reused.add(name);
        result.reused++;
      } else if (MEDIA.test(name)) {
        const free = freeName(libraryDir, name);
        await fs.promises.rename(src, path.join(libraryDir, free));
        renames.set(name, free);
        result.renamed++;
      } else {
        result.kept++;
      }
    }
    for (const name of names.filter((n) => n.endsWith(SIDECAR_SUFFIX))) {
      const base = name.slice(0, -SIDECAR_SUFFIX.length);
      // A file the library already had keeps its own sidecar (its tags, its light …).
      if (reused.has(base)) continue;
      const target = renames.has(base) ? `${renames.get(base)!}${SIDECAR_SUFFIX}` : name;
      const dest = path.join(libraryDir, target);
      if (fs.existsSync(dest)) {
        result.kept++;
        continue;
      }
      await fs.promises.rename(path.join(work, 'library', name), dest);
    }

    // Maps (E-104), folder by folder. What the campaign and other maps name – a map's file, its id –
    // follows a map that had to take another folder name or id.
    const references = referenceMap(renames);
    const libraryIds = new Map<string, string>();
    for (const dir of await mapFoldersUnder(path.join(rootDir, ...MAPS_DIR.split('/')), rootDir)) {
      const id = await mapIdIn(path.join(rootDir, ...dir.split('/')));
      if (id) libraryIds.set(id, dir);
    }
    // A folder on the way to a map that is a link could lead out of the root: nothing is put through one.
    const realRoot = await fs.promises.realpath(rootDir);
    const inRoot = async (dir: string) => {
      await fs.promises.mkdir(dir, { recursive: true });
      const real = await fs.promises.realpath(dir);
      if (real !== path.join(realRoot, path.relative(rootDir, dir))) throw new ArchiveError('unsafe');
    };
    const coming = [...new Set([...plan.maps.values()].map((m) => m.dir))].sort();
    const placed: string[] = [];
    for (const dir of coming) {
      const src = path.join(work, 'maps', ...dir.split('/'));
      const dest = path.join(rootDir, ...dir.split('/'));
      const id = await mapIdIn(src);
      if (!present(dest)) {
        // The same id as a map elsewhere in the library, with the same content: that map is it.
        const twin = id ? libraryIds.get(id) : undefined;
        if (twin && (await mapContent(src)) === (await mapContent(path.join(rootDir, ...twin.split('/'))))) {
          references.set(mapFileIn(dir), mapFileIn(twin));
          result.reused++;
          continue;
        }
        await inRoot(path.dirname(dest));
        await fs.promises.rename(src, dest);
        placed.push(dir);
        result.added++;
        if (twin && id) references.set(id, await renewMapId(dest, (x) => libraryIds.has(x)));
        else if (id) libraryIds.set(id, dir);
        continue;
      }
      if (fs.existsSync(path.join(dest, MAP_FILE_NAME)) && (await mapContent(src)) === (await mapContent(dest))) {
        result.reused++;
        continue;
      }
      const parent = path.dirname(dest);
      await inRoot(parent);
      const taken = new Set(fs.readdirSync(parent).map((n) => n.toLowerCase()));
      const base = mapFolderName(path.basename(dest));
      let free = `${base} 2`;
      for (let i = 3; taken.has(free.toLowerCase()); i++) free = `${base} ${String(i)}`;
      const to = `${dir.slice(0, dir.lastIndexOf('/'))}/${free}`;
      await fs.promises.rename(src, path.join(parent, free));
      references.set(mapFileIn(dir), mapFileIn(to));
      placed.push(to);
      result.renamed++;
      if (id && libraryIds.has(id)) references.set(id, await renewMapId(path.join(parent, free), (x) => libraryIds.has(x)));
      else if (id) libraryIds.set(id, to);
    }
    // The maps that went in follow a map that got another id (they take their picture from it).
    if (references.size > 0) for (const dir of placed) await rewriteFile(path.join(rootDir, ...dir.split('/'), MAP_FILE_NAME), references, 'id');

    // The campaign, with references to renamed library files and maps rewritten.
    if (references.size > 0) await rewriteReferences(path.join(work, 'campaign'), references);
    const manifestName = await readManifestName(path.join(work, 'campaign', CAMPAIGN_FILE_NAME));
    const campaignsDir = path.join(rootDir, 'campaigns');
    await fs.promises.mkdir(campaignsDir, { recursive: true });
    const slug = freeName(campaignsDir, campaignSlug(manifestName ?? path.basename(zipFile, path.extname(zipFile))));
    await fs.promises.rename(path.join(work, 'campaign'), path.join(campaignsDir, slug));
    return { slug, library: result };
  } finally {
    zip.close();
    await fs.promises.rm(work, { recursive: true, force: true });
  }
}

/** Gives the map in `dir` a new id (it had one a map of the library has): the id written into its map file. */
async function renewMapId(dir: string, taken: (id: string) => boolean): Promise<string> {
  const file = path.join(dir, MAP_FILE_NAME);
  const json = JSON.parse(await fs.promises.readFile(file, 'utf8')) as Record<string, unknown>;
  const id = freshMapId(taken);
  await writeAtomic(file, JSON.stringify({ ...json, id }, null, 2));
  return id;
}

async function readManifestName(file: string): Promise<string | null> {
  try {
    const name: unknown = JSON.parse(await fs.promises.readFile(file, 'utf8'))?.name;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  } catch {
    return null;
  }
}

/** The library paths renamed on import, and their sidecars. */
function referenceMap(renames: Map<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [from, to] of renames) {
    map.set(`library/${from}`, `library/${to}`);
    map.set(`library/${from}${SIDECAR_SUFFIX}`, `library/${to}${SIDECAR_SUFFIX}`);
  }
  return map;
}

/**
 * A JSON file with every text that is a renamed path or id rewritten; not JSON: left alone. The
 * top-level field `keep` stays as it is (a map's own id is not a reference to another map).
 */
async function rewriteFile(file: string, map: Map<string, string>, keep?: string): Promise<void> {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return map.get(v) ?? v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  try {
    const json: unknown = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    const out = walk(json);
    if (keep && json && typeof json === 'object' && out && typeof out === 'object' && keep in json) (out as Record<string, unknown>)[keep] = (json as Record<string, unknown>)[keep];
    // A file that names nothing renamed stays as it is, byte for byte.
    if (JSON.stringify(out) !== JSON.stringify(json)) await writeAtomic(file, JSON.stringify(out, null, 2));
  } catch {
    /* not JSON: leave it */
  }
}

async function rewriteReferences(dir: string, map: Map<string, string>): Promise<void> {
  for (const rel of await filesUnder(dir)) {
    if (rel.endsWith('.json')) await rewriteFile(path.join(dir, ...rel.split('/')), map);
  }
}

/* ---------------------------------------------------------------- export */

/** All files under `dir` (no hidden files, no symbolic links), relative, sorted. */
export async function filesUnder(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...(await filesUnder(abs, base)));
    else if (d.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}

/** The files of a map's folder that are the map: its map file and its own files (regular files, fixed names); none for a link or nothing there. */
async function mapFolderFiles(dir: string): Promise<string[]> {
  try {
    if (!(await fs.promises.lstat(dir)).isDirectory()) return [];
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    return entries.filter((d) => d.isFile() && (d.name === MAP_FILE_NAME || isMapOwnFile(d.name))).map((d) => d.name).sort();
  } catch {
    return [];
  }
}

/**
 * Writes a campaign folder as an archive, with `libraryFiles` – paths relative to the root: files of
 * the flat library (their sidecars come along) and map files (their folders come along, E-104) –
 * or campaign-only (`[]`). Written to a temporary file first, so a failed export never leaves a
 * broken archive. Returns the number of files.
 */
export async function writeArchive(campaignDir: string, rootDir: string, libraryFiles: readonly string[], zipFile: string): Promise<number> {
  const zip = new yazl.ZipFile();
  const compress = (name: string) => !MEDIA.test(name); // media is compressed already
  let count = 0;
  for (const rel of await filesUnder(campaignDir)) {
    zip.addFile(path.join(campaignDir, ...rel.split('/')), `campaign/${rel}`, { compress: compress(rel) });
    count++;
  }
  const libraryDir = path.join(rootDir, 'library');
  const added = new Set<string>();
  for (const rel of libraryFiles) {
    const mapDir = mapDirOf(rel);
    if (mapDir) {
      if (added.has(mapDir)) continue;
      added.add(mapDir);
      const dir = path.join(rootDir, ...mapDir.split('/'));
      // Never through a linked folder: only what really lies in the library's maps is packed.
      const realMaps = await fs.promises.realpath(path.join(rootDir, ...MAPS_DIR.split('/'))).catch(() => null);
      const realDir = await fs.promises.realpath(dir).catch(() => null);
      if (!realMaps || !realDir || realMaps !== path.join(await fs.promises.realpath(rootDir), ...MAPS_DIR.split('/')) || !isInside(realMaps, realDir) || realDir === realMaps) continue;
      for (const f of await mapFolderFiles(dir)) {
        zip.addFile(path.join(dir, f), `${mapDir}/${f}`, { compress: compress(f) });
        count++;
      }
      continue;
    }
    const name = rel.replace(/^library\//, '');
    for (const n of [name, `${name}${SIDECAR_SUFFIX}`]) {
      if (added.has(n) || n.includes('/') || n.includes('\\') || n.startsWith('.')) continue;
      const file = path.join(libraryDir, n);
      if (!fs.existsSync(file)) continue;
      zip.addFile(file, `library/${n}`, { compress: compress(n) });
      added.add(n);
      count++;
    }
  }
  zip.end();
  const tmp = `${zipFile}.part`;
  try {
    await pipeline(zip.outputStream, fs.createWriteStream(tmp));
    await fs.promises.rename(tmp, zipFile);
  } catch (e) {
    await fs.promises.rm(tmp, { force: true });
    throw e;
  }
  return count;
}
