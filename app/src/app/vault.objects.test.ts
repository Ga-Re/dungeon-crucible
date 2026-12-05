import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { fakeLibrary } from '../test/fakeLibrary';
import { state } from './store';
import { idOf } from './libraryIndex';
import { addOwnSound, addVariant, combinePlan, combineVariants, variantCandidates, adjustPackAsset, moveVaultItems, objectOf, openAssetEditor, ownSoundsOf, refreshVault, removeVariant, renameObject, selectEntry, setMainVariant, shownEntries, updateSelectedAssets } from './vault';
import { ASSET_VERSION } from '../core/sidecar';

/** Assets with variants in the Vault as packages (E-31, DC-112, DC-172), on a library kept in memory. */
let files: Map<string, string>;
const json = (p: string) => JSON.parse(files.get(p)!);
const sidecar = (name: string, extra: object = {}) => JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION, name, assetKind: 'prop', ...extra });
const O = 'library/assets/objects';
const keys = (prefix: string) => [...files.keys()].filter((k) => k.startsWith(prefix) && !k.endsWith('/.keep')).sort();

beforeEach(() => {
  files = new Map([
    [`${O}/barrel.png`, ''],
    [`${O}/barrel.png.dm.json`, sidecar('barrel', { id: 'l-barrel', tags: ['wood'] })],
    [`${O}/barrel_2.png`, ''],
    [`${O}/barrel_2.png.dm.json`, sidecar('barrel broken', { tags: ['broken'], plugin: { x: 1 } })],
    [`${O}/lamp.png`, ''],
  ]);
  const api: Partial<DcApi> = {
    ...fakeLibrary(files),
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`) && !k.slice(dir.length + 1).includes('/')),
    trash: async (rel: string) => {
      for (const k of [...files.keys()]) if (k === rel || k.startsWith(`${rel}/`)) files.delete(k);
    },
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.vault.objects = [];
  state.vault.items = [];
  state.vault.filter = {};
  state.vault.selected = [];
});
afterEach(() => {
  delete window.dc;
});

const PKG = `${O}/barrel/asset.json`;

describe('asset packages (DC-172)', () => {
  it('a variant added to a single asset makes a package: a folder with asset.json, the files moved in, no sidecars inside', async () => {
    await refreshVault();
    expect(await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`)).toBe(true);
    expect(keys(`${O}/`)).toEqual([`${O}/barrel/asset.json`, `${O}/barrel/barrel.png`, `${O}/barrel/barrel_2.png`, `${O}/lamp.png`]);
    const pkg = json(PKG);
    expect(pkg).toMatchObject({ kind: 'asset', schemaVersion: ASSET_VERSION, name: 'barrel', main: 'barrel.png', tags: ['wood'] });
    // Each variant keeps its id (references follow it); the second only what differs.
    expect(pkg.variants[0]).toEqual({ file: 'barrel.png', name: 'barrel', id: 'l-barrel' });
    expect(pkg.variants[1]).toMatchObject({ file: 'barrel_2.png', name: 'barrel broken', tags: ['broken'] });
    expect(pkg.variants[1].id).toMatch(/^l-/);
    expect(pkg.id).toMatch(/^l-/);
    const entry = shownEntries().find((e) => e.name === 'barrel')!;
    expect(entry.key).toBe(PKG);
    expect(entry.variants.map((v) => v.relPath)).toEqual([`${O}/barrel/barrel.png`, `${O}/barrel/barrel_2.png`]);
  });

  it('several chosen assets become one with variants: the first is the main one; chosen with a package they join it', async () => {
    files.set(`${O}/crate.png`, '');
    await refreshVault();
    expect(combinePlan([`${O}/barrel.png`])).toBeNull();
    expect(await combineVariants([`${O}/barrel.png`, `${O}/barrel_2.png`, `${O}/lamp.png`])).toBe(true);
    expect(json(PKG).variants.map((v: { file: string }) => v.file)).toEqual(['barrel.png', 'barrel_2.png', 'lamp.png']);
    expect(json(PKG).main).toBe('barrel.png');
    expect(combinePlan([`${O}/crate.png`, `${O}/barrel/barrel.png`, `${O}/barrel/lamp.png`])).toEqual({ target: PKG, add: [`${O}/crate.png`] });
    expect(await combineVariants([`${O}/crate.png`, `${O}/barrel/barrel.png`])).toBe(true);
    expect(keys(`${O}/`)).toEqual([`${O}/barrel/asset.json`, `${O}/barrel/barrel.png`, `${O}/barrel/barrel_2.png`, `${O}/barrel/crate.png`, `${O}/barrel/lamp.png`]);
  });

  it('what cannot be one asset is not offered: another kind, a sound, two packages', async () => {
    files.set('library/audio/sfx/door.ogg', '');
    files.set(`${O}/flame.png`, '');
    files.set(`${O}/flame.png.dm.json`, sidecar('flame', { assetKind: 'light' }));
    files.set(`${O}/crate.png`, '');
    files.set(`${O}/crate_2.png`, '');
    await refreshVault();
    expect(variantCandidates(`${O}/barrel.png`).map((i) => i.relPath)).toEqual([`${O}/barrel_2.png`, `${O}/crate.png`, `${O}/crate_2.png`, `${O}/lamp.png`]);
    expect(combinePlan([`${O}/barrel.png`, `${O}/flame.png`])).toBeNull();
    expect(combinePlan(['library/audio/sfx/door.ogg', `${O}/barrel.png`])).toBeNull();
    await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`);
    await addVariant(`${O}/crate.png`, `${O}/crate_2.png`);
    expect(combinePlan([`${O}/barrel/barrel.png`, `${O}/crate/crate.png`, `${O}/lamp.png`])).toBeNull();
  });

  it('a change to the main variant reaches the others where they keep its value; a shared field all of them', async () => {
    await refreshVault();
    await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`);
    await addVariant(PKG, `${O}/lamp.png`);
    state.vault.selected = [`${O}/barrel/barrel.png`];
    await updateSelectedAssets((a) => ({ ...a, tags: ['oak'], environments: ['cellar'] }));
    const by = (f: string) => state.vault.items.find((i) => i.relPath === `${O}/barrel/${f}`)!.asset;
    // The broken barrel set its own tags: they stay; the shared environments reach every variant.
    expect(by('barrel.png').tags).toEqual(['oak']);
    expect(by('barrel_2.png').tags).toEqual(['broken']);
    expect(by('lamp.png').environments).toEqual(['cellar']);
    expect(json(PKG)).toMatchObject({ tags: ['oak'], environments: ['cellar'] });
  });

  it('another main variant keeps every variant as it was; taking one out makes it a single asset with its own sidecar again', async () => {
    await refreshVault();
    await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`);
    await addVariant(PKG, `${O}/lamp.png`);
    await setMainVariant(`${O}/barrel/barrel_2.png`);
    expect(json(PKG).main).toBe('barrel_2.png');
    expect(shownEntries().find((e) => e.key === PKG)!.variants[0].relPath).toBe(`${O}/barrel/barrel_2.png`);
    expect(state.vault.items.find((i) => i.relPath === `${O}/barrel/barrel.png`)!.asset.tags).toEqual(['wood']);
    expect(await removeVariant(`${O}/barrel/lamp.png`)).toBe(true);
    expect(keys(`${O}/`)).toContain(`${O}/lamp.png.dm.json`);
    expect(json(`${O}/lamp.png.dm.json`)).toMatchObject({ name: 'lamp' });
    expect(json(PKG).variants.map((v: { file: string }) => v.file)).toEqual(['barrel.png', 'barrel_2.png']);
  });

  it('down to one variant the package is a single file again, its id kept', async () => {
    await refreshVault();
    await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`);
    expect(await removeVariant(`${O}/barrel/barrel_2.png`)).toBe(true);
    expect(keys(`${O}/`)).toEqual([`${O}/barrel.png`, `${O}/barrel.png.dm.json`, `${O}/barrel_2.png`, `${O}/barrel_2.png.dm.json`, `${O}/lamp.png`]);
    expect(json(`${O}/barrel.png.dm.json`)).toMatchObject({ id: 'l-barrel', tags: ['wood'] });
    expect(objectOf(`${O}/barrel.png`)).toBeNull();
  });

  it('picking a package moves it whole; its variants keep their paths in the package', async () => {
    await refreshVault();
    await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`);
    selectEntry(shownEntries().find((e) => e.key === PKG)!, 'single');
    const moved = await moveVaultItems(state.vault.selected, `${O}/cellar`);
    expect(moved).toEqual([`${O}/cellar/barrel/barrel.png`, `${O}/cellar/barrel/barrel_2.png`]);
    expect(keys(`${O}/cellar/`)).toEqual([`${O}/cellar/barrel/asset.json`, `${O}/cellar/barrel/barrel.png`, `${O}/cellar/barrel/barrel_2.png`]);
    expect(objectOf(`${O}/cellar/barrel/barrel.png`)!.relPath).toBe(`${O}/cellar/barrel/asset.json`);
  });

  it('a sound of its own: a single asset becomes a package; the sound is written by its name in the folder', async () => {
    await refreshVault();
    window.dc!.pickPackageSound = async (folder: string) => {
      files.set(`${folder}/crackle.ogg`, '');
      return 'crackle.ogg';
    };
    const r = await addOwnSound(`${O}/lamp.png`);
    expect(r).toEqual({ asset: `${O}/lamp/lamp.png`, sound: `${O}/lamp/crackle.ogg` });
    expect(ownSoundsOf(`${O}/lamp/lamp.png`)).toEqual([`${O}/lamp/crackle.ogg`]);
    state.vault.selected = [r!.asset];
    await updateSelectedAssets((a) => ({ ...a, sound: { sound: r!.sound, radiusFt: 15, volume: 0.5, fade: true } }));
    expect(json(`${O}/lamp/asset.json`).sound).toEqual({ file: 'crackle.ogg', radiusFt: 15, volume: 0.5, fade: true });
    // The sound is no variant.
    await refreshVault();
    expect(shownEntries().find((e) => e.name === 'lamp')!.variants.map((v) => v.relPath)).toEqual([`${O}/lamp/lamp.png`]);
    expect(state.vault.items.find((i) => i.relPath === `${O}/lamp/lamp.png`)!.asset.sound?.sound).toBe(`${O}/lamp/crackle.ogg`);
  });

  it('a house whose inside joins it: the inside is named by its file in the package, and found again when taken out', async () => {
    const trigger = { mode: 'enter', nearFt: 10, confirm: false, leaveOff: true };
    files.set(`${O}/hut.png`, '');
    files.set(`${O}/hut.png.dm.json`, sidecar('hut', { interior: { asset: `${O}/hut_in.png`, walls: [], trigger } }));
    files.set(`${O}/hut_in.png`, '');
    await refreshVault();
    await addVariant(`${O}/hut.png`, `${O}/hut_in.png`);
    expect(json(`${O}/hut/asset.json`).interior.asset).toBe('hut_in.png');
    expect(state.vault.items.find((i) => i.relPath === `${O}/hut/hut.png`)!.asset.interior!.asset).toBe(`${O}/hut/hut_in.png`);
    await removeVariant(`${O}/hut/hut_in.png`);
    expect(json(`${O}/hut.png.dm.json`).interior.asset).toBe(`${O}/hut_in.png`);
  });

  it('a sound dialog cancelled leaves the single asset as it was, its id kept', async () => {
    files.set(`${O}/lamp.png.dm.json`, sidecar('lamp', { id: 'l-lamp0000' }));
    await refreshVault();
    window.dc!.pickPackageSound = async () => null;
    expect(await addOwnSound(`${O}/lamp.png`)).toBeNull();
    expect(keys(`${O}/lamp`)).toEqual([`${O}/lamp.png`, `${O}/lamp.png.dm.json`]);
    expect(json(`${O}/lamp.png.dm.json`).id).toBe('l-lamp0000');
    await refreshVault();
    expect(idOf(`${O}/lamp.png`)).toBe('l-lamp0000');
  });

  it('a variant whose file is missing keeps what it took from the main variant when another becomes main', async () => {
    files.set(`${O}/torch/asset.json`, JSON.stringify({
      kind: 'asset', schemaVersion: ASSET_VERSION, name: 'Torch', assetKind: 'light', main: 'on.png',
      light: { x: 0.5, y: 0.5, brightFt: 20, dimFt: 40, color: '#ffb060' },
      variants: [{ file: 'on.png', name: 'On', id: 'l-on' }, { file: 'off.png', name: 'Off', id: 'l-off', light: null }, { file: 'gone.png', name: 'Gone', id: 'l-gone', hand: 1 }],
    }));
    files.set(`${O}/torch/on.png`, '');
    files.set(`${O}/torch/off.png`, '');
    await refreshVault();
    await setMainVariant(`${O}/torch/off.png`);
    const pkg = json(`${O}/torch/asset.json`);
    expect(pkg.main).toBe('off.png');
    expect(pkg.variants.find((v: { file: string }) => v.file === 'gone.png')).toMatchObject({ id: 'l-gone', light: { brightFt: 20 }, hand: 1 });
    // An edit to another variant while the main's file is missing keeps the main.
    files.delete(`${O}/torch/off.png`);
    await refreshVault();
    state.vault.selected = [`${O}/torch/on.png`];
    await updateSelectedAssets((a) => ({ ...a, tags: ['x'] }));
    expect(json(`${O}/torch/asset.json`)).toMatchObject({ main: 'off.png' });
    expect(json(`${O}/torch/asset.json`).light).toBeUndefined();
  });

  it('a single asset is never moved into a package folder by its folder; a variant without id keeps its unknown fields', async () => {
    await refreshVault();
    await addVariant(`${O}/barrel.png`, `${O}/barrel_2.png`);
    expect(await moveVaultItems([`${O}/lamp.png`], `${O}/barrel`)).toEqual([]);
    expect(files.has(`${O}/lamp.png`)).toBe(true);
    expect(state.log[0]!.key).toBe('log.moveIntoPackage');
    const pkg = json(PKG);
    pkg.variants[1] = { file: 'barrel_2.png', name: 'barrel broken', mine: true };
    files.set(PKG, JSON.stringify(pkg));
    await refreshVault();
    await renameObject(PKG, 'Barrels');
    expect(json(PKG).variants[1]).toMatchObject({ file: 'barrel_2.png', mine: true, id: expect.stringMatching(/^l-/) });
  });

  it('a pack\'s assets are shown live when their pack is chosen; they are read only', async () => {
    state.textures = { ...state.textures, content: [{ ref: 'pack:Forest/assets/objects/oak.webp', pack: 'Forest', path: 'assets/objects/oak.webp', name: 'oak', kind: 'prop', subkind: 'objects' }] };
    await refreshVault();
    expect(shownEntries().some((e) => e.key.startsWith('pack:'))).toBe(false);
    state.vault.filter = { pack: 'Forest' };
    expect(shownEntries().map((e) => [e.key, e.variants[0].asset.tags])).toEqual([['pack:Forest/assets/objects/oak.webp', ['assets', 'objects', 'pack: Forest']]]);
    state.vault.selected = ['pack:Forest/assets/objects/oak.webp'];
    expect(await updateSelectedAssets((a) => ({ ...a, tags: ['x'] }))).toBe(false);
    expect(state.log[0]!.key).toBe('log.packReadOnly');
    expect(await moveVaultItems(['pack:Forest/assets/objects/oak.webp'], `${O}/x`)).toEqual([]);
    // Opening one in the editor (a double click) says why nothing opens.
    state.log.length = 0;
    openAssetEditor('pack:Forest/assets/objects/oak.webp');
    expect(state.vault.editor).toBeNull();
    expect(state.log[0]!.key).toBe('log.packReadOnly');
    state.textures = { ...state.textures, content: [] };
  });

  it('a pack\'s asset adjusted (L-12): a package of the library refers to the pack\'s picture; its settings are written there; taken out, the pack\'s asset is as it was', async () => {
    const REF = 'pack:Forest/assets/objects/oak.webp';
    state.textures = { ...state.textures, content: [{ ref: REF, pack: 'Forest', path: 'assets/objects/oak.webp', name: 'oak', kind: 'prop', subkind: 'objects' }] };
    await refreshVault();
    const made = await adjustPackAsset(REF);
    expect(made).toBe(`${O}/oak/asset.json`);
    expect(json(made!)).toMatchObject({ kind: 'asset', name: 'oak', main: REF, variants: [{ file: REF, name: 'oak' }] });
    expect(json(made!).variants[0].id).toBeUndefined();
    // Shown as the library's own; changes are written into the package.
    state.vault.filter = {};
    expect(shownEntries().find((e) => e.key === made)!.variants[0].relPath).toBe(REF);
    state.vault.selected = [REF];
    expect(await updateSelectedAssets((a) => ({ ...a, light: { x: 0.5, y: 0.5, brightFt: 10, dimFt: 20, color: '#ffaa00' } }))).toBe(true);
    expect(json(made!).light).toMatchObject({ brightFt: 10 });
    expect(state.assetInfo[REF]!.light).toMatchObject({ brightFt: 10 });
    // Not shown twice under its pack.
    state.vault.filter = { pack: 'Forest' };
    expect(shownEntries()).toEqual([]);
    expect(await removeVariant(REF)).toBe(true);
    expect(files.has(made!)).toBe(false);
    expect(shownEntries().map((e) => e.key)).toEqual([REF]);
    state.textures = { ...state.textures, content: [] };
  });

  it('never writes over a package it cannot read (e.g. from a newer app)', async () => {
    const newer = JSON.stringify({ kind: 'asset', schemaVersion: ASSET_VERSION + 1, name: 'Hut', future: true });
    files.set(`${O}/hut/asset.json`, newer);
    files.set(`${O}/hut/roof.png`, '');
    await refreshVault();
    expect(files.get(`${O}/hut/asset.json`)).toBe(newer);
    expect(state.vault.items.some((i) => i.relPath.startsWith(`${O}/hut/`))).toBe(false);
  });
});
