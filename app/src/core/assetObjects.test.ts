import { describe, expect, it } from 'vitest';
import { applyObjects, catalogEntries, followMain, groupsOf, packageFileJson, packageObject, packageOf, packageVariants, parseAssetPackage, randomChoices, rollPlacement, sharedOf, stampSteps, withUnknown } from './assetObjects';
import { ASSET_VERSION, type AssetSidecar } from './sidecar';

/** Assets with variants (E-31, DC-112) as packages (DC-172). */
const asset = (name: string, p: Partial<AssetSidecar> = {}): AssetSidecar => ({
  kind: 'asset', schemaVersion: ASSET_VERSION, name, assetKind: 'prop', tags: [], environments: [], collections: [], favorite: false, ...p,
});
const item = (file: string, a: AssetSidecar) => ({ relPath: `library/${file}`, asset: a });

const DIR = 'library/assets/objects/lighting/torch';
const FILE = `${DIR}/asset.json`;
const torchJson = {
  kind: 'asset', schemaVersion: ASSET_VERSION, id: 'a-torch', name: 'Torch', assetKind: 'light', subkind: 'lighting', tags: ['wall'],
  sizeCells: { w: 1, h: 1 }, main: 'torch.webp',
  variants: [
    { file: 'torch.webp', name: 'Burning', id: 'v-on' },
    { file: 'torch-off.webp', name: 'Out', id: 'v-off', light: null, sound: null },
  ],
  light: { x: 0.5, y: 0.5, brightFt: 20, dimFt: 40, color: '#ffb060', animation: { kind: 'flicker', strength: 0.4, speed: 1 } },
  sound: { file: 'crackle.ogg', radiusFt: 15, volume: 0.5, fade: true },
  plugin: { keep: true },
};

describe('an asset package (DC-172)', () => {
  it('is read with its own files as library paths; each variant a full asset with what it sets', () => {
    const r = parseAssetPackage(FILE, JSON.stringify(torchJson));
    if (!r.ok) throw new Error(r.reason);
    expect(r.value.sound).toMatchObject({ sound: `${DIR}/crackle.ogg` });
    const [on, off] = packageVariants(FILE, r.value);
    expect(on).toMatchObject({ relPath: `${DIR}/torch.webp`, asset: { name: 'Burning', id: 'v-on', tags: ['wall'], light: { brightFt: 20 }, sound: { sound: `${DIR}/crackle.ogg` } } });
    expect(off!.relPath).toBe(`${DIR}/torch-off.webp`);
    expect(off!.asset).toMatchObject({ name: 'Out', id: 'v-off', tags: ['wall'] });
    expect(off!.asset.light).toBeUndefined();
    expect(off!.asset.sound).toBeUndefined();
    expect(packageObject(FILE, r.value)).toMatchObject({ id: 'a-torch', name: 'Torch', main: 'assets/objects/lighting/torch/torch.webp', variants: [{ file: 'assets/objects/lighting/torch/torch.webp', name: 'Burning' }, { file: 'assets/objects/lighting/torch/torch-off.webp', name: 'Out' }] });
  });

  it('a file without variants, with a variant in another folder or of another kind is no package', () => {
    expect(parseAssetPackage(FILE, JSON.stringify({ ...torchJson, variants: [] })).ok).toBe(false);
    expect(parseAssetPackage(FILE, JSON.stringify({ ...torchJson, variants: [{ file: '../x.webp', name: 'X' }] })).ok).toBe(false);
    expect(parseAssetPackage(FILE, JSON.stringify({ ...torchJson, kind: 'map' })).ok).toBe(false);
  });

  it('is written from its variants: the main variant\'s values on top, the others only what differs; unknown fields and own files kept', () => {
    const r = parseAssetPackage(FILE, JSON.stringify(torchJson));
    if (!r.ok) throw new Error(r.reason);
    const members = packageVariants(FILE, r.value);
    const doc = packageOf(packageObject(FILE, r.value), members);
    expect(doc.variants).toEqual([
      { file: 'torch.webp', name: 'Burning', id: 'v-on' },
      { file: 'torch-off.webp', name: 'Out', id: 'v-off', light: null, sound: null },
    ]);
    const json = packageFileJson(FILE, withUnknown(doc, r.raw));
    expect(json).toMatchObject({ id: 'a-torch', main: 'torch.webp', sound: { file: 'crackle.ogg' }, plugin: { keep: true } });
    expect((json.sound as Record<string, unknown>).sound).toBeUndefined();
    // Read again, the same.
    const again = parseAssetPackage(FILE, JSON.stringify(json));
    expect(again.ok && packageVariants(FILE, again.value)).toEqual(members);
  });

  it('another main variant: the values move, every variant stays as it was', () => {
    const r = parseAssetPackage(FILE, JSON.stringify(torchJson));
    if (!r.ok) throw new Error(r.reason);
    const members = packageVariants(FILE, r.value);
    const o = packageObject(FILE, r.value);
    const doc = packageOf({ ...o, main: 'assets/objects/lighting/torch/torch-off.webp' }, members);
    expect(doc.main).toBe('torch-off.webp');
    expect(doc.light).toBeUndefined();
    expect(doc.variants[0]).toMatchObject({ file: 'torch.webp', light: { brightFt: 20 } });
    expect(packageVariants(FILE, doc)).toEqual(members);
  });

  it('a change to the main variant reaches the others where they kept its value', () => {
    const base = asset('on', { tags: ['wall'], light: { x: 0, y: 0, brightFt: 20, dimFt: 40, color: '#ffb060' } });
    const others = [item('a.png', asset('same', { tags: ['wall'], light: base.light })), item('b.png', asset('own', { tags: ['own'], light: { ...base.light!, color: '#0000ff' } }))];
    const after = { ...base, tags: ['torch'], light: { ...base.light!, brightFt: 10 } };
    const [a, b] = followMain(others, base, after);
    expect(a!.asset).toMatchObject({ tags: ['torch'], light: { brightFt: 10 } });
    expect(b!.asset).toMatchObject({ tags: ['own'], light: { brightFt: 20, color: '#0000ff' } });
  });

  it('groups of two or more single assets become packages, members by path', () => {
    const items = [item('hut_roof.png', asset('roof', { group: 'Hut' })), item('hut_in.png', asset('in', { group: 'Hut' })), item('barrel.png', asset('barrel', { group: 'Barrel' }))];
    expect(groupsOf(items)).toEqual([{ name: 'Hut', members: ['library/hut_in.png', 'library/hut_roof.png'] }]);
  });
});

describe('the catalog', () => {
  const roof = item('hut_roof.png', asset('hut roof', { group: 'Hut', subkind: 'building', tags: ['roof'] }));
  const burnt = item('hut_burnt.png', asset('hut burnt', { group: 'Hut', tags: ['burning'] }));
  const rock = item('rock.png', asset('rock'));
  const obj = {
    relPath: 'library/hut/asset.json',
    doc: { name: 'Simple hut', assetKind: 'prop' as const, subkind: 'building', environments: ['village'], collections: [], favorite: true, sizeCells: { w: 3, h: 3 }, main: 'hut_roof.png', variants: [{ file: 'hut_roof.png', name: 'Roof' }, { file: 'hut_burnt.png', name: 'Burnt' }] },
  };

  it('variants take the shared fields of their object; their own tags stay', () => {
    const [r, b] = applyObjects([roof, burnt, rock], [obj]);
    expect(r!.asset).toMatchObject({ subkind: 'building', environments: ['village'], favorite: true, sizeCells: { w: 3, h: 3 }, tags: ['roof'] });
    expect(b!.asset).toMatchObject({ subkind: 'building', tags: ['burning'] });
    expect(sharedOf(obj.doc)).toEqual({ assetKind: 'prop', subkind: 'building', environments: ['village'], collections: [], favorite: true, sizeCells: { w: 3, h: 3 } });
  });

  it('shows an object once (its main variant first) and single assets as they are', () => {
    const entries = catalogEntries(applyObjects([roof, burnt, rock], [obj]), [obj]);
    expect(entries.map((e) => [e.key, e.name, e.variants.map((v) => v.relPath)])).toEqual([
      ['library/rock.png', 'rock', ['library/rock.png']],
      ['library/hut/asset.json', 'Simple hut', ['library/hut_roof.png', 'library/hut_burnt.png']],
    ]);
  });

  it('a variant listed whose file is gone is left out; an object with none left is not shown', () => {
    const entries = catalogEntries([rock], [obj]);
    expect(entries.map((e) => e.key)).toEqual(['library/rock.png']);
  });
});

describe('a random variant (E-31, DC-115)', () => {
  const barrels = [item('barrel_a.png', asset('a')), item('barrel_b.png', asset('b')), item('barrel_c.png', asset('c'))];
  const obj = { relPath: 'library/barrel/asset.json', doc: { name: 'Barrel', assetKind: 'prop' as const, environments: [], collections: [], favorite: false, main: 'barrel_a.png', variants: barrels.map((b) => ({ file: b.relPath.slice(8), name: b.asset.name })) } };

  it('chooses among the variants of the object; an asset in no object is the only one', () => {
    expect(randomChoices('library/barrel_a.png', barrels, [obj])).toEqual(['library/barrel_a.png', 'library/barrel_b.png', 'library/barrel_c.png']);
    expect(randomChoices('library/rock.png', barrels, [obj])).toEqual(['library/rock.png']);
  });

  it('never the inside of a house', () => {
    const house = [item('hut_roof.png', asset('roof', { interior: { asset: 'library/hut_in.png', walls: [], trigger: { mode: 'enter', nearFt: 10, confirm: false, leaveOff: true } } })), item('hut_in.png', asset('in'))];
    const hut = { relPath: 'library/hut/asset.json', doc: { ...obj.doc, name: 'Hut', main: 'hut_roof.png', variants: [{ file: 'hut_roof.png', name: 'roof' }, { file: 'hut_in.png', name: 'in' }] } };
    expect(randomChoices('library/hut_roof.png', house, [hut])).toEqual(['library/hut_roof.png']);
  });
});

describe('placing with options (E-31, DC-116)', () => {
  const choices = ['library/a.png', 'library/b.png'];
  const opts = { variant: 'random' as const, randomRotation: true, rotationStep: 90 as const, rotation: 0, randomScale: true, scaleSpread: 0.1 };

  it('rolls the variant, the turn (by its step) and the size from one random source', () => {
    const r = [0.6, 0.6, 0.5].values();
    expect(rollPlacement(opts, choices, () => r.next().value!)).toEqual({ path: 'library/b.png', rotation: 180, scale: 1, flip: false });
    const low = rollPlacement(opts, choices, () => 0);
    expect(low).toEqual({ path: 'library/a.png', rotation: 0, scale: 0.9, flip: false });
  });

  it('a chosen variant, a fixed turn and size 1 when not random; free turns are whole degrees', () => {
    expect(rollPlacement({ ...opts, variant: 'library/b.png', randomRotation: false, rotation: 45, randomScale: false }, choices, () => 0.7)).toEqual({ path: 'library/b.png', rotation: 45, scale: 1, flip: false });
    expect(rollPlacement({ ...opts, rotationStep: 'free' }, choices, () => 0.5).rotation).toBe(180);
    expect(rollPlacement({ ...opts, rotationStep: 15 }, choices, () => 0.99).rotation).toBe(345);
  });

  it('the Stempel (E-96): mirrored at random after the size is drawn, or always when asked', () => {
    const r = [0.6, 0.6, 0.5, 0.2].values();
    expect(rollPlacement({ ...opts, randomFlip: true }, choices, () => r.next().value!)).toEqual({ path: 'library/b.png', rotation: 180, scale: 1, flip: true });
    expect(rollPlacement({ ...opts, randomFlip: true }, choices, () => 0.7).flip).toBe(false);
    expect(rollPlacement({ ...opts, flip: true }, choices, () => 0.7).flip).toBe(true);
  });
});

describe('a Stempel stroke (E-96)', () => {
  it('places one every `spacing` px along the way from the last one, none before the spacing is reached', () => {
    expect(stampSteps({ x: 0, y: 0 }, { x: 25, y: 0 }, 10)).toEqual([{ x: 10, y: 0 }, { x: 20, y: 0 }]);
    expect(stampSteps({ x: 0, y: 0 }, { x: 6, y: 8 }, 10)).toEqual([{ x: 6, y: 8 }]);
    expect(stampSteps({ x: 0, y: 0 }, { x: 5, y: 0 }, 10)).toEqual([]);
    // Never more than a few hundred at once, whatever the spacing.
    expect(stampSteps({ x: 0, y: 0 }, { x: 1e6, y: 0 }, 1).length).toBeLessThanOrEqual(200);
  });
});
