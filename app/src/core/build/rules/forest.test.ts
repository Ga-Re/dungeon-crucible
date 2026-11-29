import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from '../../grid';
import { forestSounds, withForests } from './forest';
import type { Placed } from './scatter';

/** Forests (E-94, S8): crowns close together grow to a canopy; the forest has its sound. */
const grid = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100 };
const tree = (i: number, x: number, y: number): Placed => ({ key: `scatter:t:${i}`, rule: 't', group: 'trees', layer: 'large', asset: 'tree-a', x, y, size: 300, rotation: 0, canopy: true });

describe('forests', () => {
  it('crowns close together grow and are marked; a lone tree stays as it is; the forest sounds once', () => {
    const wood = Array.from({ length: 6 }, (_, i) => tree(i, 100 + (i % 3) * 200, 100 + Math.floor(i / 3) * 200));
    const lone = tree(99, 3000, 3000);
    const byBlock = new Map([['0_0', [...wood, lone]]]);
    const out = withForests(byBlock, grid).get('0_0')!;
    expect(out.filter((o) => o.forest)).toHaveLength(6);
    expect(out.find((o) => o.key === 'scatter:t:99')).toBe(lone);
    expect(out.find((o) => o.key === 'scatter:t:0')!.size).toBeCloseTo(390, 5);
    const sounds = forestSounds(withForests(byBlock, grid), grid);
    expect(sounds).toHaveLength(1);
    expect(sounds[0]).toMatchObject({ sound: 'builtin:forest', fade: true });
    expect(sounds[0]!.id).toMatch(/^scatter~forest~\d+_\d+$/);
  });

  it('few trees: no forest, the same map', () => {
    const byBlock = new Map([['0_0', [tree(0, 0, 0), tree(1, 100, 0)]]]);
    expect(withForests(byBlock, grid)).toBe(byBlock);
  });
});

describe('stable arrays for the drawing', () => {
  it('the same objects and forest give the same arrays again', () => {
    const wood = Array.from({ length: 6 }, (_, i) => tree(i, 100 + (i % 3) * 200, 100 + Math.floor(i / 3) * 200));
    const byBlock = new Map([['0_0', wood]]);
    expect(withForests(byBlock, grid).get('0_0')).toBe(withForests(byBlock, grid).get('0_0'));
  });
});
