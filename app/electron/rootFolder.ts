/**
 * The root folder: one folder (often in a synced location) holding the global library and the
 * campaigns.
 *
 *   <root>/library/          one folder per type (E-106): maps/ (a folder per map), assets/, audio/,
 *                            handouts/ (files with sidecars `<file>.dm.json`), textures/, creatures/,
 *                            players/, and packs/ in their own order (E-102); packs elsewhere the DM
 *                            added are only read
 *   <root>/campaigns/<slug>/ one folder per campaign
 *   <root>/.trash/<time>/    deleted files, restorable
 *
 * The root is chosen only through the native folder dialog (or the saved device setting) and is
 * stored in the app's data folder, never in the root. Pages pass paths relative to the root;
 * every access is confined to it (no absolute paths, no `..`, no way out through symbolic links).
 */
import { app, dialog, type BrowserWindow } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { CampaignListEntry, ExportResult, ImportResultInfo, LibraryEntry, LibraryImport, PackImportResult, PackProgress, PackScanInfo, RootInfo, TexturePack, TexturePackScan, PackAddResult } from '../src/platform/desktop-api';
import { installStarterFiles, packFolderRefusal, PackRegistry, scanPackFolder } from './packs';
import { trashPaths, writeMapData } from './mapData';
import { ArchiveError, CAMPAIGN_FILE_NAME, campaignSlug, freeName, importArchive, writeArchive } from './archive';
import { ASSET_EXTENSIONS, AUDIO_EXTENSIONS, addBytesToLibrary, addPackageSound, addFileToLibrary, addMapGround, importPack, listLibrary, moveInLibrary, newMapFolder, newThingFolder, scanPack, setThingImage } from './library';
import { LIBRARY_DIRS, THING_IMAGE } from '../src/platform/library-layout';
import { GROUND_EXTENSIONS } from '../src/platform/map-data';
import { folderName, isInside, listFilesIn, safeJoin, toRel, writeAtomic } from './files';

const SETTINGS_FILE = 'settings.json';

export class RootFolder {
  private root: string | null = null;
  /** Pack folders outside the root the DM added on this device (E-102). */
  private readonly addedPacks = new PackRegistry(path.join(app.getPath('userData'), 'packs.json'));

  /** Reads the saved root (device setting). A root that is gone counts as none. */
  async load(): Promise<void> {
    await this.addedPacks.load();
    try {
      const s: unknown = JSON.parse(await fs.promises.readFile(this.settingsFile(), 'utf8'));
      const r = (s as { root?: unknown }).root;
      if (typeof r === 'string' && (await isDir(r))) this.root = await fs.promises.realpath(r);
    } catch {
      this.root = null;
    }
    if (this.root) await libraryFolders(this.root).catch(() => undefined);
  }

  private settingsFile(): string {
    return path.join(app.getPath('userData'), SETTINGS_FILE);
  }

  private suggested(): string {
    return path.join(app.getPath('documents'), 'Dungeon Crucible');
  }

  info(): RootInfo {
    return { root: this.root, suggested: this.suggested() };
  }

  /**
   * Sets the root: the suggested folder (created if needed) or one the user picks. Creates
   * `library/` and `campaigns/` in it.
   */
  async choose(win: BrowserWindow, useSuggested: boolean): Promise<RootInfo | null> {
    let folder: string;
    if (useSuggested) {
      folder = this.suggested();
    } else {
      const r = await dialog.showOpenDialog(win, { title: 'Folder for Dungeon Crucible', defaultPath: this.root ?? this.suggested(), properties: ['openDirectory', 'createDirectory'] });
      if (r.canceled || !r.filePaths[0]) return null;
      folder = r.filePaths[0];
    }
    await libraryFolders(folder);
    await fs.promises.mkdir(path.join(folder, 'campaigns'), { recursive: true });
    this.root = await fs.promises.realpath(folder);
    await writeAtomic(this.settingsFile(), JSON.stringify({ root: this.root }, null, 2));
    return this.info();
  }

  private requireRoot(): string {
    if (!this.root) throw new Error('No root folder');
    return this.root;
  }

  /**
   * An absolute path for `rel` inside the root. The deepest part that exists must really be
   * inside the root, so a symbolic link cannot lead out of it.
   */
  private async confined(rel: string): Promise<string> {
    const root = this.requireRoot();
    const abs = safeJoin(root, rel);
    let probe = abs;
    for (;;) {
      try {
        const real = await fs.promises.realpath(probe);
        if (real !== root && !isInside(root, real)) throw new Error(`Path not allowed: ${rel}`);
        return abs;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        const up = path.dirname(probe);
        if (up === probe) throw e;
        probe = up;
      }
    }
  }

  /* ---------- files (paths relative to the root) */

  async readText(rel: string): Promise<string> {
    return fs.promises.readFile(await this.confined(rel), 'utf8');
  }

  async writeText(rel: string, content: string): Promise<void> {
    return writeAtomic(await this.confined(rel), content);
  }

  async listFiles(dir: string): Promise<string[]> {
    const root = this.requireRoot();
    return listFilesIn(root, dir === '' || dir === '.' ? root : await this.confined(dir));
  }

  absolutePath(rel: string): Promise<string> {
    return this.confined(rel);
  }

  /**
   * Whether a page may load this absolute file through the asset protocol: pictures, videos and
   * sounds of the library only – never a JSON file (E-106, DM 2026-12-01).
   */
  async allowsAsset(absPath: string): Promise<string | null> {
    if (!this.root) return null;
    try {
      const real = await fs.promises.realpath(absPath);
      if (!MEDIA.test(real)) return null;
      // Of creatures and players only their tokens and portraits (E-106, DC-171): their stat blocks never.
      const lib = path.join(this.root, 'library');
      const guarded = [path.join(lib, 'creatures'), path.join(lib, 'players')].some((d) => isInside(d, real));
      if (guarded && !THING_IMAGE.test(path.basename(real))) return null;
      // The library, and pack folders the DM added (read only, E-102).
      return isInside(path.join(this.root, 'library'), real) || this.addedPacks.allows(real) ? real : null;
    } catch {
      return null;
    }
  }

  /* ---------- Packs (E-102) ---------- */

  /** The packs: folders in `library/packs/` and folders the DM added; each named by its folder (made unique). */
  async listTexturePacks(): Promise<TexturePack[]> {
    const out: TexturePack[] = [];
    const taken = new Set<string>();
    const named = (dir: string) => {
      const base = path.basename(dir);
      let name = base;
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} (${i})`;
      taken.add(name.toLowerCase());
      return name;
    };
    if (this.root) {
      const packsDir = path.join(this.root, 'library', 'packs');
      const entries = await fs.promises.readdir(packsDir, { withFileTypes: true }).catch(() => [] as fs.Dirent[]);
      for (const e of entries.filter((x) => x.isDirectory() && !x.name.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name))) {
        const dir = path.join(packsDir, e.name);
        out.push({ name: named(dir), dir, external: false, present: true });
      }
    }
    for (const dir of this.addedPacks.list()) out.push({ name: named(dir), dir, external: true, present: await isDir(dir) });
    return out;
  }

  /** Scans a pack listed by `listTexturePacks` – no other folder. */
  async scanTexturePack(dir: string): Promise<TexturePackScan> {
    const known = (await this.listTexturePacks()).some((p) => p.dir === dir);
    if (!known) throw new Error('Not a pack');
    return scanPackFolder(dir);
  }

  /**
   * "Paket hinzufügen": a folder picked in the system dialog becomes a pack – unless it is refused
   * (see `packFolderRefusal`) or a pack of that name is there already (references go by name).
   */
  async addTexturePack(win: BrowserWindow): Promise<PackAddResult> {
    const r = await dialog.showOpenDialog(win, { title: 'Add pack', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return 'cancelled';
    let real: string;
    try {
      real = await fs.promises.realpath(r.filePaths[0]);
    } catch {
      return 'cancelled';
    }
    const refusal = packFolderRefusal(real, this.root, app.getPath('userData'));
    if (refusal) return refusal;
    const name = path.basename(real).toLowerCase();
    if ((await this.listTexturePacks()).some((p) => p.name.toLowerCase() === name)) return 'nameTaken';
    return (await this.addedPacks.add(real)) ? 'added' : 'cancelled';
  }

  async removeTexturePack(dir: string): Promise<void> {
    await this.addedPacks.remove(dir);
  }

  /** Writes the starter set's files the pack `Grundset` does not have (E-102); the paths written. */
  async installStarterPack(files: readonly { path: string; data: Uint8Array }[]): Promise<string[]> {
    const root = this.requireRoot();
    const packDir = path.join(root, 'library', 'packs', 'Grundset');
    await fs.promises.mkdir(packDir, { recursive: true });
    // Never through a link out of the root folder.
    if (!isInside(await fs.promises.realpath(root), await fs.promises.realpath(packDir))) throw new Error('Pack folder outside the root');
    return installStarterFiles(packDir, files);
  }

  /** Writes a file of a map's data folder (E-102, DC-146): see `mapData.ts`. */
  async writeMapData(mapFile: string, name: string, data: Uint8Array): Promise<void> {
    return writeMapData(this.requireRoot(), mapFile, name, data);
  }

  /**
   * Moves a file (and, unless told not to, its sidecar) to `.trash/<time>/<same path>`, never
   * overwriting – a map file with its data folder (its painted ground, E-102).
   */
  async trash(rel: string, withSidecar = true): Promise<void> {
    const root = this.requireRoot();
    const src = await this.confined(rel);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const base = path.join(root, '.trash', stamp);
    for (const relPath of trashPaths(rel, withSidecar)) {
      // Source and target from the same path; the siblings share the confined file's folder. A link is
      // moved, not followed.
      const from = relPath === rel ? src : safeJoin(root, relPath);
      if (!(await present(from))) continue;
      const dest = safeJoin(base, relPath);
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await fs.promises.rename(from, dest);
    }
  }

  /* ---------- campaigns */

  /** Campaign folders (those with a manifest), with the manifest's last change. */
  async listCampaigns(): Promise<CampaignListEntry[]> {
    const dir = path.join(this.requireRoot(), 'campaigns');
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const out: CampaignListEntry[] = [];
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      try {
        const st = await fs.promises.stat(path.join(dir, e.name, CAMPAIGN_FILE_NAME));
        out.push({ slug: e.name, modifiedAt: st.mtimeMs });
      } catch {
        /* no manifest: not a campaign */
      }
    }
    return out;
  }

  /** A new, empty campaign folder named after `name` (a free name under `campaigns/`). */
  async createCampaign(name: string): Promise<string> {
    const dir = path.join(this.requireRoot(), 'campaigns');
    await fs.promises.mkdir(dir, { recursive: true });
    const slug = freeName(dir, campaignSlug(name));
    await fs.promises.mkdir(path.join(dir, slug));
    return slug;
  }

  /** Moves a whole campaign folder to the trash. */
  async trashCampaign(slug: string): Promise<void> {
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) throw new Error('Not a campaign');
    await this.trash(`campaigns/${slug}`);
  }

  /* ---------- library */

  /**
   * Picks a sound and puts it into the library among the ambience or, with `sfx`, the sound effects.
   * A file the library already has (same content) is not copied again; a taken name gets a free one.
   */
  async importAudio(win: BrowserWindow, sfx: boolean): Promise<LibraryImport | null> {
    const root = this.requireRoot();
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Audio', extensions: AUDIO_EXTENSIONS }] });
    const src = r.filePaths[0];
    if (r.canceled || !src) return null;
    return this.libraryImport(await addFileToLibrary(path.join(root, 'library'), src, sfx));
  }

  /** A new folder for a creature, character, player (DC-171) or asset package (DC-172) in `parent`, relative to the root: its path. */
  async createThingFolder(parent: string, name: string): Promise<string> {
    return `library/${await newThingFolder(path.join(this.requireRoot(), 'library'), inLibrary(parent), name)}`;
  }

  /** Picks a picture as the token or portrait of the creature or character in `folder` (DC-171); its file name, or null: cancelled. */
  async pickThingImage(win: BrowserWindow, folder: string, which: 'token' | 'portrait'): Promise<string | null> {
    const library = path.join(this.requireRoot(), 'library');
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    const src = r.filePaths[0];
    if (r.canceled || !src) return null;
    return setThingImage(library, inLibrary(folder), which, src);
  }

  /** Picks a sound as one of the asset package's own in `folder` (DC-172), relative to the root; its file name, or null: cancelled. */
  async pickPackageSound(win: BrowserWindow, folder: string): Promise<string | null> {
    const library = path.join(this.requireRoot(), 'library');
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Audio', extensions: AUDIO_EXTENSIONS }] });
    const src = r.filePaths[0];
    if (r.canceled || !src) return null;
    return addPackageSound(library, inLibrary(folder), src);
  }

  /** Moves a map folder or a file of the library into folder `toDir` of its type (E-107): its new path, relative to the root. */
  async moveInLibrary(rel: string, toDir: string): Promise<string> {
    return `library/${await moveInLibrary(path.join(this.requireRoot(), 'library'), inLibrary(rel), inLibrary(toDir))}`;
  }

  /** A new, empty map folder for `name` in `category` (E-106; '' none): its path relative to the root. */
  async createMapFolder(category: string, name: string): Promise<string> {
    return `library/${await newMapFolder(path.join(this.requireRoot(), 'library'), category, name)}`;
  }

  /**
   * Picks a picture or video and makes it storey `storey`'s ground of a new map folder in
   * `category` named after the file (E-106); null: cancelled.
   */
  async importMapGround(win: BrowserWindow, category: string, storey: string): Promise<LibraryImport | null> {
    const library = path.join(this.requireRoot(), 'library');
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Maps', extensions: [...GROUND_EXTENSIONS] }] });
    const src = r.filePaths[0];
    if (r.canceled || !src) return null;
    const name = path.basename(src, path.extname(src));
    const folder = await newMapFolder(library, category, name);
    try {
      return { ...this.libraryImport({ name: await addMapGround(library, folder, storey, { src }), reused: false }), name };
    } catch (e) {
      // No empty map folder stays behind.
      await fs.promises.rmdir(path.join(library, ...folder.split('/'))).catch(() => undefined);
      throw e;
    }
  }

  /** A picture or video dropped on the map catalog as storey `storey`'s ground of map folder `folder` (made by `createMapFolder`), from its bytes. */
  async importDroppedMapGround(folder: string, storey: string, fileName: string, bytes: Uint8Array): Promise<LibraryImport> {
    return this.libraryImport({ name: await addMapGround(path.join(this.requireRoot(), 'library'), inLibrary(folder), storey, { fileName, bytes }), reused: false });
  }

  private libraryImport(added: { name: string; reused: boolean }): LibraryImport {
    const abs = path.join(this.requireRoot(), 'library', ...added.name.split('/'));
    return { relPath: toRel(this.requireRoot(), abs), absPath: abs, reused: added.reused };
  }

  /** The library's files with their sidecars, in one go (Asset Vault, DC-040). */
  async listLibrary(): Promise<LibraryEntry[]> {
    return listLibrary(path.join(this.requireRoot(), 'library'));
  }

  /** Picks any number of asset files and puts them into the library. */
  async importAssets(win: BrowserWindow): Promise<LibraryImport[]> {
    const root = this.requireRoot();
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Assets', extensions: ASSET_EXTENSIONS }] });
    if (r.canceled) return [];
    const out: LibraryImport[] = [];
    for (const src of r.filePaths) out.push(this.libraryImport(await addFileToLibrary(path.join(root, 'library'), src)));
    return out;
  }

  /** Packs the DM picked this session: token → folder (DC-040b). The window never sends a path. */
  private packs = new Map<string, { dir: string; cancelled: boolean }>();

  /** Picks a pack folder in the native dialog and lists its folders. */
  async pickPack(win: BrowserWindow): Promise<PackScanInfo | null> {
    this.requireRoot();
    const r = await dialog.showOpenDialog(win, { title: 'Import asset pack', properties: ['openDirectory'] });
    const dir = r.filePaths[0];
    if (r.canceled || !dir) return null;
    const scan = await scanPack(dir);
    const token = crypto.randomUUID();
    this.packs.set(token, { dir, cancelled: false });
    return { token, ...scan };
  }

  /** Imports the chosen folders of a picked pack, reporting progress; stops when cancelled. */
  async importPack(token: string, folders: string[], progress: (p: PackProgress) => void): Promise<PackImportResult> {
    const root = this.requireRoot();
    const pack = this.packs.get(token);
    if (!pack) throw new Error('Unknown pack');
    pack.cancelled = false;
    const files = await importPack(pack.dir, path.join(root, 'library'), folders, {
      onProgress: (done, total, file) => progress({ token, done, total, file }),
      cancelled: () => pack.cancelled,
    });
    return { files: files.files.map((f) => ({ packPath: f.packPath, relPath: `library/${f.name}`, reused: f.reused })), failed: files.failed };
  }

  cancelPack(token: string): void {
    const pack = this.packs.get(token);
    if (pack) pack.cancelled = true;
  }

  /** Puts a file dropped on the DM window into the library (its bytes, under its own name). */
  async importDropped(fileName: string, bytes: Uint8Array): Promise<LibraryImport> {
    return this.libraryImport(await addBytesToLibrary(path.join(this.requireRoot(), 'library'), fileName, bytes));
  }

  /* ---------- archives */

  /** Writes a campaign as .zip where the user picks; `libraryFiles` empty: campaign data only. */
  async exportArchive(win: BrowserWindow, slug: string, name: string, libraryFiles: string[]): Promise<ExportResult | null> {
    const root = this.requireRoot();
    const r = await dialog.showSaveDialog(win, {
      title: 'Export campaign',
      defaultPath: path.join(app.getPath('documents'), `${folderName(name)}.zip`),
      filters: [{ name: 'Campaign archive', extensions: ['zip'] }],
    });
    if (r.canceled || !r.filePath) return null;
    if (isInside(root, path.resolve(r.filePath))) return { ok: false, error: 'insideRoot' };
    try {
      // Paths below the library only (files and map folders, E-106); `writeArchive` refuses anything else.
      const files = await writeArchive(await this.confined(`campaigns/${slug}`), path.join(root, 'library'), libraryFiles.filter((f) => f.startsWith('library/')).map((f) => f.slice('library/'.length)), r.filePath);
      return { ok: true, file: r.filePath, files };
    } catch {
      return { ok: false, error: 'failed' };
    }
  }

  /** Imports a campaign archive into the root (campaign under `campaigns/`, files into the library). */
  async importArchive(win: BrowserWindow): Promise<ImportResultInfo | null> {
    const root = this.requireRoot();
    const r = await dialog.showOpenDialog(win, { title: 'Import campaign', properties: ['openFile'], filters: [{ name: 'Campaign archive', extensions: ['zip'] }] });
    const zip = r.filePaths[0];
    if (r.canceled || !zip) return null;
    try {
      const res = await importArchive(zip, root);
      return { ok: true, slug: res.slug, library: res.library };
    } catch (e) {
      return { ok: false, error: e instanceof ArchiveError ? e.code : 'failed' };
    }
  }
}

/** Whether anything (a file, a folder, a link) is at `p`. */
async function present(p: string): Promise<boolean> {
  try {
    await fs.promises.lstat(p);
    return true;
  } catch {
    return false;
  }
}

/** A folder path relative to the root as relative to the library; an error for one outside it. */
function inLibrary(rel: string): string {
  if (!rel.startsWith('library/')) throw new Error(`Not a library folder: ${rel}`);
  return rel.slice('library/'.length);
}

/** Pictures, videos and sounds: all the asset protocol serves. */
const MEDIA = /\.(png|jpe?g|webp|gif|mp4|webm|mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i;

/** The library and its type folders (E-106) in root folder `root`. */
async function libraryFolders(root: string): Promise<void> {
  for (const dir of Object.values(LIBRARY_DIRS)) await fs.promises.mkdir(path.join(root, ...dir.split('/')), { recursive: true });
}

async function isDir(p: string): Promise<boolean> {
  try {
    return (await fs.promises.stat(p)).isDirectory();
  } catch {
    return false;
  }
}
