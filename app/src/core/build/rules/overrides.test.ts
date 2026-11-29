import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from '../../grid';
import { applyOverrides, orphanedOverrides } from './overrides';
import type { Placed } from './scatter';

/** Overrides of scattered objects (E-51, E-94). */
const grid = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100 };
const tree = (key: string, x: number): Placed => ({ key, rule: 'temperate.tree', group: 'trees', layer: 'large', asset: 'tree-a', x, y: 100, size: 320, rotation: 0, canopy: true, sight: 20 });
const none = { pinned: {}, suppressed: {}, moved: {}, variant: {} };

describe('overrides of scattered objects', () => {
  const byBlock = new Map([['0_0', [tree('scatter:temperate.tree:0_0:0', 100), tree('scatter:temperate.tree:1_0:0', 500)]]]);

  it('nothing overridden: the same map', () => {
    expect(applyOverrides(byBlock, none, grid)).toBe(byBlock);
  });

  it('deleted goes, moved stands where put, a variant shows another picture at its size', () => {
    const out = applyOverrides(byBlock, { ...none, suppressed: { 'scatter:temperate.tree:0_0:0': true }, moved: { 'scatter:temperate.tree:1_0:0': { x: 700, y: 300, rotation: 45, scale: 2 } }, variant: { 'scatter:temperate.tree:1_0:0': 'tree-c' } }, grid);
    const objects = out.get('0_0')!;
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({ x: 700, y: 300, rotation: 45, asset: 'tree-c', sight: 40 });
    expect(objects[0]!.size).toBeCloseTo((320 * 2.4) / 3.2 * 2, 5);
  });

  it('pinned stays as frozen, also when the rules no longer put it; orphans are told', () => {
    const pinned = { 'scatter:temperate.tree:9_9:0': { x: 50, y: 60, rotation: 0, scale: 1, assetPath: 'builtin:object/tree-b' } };
    const out = applyOverrides(byBlock, { ...none, pinned }, grid);
    expect(out.get('pinned')).toEqual([expect.objectContaining({ key: 'scatter:temperate.tree:9_9:0', asset: 'tree-b', x: 50, canopy: true })]);
    expect(orphanedOverrides(byBlock, { ...none, pinned, suppressed: { 'scatter:temperate.tree:7_7:0': true } })).toEqual(['scatter:temperate.tree:7_7:0']);
  });

  it('the same overrides give the same arrays again, pinned ones too', () => {
    const o = { ...none, suppressed: { 'scatter:temperate.tree:0_0:0': true as const }, pinned: { 'scatter:temperate.tree:9_9:0': { x: 50, y: 60, rotation: 0, scale: 1, assetPath: 'builtin:object/tree-b' } } };
    const a = applyOverrides(byBlock, o, grid);
    const b = applyOverrides(byBlock, structuredClone(o), grid);
    expect(b.get('0_0')).toBe(a.get('0_0'));
    expect(b.get('pinned')).toBe(a.get('pinned'));
  });
});
