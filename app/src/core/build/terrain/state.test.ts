import { describe, expect, it } from 'vitest';
import { emptyPatch, newBlock, patchPoints, pointAt, withPoints } from './block';
import { encodeBlock } from './codec';
import { EncodeCache, decodeTerrain, encodeTerrain, emptyTerrain, layerView, pointOf, setPoints, shownBlock, writeLayer } from './state';

/** The terrain of a map at run time (E-55, E-56): decoded, never changed in place. */
describe('terrain state', () => {
  it('a new terrain starts with its biome and no blocks; points without a block have the defaults', () => {
    const t = emptyTerrain(['dungeon']);
    expect(t.stepFt).toBe(10);
    expect(t.stacks.size).toBe(0);
    expect(pointOf(t, 'map', 'step', 500, -3)).toBe(0);
    expect(pointOf(t, 'map', 'densityPlants', 0, 0)).toBe(128);
  });

  it('setting points makes the blocks they lie in, across block borders and below zero', () => {
    const t = setPoints(emptyTerrain(['temperate']), 'map', 'step', [[127, 0, 2], [128, 0, 3], [-1, -1, -4]]);
    expect([...t.stacks.get('map')!.base.keys()].sort()).toEqual(['-1_-1', '0_0', '1_0']);
    expect([pointOf(t, 'map', 'step', 127, 0), pointOf(t, 'map', 'step', 128, 0), pointOf(t, 'map', 'step', -1, -1)]).toEqual([2, 3, -4]);
  });

  it('an edit shares every block it did not touch with the state before (undo snapshots, E-56)', () => {
    const a = setPoints(emptyTerrain(['temperate']), 'map', 'water', [[0, 0, 255], [300, 0, 255]]);
    const b = setPoints(a, 'map', 'water', [[1, 0, 255]]);
    expect(b).not.toBe(a);
    expect(b.stacks.get('map')!.base.get('2_0')).toBe(a.stacks.get('map')!.base.get('2_0'));
    expect(b.stacks.get('map')!.base.get('0_0')).not.toBe(a.stacks.get('map')!.base.get('0_0'));
    expect(pointOf(a, 'map', 'water', 1, 0)).toBe(0);
    // Another stack (a storey) is shared whole.
    const c = setPoints(b, 'storey-up', 'step', [[0, 0, 1]]);
    expect(c.stacks.get('map')).toBe(b.stacks.get('map'));
  });

  it('shows a block with the patches of the active layers over it, in their order (E-58)', () => {
    const base = setPoints(emptyTerrain(['temperate']), 'map', 'step', [[0, 0, 1]]);
    const flood = patchPoints(emptyPatch(), 'water', [[0, 0, 255]]);
    const t = { ...base, stacks: new Map([['map', { ...base.stacks.get('map')!, layers: new Map([['flood', new Map([['0_0', flood]])]]) }]]) };
    expect(pointAt(shownBlock(t, 'map', '0_0', []), 'water', 0, 0)).toBe(0);
    expect(pointAt(shownBlock(t, 'map', '0_0', ['flood']), 'water', 0, 0)).toBe(255);
    // A layer's patch without a base block lies over an empty one.
    expect(pointAt(shownBlock(t, 'map', '5_5', ['flood']), 'water', 0, 0)).toBe(0);
  });
});

describe('terrain in the file', () => {
  it('round-trips; only blocks changed since reading are encoded again', async () => {
    const block = withPoints(newBlock(), 'step', [[3, 3, 2]]);
    const file = { stepFt: 5 as const, biomePalette: ['winter' as const], stacks: { map: { base: { '0_0': await encodeBlock(block), '4_-2': await encodeBlock(newBlock()) }, layers: { flood: { '0_0': { v: 1 as const, data: '', mask: '' } } } } } };
    // A real patch for the layer.
    const { encodePatch } = await import('./codec');
    file.stacks.map.layers.flood['0_0'] = await encodePatch(patchPoints(emptyPatch(), 'water', [[1, 1, 9]]));
    const cache = new EncodeCache();
    const t = await decodeTerrain(file, cache);
    expect(pointOf(t, 'map', 'step', 3, 3)).toBe(2);
    let encoded = 0;
    const counting = async (b: Parameters<typeof encodeBlock>[0]) => {
      encoded++;
      return encodeBlock(b);
    };
    expect(await encodeTerrain(t, cache, counting)).toEqual(file);
    expect(encoded).toBe(0);
    const edited = setPoints(t, 'map', 'step', [[600, -200, 1]]);
    const out = await encodeTerrain(edited, cache, counting);
    expect(encoded).toBe(1);
    expect(out.stacks.map.base['0_0']).toBe(file.stacks.map.base['0_0']);
    expect(pointOf(await decodeTerrain(out, new EncodeCache()), 'map', 'step', 600, -200)).toBe(1);
  });

  it('a broken block refuses the whole terrain', async () => {
    const file = { stepFt: 10 as const, biomePalette: ['temperate' as const], stacks: { map: { base: { '0_0': { v: 1 as const, data: 'AAAA' } } } } };
    await expect(decodeTerrain(file, new EncodeCache())).rejects.toThrow(/raster block/);
  });
});

/** Painting in a layer (E-58, E-96): the tools paint on the terrain as shown, the change becomes the layer's patches. */
describe('painting in a layer', () => {
  it('a change made on the view of a layer lands in its patches only; the base stays; shown with the layer it is there', () => {
    let t = setPoints(emptyTerrain(['temperate']), 'map', 'step', [[0, 0, 1], [5, 5, 1]]);
    const view = layerView(t, 'map', 'dam', []);
    expect(pointOf(view, 'map', 'step', 0, 0)).toBe(1);
    const next = setPoints(setPoints(view, 'map', 'step', [[5, 5, 3]]), 'map', 'water', [[6, 6, 255]]);
    t = writeLayer(t, 'map', 'dam', view, next);
    expect(pointOf(t, 'map', 'step', 5, 5)).toBe(1);
    expect(pointAt(shownBlock(t, 'map', '0_0', ['dam']), 'step', 5, 5)).toBe(3);
    expect(pointAt(shownBlock(t, 'map', '0_0', ['dam']), 'water', 6, 6)).toBe(255);
    // Only what changed is set: the other point shows the base.
    expect(pointAt(shownBlock(t, 'map', '0_0', ['dam']), 'step', 0, 0)).toBe(1);
    expect(pointAt(shownBlock(t, 'map', '0_0', []), 'step', 5, 5)).toBe(1);
    // A second stroke keeps the first.
    const v2 = layerView(t, 'map', 'dam', []);
    t = writeLayer(t, 'map', 'dam', v2, setPoints(v2, 'map', 'step', [[0, 0, 0]]));
    expect(pointAt(shownBlock(t, 'map', '0_0', ['dam']), 'step', 5, 5)).toBe(3);
    expect(pointAt(shownBlock(t, 'map', '0_0', ['dam']), 'step', 0, 0)).toBe(0);
    expect(pointOf(t, 'map', 'step', 0, 0)).toBe(1);
  });

  it('the layer painted is shown on top of the others; nothing changed gives the same state', () => {
    let t = emptyTerrain(['temperate']);
    const v = layerView(t, 'map', 'a', []);
    t = writeLayer(t, 'map', 'a', v, setPoints(v, 'map', 'step', [[1, 1, 2]]));
    const vb = layerView(t, 'map', 'b', []);
    t = writeLayer(t, 'map', 'b', vb, setPoints(vb, 'map', 'step', [[1, 1, 4]]));
    expect(pointOf(layerView(t, 'map', 'a', ['b']), 'map', 'step', 1, 1)).toBe(2);
    expect(pointOf(layerView(t, 'map', 'b', ['a']), 'map', 'step', 1, 1)).toBe(4);
    const same = layerView(t, 'map', 'a', []);
    expect(writeLayer(t, 'map', 'a', same, same)).toBe(t);
  });

  it('a layer\'s patches survive saving and reading', async () => {
    let t = emptyTerrain(['temperate']);
    const v = layerView(t, 'map', 'dam', []);
    t = writeLayer(t, 'map', 'dam', v, setPoints(v, 'map', 'water', [[3, 3, 200]]));
    const back = await decodeTerrain(await encodeTerrain(t, new EncodeCache()), new EncodeCache());
    expect(pointAt(shownBlock(back, 'map', '0_0', ['dam']), 'water', 3, 3)).toBe(200);
    expect(pointOf(back, 'map', 'water', 3, 3)).toBe(0);
  });
});
