import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { refreshLibraryMaps } from './library';
import { state } from './store';
import { ASSET_VERSION, MAP_VERSION } from '../core/sidecar';
import { DEFAULT_GRID } from '../core/grid';
import { backToCatalog, closeAssetTab, draftChanged, closeAssetEditor, openAssetEditor, saveAssetEditor, updateEditorDraft, closePackImport, runPackImport, startPackImport, togglePackFolder, deleteCollectionEverywhere, importVaultAssets, refreshVault, renameCollectionEverywhere, selectEntry, shownEntries, toggleFavorite, updateSelectedAssets } from './vault';

/** The Asset Vault on a library kept in memory (DC-040). */
const selectAsset = (relPath: string, mode: 'single' | 'toggle' | 'range') => selectEntry(shownEntries().find((e) => e.key === relPath)!, mode);
let files: Map<string, string>;
let picked: string[];

function entries(): LibraryEntry[] {
  return [...files.keys()]
    .filter((k) => k.startsWith('library/') && !k.endsWith('.dm.json'))
    .map((k) => ({ name: k.slice('library/'.length), size: 1, mtimeMs: 1, sidecar: files.get(`${k}.dm.json`) ?? null }));
}

beforeEach(() => {
  files = new Map([
    ['library/oak.png', ''],
    ['library/oak.png.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Oak', assetKind: 'prop', collections: ['Forest'], plugin: { x: 1 } })],
    ['library/crypt.png', ''],
    ['library/crypt.png.dm.json', JSON.stringify({ kind: 'map', schemaVersion: 3, name: 'Crypt' })],
    ['library/plain.png', ''],
    ['library/wind.ogg', ''],
    ['library/door.ogg', ''],
    ['library/door.ogg.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'door', assetKind: 'sound', subkind: 'sfx' })],
    ['library/broken.png', ''],
    ['library/broken.png.dm.json', '{ not json'],
  ]);
  picked = [];
  const api: Partial<DcApi> = {
    listLibrary: async () => entries(),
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
        const reused = files.has(`library/${name}`);
        files.set(`library/${name}`, '');
        return { relPath: `library/${name}`, absPath: `/root/library/${name}`, reused };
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
    files.set('library/old.png', '');
    files.set('library/old.png.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION - 1, name: 'Old', assetKind: 'prop' }));
    await refreshVault();
    expect(state.vault.items.some((i) => i.relPath === 'library/old.png')).toBe(false);
    expect(state.log.filter((l) => l.key === 'log.olderAssets')).toEqual([expect.objectContaining({ params: { n: 1 } })]);
  });

  it('shows assets and sounds; maps, images without a sidecar and unreadable files stay out', async () => {
    await refreshVault();
    expect(names()).toEqual(['Oak', 'door', 'wind']);
    expect(state.vault.items.find((i) => i.asset.name === 'door')!.asset).toMatchObject({ assetKind: 'sound', subkind: 'sfx' });
  });

  it('the Map Forge lists the maps of library/maps only – no file of the flat library is a map (E-104)', async () => {
    const text = JSON.stringify({ kind: 'map', schemaVersion: MAP_VERSION, id: 'map-crypt', name: 'Crypt', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storeys: [{ id: 'eg', name: 'Erdgeschoss', ground: { media: { file: 'eg.ground.png' }, slots: [], blend: 'organic' } }] });
    window.dc!.listMaps = async () => [{ mapFile: 'library/maps/dungeons/Crypt/map.json', text, mtimeMs: 2, files: { 'eg.ground.png': { size: 10, mtimeMs: 1 } } }];
    await refreshLibraryMaps();
    expect(state.libraryMaps.map((m) => [m.mapFile, m.resource, m.copy])).toEqual([['library/maps/dungeons/Crypt/map.json', 'library/maps/dungeons/Crypt/eg.ground.png', false]]);
  });

  it('imports files with their defaults and selects them', async () => {
    picked = ['rock_2x2.png', 'portal.webm'];
    await importVaultAssets();
    expect(JSON.parse(files.get('library/rock_2x2.png.dm.json')!)).toMatchObject({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'rock', assetKind: 'prop', sizeCells: { w: 2, h: 2 } });
    expect(JSON.parse(files.get('library/portal.webm.dm.json')!)).toMatchObject({ assetKind: 'effect' });
    expect(state.vault.selected).toEqual(['library/rock_2x2.png', 'library/portal.webm']);
  });

  it('a file the library has as a map, unreadable or without a sidecar is left alone on import', async () => {
    const before = new Map(files);
    picked = ['crypt.png', 'broken.png', 'plain.png'];
    await importVaultAssets();
    for (const f of ['library/crypt.png.dm.json', 'library/broken.png.dm.json']) expect(files.get(f)).toBe(before.get(f));
    expect(files.has('library/plain.png.dm.json')).toBe(false);
    expect(state.vault.selected).toEqual([]);
    expect(state.log[0]).toMatchObject({ key: 'log.assetsNotAssets', params: { n: 3 } });
  });

  it('renaming a collection writes only the assets in it', async () => {
    await refreshVault();
    await renameCollectionEverywhere('Forest', 'Old forest');
    // The sound without a sidecar is not in the collection: no file for it.
    expect(files.has('library/wind.ogg.dm.json')).toBe(false);
  });

  it('a change shows at once: the catalog list is a new one', async () => {
    await refreshVault();
    const list = state.vault.items;
    await toggleFavorite('library/oak.png');
    expect(state.vault.items).not.toBe(list);
    expect(state.vault.items.find((i) => i.relPath === 'library/oak.png')!.asset.favorite).toBe(true);
  });

  it('a failed write is reported, not swallowed', async () => {
    await refreshVault();
    window.dc!.writeText = async () => {
      throw new Error('disk full');
    };
    await toggleFavorite('library/oak.png');
    expect(state.log[0]).toMatchObject({ key: 'log.assetWriteFailed' });
    expect(state.vault.items.find((i) => i.relPath === 'library/oak.png')!.asset.favorite).toBe(false);
  });

  it('edits the selection in the files; unknown fields survive', async () => {
    await refreshVault();
    selectAsset('library/oak.png', 'single');
    selectAsset('library/wind.ogg', 'toggle');
    await updateSelectedAssets((a) => ({ ...a, environments: ['forest'] }));
    const oak = JSON.parse(files.get('library/oak.png.dm.json')!);
    expect(oak).toMatchObject({ environments: ['forest'], plugin: { x: 1 } });
    // The sound had no sidecar: it gets one now.
    expect(JSON.parse(files.get('library/wind.ogg.dm.json')!)).toMatchObject({ assetKind: 'sound', environments: ['forest'] });
  });

  it('stars a favourite; renames and deletes a collection everywhere', async () => {
    await refreshVault();
    await toggleFavorite('library/oak.png');
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).favorite).toBe(true);
    await renameCollectionEverywhere('Forest', 'Old forest');
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).collections).toEqual(['Old forest']);
    await deleteCollectionEverywhere('Old forest');
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).collections).toEqual([]);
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
    files.set('library/hum.ogg', '');
    files.set('library/hum.ogg.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: 99, name: 'Hum' }));
    window.dc!.importAudio = async () => ({ relPath: 'library/hum.ogg', absPath: '/root/library/hum.ogg', reused: true });
    window.dc!.listFiles = async () => [];
    state.campaign = { slug: 'c', name: 'C' };
    await importAudio(true);
    expect(JSON.parse(files.get('library/hum.ogg.dm.json')!)).toEqual({ kind: 'asset', schemaVersion: 99, name: 'Hum' });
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
      files.set('library/oak_01.png', '');
      files.set('library/oak_02.png', '');
      progress.forEach((cb) => cb({ token: 't1', done: 2, total: 2, file: 'Trees/oak_02.png' }));
      return {
        files: [
          { packPath: 'Trees/oak_01.png', relPath: 'library/oak_01.png', reused: false },
          { packPath: 'Trees/oak_02.png', relPath: 'library/oak_02.png', reused: false },
          { packPath: 'Trees/oak.png', relPath: 'library/oak.png', reused: true },
          // The same picture twice in the pack: the second is the first one, copied just now.
          { packPath: 'Trees/oak_01 copy.png', relPath: 'library/oak_01.png', reused: true },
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
    expect(JSON.parse(files.get('library/oak_01.png.dm.json')!)).toMatchObject({ name: 'oak 01', tags: ['Trees', 'pack: Forest Pack'] });
    // The variant group became an object (E-31): its files share it, the group field is gone.
    const obj = JSON.parse(files.get('library/forest-pack-oak.object.json')!);
    expect(obj).toMatchObject({ kind: 'object', name: 'Forest Pack: oak' });
    expect(obj.variants.map((v: { file: string }) => v.file)).toContain('oak_01.png');
    expect(JSON.parse(files.get('library/oak_01.png.dm.json')!).group).toBeUndefined();
    // A file the library had is left as it is.
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).tags).toBeUndefined();
    expect(state.vault.pack).toMatchObject({ phase: 'done', result: { imported: 2, reused: 2, skipped: 0, cancelled: false } });
    closePackImport();
    expect(state.vault.pack).toBeNull();
  });
});

describe('the asset editor (DC-109)', () => {
  it('edits a draft – size, cover, light – and saves it on OK; unknown fields survive', async () => {
    await refreshVault();
    openAssetEditor('library/oak.png');
    expect(state.vault.editor).toMatchObject({ relPath: 'library/oak.png', tool: 'select' });
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 2, h: 2 }, cover: { shape: 'circle', x: 1, y: 1, r: 0.5 } }));
    // Nothing is written before OK.
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).cover).toBeUndefined();
    await saveAssetEditor();
    expect(JSON.parse(files.get('library/oak.png.dm.json')!)).toMatchObject({ sizeCells: { w: 2, h: 2 }, cover: { shape: 'circle', x: 1, y: 1, r: 0.5 }, plugin: { x: 1 } });
    expect(state.vault.editor).toBeNull();
  });

  it('a light source starts with a light in its middle, an effect with a loop; Cancel discards', async () => {
    files.set('library/torch.png', '');
    files.set('library/torch.png.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Torch', assetKind: 'light', sizeCells: { w: 1, h: 2 } }));
    files.set('library/portal.webm', '');
    files.set('library/portal.webm.dm.json', JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Portal', assetKind: 'effect' }));
    await refreshVault();
    openAssetEditor('library/torch.png');
    expect(state.vault.editor!.draft.light).toMatchObject({ x: 0.5, y: 1, brightFt: 20, dimFt: 40 });
    closeAssetEditor();
    expect(JSON.parse(files.get('library/torch.png.dm.json')!).light).toBeUndefined();
    openAssetEditor('library/portal.webm');
    expect(state.vault.editor!.draft.effect).toEqual({ loop: true, trigger: false });
  });
});

/** Assets as tabs (E-30, DC-034c): each keeps its editor's draft until OK or Cancel. */
describe('asset tabs', () => {
  it('open the editor as a tab in the Vault; a draft left for the catalog or another asset stays', async () => {
    await importVaultAssets();
    await refreshVault();
    state.tabs = [];
    openAssetEditor('library/oak.png');
    expect(state.ws).toBe('vault');
    expect(state.tabs.map((t) => [t.kind, t.name])).toEqual([['asset', 'Oak']]);
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 3, h: 3 } }));
    backToCatalog();
    expect(state.vault.editor).toBeNull();
    expect(state.assetTab).toBeNull();
    expect(draftChanged(state.vault.drafts['library/oak.png']!)).toBe(true);
    openAssetEditor('library/wind.ogg');
    expect(state.tabs).toHaveLength(2);
    // Back to the oak: its draft as it was left; not saved yet.
    openAssetEditor('library/oak.png');
    expect(state.vault.editor!.draft.sizeCells).toEqual({ w: 3, h: 3 });
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).sizeCells).toBeUndefined();
    await saveAssetEditor();
    expect(JSON.parse(files.get('library/oak.png.dm.json')!).sizeCells).toEqual({ w: 3, h: 3 });
    // Saved: the tab stays, without a draft.
    expect(state.tabs).toHaveLength(2);
    expect(state.vault.drafts['library/oak.png']).toBeUndefined();
    // Cancel drops the draft and closes the tab.
    openAssetEditor('library/wind.ogg');
    closeAssetEditor();
    expect(state.tabs.map((t) => t.id)).toEqual(['asset:library/oak.png']);
    closeAssetTab('library/oak.png');
    expect(state.tabs).toEqual([]);
  });

  it('a click on the asset already in the editor keeps its draft; OK keeps edits made meanwhile in the Properties', async () => {
    await refreshVault();
    state.tabs = [];
    openAssetEditor('library/oak.png');
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 4, h: 4 } }));
    openAssetEditor('library/oak.png');
    expect(state.vault.editor!.draft.sizeCells).toEqual({ w: 4, h: 4 });
    // Back to the catalog; the oak renamed in the Properties while its draft waits.
    backToCatalog();
    state.vault.selected = ['library/oak.png'];
    await updateSelectedAssets((a) => ({ ...a, name: 'Old Oak' }));
    openAssetEditor('library/oak.png');
    await saveAssetEditor();
    const saved = JSON.parse(files.get('library/oak.png.dm.json')!);
    expect(saved).toMatchObject({ name: 'Old Oak', sizeCells: { w: 4, h: 4 } });
    closeAssetTab('library/oak.png');
  });

  it('OK for an asset gone from the catalog keeps the editor open and says so', async () => {
    await refreshVault();
    state.tabs = [];
    openAssetEditor('library/oak.png');
    updateEditorDraft((a) => ({ ...a, sizeCells: { w: 2, h: 2 } }));
    state.vault.items = state.vault.items.filter((i) => i.relPath !== 'library/oak.png');
    const logged = state.log.length;
    await saveAssetEditor();
    expect(state.vault.editor?.relPath).toBe('library/oak.png');
    expect(state.log.length).toBe(logged + 1);
    closeAssetTab('library/oak.png');
  });
});
