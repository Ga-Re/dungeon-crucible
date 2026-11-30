/**
 * The texture library (E-102, DC-144): the packs – in `library/packs/` and folders the DM added with
 * "Paket hinzufügen" – and their textures by kind. The DM's settings of a pack live in
 * `library/packs/<name>.pack.json`. The starter set becomes the pack "Grundset" on first start;
 * a newer app only adds the files the pack never had.
 */
import { readDocument } from '../core/documents';
import { PackSettingsSchema, packEntries, type PackArt, type PackEntry, type PackSettings, type PackSettingsFile } from '../core/packs';
import { addTexturePack, installStarterPack, isDesktop, listTexturePacks, removeTexturePack, scanTexturePack } from '../platform/bridge';
import type { TexturePack } from '../platform/desktop-api';
import { assetUrlFor } from '../platform/asset-url';
import { STARTER_FILES, STARTER_VERSION } from '../textures/builtin';
import { readDoc, writeDoc } from './campaign';
import { emit, log, state } from './store';

export interface TextureLibrary {
  packs: TexturePack[];
  entries: PackEntry[];
  loading: boolean;
}

export const STARTER_PACK = 'Grundset';

const settingsPath = (pack: string) => `library/packs/${pack}.pack.json`;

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
    for (const p of packs.filter((x) => x.present)) {
      try {
        const scan = await scanTexturePack(p.dir);
        entries.push(...packEntries(p.name, scan.files, (await settingsOf(p.name, scan.manifest)) ?? NONE));
      } catch {
        log('log.packUnreadable', { pack: p.name });
      }
    }
    state.textures = { packs, entries, loading: false };
  } catch {
    state.textures = { ...state.textures, loading: false };
    log('log.packsUnreadable');
  }
  emit();
}

/** The URL a texture is loaded from. */
export function textureUrl(entry: Pick<PackEntry, 'pack' | 'path'>): string | null {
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
  const installed = new Set(settings?.installed ?? []);
  const missing = STARTER_FILES.filter((f) => !installed.has(f.path));
  if (!missing.length) return;
  try {
    for (let i = 0; i < missing.length; i += 25) {
      const batch = await Promise.all(missing.slice(i, i + 25).map(async (f) => ({ path: f.path, data: new Uint8Array(await (await fetch(f.url)).arrayBuffer()) })));
      await installStarterPack(batch);
    }
    const next: PackSettingsFile = {
      ...(settings ?? { kind: 'pack', schemaVersion: 1, rules: [], files: {} }),
      origin: { source: 'Dungeon Crucible', version: STARTER_VERSION },
      installed: [...installed, ...missing.map((f) => f.path)].sort(),
    };
    await writeDoc(settingsPath(STARTER_PACK), PackSettingsSchema, next);
  } catch {
    log('log.starterPackFailed');
  }
}

/** Starter set first, then every pack: what the app does once a root folder is there. */
export async function loadTextureLibrary(): Promise<void> {
  await ensureStarterPack();
  await refreshTextures();
}

/** "Paket hinzufügen": a folder the DM picks becomes a pack. */
export async function addPack(): Promise<void> {
  if (await addTexturePack()) await refreshTextures();
}

/** Forgets a pack the DM added; its files stay where they are. */
export async function removePack(dir: string): Promise<void> {
  await removeTexturePack(dir);
  await refreshTextures();
}

/** Sets the kind of one picture of a pack (an asset leaves the texture library). */
export async function setTextureArt(entry: Pick<PackEntry, 'pack' | 'path'>, art: PackArt): Promise<void> {
  const current = (await readDoc(settingsPath(entry.pack), 'pack', PackSettingsSchema, { quiet: true })) ?? { kind: 'pack', schemaVersion: 1, rules: [], files: {} };
  await writeDoc(settingsPath(entry.pack), PackSettingsSchema, { ...current, files: { ...current.files, [entry.path]: { art } } });
  await refreshTextures();
}

/** Whether a texture reference has its pack here (on this device). */
export function hasPack(ref: string): boolean {
  const m = /^pack:([^/]+)\//.exec(ref);
  return !!m && state.textures.packs.some((p) => p.name === m[1] && p.present);
}
