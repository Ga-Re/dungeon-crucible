/**
 * The Asset Vault (E-27, DC-040): the library's assets with their sidecars, the catalog's filter
 * and selection, imports, and edits written straight into the sidecars (unknown fields survive).
 *
 * What counts as an asset: every file in `library/assets/`, `audio/` and `handouts/` (E-106) – with
 * an asset sidecar, or none yet (its folder and type give its defaults) – and each variant of an
 * asset package (a folder with `asset.json`, DC-172): adding a variant to an asset makes it a package,
 * its files moved into the package's folder; taking all but one out makes it a single file again.
 * Maps are folders of their own and stay in the Map Forge.
 */
import { addToCollection, assetDefaults, filterAssets, kindFromFile, packDefaults, packOf, parseAssetSidecar, removeCollection, renameCollection, type CatalogFilter, type CatalogItem, type Labels } from '../core/assets';
import { applyObjects, catalogEntries, followMain, groupsOf, packageFileJson, withUnknown, packageObject, packageOf, packageVariants, parseAssetPackage, sharedOf, type AssetObject, type CatalogEntry, type ObjectFile } from '../core/assetObjects';
import { keepUnknown } from '../core/documents';
import { HANDOUT_DEFAULT } from '../core/handout';
import { ASSET_VERSION, AssetSidecarSchema, type AssetPackage, type AssetSidecar } from '../core/sidecar';
import { cancelPack, createThingFolder, importAssets, importDropped, importPack, isDesktop, listLibrary, moveInLibrary, onPackProgress, pickPack, pickPackageSound, trashFile, writeText, type LibraryImport } from '../platform/bridge';
import type { PackImported, PackScanInfo } from '../platform/desktop-api';
import { emit, log, renameInOpenDocs, setAssetInfo, setAssetUrl, setWorkspace, state, type AssetInfo } from './store';
import { ASSET_MAIN, isAssetPackageFile, isContentFile } from '../platform/library-layout';
import { renameAmbience } from './soundboard';
import { ensureIds, idOf, libraryPathsIn, newLibraryId, noteListing, pathsText, withRefs } from './libraryIndex';
import { mediaUrl } from './textureLibrary';
import type { PackItem } from '../core/packs';

export interface VaultItem extends CatalogItem {
  size: number;
  mtimeMs: number;
  /** The sidecar as read (unknown fields survive writing); null: none yet. */
  raw: Record<string, unknown> | null;
}

/** An asset package of the library (E-31, DC-172) with what was read (unknown fields survive writing). */
export interface VaultObject extends ObjectFile {
  /** Its file as read: references as paths, its own files as library paths. */
  pkg: AssetPackage;
  raw: Record<string, unknown>;
  /** Every picture, video and sound in its folder (library paths): a sound of its own is one of them. */
  files: string[];
}

export interface VaultState {
  items: VaultItem[];
  /** Asset packages bundling items as variants (E-31, DC-112, DC-172). */
  objects: VaultObject[];
  /** The package picked in the catalog (its variants are `selected`, or one of them). */
  object: string | null;
  filter: CatalogFilter;
  /** Selected assets by path, in the order chosen. */
  selected: string[];
  /** Where a Shift-click range starts. */
  anchor: string | null;
  /** Thumbnail size in the catalog (px). */
  thumbPx: number;
  /** Collections created in the Browser but not used by any asset yet. */
  newCollections: string[];
  /** The "import pack" dialog while open (DC-040b). */
  pack: PackDialog | null;
  /** The asset editor while open (DC-109): the asset's changes, saved on OK. */
  editor: AssetEditor | null;
  /** Editors of asset tabs not shown (E-30, DC-034c): their drafts stay until OK or Cancel. */
  drafts: Record<string, AssetEditor>;
  /** The sound played by "Listen" (DC-212), by path; none: silent. */
  listening: string | null;
}

export type EditorTool = 'select' | 'circle' | 'polygon' | 'light' | 'anchor' | 'door' | 'inner';

export interface AssetEditor {
  relPath: string;
  draft: AssetSidecar;
  tool: EditorTool;
  /** The draft as opened (JSON): it differs once something was changed and not yet saved with OK. */
  base: string;
}

export interface PackDialog {
  token: string;
  /** Pack name for the "pack: …" tag and the variant groups (the folder's name, editable). */
  name: string;
  folders: PackScanInfo['folders'];
  /** Folders to import. */
  chosen: Set<string>;
  phase: 'choose' | 'running' | 'done';
  progress: { done: number; total: number; file: string } | null;
  result: { imported: number; reused: number; skipped: number; cancelled: boolean } | null;
}


/** The library's assets (one call to the main process), sorted by name. */
export async function refreshVault(): Promise<void> {
  if (!isDesktop() || !state.root?.root) return;
  const items: VaultItem[] = [];
  const objects: VaultObject[] = [];
  // Sidecars of an earlier development version (E-103) are not read: counted, said once.
  let older = 0;
  const listed = await listLibrary();
  // The index of ids follows every listing (E-107).
  await noteListing(listed);
  const inPacks = new Set(state.textures.content.map((c) => c.ref));
  for (const e of listed) {
    const relPath = `library/${e.name}`;
    if (!isContentFile(relPath)) continue;
    // Prefab files (E-96) stay in the library untouched until prefabs come again (E-99).
    if (e.name.endsWith('.prefab.json')) continue;
    if (isAssetPackageFile(relPath)) {
      const r = parseAssetPackage(relPath, pathsText(e.sidecar ?? ''));
      if (!r.ok) {
        if (r.reason === 'older') older++;
        else log('log.objectUnreadable', { file: e.name });
        continue;
      }
      const dir = relPath.slice(0, -ASSET_MAIN.length - 1);
      const there = e.pictures ?? {};
      objects.push({ relPath, doc: packageObject(relPath, r.value), pkg: r.value, raw: r.raw, files: Object.keys(there).map((n) => `${dir}/${n}`) });
      // Its variants whose files are there – a pack's picture while its pack is (L-12).
      for (const v of packageVariants(relPath, r.value)) {
        if (packOf(v.relPath)) {
          if (inPacks.has(v.relPath)) items.push({ ...v, size: 0, mtimeMs: 0, raw: null });
          continue;
        }
        const f = there[v.relPath.slice(dir.length + 1)];
        if (f) items.push({ ...v, size: f.size, mtimeMs: f.mtimeMs, raw: null });
      }
      continue;
    }
    if (!kindFromFile(relPath)) continue;
    if (e.sidecar === null) {
      // None yet: its folder and type say what it is.
      items.push({ relPath, size: e.size, mtimeMs: e.mtimeMs, raw: null, asset: defaultsFor(relPath) });
      continue;
    }
    // Its sound referred to by id: read as its path now (E-107).
    const r = parseAssetSidecar(pathsText(e.sidecar));
    // Unreadable sidecars and ones from a newer or an earlier version are left alone.
    if (r.ok) items.push({ relPath, size: e.size, mtimeMs: e.mtimeMs, raw: r.raw, asset: r.value });
    else if (r.reason === 'older' && sidecarKind(e.sidecar) === 'asset') older++;
  }
  if (older) log('log.olderAssets', { n: older });
  // A pack's picture the library adjusts (L-12) is shown as the library's asset only.
  const adjusted = new Set(objects.flatMap((o) => o.doc.variants.map((v) => v.file)));
  // One by one: a pack may hold more items than a call takes arguments.
  for (const i of packItems()) if (!adjusted.has(i.relPath)) items.push(i);
  state.vault.objects = objects;
  state.vault.items = applyObjects(items, objects).sort((a, b) => a.asset.name.localeCompare(b.asset.name) || a.relPath.localeCompare(b.relPath));
  const known = new Set(items.map((i) => i.relPath));
  state.vault.selected = state.vault.selected.filter((p) => known.has(p));
  if (state.vault.object && !objects.some((o) => o.relPath === state.vault.object)) state.vault.object = null;
  updateAssetInfo();
  emit();
}

/**
 * The packs' assets, sounds and handouts (DC-173), live from the packs: read only, named by their
 * `pack:<Pack>/<path>`, tagged with their folders and their pack.
 */
function packItems(): VaultItem[] {
  const content = state.textures.content;
  // Read once per scan of the packs (the Vault is read again after every edit).
  if (packCache?.of === content) return packCache.items;
  const tags = new Map<string, string[]>();
  for (const pack of new Set(content.map((c) => c.pack))) {
    const mine = content.filter((c) => c.pack === pack);
    for (const [path, d] of packDefaults(pack, mine.map((c) => c.path))) tags.set(`${pack}\n${path}`, d.tags ?? []);
  }
  const items: VaultItem[] = content.map((c) => ({
    relPath: c.ref, size: 0, mtimeMs: 0, raw: null,
    asset: AssetSidecarSchema.parse({ kind: 'asset', schemaVersion: ASSET_VERSION, name: c.name, assetKind: c.kind, ...(c.subkind ? { subkind: c.subkind } : {}), tags: tags.get(`${c.pack}\n${c.path}`) ?? [] }),
  }));
  packCache = { of: content, items };
  return items;
}

/** The pack an asset is shown under: none for the library's, also for a pack's picture the library adjusts (L-12). */
export const shownUnder = (relPath: string): string | null => (isPackItem(relPath) ? packOf(relPath) : null);

let packCache: { of: readonly PackItem[]; items: VaultItem[] } | null = null;

/** Whether an asset is a pack's, shown live (DC-173): read only – unless the library adjusts it (L-12). */
export const isPackItem = (relPath: string) => packOf(relPath) !== null && !objectOf(relPath);

/** The `kind` a sidecar says it is (asset, map …), if readable. */
function sidecarKind(text: string): unknown {
  try {
    return (JSON.parse(text) as { kind?: unknown }).kind;
  } catch {
    return undefined;
  }
}

const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/'));
const inLib = (p: string) => p.replace(/^library\//, '');

/** A package's variants as the Vault holds them, in the package's order. */
function membersOf(o: ObjectFile, items: readonly VaultItem[] = state.vault.items): VaultItem[] {
  return o.doc.variants.map((v) => items.find((i) => i.relPath === v.file)).filter((i): i is VaultItem => !!i);
}

/**
 * All variants package `o` names, in its order: those in the Vault, and those whose files are missing
 * (a sync not done yet) as its file says – so they are written relative to the package's values anew.
 */
function allMembersOf(o: VaultObject): VaultItem[] {
  const fromFile = new Map(packageVariants(o.relPath, o.pkg).map((v) => [v.relPath, v]));
  return o.doc.variants.flatMap((v) => {
    const p = v.file;
    const there = state.vault.items.find((i) => i.relPath === p);
    if (there) return [there];
    const f = fromFile.get(p);
    return f ? [{ ...f, size: 0, mtimeMs: 0, raw: null }] : [];
  });
}

/** Whether `folder` is a package's folder or lies inside one. */
function inPackage(folder: string): boolean {
  return state.vault.objects.some((o) => folder === dirOf(o.relPath) || folder.startsWith(`${dirOf(o.relPath)}/`));
}

/**
 * Writes package `o` as `doc` with its variants `members` (full assets, those with missing files too,
 * see `allMembersOf`): every variant and the package get an id if they have none (E-107); unknown
 * fields survive. The package as now saved; null: the write failed (said in the log).
 */
async function writePackage(o: VaultObject, doc: AssetObject, members: readonly VaultItem[]): Promise<VaultObject | null> {
  try {
    // A pack's picture is found by its reference (packs never move): no id.
    const ids = members.map((m) => (packOf(m.relPath) ? m : { ...m, asset: { ...m.asset, id: m.asset.id ?? idOf(m.relPath) ?? newLibraryId(m.relPath) } }));
    const object = { ...doc, id: doc.id ?? o.pkg.id ?? idOf(o.relPath) ?? newLibraryId(o.relPath) };
    const pkg = packageOf(object, ids);
    const raw = withUnknown(pkg, o.raw);
    const json = packageFileJson(o.relPath, raw);
    // Its sound from the sound library by id (E-107).
    await ensureIds(libraryPathsIn(json), o.relPath);
    await writeText(o.relPath, JSON.stringify(withRefs(json), null, 2));
    return { ...o, doc: object, pkg, raw };
  } catch {
    log('log.assetWriteFailed');
    return null;
  }
}

/** Puts a written package and its variants into the Vault's state. */
function putPackage(saved: VaultObject, members: readonly VaultItem[]): void {
  const exists = state.vault.objects.some((x) => x.relPath === saved.relPath);
  state.vault.objects = exists ? state.vault.objects.map((x) => (x.relPath === saved.relPath ? saved : x)) : [...state.vault.objects, saved];
  const byPath = new Map(members.map((m) => [m.relPath, m]));
  state.vault.items = applyObjects(state.vault.items.map((i) => byPath.get(i.relPath) ?? i), state.vault.objects);
}

/** How the catalog shows built-in keys: set by the view that shows it (translated). */
let labelsInUse: Labels | undefined;

/**
 * The catalog as shown (E-31): each object once, each other asset by itself; those matching the
 * filter – an object by any of its variants, or by its own name.
 */
export function shownEntries(labels: Labels | undefined = labelsInUse): CatalogEntry<VaultItem>[] {
  labelsInUse = labels;
  const f = state.vault.filter;
  const match = new Set(filterAssets(state.vault.items, f, labels, shownUnder));
  const q = (f.query ?? '').trim().toLowerCase();
  const others = q ? new Set(filterAssets(state.vault.items, { ...f, query: undefined }, labels, shownUnder)) : match;
  return catalogEntries(state.vault.items, state.vault.objects).filter((e) => e.variants.some((v) => match.has(v)) || (!!e.object && !!q && e.name.toLowerCase().includes(q) && e.variants.some((v) => others.has(v))));
}

/** The object an item is a variant of, if any. */
export function objectOf(relPath: string): VaultObject | null {
  // Asked for every item (tens of thousands with big packs): a map, made anew when the packages change.
  const objects = state.vault.objects;
  if (byVariant?.of !== objects) {
    const map = new Map<string, VaultObject>();
    for (const o of objects) for (const v of o.doc.variants) if (!map.has(v.file)) map.set(v.file, o);
    byVariant = { of: objects, map };
  }
  return byVariant.map.get(relPath) ?? null;
}

let byVariant: { of: readonly VaultObject[]; map: Map<string, VaultObject> } | null = null;

/** Picks an entry of the catalog: an object takes all its variants into the selection. */
export function selectEntry(entry: CatalogEntry<VaultItem>, mode: 'single' | 'toggle' | 'range'): void {
  const paths = entry.variants.map((v) => v.relPath);
  const v = state.vault;
  if (mode === 'single') {
    v.selected = paths;
    v.object = entry.object?.relPath ?? null;
    v.anchor = entry.key;
  } else if (mode === 'toggle') {
    const on = paths.every((p) => v.selected.includes(p));
    v.selected = on ? v.selected.filter((p) => !paths.includes(p)) : [...v.selected, ...paths.filter((p) => !v.selected.includes(p))];
    v.object = null;
    v.anchor = entry.key;
  } else {
    const order = shownEntries();
    const a = order.findIndex((e) => e.key === v.anchor);
    const b = order.findIndex((e) => e.key === entry.key);
    v.selected = a < 0 || b < 0 ? paths : order.slice(Math.min(a, b), Math.max(a, b) + 1).flatMap((e) => e.variants.map((x) => x.relPath));
    v.object = null;
  }
  emit();
}

/** One variant of the object picked: its own properties (tags, editor). */
export function selectVariant(relPath: string): void {
  state.vault.selected = [relPath];
  emit();
}

/** Package `o` written as `doc` (its variants as they are): renamed, its main variant changed. */
async function saveObject(o: VaultObject, doc: AssetObject): Promise<boolean> {
  const members = allMembersOf(o);
  const saved = await writePackage(o, doc, members);
  if (!saved) return false;
  putPackage(saved, members);
  updateAssetInfo();
  emit();
  return true;
}

/** An open asset editor tab follows its asset's file to `to` (moved into or out of a package). */
function followAssetTab(from: string, to: string): void {
  if (from === to) return;
  const id = assetTabId(from);
  state.tabs = state.tabs.map((t) => (t.id === id ? { ...t, id: assetTabId(to) } : t));
  if (state.assetTab === id) state.assetTab = assetTabId(to);
  if (state.vault.editor?.relPath === from) state.vault.editor = { ...state.vault.editor, relPath: to };
  const d = state.vault.drafts[from];
  if (d) {
    const { [from]: _d, ...rest } = state.vault.drafts;
    state.vault.drafts = { ...rest, [to]: { ...d, relPath: to } };
  }
}

/** Assets `items` with a house's inside at `from` pointing to `to` now (the inside moved into or out of a package). */
function retarget<T extends VaultItem>(items: readonly T[], moves: ReadonlyMap<string, string>): T[] {
  return items.map((i) => {
    const to = i.asset.interior && moves.get(i.asset.interior.asset);
    return to ? { ...i, asset: { ...i.asset, interior: { ...i.asset.interior!, asset: to } } } : i;
  });
}

/** A thing moved from `from` to `to`: the open maps and scenes, the soundboard and an open editor tab follow. */
async function followMove(from: string, to: string): Promise<void> {
  if (from === to) return;
  renameInOpenDocs(from, to);
  await renameAmbience(from, to);
  followAssetTab(from, to);
}

/**
 * Moves assets, sounds or handouts (with their sidecars) into folder `folder` of their type (E-107,
 * DC-170 c), under free names – a package's variant moves its whole package (DC-172): the open maps
 * and scenes and the selection follow. Not an asset open in its editor tab: said in the log. The paths
 * now, in order.
 */
export async function moveVaultItems(paths: readonly string[], folder: string): Promise<string[]> {
  if (!isDesktop()) return [];
  // Into a package only as a variant ("Variante hinzufügen"): a file lying in it otherwise is no part of it.
  // A pack's asset stays in its pack (read only, DC-173).
  if (paths.some(isPackItem)) {
    log('log.packReadOnly');
    emit();
    return [];
  }
  if (inPackage(folder)) {
    log('log.moveIntoPackage', { folder: inLib(folder) });
    emit();
    return [];
  }
  const out: string[] = [];
  const done = new Set<string>();
  for (const path of paths) {
    const o = objectOf(path);
    const from = o ? dirOf(o.relPath) : path;
    if (done.has(from)) continue;
    done.add(from);
    const members = o ? membersOf(o).map((m) => m.relPath) : [path];
    const open = members.find((m) => state.tabs.some((t) => t.id === assetTabId(m)));
    if (open) {
      log('log.moveOpenAsset', { file: inLib(open) });
      continue;
    }
    let to: string;
    try {
      to = await moveInLibrary(from, folder);
    } catch (e) {
      log('log.moveFailed', { file: inLib(from), error: String(e) });
      continue;
    }
    for (const m of members) {
      // A pack's picture stays in its pack (L-12).
      const now = packOf(m) ? m : to + m.slice(from.length);
      out.push(now);
      await followMove(m, now);
    }
  }
  if (out.length) log('log.assetsMoved', { n: out.length, folder: inLib(folder) });
  await refreshVault();
  state.vault.selected = out;
  emit();
  return out;
}

/**
 * Makes a package (DC-172) named `name` of single assets `paths` (the first its main variant): a new
 * folder beside the first, the files moved into it, their sidecars' values and ids into its
 * `asset.json`. The package's file and its variants' paths; null: it failed (said in the log; what was moved stays a single
 * asset in that folder).
 */
async function makePackage(paths: readonly string[], name: string, refresh = true): Promise<{ relPath: string; paths: string[] } | null> {
  const items = paths.map((p) => state.vault.items.find((i) => i.relPath === p));
  if (items.some((i) => !i || objectOf(i.relPath)) || !items[0]) return null;
  const moved: VaultItem[] = [];
  let folder: string;
  try {
    folder = await createThingFolder(packOf(items[0].relPath) ? adjustFolderOf(items[0]) : dirOf(items[0].relPath), name);
    for (const it of items as VaultItem[]) {
      const id = it.asset.id ?? idOf(it.relPath);
      // A pack's picture stays in its pack; the package refers to it (L-12).
      const to = packOf(it.relPath) ? it.relPath : await moveInLibrary(it.relPath, folder);
      await followMove(it.relPath, to);
      const { group: _g, ...asset } = it.asset;
      moved.push({ ...it, relPath: to, asset: id ? { ...asset, id } : asset });
    }
  } catch (e) {
    log('log.moveFailed', { file: inLib(items[moved.length]?.relPath ?? paths[0]!), error: String(e) });
    await refreshVault();
    return null;
  }
  // A house's inside that came along is found in the package.
  const members = retarget(moved, new Map(paths.map((p, k) => [p, moved[k]!.relPath])));
  const first = members[0]!;
  const doc: AssetObject = { name, ...sharedOf(first.asset), main: first.relPath, variants: members.map((m) => ({ file: m.relPath, name: m.asset.name })) };
  const relPath = `${folder}/${ASSET_MAIN}`;
  const blank = { relPath, doc, pkg: { variants: [] } as unknown as AssetPackage, raw: {}, files: members.map((m) => m.relPath) };
  const saved = await writePackage(blank, doc, members);
  // The sidecars that came along: their values are in the package now.
  if (saved) for (const m of moved) if (m.raw && !packOf(m.relPath)) await trashFile(`${m.relPath}.dm.json`, false).catch(() => undefined);
  if (refresh) await refreshVault();
  return saved ? { relPath, paths: members.map((m) => m.relPath) } : null;
}

/** Where an asset of the library adjusting a pack's (L-12) goes: its subkind's folder of the assets, or by its kind. */
function adjustFolderOf(item: VaultItem): string {
  const sub = item.asset.subkind && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(item.asset.subkind) ? item.asset.subkind : item.asset.assetKind === 'effect' ? 'effects' : 'objects';
  return `library/assets/${sub}`;
}

/**
 * "Anpassen …" (L-12, DC-173): an asset of the library for pack asset `ref` – a package in the assets
 * whose variant is the pack's picture (it stays in its pack, nothing is copied). Its settings (light,
 * sound, mask …) are the library's; placements of the pack's picture take them. The package's file;
 * null: it failed.
 */
export async function adjustPackAsset(ref: string): Promise<string | null> {
  const item = state.vault.items.find((i) => i.relPath === ref);
  if (!item || !isPackItem(ref) || (item.asset.assetKind !== 'prop' && item.asset.assetKind !== 'effect')) return null;
  const made = await makePackage([ref], item.asset.name);
  if (!made) return null;
  log('log.packAdjusted', { name: item.asset.name });
  state.vault.object = made.relPath;
  state.vault.selected = made.paths;
  state.vault.filter = { ...state.vault.filter, pack: undefined };
  emit();
  return made.relPath;
}

/**
 * Adds single asset `variant` to `target` (E-31, DC-172): to the package picked – its file moved into
 * the package's folder – or, for a single asset, to a new package named after it with both.
 */
export async function addVariant(target: string, variant: string): Promise<boolean> {
  if (objectOf(variant)) return false;
  const added = state.vault.items.find((i) => i.relPath === variant);
  if (!added) return false;
  const existing = state.vault.objects.find((o) => o.relPath === target);
  if (!existing) {
    const first = state.vault.items.find((i) => i.relPath === target);
    if (!first || objectOf(target)) return false;
    const made = await makePackage([target, variant], first.asset.name);
    if (!made) return false;
    state.vault.object = made.relPath;
    state.vault.selected = made.paths;
    emit();
    return true;
  }
  const id = added.asset.id ?? idOf(variant);
  let to: string;
  try {
    // A pack's picture stays in its pack; the package refers to it (L-12).
    to = packOf(variant) ? variant : await moveInLibrary(variant, dirOf(existing.relPath));
  } catch (e) {
    log('log.moveFailed', { file: inLib(variant), error: String(e) });
    return false;
  }
  await followMove(variant, to);
  const { group: _g, ...asset } = added.asset;
  const joined: VaultItem = { ...added, relPath: to, asset: { ...asset, ...sharedOf(existing.doc), ...(id ? { id } : {}) } };
  const doc = { ...existing.doc, variants: [...existing.doc.variants, { file: to, name: added.asset.name }] };
  const saved = await writePackage({ ...existing, files: [...existing.files, to] }, doc, retarget([...allMembersOf(existing), joined], new Map([[variant, to]])));
  if (!saved) {
    // Not in the package: back where it was, with its sidecar, so it is no hidden file there.
    if (to !== variant) await moveInLibrary(to, dirOf(variant)).then((back) => followMove(to, back)).catch(() => undefined);
  } else if (added.raw && to !== variant) await trashFile(`${to}.dm.json`, false).catch(() => undefined);
  await refreshVault();
  if (saved) state.vault.selected = [...state.vault.selected, to];
  emit();
  return !!saved;
}

/**
 * The single assets that can join `target` (an asset or a package) as variants: of its kind – a sound
 * never joins a prop –, the library's own in `assets/` (DC-172: sounds and handouts stay single files,
 * a pack is read-only), in no package yet.
 */
export function variantCandidates(target: string): VaultItem[] {
  if (!target.startsWith('library/assets/')) return [];
  const o = state.vault.objects.find((x) => x.relPath === target);
  const single = o ? null : state.vault.items.find((i) => i.relPath === target);
  if (single && objectOf(target)) return [];
  const kind = o ? o.doc.assetKind : single?.asset.assetKind;
  if (!kind) return [];
  const inObject = new Set(state.vault.objects.flatMap((x) => x.doc.variants.map((v) => v.file)));
  return state.vault.items.filter((i) => !inObject.has(i.relPath) && i.relPath !== target && i.asset.assetKind === kind && i.relPath.startsWith('library/assets/'));
}

/**
 * What "combine as variants" would do with the chosen assets: join the single ones to the one package
 * among them, or else to the first chosen. Null when they cannot be one asset (two packages, another
 * kind, a pack's or a sound).
 */
export function combinePlan(paths: readonly string[]): { target: string; add: string[] } | null {
  const packages = [...new Set(paths.map((p) => objectOf(p)?.relPath).filter((p): p is string => !!p))];
  const single = paths.filter((p) => !objectOf(p));
  const [first, ...rest] = single;
  if (packages.length > 1 || first === undefined) return null;
  const target = packages[0] ?? first;
  const add = packages.length ? single : rest;
  const can = new Set(variantCandidates(target).map((i) => i.relPath));
  return add.length > 0 && add.every((p) => can.has(p)) ? { target, add } : null;
}

/** Makes one asset with variants of the chosen ones (`combinePlan`); stops at the first that fails. */
export async function combineVariants(paths: readonly string[]): Promise<boolean> {
  const plan = combinePlan(paths);
  if (!plan) return false;
  let target = plan.target;
  for (const variant of plan.add) {
    if (!(await addVariant(target, variant))) return false;
    // The first variant made the package: the others join it.
    target = state.vault.object ?? target;
  }
  return true;
}

/**
 * Takes a variant out of its package (DC-172): its file moves beside the package's folder, a single
 * asset again with everything it had in its own sidecar. A package left with one variant and no other
 * file becomes a single file again; its only variant goes out only when the package has no file of
 * its own. Its sidecar is written first and the package after, then the file moves (its sidecar
 * along): an interruption never leaves a variant named twice.
 */
export async function removeVariant(relPath: string): Promise<boolean> {
  const o = objectOf(relPath);
  const item = state.vault.items.find((i) => i.relPath === relPath);
  if (!o || !item) return false;
  const parent = dirOf(dirOf(o.relPath));
  let rest = allMembersOf(o).filter((m) => m.relPath !== relPath);
  const named = new Set(o.doc.variants.map((v) => v.file));
  const others = o.files.filter((f) => !named.has(f));
  if (!rest.length && others.length) {
    log('log.lastVariant', { file: inLib(relPath) });
    emit();
    return false;
  }
  const dissolve = !rest.length || (rest.length === 1 && others.length === 0 && state.vault.items.some((i) => i.relPath === rest[0]!.relPath));
  // A pack's picture leaving stays in its pack as it is, without the library's settings (L-12).
  const leaving = (dissolve ? [item, ...rest] : [item]).filter((x) => !packOf(x.relPath));
  try {
    for (const out of leaving) await writeAsset({ ...out, raw: null }, { ...out.asset, ...(out.asset.id ?? idOf(out.relPath) ? { id: out.asset.id ?? idOf(out.relPath) } : {}) });
    if (dissolve) await trashFile(o.relPath, false);
    else {
      const doc = { ...o.doc, variants: o.doc.variants.filter((v) => v.file !== relPath), main: o.doc.main === relPath ? rest[0]!.relPath : o.doc.main };
      const saved = await writePackage({ ...o, files: o.files.filter((f) => f !== relPath) }, doc, rest);
      if (!saved) return false;
      Object.assign(o, saved);
    }
    const moves = new Map<string, string>();
    for (const out of leaving) moves.set(out.relPath, await moveInLibrary(out.relPath, parent));
    for (const [from, to] of moves) await followMove(from, to);
    // A house's inside taken out is found where it lies now.
    for (const out of leaving) {
      const [moved] = retarget([out], moves);
      if (moved !== out) await writeAsset({ ...moved!, relPath: moves.get(out.relPath)!, raw: null }, moved!.asset);
    }
    const now = retarget(rest, moves);
    if (!dissolve && now.some((m, k) => m !== rest[k])) await writePackage(o, o.doc, now);
    rest = now;
    if (dissolve) await trashFile(dirOf(o.relPath), false);
  } catch (e) {
    log('log.moveFailed', { file: inLib(relPath), error: String(e) });
    await refreshVault();
    return false;
  }
  if (dissolve && state.vault.object === o.relPath) state.vault.object = null;
  await refreshVault();
  state.vault.selected = state.vault.selected.filter((p) => p !== relPath);
  emit();
  return true;
}

/** The variant shown for its package and placed by default: its values become the package's (DC-172). */
export async function setMainVariant(relPath: string): Promise<boolean> {
  const o = objectOf(relPath);
  return o ? saveObject(o, { ...o.doc, main: relPath }) : false;
}

export async function renameObject(objectPath: string, name: string): Promise<boolean> {
  const o = state.vault.objects.find((x) => x.relPath === objectPath);
  const n = name.trim();
  return o && n ? saveObject(o, { ...o.doc, name: n }) : false;
}

/**
 * "Klangdatei …" (DC-172): a picked sound becomes one of asset `relPath`'s own files – a single asset
 * becomes a package for it. The sound's library path (for the editor's draft); null: cancelled or failed.
 */
export async function addOwnSound(relPath: string): Promise<{ asset: string; sound: string } | null> {
  let asset = relPath;
  let o = objectOf(asset);
  const made = !o;
  if (!o) {
    const item = state.vault.items.find((i) => i.relPath === relPath);
    if (!item) return null;
    const pkg = await makePackage([relPath], item.asset.name);
    o = pkg ? (state.vault.objects.find((x) => x.relPath === pkg.relPath) ?? null) : null;
    if (!o) return null;
    asset = o.doc.main;
  }
  let name: string | null = null;
  try {
    name = await pickPackageSound(dirOf(o.relPath));
  } catch {
    log('log.assetsImportFailed');
    emit();
  }
  if (!name) {
    // Cancelled: a package made only for the sound is a single file again.
    if (made) await removeVariant(asset);
    return null;
  }
  const sound = `${dirOf(o.relPath)}/${name}`;
  state.vault.objects = state.vault.objects.map((x) => (x.relPath === o.relPath ? { ...x, files: [...x.files, sound] } : x));
  emit();
  return { asset, sound };
}

/** A package's own sounds (DC-172): offered for its variants beside the sound library. */
export function ownSoundsOf(relPath: string): string[] {
  return objectOf(relPath)?.files.filter((f) => /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i.test(f)) ?? [];
}

/** Where an asset is filed: a package's variant by its package's folder, else the file itself. */
export function filedAs(relPath: string): string {
  const o = objectOf(relPath);
  return o ? dirOf(o.relPath) : relPath;
}

/** What dragging `paths` places: each object once, as its main variant; other assets as they are. */
export function placedPathsOf(paths: readonly string[]): string[] {
  return [...new Set(paths.map((p) => {
    const o = objectOf(p);
    return o ? o.doc.main : p;
  }))];
}

/** The path placed for a catalog entry: an object's main variant, else the asset itself. */
export function placedPathOf(entry: CatalogEntry<VaultItem>): string {
  return entry.variants[0].relPath;
}

/** What placements need of each asset (DC-041), from the catalog; URLs already known are kept. */
function updateAssetInfo(): void {
  const info: Record<string, AssetInfo> = {};
  for (const { relPath, asset: a } of state.vault.items) {
    info[relPath] = {
      name: a.name, kind: a.assetKind, video: /\.(webm|mp4)$/i.test(relPath), url: state.assetInfo[relPath]?.url ?? null,
      // Variants of one object belong together (V cycles through them); a group alone no longer.
      ...(a.sizeCells ? { sizeCells: a.sizeCells } : {}), ...(objectOf(relPath) ? { group: objectOf(relPath)!.relPath } : {}), ...(a.cover ? { cover: a.cover } : {}), ...(a.light ? { light: a.light } : {}), ...(a.anchor ? { anchor: a.anchor } : {}), ...(a.door ? { door: a.door } : {}), ...(a.interior ? { interior: a.interior } : {}),
      ...(a.sound ? { sound: a.sound } : {}), ...(a.tint ? { tint: a.tint } : {}),
      // An effect never set in the editor loops.
      ...(a.effect || a.assetKind === 'effect' ? { effect: a.effect ?? { loop: true, trigger: false } } : {}),
    };
  }
  setAssetInfo(info);
}

const resolving = new Set<string>();

/** Finds the URLs of placed assets once (only those placed, not the whole library). */
export function requestAssetUrls(paths: readonly string[]): void {
  for (const p of paths) {
    const known = state.assetInfo[p];
    if (!known || known.url || resolving.has(p)) continue;
    resolving.add(p);
    void mediaUrl(p)
      .then((url) => setAssetUrl(p, url))
      .catch(() => undefined)
      .finally(() => resolving.delete(p));
  }
}

function defaultsFor(relPath: string): AssetSidecar {
  return AssetSidecarSchema.parse({ kind: 'asset', schemaVersion: ASSET_VERSION, ...assetDefaults(relPath) });
}

export function setVaultFilter(patch: Partial<CatalogFilter>): void {
  state.vault.filter = { ...state.vault.filter, ...patch };
  emit();
}

export function setThumbSize(px: number): void {
  state.vault.thumbPx = Math.max(64, Math.min(240, Math.round(px)));
  emit();
}

/** Writes an asset's sidecar (unknown fields of what was read survive) and returns the item as now saved. */
async function writeAsset(item: VaultItem, next: AssetSidecar): Promise<VaultItem> {
  // Its id kept (E-107), also one given since the Vault read it.
  const id = next.id ?? idOf(item.relPath);
  const doc = AssetSidecarSchema.parse(id ? { ...next, id } : next);
  const merged = keepUnknown(AssetSidecarSchema, item.raw ?? {}, doc) as Record<string, unknown>;
  // Its sound by id (E-107): one referred to the first time gets its id now.
  await ensureIds(libraryPathsIn(merged), item.relPath);
  await writeText(`${item.relPath}.dm.json`, JSON.stringify(withRefs(merged), null, 2));
  return { ...item, asset: doc, raw: merged };
}

/**
 * Changes the given assets (each through `change`) and saves them; the catalog gets a new list,
 * so every view updates. A package's variants are written together into its `asset.json` (DC-172):
 * a change to its main variant reaches the others where they keep its value, a shared field (kind,
 * subkind, size, environments, collections, favourite) all of them. A failed write is reported; what
 * was saved before it stays.
 */
async function updateAssets(paths: readonly string[], change: (a: AssetSidecar) => AssetSidecar): Promise<boolean> {
  const wanted = new Set(paths);
  // A pack's asset is read only (DC-173): "Anpassen …" makes one of the library's for it.
  if (paths.some(isPackItem)) {
    log('log.packReadOnly');
    emit();
    return false;
  }
  // An asset no longer in the catalog (removed, or from a newer app) cannot be written: said so.
  if (paths.some((p) => !state.vault.items.some((i) => i.relPath === p))) {
    log('log.assetWriteFailed');
    emit();
    return false;
  }
  let ok = true;
  const packages = new Map<VaultObject, Map<string, AssetSidecar>>();
  try {
    for (const item of state.vault.items) {
      if (!wanted.has(item.relPath)) continue;
      const next = change(item.asset);
      const o = objectOf(item.relPath);
      if (o) packages.set(o, (packages.get(o) ?? new Map()).set(item.relPath, next));
      else if (next !== item.asset || item.raw === null) {
        const saved = await writeAsset(item, next);
        state.vault.items = state.vault.items.map((i) => (i.relPath === saved.relPath ? saved : i));
      }
    }
    for (const [o, changes] of packages) if (!(await updatePackage(o, changes))) ok = false;
  } catch {
    ok = false;
    log('log.assetWriteFailed');
  } finally {
    // Placed assets follow (size, mask, light, package).
    updateAssetInfo();
    emit();
  }
  return ok;
}

/** Writes package `o` with its variants changed to `changes` (by path): see `updateAssets`. */
async function updatePackage(o: VaultObject, changes: ReadonlyMap<string, AssetSidecar>): Promise<boolean> {
  let members = allMembersOf(o);
  const mainPath = o.doc.main;
  const main = members.find((m) => m.relPath === mainPath);
  const nextMain = changes.get(mainPath);
  // The main variant first: what the others took from it follows.
  if (main && nextMain) members = members.map((m) => (m === main ? m : followMain([m], main.asset, nextMain)[0]!));
  members = members.map((m) => (changes.has(m.relPath) ? { ...m, asset: changes.get(m.relPath)! } : m));
  // The shared fields from the first variant changed.
  const first = members.find((m) => changes.has(m.relPath));
  const doc: AssetObject = first ? { ...o.doc, ...sharedOf(first.asset), variants: o.doc.variants.map((v) => ({ ...v, name: members.find((m) => m.relPath === v.file)?.asset.name ?? v.name })) } : o.doc;
  if (first && !first.asset.subkind) delete doc.subkind;
  if (first && !first.asset.sizeCells) delete doc.sizeCells;
  const saved = await writePackage(o, doc, members);
  if (!saved) return false;
  putPackage(saved, members);
  return true;
}

/** Edits every selected asset (Properties panel; a multi-selection gets the same change). */
export function updateSelectedAssets(change: (a: AssetSidecar) => AssetSidecar): Promise<boolean> {
  return updateAssets(state.vault.selected, change);
}

export function toggleFavorite(relPath: string): Promise<boolean> {
  return updateAssets([relPath], (a) => ({ ...a, favorite: !a.favorite }));
}

/** Puts assets into a collection (dragged onto it, or the selection). */
export function addAssetsToCollection(paths: readonly string[], name: string): Promise<boolean> {
  state.vault.newCollections = state.vault.newCollections.filter((c) => c.toLowerCase() !== name.toLowerCase());
  return updateAssets(paths, (a) => addToCollection(a, name));
}

/** A new, still empty collection in the Browser (it exists in files once an asset is in it). */
export function createCollection(name: string): void {
  const n = name.trim();
  if (!n) return;
  state.vault.newCollections = [...state.vault.newCollections.filter((c) => c.toLowerCase() !== n.toLowerCase()), n];
  emit();
}

export async function renameCollectionEverywhere(from: string, to: string): Promise<void> {
  if (!to.trim()) return;
  state.vault.newCollections = state.vault.newCollections.map((c) => (c === from ? to.trim() : c));
  const filter = state.vault.filter;
  if (filter.collection === from) state.vault.filter = { ...filter, collection: to.trim() };
  await updateAssets(inCollection(from), (a) => renameCollection(a, from, to.trim()));
}

/** Deletes a collection: its assets stay, only without it. */
export async function deleteCollectionEverywhere(name: string): Promise<void> {
  state.vault.newCollections = state.vault.newCollections.filter((c) => c !== name);
  if (state.vault.filter.collection === name) state.vault.filter = { ...state.vault.filter, collection: undefined };
  await updateAssets(inCollection(name), (a) => removeCollection(a, name));
}

function inCollection(name: string): string[] {
  return state.vault.items.filter((i) => i.asset.collections.some((c) => c.toLowerCase() === name.toLowerCase())).map((i) => i.relPath);
}

/**
 * After an import: files copied just now get a sidecar with their defaults (plus `extra` from a
 * pack); a file the library had already keeps what it has – a map, an unreadable sidecar or one
 * from a newer app version is never written over (file rules) and stays out of the Vault.
 * Returns the assets now in the Vault and how many files were left alone.
 */
async function afterImport(imported: readonly LibraryImport[], extra?: (relPath: string) => Partial<AssetSidecar>): Promise<{ paths: string[]; skipped: number }> {
  await refreshVault();
  const byPath = new Map(state.vault.items.map((i) => [i.relPath, i]));
  const paths: string[] = [];
  let skipped = 0;
  // Files copied just now first: a reused file may be one of them (the same picture twice).
  const ordered = [...imported.filter((f) => !f.reused), ...imported.filter((f) => f.reused)];
  try {
    for (const f of ordered) {
      if (!kindFromFile(f.relPath)) continue;
      const item = byPath.get(f.relPath) ?? (f.reused ? null : { relPath: f.relPath, size: 0, mtimeMs: 0, raw: null, asset: defaultsFor(f.relPath) });
      if (!item) {
        skipped++;
        continue;
      }
      byPath.set(f.relPath, item.raw === null ? await writeAsset(item, { ...item.asset, ...extra?.(f.relPath) }) : item);
      if (!paths.includes(f.relPath)) paths.push(f.relPath);
    }
  } catch {
    log('log.assetWriteFailed');
  }
  if (skipped) log('log.assetsNotAssets', { n: skipped });
  await refreshVault();
  return { paths, skipped };
}

async function importedFiles(imported: readonly LibraryImport[]): Promise<void> {
  const { paths } = await afterImport(imported);
  if (paths.length) log('log.assetsImported', { n: paths.length, reused: imported.filter((f) => f.reused && paths.includes(f.relPath)).length });
  state.vault.selected = paths;
  state.vault.anchor = paths[0] ?? null;
  emit();
}

/** "Import": any number of files from the native dialog. */
export async function importVaultAssets(): Promise<void> {
  if (!isDesktop()) return;
  let imported: LibraryImport[];
  try {
    imported = await importAssets();
  } catch {
    log('log.assetsImportFailed');
    emit();
    return;
  }
  await importedFiles(imported);
}

/** Files dropped on the Vault: sent as bytes (never as paths). */
export async function importDroppedFiles(files: readonly File[]): Promise<void> {
  if (!isDesktop()) return;
  const out: LibraryImport[] = [];
  for (const f of files) {
    if (!kindFromFile(f.name)) continue;
    try {
      out.push(await importDropped(f.name, new Uint8Array(await f.arrayBuffer())));
    } catch {
      log('log.assetImportFailed', { file: f.name });
    }
  }
  await importedFiles(out);
}

/* ---------- Asset editor (DC-109) ---------- */

/**
 * Opens the editor for an asset in the Vault's centre. A light source without a light gets one in
 * its middle (a torch), an effect without settings a loop – both only saved on OK.
 */
export function assetTabId(relPath: string): string {
  return `asset:${relPath}`;
}

/** Whether an asset editor's draft has changes not saved with OK yet. */
export function draftChanged(e: AssetEditor): boolean {
  return JSON.stringify(e.draft) !== e.base;
}

/** The editor shown goes back into its tab (its draft kept). */
function putEditorAway(): void {
  const e = state.vault.editor;
  if (e) state.vault.drafts = { ...state.vault.drafts, [e.relPath]: e };
  state.vault.editor = null;
  state.assetTab = null;
}

/**
 * Opens an asset in the editor as a tab (E-30, DC-034c), in the Asset Vault: a tab already open
 * shows its draft as it was left.
 */
export function openAssetEditor(relPath: string): void {
  const item = state.vault.items.find((i) => i.relPath === relPath);
  if (!item) return;
  // A pack's asset is read only: "Anpassen …" makes one of the library to edit (L-12) – said, so a
  // double click on it does not look like nothing happened.
  if (isPackItem(relPath)) {
    log('log.packReadOnly');
    emit();
    return;
  }
  // A sound has no footprint, mask, light or door: nothing the editor could set.
  if (item.asset.assetKind === 'sound') return;
  const shown = state.vault.editor?.relPath === relPath;
  if (!shown) putEditorAway();
  const id = assetTabId(relPath);
  if (!state.tabs.some((x) => x.id === id)) state.tabs = [...state.tabs, { id, kind: 'asset', name: item.asset.name }];
  state.assetTab = id;
  if (state.ws !== 'vault') setWorkspace('vault');
  // Already in the editor: it stays as it is, draft and all.
  if (shown) {
    state.vault.selected = [relPath];
    emit();
    return;
  }
  const kept = state.vault.drafts[relPath];
  if (kept) {
    const { [relPath]: _k, ...rest } = state.vault.drafts;
    state.vault.drafts = rest;
    state.vault.editor = kept;
    state.vault.selected = [relPath];
    emit();
    return;
  }
  const a = item.asset;
  // A handout is not placed on a map: no footprint, only how it is shown (DC-212).
  if (a.assetKind === 'handout') {
    const draft: AssetSidecar = { ...a, handout: a.handout ?? HANDOUT_DEFAULT };
    state.vault.editor = { relPath, draft, tool: 'select', base: JSON.stringify(draft) };
    state.vault.selected = [relPath];
    emit();
    return;
  }
  const size = a.sizeCells ?? { w: 1, h: 1 };
  const draft: AssetSidecar = {
    ...a,
    sizeCells: size,
    ...(a.assetKind === 'light' && !a.light ? { light: { x: size.w / 2, y: size.h / 2, brightFt: 20, dimFt: 40, color: '#ffb14a', animation: { kind: 'flicker' as const, strength: 0.3, speed: 1 } } } : {}),
    ...(a.assetKind === 'effect' && !a.effect ? { effect: { loop: true, trigger: false } } : {}),
  };
  state.vault.editor = { relPath, draft, tool: 'select', base: JSON.stringify(draft) };
  state.vault.selected = [relPath];
  emit();
}

export function updateEditorDraft(change: (a: AssetSidecar) => AssetSidecar): void {
  const e = state.vault.editor;
  if (!e) return;
  state.vault.editor = { ...e, draft: change(e.draft) };
  emit();
}

export function setEditorTool(tool: EditorTool): void {
  if (state.vault.editor) state.vault.editor = { ...state.vault.editor, tool };
  emit();
}

/** OK: writes the asset's sidecar and returns to the catalog (the tab stays); on a failed write the editor stays open. */
export async function saveAssetEditor(): Promise<void> {
  const e = state.vault.editor;
  if (!e || !(await updateAssets([e.relPath], (current) => withDraftChanges(current, e)))) return;
  state.vault.editor = null;
  state.assetTab = null;
  emit();
}

/**
 * The asset as it is now with what the editor changed: only the fields the draft changed since it
 * was opened – edits made meanwhile elsewhere (name, tags, collections in the Properties) stay.
 */
export function withDraftChanges(current: AssetSidecar, e: AssetEditor): AssetSidecar {
  const base = JSON.parse(e.base) as Record<string, unknown>;
  const draft = e.draft as Record<string, unknown>;
  const next: Record<string, unknown> = { ...current };
  for (const k of new Set([...Object.keys(base), ...Object.keys(draft)])) {
    if (JSON.stringify(base[k]) === JSON.stringify(draft[k])) continue;
    if (draft[k] === undefined) delete next[k];
    else next[k] = draft[k];
  }
  return next as AssetSidecar;
}

/** "Back to the catalog": the editor goes back into its tab, its draft kept. */
export function backToCatalog(): void {
  putEditorAway();
  emit();
}

/** Cancel: the draft is dropped and its tab closed. */
export function closeAssetEditor(): void {
  const e = state.vault.editor;
  if (e) closeAssetTab(e.relPath);
}

/** Closes an asset's tab, dropping its draft; the caller asks first if it has changes. */
export function closeAssetTab(relPath: string): void {
  const id = assetTabId(relPath);
  state.tabs = state.tabs.filter((x) => x.id !== id);
  if (state.vault.editor?.relPath === relPath) state.vault.editor = null;
  const { [relPath]: _d, ...rest } = state.vault.drafts;
  state.vault.drafts = rest;
  if (state.assetTab === id) state.assetTab = null;
  emit();
}

/* ---------- Pack import (DC-040b) ---------- */

/** "Import pack": picks a folder and opens the dialog with its folders (those with files chosen). */
export async function startPackImport(): Promise<void> {
  if (!isDesktop()) return;
  let scan: PackScanInfo | null;
  try {
    scan = await pickPack();
  } catch {
    log('log.assetsImportFailed');
    emit();
    return;
  }
  if (!scan) return;
  state.vault.pack = {
    token: scan.token, name: scan.name, folders: scan.folders, chosen: new Set(scan.folders.filter((f) => f.files > 0).map((f) => f.path)),
    phase: 'choose', progress: null, result: null,
  };
  emit();
}

export function setPackName(name: string): void {
  if (state.vault.pack) state.vault.pack = { ...state.vault.pack, name };
  emit();
}

/** Ticks a folder on or off; its subfolders follow. */
export function togglePackFolder(path: string): void {
  const p = state.vault.pack;
  if (!p || p.phase !== 'choose') return;
  const on = !p.chosen.has(path);
  const chosen = new Set(p.chosen);
  for (const f of p.folders) {
    if (f.path !== path && !(path === '' || f.path.startsWith(`${path}/`))) continue;
    if (on && f.files > 0) chosen.add(f.path);
    else chosen.delete(f.path);
  }
  if (on) chosen.add(path);
  state.vault.pack = { ...p, chosen };
  emit();
}

export function setAllPackFolders(on: boolean): void {
  const p = state.vault.pack;
  if (!p || p.phase !== 'choose') return;
  state.vault.pack = { ...p, chosen: new Set(on ? p.folders.filter((f) => f.files > 0).map((f) => f.path) : []) };
  emit();
}

/** Copies the chosen folders, then gives the new files their pack tags and variant groups. */
export async function runPackImport(): Promise<void> {
  const p = state.vault.pack;
  if (!p || p.phase !== 'choose' || p.chosen.size === 0) return;
  const name = p.name.trim() || 'Pack';
  state.vault.pack = { ...p, phase: 'running', progress: { done: 0, total: p.folders.filter((f) => p.chosen.has(f.path)).reduce((n, f) => n + f.files, 0), file: '' } };
  emit();
  const off = onPackProgress((pr) => {
    const cur = state.vault.pack;
    if (!cur || pr.token !== cur.token) return;
    state.vault.pack = { ...cur, progress: { done: pr.done, total: pr.total, file: pr.file } };
    emit();
  });
  let files: PackImported[] = [];
  try {
    const r = await importPack(p.token, [...p.chosen].sort());
    files = r.files;
    if (r.failed) log('log.packFileFailed', { file: r.failed });
  } catch {
    log('log.assetsImportFailed');
  } finally {
    off();
  }
  const total = state.vault.pack?.progress?.total ?? files.length;
  const defaults = packDefaults(name, files.map((f) => f.packPath));
  // A library file's pack path is that of the file actually copied (not of a later equal one).
  const byRel = new Map([...files.filter((f) => f.reused), ...files.filter((f) => !f.reused)].map((f) => [f.relPath, f.packPath]));
  const { paths, skipped } = await afterImport(
    files.map((f) => ({ relPath: f.relPath, absPath: '', reused: f.reused })),
    (relPath) => defaults.get(byRel.get(relPath) ?? '') ?? {},
  );
  // Numbered siblings of the pack (oak_01, oak_02 …) become packages (E-31, DC-172).
  const madeOf = new Map<string, string>();
  const groups = groupsOf(state.vault.items.filter((i) => paths.includes(i.relPath) && !objectOf(i.relPath)));
  for (const g of groups) {
    const made = await makePackage(g.members, g.name, false);
    if (made) g.members.forEach((m, k) => madeOf.set(m, made.paths[k]!));
  }
  if (groups.length) {
    log('log.objectsMade', { n: groups.length });
    await refreshVault();
  }
  for (let k = 0; k < paths.length; k++) paths[k] = madeOf.get(paths[k]!) ?? paths[k]!;
  const fresh = new Set(files.filter((f) => !f.reused).map((f) => madeOf.get(f.relPath) ?? f.relPath));
  const reused = files.filter((f) => f.reused && paths.includes(madeOf.get(f.relPath) ?? f.relPath)).length;
  const result = { imported: paths.filter((p) => fresh.has(p)).length, reused, skipped, cancelled: files.length < total };
  log('log.packImported', { pack: name, n: result.imported, reused });
  state.vault.pack = state.vault.pack && { ...state.vault.pack, phase: 'done', result };
  emit();
}

/** Stops a running pack import after the current file (files already copied stay). */
export function cancelPackImport(): void {
  const p = state.vault.pack;
  if (p?.phase === 'running') void cancelPack(p.token).catch(() => undefined);
}

export function closePackImport(): void {
  if (state.vault.pack?.phase === 'running') return;
  state.vault.pack = null;
  emit();
}
