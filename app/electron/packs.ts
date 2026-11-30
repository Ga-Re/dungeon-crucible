/**
 * Packs (E-102, docs/KARTENEDITOR-DATEIEN.md §4): folders of pictures kept in their own order – in
 * the root folder under `library/packs/<pack>/`, or anywhere else when the DM added the folder with
 * "Paket hinzufügen". Pack folders outside the root folder are only read (scan, asset protocol),
 * never written; the DM's choice of them is a device setting in the app's data folder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isInside } from './files';

/** Pictures and videos a pack may hold. */
const PACK_FILE = /\.(webp|png|jpe?g|webm|mp4)$/i;
/** Safety limits of a scan: deeper folders and more files are left out. */
const MAX_DEPTH = 32;
export const MAX_PACK_FILES = 500_000;

export interface PackScan {
  /** Paths inside the pack, `/`-separated, sorted. */
  files: string[];
  /** The pack's own `pack.json`, if it brings one. */
  manifest: string | null;
}

/**
 * The pictures and videos of a pack folder: recursive, by name only (no file is opened). Hidden
 * entries and links are skipped – a link could lead out of the folder.
 */
export async function scanPackFolder(dir: string): Promise<PackScan> {
  const files: string[] = [];
  const walk = async (abs: string, rel: string, depth: number): Promise<void> => {
    if (depth > MAX_DEPTH || files.length >= MAX_PACK_FILES) return;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(abs, e.name), r, depth + 1);
      else if (e.isFile() && PACK_FILE.test(e.name) && files.length < MAX_PACK_FILES) files.push(r);
    }
  };
  await walk(dir, '', 0);
  let manifest: string | null = null;
  try {
    manifest = await fs.promises.readFile(path.join(dir, 'pack.json'), 'utf8');
  } catch {
    /* none */
  }
  return { files: files.sort(), manifest };
}

/** The pack folders outside the root folder the DM added on this device (real paths). */
export class PackRegistry {
  private folders: string[] = [];

  constructor(private readonly file: string) {}

  /** Reads the device setting; folders that are gone (an unplugged drive) stay listed but are not served. */
  async load(): Promise<void> {
    try {
      const raw: unknown = JSON.parse(await fs.promises.readFile(this.file, 'utf8'));
      this.folders = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && path.isAbsolute(x)) : [];
    } catch {
      this.folders = [];
    }
  }

  list(): string[] {
    return [...this.folders];
  }

  /** Adds a folder (its real path); false when it is not a folder. */
  async add(dir: string): Promise<boolean> {
    let real: string;
    try {
      real = await fs.promises.realpath(dir);
      if (!(await fs.promises.stat(real)).isDirectory()) return false;
    } catch {
      return false;
    }
    if (!this.folders.includes(real)) {
      this.folders.push(real);
      await this.save();
    }
    return true;
  }

  async remove(dir: string): Promise<void> {
    this.folders = this.folders.filter((f) => f !== dir);
    await this.save();
  }

  /** Whether a real path lies in one of the added folders. */
  allows(real: string): boolean {
    return this.folders.some((f) => isInside(f, real));
  }

  private async save(): Promise<void> {
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    await fs.promises.writeFile(this.file, JSON.stringify(this.folders, null, 2));
  }
}

/** A starter-set file: `<kind>/<name>[.<n>].webp` as the app ships it. */
const STARTER_PATH = /^(terrain|patterns|walls|openings|paths|materials)\/[a-z0-9-]+(\.\d+)?\.webp$/;
const MAX_STARTER_BYTES = 8 * 1024 * 1024;

/**
 * Writes starter-set files into the pack folder `packDir` (E-102): only well-formed paths, and never
 * over a file that is there. The paths written.
 */
export async function installStarterFiles(packDir: string, files: readonly { path: string; data: Uint8Array }[]): Promise<string[]> {
  const written: string[] = [];
  for (const f of files) {
    if (!STARTER_PATH.test(f.path) || f.data.byteLength > MAX_STARTER_BYTES) throw new Error(`Not a starter file: ${f.path}`);
    const target = path.join(packDir, ...f.path.split('/'));
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    try {
      // `wx`: fails when the file is there – the DM's file stays.
      await fs.promises.writeFile(target, f.data, { flag: 'wx' });
      written.push(f.path);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    }
  }
  return written;
}
