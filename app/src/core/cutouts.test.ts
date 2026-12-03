import { describe, expect, it } from 'vitest';
import { addCutout, closeCutouts, cutoutAreas, depthShade, rimBands, rimShadow } from './cutouts';
import type { Polygon } from './poly/types';
import { isInside } from './poly/fog';

const rect = (x: number, y: number, w: number, h: number): Polygon => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], holes: [] });
const inside = (areas: Polygon[], x: number, y: number) => isInside(areas, [x, y]);

describe('cutouts (DC-199)', () => {
  it('a shape drawn is a cutout; one drawn over it melts into it and keeps its id and name', () => {
    const one = addCutout([], rect(0, 0, 100, 100), 'a');
    expect(one.map((c) => c.id)).toEqual(['a']);
    const named = [{ ...one[0]!, name: 'Schacht' }];
    const two = addCutout(named, rect(50, 50, 100, 100), 'b');
    expect(two).toHaveLength(1);
    expect(two[0]).toMatchObject({ id: 'a', name: 'Schacht' });
    expect(inside(cutoutAreas(two), 140, 140)).toBe(true);
    expect(inside(cutoutAreas(two), 140, 20)).toBe(false);
  });

  it('a shape apart is its own cutout; a locked one is left alone', () => {
    const list = addCutout(addCutout([], rect(0, 0, 50, 50), 'a'), rect(200, 0, 50, 50), 'b');
    expect(list.map((c) => c.id)).toEqual(['a', 'b']);
    const locked = [{ ...list[0]!, locked: true }];
    expect(addCutout(locked, rect(10, 10, 20, 20), 'c').map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('Alt closes a part again: a hole through the middle, nothing left removes it, nothing touched changes nothing', () => {
    const list = addCutout([], rect(0, 0, 100, 100), 'a');
    const holed = closeCutouts(list, rect(40, 40, 20, 20));
    expect(inside(cutoutAreas([...holed]), 50, 50)).toBe(false);
    expect(inside(cutoutAreas([...holed]), 10, 10)).toBe(true);
    expect(closeCutouts(list, rect(-10, -10, 200, 200))).toEqual([]);
    expect(closeCutouts(list, rect(500, 500, 10, 10))).toBe(list);
  });

  it('deeper is darker, never black; the edge shadow grows with the depth up to a cell and a half', () => {
    expect(depthShade(10)).toBeGreaterThan(depthShade(0));
    expect(depthShade(20)).toBeGreaterThan(depthShade(10));
    expect(depthShade(1000)).toBeLessThan(0.7);
    expect(rimShadow(20, 70, 5)).toBeGreaterThan(rimShadow(5, 70, 5));
    expect(rimShadow(1000, 70, 5)).toBe(105);
  });

  it('the edge shadow\'s bands lie inside the cutout, each reaching further in', () => {
    const bands = rimBands([rect(0, 0, 100, 100)], 20, 4);
    expect(bands).toHaveLength(4);
    expect(inside(bands[0]!, 2, 50)).toBe(true);
    expect(inside(bands[0]!, 10, 50)).toBe(false);
    expect(inside(bands[3]!, 18, 50)).toBe(true);
    expect(inside(bands[3]!, 50, 50)).toBe(false);
    expect(inside(bands[3]!, -5, 50)).toBe(false);
    expect(rimBands([rect(0, 0, 100, 100)], 0, 4)).toEqual([]);
  });
});
