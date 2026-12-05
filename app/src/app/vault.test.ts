import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { refreshLibraryMaps } from './library';
import { fakeLibrary } from '../test/fakeLibrary';
import { state } from './store';
import { ASSET_VERSION } from '../core/sidecar';
import { backToCatalog, closeAssetTab, draftChanged, closeAssetEditor, openAssetEditor, saveAssetEditor, updateEditorDraft, closePackImport, runPackImport, startPackImport, togglePackFolder, deleteCollectionEverywhere, importVaultAssets, refreshVault, renameCollectionEverywhere, selectEntry, shownEntries, toggleFavorite, updateSelectedAssets } from './vault';

/** The Asset Vault on a library kept in memory (DC-040). */
const selectAsset = (relPath: string, mode: 'single' | 'toggle' | 'range') => selectEntry(shownEntries().find((e) => e.key === relPath)!, mode);
let files: Map<string, string>;
let picked: string[];

beforeEach(() => {
  files = new Map([
    ['library/assets/objects/oak.png', ''],
    ['library/assets/objects/oak.png.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Oak', assetKind: 'prop', collections: ['Forest'], plugin: { x: 1 } })],
    ['library/assets/objects/crypt.png', ''],
    ['library/assets/objects/crypt.png.dm.json', JSON.stringify({ kind: 'map', schemaVersion: 3, name: 'Crypt' })],
    ['library/assets/objects/plain.png', ''],
    ['library/audio/ambient/wind.ogg', ''],
    ['library/audio/sfx/door.ogg', ''],
    ['library/audio/sfx/door.ogg.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'door', assetKind: 'sound', subkind: 'sfx' })],
    ['library/assets/objects/broken.png', ''],
    ['library/assets/objects/broken.png.dm.json', '{ not json'],
  ]);
  picked = [];
  const api: Partial<DcApi> = {
    ...fakeLibrary(files),
    trash: async (rel: string) => {
      for (const k of [...files.keys()]) if (k === rel || k.startsWith(`${rel}/`)) files.delete(k);
    },
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`) && !k.endsWith('.dm.json')),
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => {
      files.set(rel, content);
    },
    importAssets: async () =>
      picked.map((name) => {
        // A file the library has already is reused (same content), not copied.
        const rel = `library/${name.endsWith('.ogg') ? 'audio/ambient' : name.endsWith('.webm') ? 'assets/effects' : 'assets/objects'}/${name}`;
        const reused = files.has(rel);
        files.set(rel, '');
        return { relPath: rel, absPath: `/root/${rel}`, reused };
      }),
  };
  window.dc = api as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(() => {
  delete window.dc;
});

const names = () => state.vault.items.map((i) => i.asset.name).sort();

describe('the Asset Vault', () => {
  it('an asset file of an earlier development version is not shown and said so once (E-103); a map file is no asset', async () => {
    files.set('library/assets/objects/old.png', '');
    files.set('library/assets/objects/old.png.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION - 1, name: 'Old', assetKind: 'prop' }));
    await refreshVault();
    expect(state.vault.items.some((i) => i.relPath === 'library/assets/objects/old.png')).toBe(false);
    expect(state.log.filter((l) => l.key === 'log.olderAssets')).toEqual([expect.objectContaining({ params: { n: 1 } })]);
  });

  it('shows every file of the assets and sounds (E-106), with a sidecar or none yet; unreadable ones stay out', async () => {
    await refreshVault();
    expect(names()).toEqual(['Oak', 'door', 'plain', 'wind']);
    expect(state.vault.items.find((i) => i.asset.name === 'door')!.asset).toMatchObject({ assetKind: 'sound', subkind: 'sfx' });
  });

  it('the Map Forge lists no assets as maps: maps are folders of their own (E-106)', async () => {
    await refreshLibraryMaps();
    expect(state.libraryMaps).toEqual([]);
  });

  it('a file\'s folder gives its kind: effects, map pieces, handouts, sound effects (E-106)', async () => {
    files.set('library/assets/effects/glow.png', '');
    files.set('library/assets/buildings/hut.png', '');
    files.set('library/handouts/letter.png', '');
    await refreshVault();
    const kind = (p: string) => state.vault.items.find((i) => i.relPath === p)!.asset;
    expect(kind('library/assets/effects/glow.png').assetKind).toBe('effect');
    expect(kind('library/assets/buildings/hut.png').assetKind).toBe('tile');
    expect(kind('library/handouts/letter.png').assetKind).toBe('handout');
    expect(kind('library/audio/ambient/wind.ogg')).toMatchObject({ assetKind: 'sound', subkind: 'ambience' });
  });

  it('imports files with their defaults and selects them', async () => {
    picked = ['rock_2x2.png', 'portal.webm'];
    await importVaultAssets();
    expect(JSON.parse(files.get('library/assets/objects/rock_2x2.png.dm.json')!)).toMatchObject({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'rock', assetKind: 'prop', sizeCells: { w: 2, h: 2 } });
    expect(JSON.parse(files.get('library/assets/effects/portal.webm.dm.json')!)).toMatchObject({ assetKind: 'effect' });
    expect(state.vault.selected).toEqual(['library/assets/objects/rock_2x2.png', 'library/assets/effects/portal.webm']);
  });

  it('a file the library has with a sidecar it cannot read is left alone on import; one without a sidecar gets its defaults', async () => {
    const before = new Map(files);
    picked = ['crypt.png', 'broken.png', 'plain.png'];
    await importVaultAssets();
    for (const f of ['library/assets/objects/crypt.png.dm.json', 'library/assets/objects/broken.png.dm.json']) expect(files.get(f)).toBe(before.get(f));
    expect(JSON.parse(files.get('library/assets/objects/plain.png.dm.json')!)).toMatchObject({ kind: 'asset', name: 'plain' });
    expect(state.vault.selected).toEqual(['library/assets/objects/plain.png']);
    expect(state.log.find((l) => l.key === 'log.assetsNotAssets')).toMatchObject({ params: { n: 2 } });
  });

  it('renaming a collection writes only the assets in it', async () => {
    await refreshVault();
    await renameCollectionEverywhere('Forest', 'Old forest');
    // The sound without a sidecar is not in the collection: no file for it.
    expect(files.has('library/audio/ambient/wind.ogg.dm.json')).toBe(false);
  });

  it('a change shows at once: the catalog list is a new one', async () => {
    await refreshVault();
    const list = state.vault.items;
    await toggleFavorite('library/assets/objects/oak.png');
    expect(state.vault.items).not.toBe(list);
    expect(state.vault.items.find((i) => i.relPath === 'library/assets/objects/oak.png')!.asset.favorite).toBe(true);
  });

  it('a failed write is reported, not swallowed', async () => {
    await refreshVault();
    window.dc!.writeText = async () => {
      throw new Error('disk full');
    };
    await toggleFavorite('library/assets/objects/oak.png');
    expect(state.log[0]).toMatchObject({ key: 'log.assetWriteFailed' });
    expect(state.vault.items.find((i) => i.relPath === 'library/assets/objects/oak.png')!.asset.favorite).toBe(false);
  });

  it('edits the selection in the files; unknown fields survive', async () => {
    await refreshVault();
    selectAsset('library/assets/objects/oak.png', 'single');
    selectAsset('library/audio/ambient/wind.ogg', 'toggle');
    await updateSelectedAssets((a) => ({ ...a, environments: ['forest'] }));
    const oak = JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!);
    expect(oak).toMatchObject({ environments: ['forest'], plugin: { x: 1 } });
    // The sound had no sidecar: it gets one now.
    expect(JSON.parse(files.get('library/audio/ambient/wind.ogg.dm.json')!)).toMatchObject({ assetKind: 'sound', environments: ['forest'] });
  });

  it('stars a favourite; renames and deletes a collection everywhere', async () => {
    await refreshVault();
    await toggleFavorite('library/assets/objects/oak.png');
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).favorite).toBe(true);
    await renameCollectionEverywhere('Forest', 'Old forest');
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).collections).toEqual(['Old forest']);
    await deleteCollectionEverywhere('Old forest');
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).collections).toEqual([]);
  });

  it('selects one, toggles more, and a range', async () => {
    await refreshVault();
    const order = shownEntries().map((e) => e.key);
    selectAsset(order[0]!, 'single');
    selectAsset(order[2]!, 'range');
    expect(state.vault.selected).toEqual(order.slice(0, 3));
    selectAsset(order[1]!, 'toggle');
    expect(state.vault.selected).toEqual([order[0], order[2]]);
  });
});

describe('importing audio in the soundboard', () => {
  it('never writes over a sidecar it cannot read', async () => {
    const { importAudio } = await import('./soundboard');
    files.set('library/audio/ambient/hum.ogg', '');
    files.set('library/audio/ambient/hum.ogg.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: 99, name: 'Hum' }));
    window.dc!.importAudio = async () => ({ relPath: 'library/audio/ambient/hum.ogg', absPath: '/root/library/audio/ambient/hum.ogg', reused: true });
    window.dc!.listFiles = async () => [];
    state.campaign = { slug: 'c', name: 'C' };
    await importAudio(true);
    expect(JSON.parse(files.get('library/audio/ambient/hum.ogg.dm.json')!)).toEqual({ kind: 'asset', schemaVersion: 99, name: 'Hum' });
    state.campaign = null;
  });
});

describe('pack import (DC-040b)', () => {
  it('chooses folders, imports them with folder tags, pack tag and variant groups, then sums up', async () => {
    const progress: ((p: { token: string; done: number; total: number; file: string }) => void)[] = [];
    let asked: string[] = [];
    window.dc!.pickPack = async () => ({
      token: 't1', name: 'Forest Pack',
      folders: [{ path: '', files: 0, bytes: 0 }, { path: 'Trees', files: 2, bytes: 2 }, { path: 'Sounds', files: 1, bytes: 1 }, { path: 'Empty', files: 0, bytes: 0 }],
    });
    window.dc!.onPackProgress = (cb) => {
      progress.push(cb);
      return () => undefined;
    };
    window.dc!.importPack = async (_token, folders) => {
      asked = folders;
      files.set('library/assets/objects/oak_01.png', '');
      files.set('library/assets/objects/oak_02.png', '');
      progress.forEach((cb) => cb({ token: 't1', done: 2, total: 2, file: 'Trees/oak_02.png' }));
      return {
        files: [
          { packPath: 'Trees/oak_01.png', relPath: 'library/assets/objects/oak_01.png', reused: false },
          { packPath: 'Trees/oak_02.png', relPath: 'library/assets/objects/oak_02.png', reused: false },
          { packPath: 'Trees/oak.png', relPath: 'library/assets/objects/oak.png', reused: true },
          // The same picture twice in the pack: the second is the first one, copied just now.
          { packPath: 'Trees/oak_01 copy.png', relPath: 'library/assets/objects/oak_01.png', reused: true },
        ],
        failed: null,
      };
    };
    await startPackImport();
    const pack = state.vault.pack!;
    expect(pack.phase).toBe('choose');
    // Folders with files are chosen; empty ones not.
    expect([...pack.chosen].sort()).toEqual(['Sounds', 'Trees']);
    togglePackFolder('Sounds');
    await runPackImport();
    expect(asked).toEqual(['Trees']);
    // The variant group became a package (E-31, DC-172): a folder with its files, their values in asset.json, no group.
    const pkg = JSON.parse(files.get('library/assets/objects/forest-pack-oak/asset.json')!);
    expect(pkg).toMatchObject({ kind: 'asset', name: 'Forest Pack: oak', main: 'oak_01.png', tags: ['Trees', 'pack: Forest Pack'] });
    expect(pkg.group).toBeUndefined();
    expect(pkg.variants.map((v: { file: string; name: string }) => [v.file, v.name])).toEqual([['oak_01.png', 'oak 01'], ['oak_02.png', 'oak 02']]);
    expect([...files.keys()].filter((k) => k.includes('oak_0')).sort()).toEqual(['library/assets/objects/forest-pack-oak/oak_01.png', 'library/assets/objects/forest-pack-oak/oak_02.png']);
    // A file the library had is left as it is.
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).tags).toBeUndefined();
    expect(state.vault.pack).toMatchObject({ phase: 'done', result: { imported: 2, reused: 2, skipped: 0, cancelled: false } });
    closePackImport();
    expect(state.vault.pack).toBeNull();
  });
});

describe('the asset editor (DC-109)', () => {

  it('a handout opens with how it is shown, not with a footprint; OK writes only what was set', async () => {
    files.set('library/handouts/letter.png', '');
    await refreshVault();
    openAssetEditor('library/handouts/letter.png');
    const draft = state.vault.editor!.draft;
    expect(draft.sizeCells).toBeUndefined();
    expect(draft.handout).toEqual({ frame: 'none', paper: 'none', size: 'centred', rotated: false });
    updateEditorDraft((a) => ({ ...a, subkind: 'letter', handout: { ...a.handout!, frame: 'gold', paper: 'parchment', title: 'From the baron', rotated: true } }));
    await saveAssetEditor();
    const saved = JSON.parse(files.get('library/handouts/letter.png.dm.json')!);
    expect(saved).toMatchObject({ assetKind: 'handout', subkind: 'letter', handout: { frame: 'gold', paper: 'parchment', title: 'From the baron', size: 'centred', rotated: true } });
    expect(saved.sizeCells).toBeUndefined();
    closeAssetTab('library/handouts/letter.png');
  });

  it('a sound does not open in the editor (it has no footprint, mask or light to set)', async () => {
    await refreshVault();
    openAssetEditor('library/audio/sfx/door.ogg');
    expect(state.vault.editor).toBeNull();
    expect(state.tabs.some((x) => x.kind === 'asset')).toBe(false);
  });
  it('edits a draft – size, cover, light – and saves it on OK; unknown fields survive', async () => {
    await refreshVault();
    openAssetEditor('library/assets/objects/oak.png');
    expect(state.vault.editor).toMatchObject({ relPath: 'library/assets/objects/oak.png', tool: 'select' });
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 2, h: 2 }, cover: { shape: 'circle', x: 1, y: 1, r: 0.5 } }));
    // Nothing is written before OK.
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).cover).toBeUndefined();
    await saveAssetEditor();
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!)).toMatchObject({ sizeCells: { w: 2, h: 2 }, cover: { shape: 'circle', x: 1, y: 1, r: 0.5 }, plugin: { x: 1 } });
    expect(state.vault.editor).toBeNull();
  });

  it('a light source starts with a light in its middle, an effect with a loop; Cancel discards', async () => {
    files.set('library/assets/objects/torch.png', '');
    files.set('library/assets/objects/torch.png.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Torch', assetKind: 'light', sizeCells: { w: 1, h: 2 } }));
    files.set('library/assets/effects/portal.webm', '');
    files.set('library/assets/effects/portal.webm.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Portal', assetKind: 'effect' }));
    await refreshVault();
    openAssetEditor('library/assets/objects/torch.png');
    expect(state.vault.editor!.draft.light).toMatchObject({ x: 0.5, y: 1, brightFt: 20, dimFt: 40 });
    closeAssetEditor();
    expect(JSON.parse(files.get('library/assets/objects/torch.png.dm.json')!).light).toBeUndefined();
    openAssetEditor('library/assets/effects/portal.webm');
    expect(state.vault.editor!.draft.effect).toEqual({ loop: true, trigger: false });
  });
});

/** Assets as tabs (E-30, DC-034c): each keeps its editor's draft until OK or Cancel. */
describe('asset tabs', () => {
  it('open the editor as a tab in the Vault; a draft left for the catalog or another asset stays', async () => {
    await importVaultAssets();
    await refreshVault();
    state.tabs = [];
    openAssetEditor('library/assets/objects/oak.png');
    expect(state.ws).toBe('vault');
    expect(state.tabs.map((t) => [t.kind, t.name])).toEqual([['asset', 'Oak']]);
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 3, h: 3 } }));
    backToCatalog();
    expect(state.vault.editor).toBeNull();
    expect(state.assetTab).toBeNull();
    expect(draftChanged(state.vault.drafts['library/assets/objects/oak.png']!)).toBe(true);
    openAssetEditor('library/assets/objects/plain.png');
    expect(state.tabs).toHaveLength(2);
    // Back to the oak: its draft as it was left; not saved yet.
    openAssetEditor('library/assets/objects/oak.png');
    expect(state.vault.editor!.draft.sizeCells).toEqual({ w: 3, h: 3 });
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).sizeCells).toBeUndefined();
    await saveAssetEditor();
    expect(JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!).sizeCells).toEqual({ w: 3, h: 3 });
    // Saved: the tab stays, without a draft.
    expect(state.tabs).toHaveLength(2);
    expect(state.vault.drafts['library/assets/objects/oak.png']).toBeUndefined();
    // Cancel drops the draft and closes the tab.
    openAssetEditor('library/assets/objects/plain.png');
    closeAssetEditor();
    expect(state.tabs.map((t) => t.id)).toEqual(['asset:library/assets/objects/oak.png']);
    closeAssetTab('library/assets/objects/oak.png');
    expect(state.tabs).toEqual([]);
  });

  it('a click on the asset already in the editor keeps its draft; OK keeps edits made meanwhile in the Properties', async () => {
    await refreshVault();
    state.tabs = [];
    openAssetEditor('library/assets/objects/oak.png');
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 4, h: 4 } }));
    openAssetEditor('library/assets/objects/oak.png');
    expect(state.vault.editor!.draft.sizeCells).toEqual({ w: 4, h: 4 });
    // Back to the catalog; the oak renamed in the Properties while its draft waits.
    backToCatalog();
    state.vault.selected = ['library/assets/objects/oak.png'];
    await updateSelectedAssets((a) => ({ ...a, name: 'Old Oak' }));
    openAssetEditor('library/assets/objects/oak.png');
    await saveAssetEditor();
    const saved = JSON.parse(files.get('library/assets/objects/oak.png.dm.json')!);
    expect(saved).toMatchObject({ name: 'Old Oak', sizeCells: { w: 4, h: 4 } });
    closeAssetTab('library/assets/objects/oak.png');
  });

  it('OK for an asset gone from the catalog keeps the editor open and says so', async () => {
    await refreshVault();
    state.tabs = [];
    openAssetEditor('library/assets/objects/oak.png');
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 2, h: 2 } }));
    state.vault.items = state.vault.items.filter((i) => i.relPath !== 'library/assets/objects/oak.png');
    const logged = state.log.length;
    await saveAssetEditor();
    expect(state.vault.editor?.relPath).toBe('library/assets/objects/oak.png');
    expect(state.log.length).toBe(logged + 1);
    closeAssetTab('library/assets/objects/oak.png');
  });
});
