/**
 * The texture library (E-102, DC-144): the packs – in `library/packs/` and folders the DM added with
 * "Paket hinzufügen" – and the DM's own textures in `library/textures/` (DC-173), by kind and subkind. The DM's settings of a pack live in
 * `library/packs/<name>.pack.json`. The starter set becomes the pack "Grundset" on first start;
 * a newer app only adds the files the pack never had.
 */
import { readDocument } from '../core/documents';
import { PackSettingsSchema, packContent, packEntries, packRefParts, STARTER_PACK, type PackArt, type PackEntry, type PackItem, type PackSettings, type PackSettingsFile } from '../core/packs';
import { absolutePath, addTexturePack, assetUrl, installStarterPack, isDesktop, listFiles, listLibrary, listTexturePacks, readText, removeTexturePack, scanTexturePack, trashFile } from '../platform/bridge';
import type { PackAddResult, TexturePack } from '../platform/desktop-api';
import type { MessageKey } from '../i18n/en';
import { assetUrlFor } from '../platform/asset-url';
import { STARTER_FILES, STARTER_MOVED, STARTER_VERSION } from '../textures/builtin';
import { readDoc, writeDoc } from './campaign';
import { emit, log, state } from './store';
import { noteListing } from './libraryIndex';
import { LIBRARY_DIRS } from '../platform/library-layout';

export interface TextureLibrary {
  packs: TexturePack[];
  entries: PackEntry[];
  /** What the packs hold besides textures (DC-173): assets, sounds, handouts, shown live in the Vault. */
  content: PackItem[];
  /** The `pack.json` each pack brings (its defaults), by pack name. */
  manifests: Record<string, string | null>;
  loading: boolean;
}


const settingsPath = (pack: string) => `library/packs/${pack}.pack.json`;
const packDir = `library/packs/${STARTER_PACK}`;

/** The DM's settings of a pack, else what the pack brings, else none. */
async function settingsOf(pack: string, manifest: string | null): Promise<PackSettingsFile | null> {
  const own = await readDoc(settingsPath(pack), 'pack', PackSettingsSchema, { quiet: true });
  if (own) return own;
  if (manifest) {
    const r = readDocument('pack', PackSettingsSchema, manifest);
    if (r.ok) return r.value;
  }
  return null;
}

const NONE: PackSettings = { rules: [], files: {} };

/** Reads every pack anew. */
export async function refreshTextures(): Promise<void> {
  if (!isDesktop() || !state.root?.root) return;
  state.textures = { ...state.textures, loading: true };
  emit();
  try {
    const packs = await listTexturePacks();
    const entries: PackEntry[] = [];
    const content: PackItem[] = [];
    const manifests: Record<string, string | null> = {};
    for (const p of packs.filter((x) => x.present)) {
      try {
        const scan = await scanTexturePack(p.dir);
        manifests[p.name] = scan.manifest;
        const settings = (await settingsOf(p.name, scan.manifest)) ?? NONE;
        // One by one: a pack may hold more files than a call takes arguments.
        for (const e of packEntries(p.name, scan.files, settings)) entries.push(e);
        for (const c of packContent(p.name, scan.files, settings)) content.push(c);
      } catch {
        log('log.packUnreadable', { pack: p.name });
      }
    }
    // The DM's own textures (DC-173): referred to by their paths – by id in the files (E-107).
    const listed = await listLibrary();
    await noteListing(listed);
    for (const e of ownTextures(listed.filter((x) => !x.badName).map((x) => `library/${x.name}`))) entries.push(e);
    state.textures = { packs, entries, content, manifests, loading: false };
  } catch {
    state.textures = { ...state.textures, loading: false };
    log('log.packsUnreadable');
  }
  emit();
  // The Vault shows the packs' content and the library's assets adjusting it (DC-173): read again.
  await (await import('./vault')).refreshVault();
}

/**
 * The DM's own textures among library paths `paths` (`library/textures/<kind>/<subkind>/…`, DC-173):
 * kind and subkind by their folders; WebP preferred. Pack `''`, the reference their path.
 */
export function ownTextures(paths: readonly string[]): PackEntry[] {
  const own = paths.filter((p) => p.startsWith(`${LIBRARY_DIRS.textures}/`)).map((p) => p.slice('library/'.length));
  return packEntries('', own, NONE).map((e) => ({ ...e, ref: `library/${e.path}`, path: `library/${e.path}` }));
}

/**
 * Where a file of the library or of a pack lies (DC-173): a `pack:<Pack>/<path>` reference in its
 * pack's folder, anything else as the root folder has it.
 */
export async function mediaPath(rel: string): Promise<string> {
  const ref = packRefParts(rel);
  if (!ref) return absolutePath(rel);
  const pack = state.textures.packs.find((p) => p.name === ref.pack && p.present);
  if (!pack) throw new Error(`No pack ${ref.pack}`);
  return `${pack.dir}/${ref.path}`;
}

/** The URL of a file of the library or of a pack (see `mediaPath`). */
export async function mediaUrl(rel: string): Promise<string> {
  return assetUrl(await mediaPath(rel));
}

/** The URL a texture is loaded from. */
export function textureUrl(entry: Pick<PackEntry, 'pack' | 'path'>): string | null {
  // The DM's own (DC-173): from the library.
  if (!entry.pack) return state.root?.root ? assetUrlFor(`${state.root.root}/${entry.path}`) : null;
  const pack = state.textures.packs.find((p) => p.name === entry.pack);
  return pack ? assetUrlFor(`${pack.dir}/${entry.path}`) : null;
}

/**
 * The starter set as the pack "Grundset" (E-102): files the pack never had are put there – never over
 * a file, and never again after the DM deleted one.
 */
export async function ensureStarterPack(): Promise<void> {
  if (!isDesktop() || !state.root?.root) return;
  const settings = await readDoc(settingsPath(STARTER_PACK), 'pack', PackSettingsSchema, { quiet: true });
  // Settings there but unreadable (broken, newer app): nothing is put there, the DM's deletions would come back.
  if (!settings && (await exists(settingsPath(STARTER_PACK)))) return;
  const installed = new Set(settings?.installed ?? []);
  // The first set's files (by kind only) move to the new layout (DC-173): put there anew, the old one
  // to the trash; one the DM had deleted stays away.
  const old = [...installed].filter((p) => STARTER_MOVED.has(p));
  // What lies in the first layout's folders now; not known (unreadable): nothing moves this time.
  const there = new Set<string>();
  try {
    for (const dir of new Set([...STARTER_MOVED.keys()].map((p) => p.slice(0, p.lastIndexOf('/'))))) {
      for (const f of await listFiles(`${packDir}/${dir}`)) there.add(f.slice(packDir.length + 1));
    }
  } catch {
    log('log.starterPackFailed');
    return;
  }
  const leaving: string[] = [];
  for (const p of old) {
    installed.delete(p);
    if (there.has(p)) leaving.push(p);
    else installed.add(STARTER_MOVED.get(p)!);
  }
  // Left behind by a move that stopped before its old files went: they go now.
  for (const p of there) if (STARTER_MOVED.has(p) && !old.includes(p) && installed.has(STARTER_MOVED.get(p)!)) leaving.push(p);
  const missing = STARTER_FILES.filter((f) => !installed.has(f.path));
  if (!missing.length && !leaving.length && !old.length) return;
  try {
    for (let i = 0; i < missing.length; i += 25) {
      const batch = await Promise.all(
        missing.slice(i, i + 25).map(async (f) => {
          const res = await fetch(f.url);
          if (!res.ok) throw new Error(`${f.path}: ${res.status}`);
          return { path: f.path, data: new Uint8Array(await res.arrayBuffer()) };
        }),
      );
      await installStarterPack(batch);
    }
    const base = settings ?? { kind: 'pack' as const, schemaVersion: 1 as const, rules: [], files: {} };
    const next: PackSettingsFile = {
      ...base,
      // The DM's kind for a single file follows it to its new place.
      files: Object.fromEntries(Object.entries(base.files).map(([p, v]) => [STARTER_MOVED.get(p) ?? p, v])),
      origin: { source: 'Dungeon Crucible', version: STARTER_VERSION },
      installed: [...installed, ...missing.map((f) => f.path)].sort(),
    };
    await writeDoc(settingsPath(STARTER_PACK), PackSettingsSchema, next);
    for (const p of leaving) await trashFile(`${packDir}/${p}`, false).catch(() => undefined);
  } catch {
    log('log.starterPackFailed');
  }
}

/** Starter set first, then every pack: what the app does once a root folder is there. */
export async function loadTextureLibrary(): Promise<void> {
  await ensureStarterPack();
  await refreshTextures();
}

async function exists(rel: string): Promise<boolean> {
  try {
    await readText(rel);
    return true;
  } catch {
    return false;
  }
}

/** Why a folder was not added, for the DM (E-102). */
const ADD_REFUSED: Partial<Record<PackAddResult, MessageKey>> = {
  nameTaken: 'log.packNameTaken',
  drive: 'log.packRefusedDrive',
  containsRoot: 'log.packRefusedRoot',
  containsAppData: 'log.packRefusedAppData',
  insideRoot: 'log.packRefusedInside',
  badName: 'log.packRefusedName',
};

/** "Paket hinzufügen": a folder the DM picks becomes a pack – or the log says why not. */
export async function addPack(): Promise<void> {
  try {
    const r = await addTexturePack();
    const refused = ADD_REFUSED[r];
    if (refused) log(refused);
    if (r === 'added') await refreshTextures();
  } catch {
    log('log.packAddFailed');
  }
  emit();
}

/** Forgets a pack the DM added; its files stay where they are. */
export async function removePack(dir: string): Promise<void> {
  try {
    await removeTexturePack(dir);
  } catch {
    log('log.packRemoveFailed');
  }
  await refreshTextures();
}

/** Sets the kind of one picture of a pack (an asset leaves the texture library); the pack's own rules are kept. */
export async function setTextureArt(entry: Pick<PackEntry, 'pack' | 'path'>, art: PackArt): Promise<void> {
  // The DM's own textures (DC-173) have their kind by their folder; no pack settings for them.
  if (!entry.pack) return;
  try {
    const current: PackSettingsFile = (await settingsOf(entry.pack, state.textures.manifests[entry.pack] ?? null)) ?? { kind: 'pack', schemaVersion: 1, rules: [], files: {} };
    await writeDoc(settingsPath(entry.pack), PackSettingsSchema, { ...current, files: { ...current.files, [entry.path]: { art } } });
  } catch {
    log('log.packSettingsFailed', { pack: entry.pack });
  }
  await refreshTextures();
}
