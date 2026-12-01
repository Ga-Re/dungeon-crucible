/**
 * Campaigns as archives (.zip), streamed so large maps and videos never sit in memory whole.
 *
 * Layout:
 *   campaign/…                     the campaign folder (campaign.dm.json, scenes/, …)
 *   library/<path>                 optional: library files the campaign uses, at their paths (E-106),
 *                                  sidecars included
 *   library/maps/<…>/<map>/<file>  a map folder it uses: map.json, picture, painted ground, storey pictures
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
import { mkdirInside, SIDECAR_SUFFIX } from './files';
import { GROUND_FILE, isMapFile, isMapFolderFile, MAP_DATA_MAX_BYTES, MAP_MAIN, MAPS_DIR } from '../src/platform/map-data';
import { isRef } from '../src/core/refs';
import { THING_IMAGE, THING_SEGMENT, thingKindOf } from '../src/platform/library-layout';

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
  /** Archive file name → path in the library of a file outside the map folders. */
  library: Map<string, string>;
  /** Archive file name → a map folder's file: the folder (relative to the library) and the file's name. */
  mapData: Map<string, { map: string; file: string }>;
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

/**
 * A library file an archive may bring (E-106): one of the assets, sounds or handouts at any depth, a
 * creature's, character's or player's file, or a file at the top – no hidden part, no pack.
 */
function libraryFile(rel: string): boolean {
  const parts = rel.split('/');
  if (parts.some((p) => p.startsWith('.'))) return false;
  // Creatures, characters and players (DC-171): their main files and pictures only.
  if (parts[0] === 'creatures' || parts[0] === 'players') return thingKindOf(`library/${rel}`) !== null || (THING_IMAGE.test(parts.at(-1)!) && parts.slice(1, -1).every((p) => THING_SEGMENT.test(p)));
  return parts.length === 1 || (['assets', 'audio', 'handouts'].includes(parts[0]!) && parts.length <= 12);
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
  const mapData = new Map<string, { map: string; file: string }>();
  if (files.some((f) => f.rel === `campaign/${CAMPAIGN_FILE_NAME}`)) {
    for (const f of files) {
      if (f.rel.startsWith('campaign/')) campaign.set(f.name, f.rel.slice('campaign/'.length));
      else if (f.rel.startsWith(`${MAPS_DIR}/`)) {
        // A map folder's own files (fixed names, E-106); anything else in it is not ours and is left out.
        const dir = f.rel.slice(0, f.rel.lastIndexOf('/'));
        const file = f.rel.slice(dir.length + 1);
        if (isMapFile(`${dir}/${MAP_MAIN}`) && isMapFolderFile(file) && (file === MAP_MAIN || GROUND_FILE.test(file) || f.size <= MAP_DATA_MAX_BYTES)) mapData.set(f.name, { map: dir.slice('library/'.length), file });
      } else if (f.rel.startsWith('library/') && libraryFile(f.rel.slice('library/'.length))) library.set(f.name, f.rel.slice('library/'.length));
    }
    // A map inside another map's folder is not ours: it would be lost with that one.
    const folders = new Set([...mapData.values()].filter((d) => d.file === MAP_MAIN).map((d) => d.map));
    for (const [name, d] of mapData) if ([...folders].some((f) => d.map.startsWith(`${f}/`))) mapData.delete(name);
    return { campaign, library, mapData, totalBytes };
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
  return { campaign, library, mapData, totalBytes };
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

/** A map folder's content (E-106): two maps are the same only when all their files are. */
async function mapContent(dir: string): Promise<string> {
  const parts: string[] = [];
  for (const f of await mapFolderFiles(dir)) parts.push(`${f}:${await sha256(path.join(dir, f))}`);
  return parts.join('|');
}

/** Media files are renamed on a clash (their references are rewritten); other files keep the library's copy. */
const MEDIA = /\.(png|jpe?g|webp|gif|mp4|webm|mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i;

/**
 * Imports a campaign archive into the root folder: the campaign into `campaigns/<free slug>/`,
 * library files into `library/` at their paths (same content: not copied again; a media file with
 * the same path but other content: renamed, and the references to it rewritten; other files: the
 * library's own copy wins), map folders as a whole (E-106: the same map is not copied again; one
 * with the same path but other content gets a free folder name, and references follow it).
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
    const inWork = (kind: string, rel: string) => path.join(work, kind, ...rel.split('/'));
    for (const e of entries) {
      const c = plan.campaign.get(e.fileName);
      if (c !== undefined) await extract(e, inWork('campaign', c));
      const l = plan.library.get(e.fileName);
      if (l !== undefined) await extract(e, inWork('library', l));
      const d = plan.mapData.get(e.fileName);
      if (d !== undefined) await extract(e, inWork('maps', `${d.map}/${d.file}`));
    }

    // Library files: media first, so their sidecars can follow them.
    const libraryDir = path.join(rootDir, 'library');
    await fs.promises.mkdir(libraryDir, { recursive: true });
    const inLibrary = (rel: string) => path.join(libraryDir, ...rel.split('/'));
    const result: ImportResult['library'] = { added: 0, reused: 0, renamed: 0, kept: 0 };
    /** Library paths renamed on import: files exactly, map folders with everything below them. */
    const renames = new Map<string, string>();
    /** What was renamed and carried an id gets one of its own (E-107): by its old path from the root (a file, a map folder). */
    const ids = new Map<string, string>();
    const reused = new Set<string>();
    const names = [...plan.library.values()];
    for (const name of names.filter((n) => !n.endsWith(SIDECAR_SUFFIX))) {
      const src = inWork('library', name);
      // Its folder made inside the library only, never through a link out of it.
      const dest = name.includes('/') ? path.join(await mkdirInside(libraryDir, name.slice(0, name.lastIndexOf('/'))), path.basename(name)) : inLibrary(name);
      if (!fs.existsSync(dest)) {
        await fs.promises.rename(src, dest);
        result.added++;
      } else if ((await sha256(src)) === (await sha256(dest))) {
        reused.add(name);
        result.reused++;
        // A creature's picture is named by its file in its folder: never renamed, the library's own wins.
      } else if (MEDIA.test(name) && !/^(creatures|players)\//.test(name)) {
        const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
        const free = freeName(path.dirname(dest), path.basename(name));
        await fs.promises.rename(src, path.join(path.dirname(dest), free));
        renames.set(name, dir ? `${dir}/${free}` : free);
        result.renamed++;
      } else {
        result.kept++;
      }
    }
    for (const name of names.filter((n) => n.endsWith(SIDECAR_SUFFIX))) {
      const base = name.slice(0, -SIDECAR_SUFFIX.length);
      // A file the library already had keeps its own sidecar.
      if (reused.has(base)) continue;
      const target = renames.has(base) ? `${renames.get(base)!}${SIDECAR_SUFFIX}` : name;
      const dest = target.includes('/') ? path.join(await mkdirInside(libraryDir, target.slice(0, target.lastIndexOf('/'))), path.basename(target)) : inLibrary(target);
      if (fs.existsSync(dest)) {
        result.kept++;
        continue;
      }
      // A renamed file is another thing than the library's of that name: an id of its own.
      if (renames.has(base)) await renewId(inWork('library', name), `library/${base}`, ids);
      await fs.promises.rename(inWork('library', name), dest);
    }
    // Map folders (E-106): where each goes is decided first – the same map is not copied again, one
    // with other content gets a free folder name – then their files follow every rename.
    const folders = [...new Set([...plan.mapData.values()].map((d) => d.map))].filter((f) => fs.existsSync(inWork('maps', `${f}/${MAP_MAIN}`)));
    const target = new Map<string, string | null>();
    // Folders already given to a map of this archive: taken, though not there yet.
    const planned = new Set<string>();
    const taken = (folder: string) => planned.has(folder) || present(inLibrary(folder));
    // A folder of the archive itself first keeps its name, so `crypt-2` is not given to a renamed `crypt`.
    const own = new Set(folders.filter((f) => !present(inLibrary(f))));
    for (const folder of folders) {
      const dest = inLibrary(folder);
      if (own.has(folder) && !planned.has(folder)) {
        target.set(folder, folder);
        planned.add(folder);
      } else if (!planned.has(folder) && (await mapContent(inWork('maps', folder))) === (await mapContent(dest))) {
        target.set(folder, null);
        result.reused++;
      } else {
        const parentRel = folder.slice(0, folder.lastIndexOf('/'));
        const free = freeName(path.dirname(dest), path.basename(dest), (n) => taken(`${parentRel}/${n}`) || own.has(`${parentRel}/${n}`));
        const now = `${parentRel}/${free}`;
        target.set(folder, now);
        planned.add(now);
        renames.set(folder, now);
        result.renamed++;
      }
    }
    // Every renamed map's new id first: a map may lie on the picture of one renamed after it.
    for (const [folder, now] of target) if (now !== null && now !== folder) await renewId(path.join(inWork('maps', folder), MAP_MAIN), `library/${folder}`, ids);
    for (const [folder, now] of target) {
      if (now === null) continue;
      const from = inWork('maps', folder);
      if (renames.size > 0) await rewriteFile(path.join(from, MAP_MAIN), referenceMap(renames), ids);
      // Its parent made inside the library only, never through a link out of it.
      const parent = await mkdirInside(libraryDir, now.slice(0, now.lastIndexOf('/')));
      await fs.promises.rename(from, path.join(parent, path.basename(now)));
      if (now === folder) result.added++;
    }

    // The campaign, with references to renamed library files and maps rewritten.
    if (renames.size > 0) await rewriteReferences(path.join(work, 'campaign'), renames, ids);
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

async function readManifestName(file: string): Promise<string | null> {
  try {
    const name: unknown = JSON.parse(await fs.promises.readFile(file, 'utf8'))?.name;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  } catch {
    return null;
  }
}

/** The library paths renamed on import, as paths from the root: a file and its sidecar, a map folder with all below it. */
function referenceMap(renames: Map<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [from, to] of renames) {
    map.set(`library/${from}`, `library/${to}`);
    map.set(`library/${from}${SIDECAR_SUFFIX}`, `library/${to}${SIDECAR_SUFFIX}`);
  }
  return map;
}

/** `v` with a renamed path – or a path inside a renamed folder – rewritten. */
function renamed(v: string, map: Map<string, string>): string {
  const exact = map.get(v);
  if (exact !== undefined) return exact;
  for (const [from, to] of map) if (v.startsWith(`${from}/`)) return `${to}${v.slice(from.length)}`;
  return v;
}

/** A new id (as `newId` in `src/core/documents.ts` makes them). */
function freshId(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return `l-${[...crypto.randomBytes(8)].map((b) => alphabet[b % alphabet.length]).join('')}`;
}

/** The JSON file `file` (a map's `map.json`, a sidecar) with a new id if it had one; noted by `oldPath`. */
async function renewId(file: string, oldPath: string, ids: Map<string, string>): Promise<void> {
  try {
    const json = JSON.parse(await fs.promises.readFile(file, 'utf8')) as Record<string, unknown>;
    if (typeof json.id !== 'string') return;
    const id = freshId();
    await fs.promises.writeFile(file, JSON.stringify({ ...json, id }, null, 2));
    ids.set(oldPath, id);
  } catch {
    /* not JSON: no id */
  }
}

/** The new id of what lay at `oldPath` (a file, or something in a map folder), if it got one. */
function renewedId(oldPath: string, ids: Map<string, string>): string | undefined {
  const exact = ids.get(oldPath);
  if (exact !== undefined) return exact;
  for (const [from, id] of ids) if (oldPath.startsWith(`${from}/`)) return id;
  return undefined;
}

/**
 * A JSON file with every string that is a renamed library path rewritten – a reference by id (E-107)
 * to something renamed also gets its new id; not JSON: left alone.
 */
async function rewriteFile(file: string, map: Map<string, string>, ids: Map<string, string> = new Map()): Promise<void> {
  const walk = (v: unknown): unknown => {
    if (isRef(v)) {
      const path = renamed(v.path, map);
      return path === v.path ? v : { id: renewedId(v.path, ids) ?? v.id, path };
    }
    if (typeof v === 'string') return renamed(v, map);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  try {
    const json: unknown = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    await fs.promises.writeFile(file, JSON.stringify(walk(json), null, 2));
  } catch {
    /* not JSON: leave it */
  }
}

async function rewriteReferences(dir: string, renames: Map<string, string>, ids: Map<string, string>): Promise<void> {
  const map = referenceMap(renames);
  for (const rel of await filesUnder(dir)) {
    if (rel.endsWith('.json')) await rewriteFile(path.join(dir, ...rel.split('/')), map, ids);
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

/** A map folder's own files (E-106): regular files of the fixed names; none for a link or nothing there. */
async function mapFolderFiles(dir: string): Promise<string[]> {
  try {
    if (!(await fs.promises.lstat(dir)).isDirectory()) return [];
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    return entries.filter((d) => d.isFile() && isMapFolderFile(d.name)).map((d) => d.name).sort();
  } catch {
    return [];
  }
}

/**
 * Writes a campaign folder as an archive, with `libraryFiles` (paths relative to the library: files,
 * whose sidecars come along, and map folders, with their own files – E-106) or campaign-only (`[]`).
 * Written to a temporary file first, so a failed export never leaves a broken archive. Returns the
 * number of files.
 */
export async function writeArchive(campaignDir: string, libraryDir: string, libraryFiles: readonly string[], zipFile: string): Promise<number> {
  const zip = new yazl.ZipFile();
  const compress = (name: string) => !MEDIA.test(name); // media is compressed already
  let count = 0;
  for (const rel of await filesUnder(campaignDir)) {
    zip.addFile(path.join(campaignDir, ...rel.split('/')), `campaign/${rel}`, { compress: compress(rel) });
    count++;
  }
  const added = new Set<string>();
  const add = (rel: string) => {
    if (added.has(rel)) return;
    zip.addFile(path.join(libraryDir, ...rel.split('/')), `library/${rel}`, { compress: compress(rel) });
    added.add(rel);
    count++;
  };
  for (const name of libraryFiles) {
    if (name.includes('\\') || name.split('/').some((p) => p === '' || p === '..' || p.startsWith('.'))) continue;
    // A map folder (E-106): its own files.
    if (isMapFile(`library/${name}/${MAP_MAIN}`)) {
      for (const f of await mapFolderFiles(path.join(libraryDir, ...name.split('/')))) add(`${name}/${f}`);
      continue;
    }
    for (const n of [name, `${name}${SIDECAR_SUFFIX}`]) {
      const st = await fs.promises.lstat(path.join(libraryDir, ...n.split('/'))).catch(() => null);
      if (st?.isFile()) add(n);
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
