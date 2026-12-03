import { describe, expect, it } from 'vitest';
import { addCeiling, cutCeilings } from './ceilings';
import { areaContains } from './areas';
import type { Roof } from './sidecar';

const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });
const tiles: Roof = { id: 'r1', shape: [rect(0, 0, 100, 100)], form: 'hip', texture: null, overhang: 0, ridge: 0 };

describe('ceilings (DC-200)', () => {
  it('a shape drawn is a flat roof marked as a ceiling', () => {
    const [c] = addCeiling([], rect(0, 0, 100, 100), 'c1');
    expect(c).toMatchObject({ id: 'c1', ceiling: true, form: 'flat', texture: null, overhang: 0 });
  });

  it('a shape meeting a ceiling melts into it; a roof of tiles there stays as it is', () => {
    const one = addCeiling([tiles], rect(50, 0, 100, 100), 'c1');
    expect(one.map((r) => r.id)).toEqual(['r1', 'c1']);
    const two = addCeiling(one, rect(120, 0, 100, 100), 'c2');
    expect(two.map((r) => r.id)).toEqual(['r1', 'c1']);
    expect(areaContains(two[1]!.shape!, { x: 200, y: 50 })).toBe(true);
    expect(two[0]).toBe(tiles);
  });

  it('a ceiling the tools spare is not melted into', () => {
    const locked = addCeiling([], rect(0, 0, 100, 100), 'c1').map((r) => ({ ...r, locked: true }));
    expect(addCeiling(locked, rect(50, 0, 100, 100), 'c2').map((r) => r.id)).toEqual(['c1', 'c2']);
  });

  it('Alt takes away from ceilings only; one with nothing left goes; nothing touched: the same list', () => {
    const list = addCeiling([tiles], rect(50, 0, 100, 100), 'c1');
    expect(cutCeilings(list, rect(500, 500, 10, 10))).toBe(list);
    const cut = cutCeilings(list, rect(50, 0, 50, 100));
    expect(areaContains(cut[1]!.shape!, { x: 75, y: 50 })).toBe(false);
    expect(areaContains(cut[1]!.shape!, { x: 125, y: 50 })).toBe(true);
    expect(cutCeilings(list, rect(0, 0, 200, 200))).toEqual([tiles]);
  });
});
