import { landSurfaces, rimBlocks } from './land';
import { describe, expect, it } from 'vitest';
import { addLand, cutLand, depthShade, rimBands, rimShadow } from './land';
import type { Land } from './sidecar';
import type { Polygon } from './poly/types';
import { isInside } from './poly/fog';

const rect = (x: number, y: number, w: number, h: number): Polygon => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], holes: [] });
const inside = (areas: Polygon[], x: number, y: number) => isInside(areas, [x, y]);
const areasOf = (land: readonly Land[]) => land.flatMap((l) => l.shape);

describe('the ground of a storey in pieces (E-113)', () => {
  it('a shape drawn is a piece with its surface; one drawn over it melts into it and keeps its id, name and surface', () => {
    const one = addLand([], rect(0, 0, 100, 100), 'a', { fill: 'grass' });
    expect(one.map((c) => c.id)).toEqual(['a']);
    expect(one[0]!.fill).toBe('grass');
    const named = [{ ...one[0]!, name: 'Schacht' }];
    const two = addLand(named, rect(50, 50, 100, 100), 'b', { fill: 'stone' });
    expect(two).toHaveLength(1);
    expect(two[0]).toMatchObject({ id: 'a', name: 'Schacht', fill: 'grass' });
    expect(inside(areasOf(two), 140, 140)).toBe(true);
    expect(inside(areasOf(two), 140, 20)).toBe(false);
  });

  it('a shape apart is its own piece; a locked one is left alone', () => {
    const list = addLand(addLand([], rect(0, 0, 50, 50), 'a'), rect(200, 0, 50, 50), 'b');
    expect(list.map((c) => c.id)).toEqual(['a', 'b']);
    const locked = [{ ...list[0]!, locked: true }];
    expect(addLand(locked, rect(10, 10, 20, 20), 'c').map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('lowering takes a part away: a hole through the middle, nothing left removes it, nothing touched changes nothing', () => {
    const list = addLand([], rect(0, 0, 100, 100), 'a');
    const holed = cutLand(list, rect(40, 40, 20, 20));
    expect(inside(areasOf([...holed]), 50, 50)).toBe(false);
    expect(inside(areasOf([...holed]), 10, 10)).toBe(true);
    expect(cutLand(list, rect(-10, -10, 200, 200))).toEqual([]);
    expect(cutLand(list, rect(500, 500, 10, 10))).toBe(list);
  });

  it('deeper is darker, never black; the edge shadow grows with the depth up to a cell and a half', () => {
    expect(depthShade(10)).toBeGreaterThan(depthShade(0));
    expect(depthShade(20)).toBeGreaterThan(depthShade(10));
    expect(depthShade(1000)).toBeLessThan(0.7);
    expect(rimShadow(20, 70, 5)).toBeGreaterThan(rimShadow(5, 70, 5));
    expect(rimShadow(1000, 70, 5)).toBe(105);
  });

  it('the edge shadow\'s bands lie inside the open area, each reaching further in', () => {
    const bands = rimBands([rect(0, 0, 100, 100)], 20, 4);
    expect(bands).toHaveLength(4);
    expect(inside(bands[0]!, 2, 50)).toBe(true);
    expect(inside(bands[0]!, 10, 50)).toBe(false);
    expect(inside(bands[3]!, 18, 50)).toBe(true);
    expect(inside(bands[3]!, 50, 50)).toBe(false);
    expect(inside(bands[3]!, -5, 50)).toBe(false);
    expect(rimBands([rect(0, 0, 100, 100)], 0, 4)).toEqual([]);
  });

  it('a piece draws its surface and its edge strip along the inside; a cliff and a wall block sight from below', () => {
    const shape = [{ outer: [[0, 0], [100, 0], [100, 100], [0, 100]] as [number, number][], holes: [] }];
    expect(landSurfaces([{ id: 'a', shape }], 70)).toEqual([]);
    expect(landSurfaces([{ id: 'a', shape, rimTexture: 'cliff' }], 70)).toMatchObject([{ id: 'land-a', fill: '', edge: 'cliff', edgeWidth: 35, edgeSide: 'inside' }]);
    expect(landSurfaces([{ id: 'a', shape, fill: 'grass', rimTexture: 'cliff', rimWidth: 20 }], 70)).toMatchObject([{ fill: 'grass', edge: 'cliff', edgeWidth: 20 }]);
    expect(landSurfaces([{ id: 'a', shape, rim: 'none', rimTexture: 'cliff' }], 70)).toEqual([]);
    expect([rimBlocks({}), rimBlocks({ rim: 'wall' }), rimBlocks({ rim: 'slope' }), rimBlocks({ rim: 'none' }), rimBlocks({ rim: 'slope', rimSight: true }), rimBlocks({ rimSight: false })]).toEqual([true, true, false, false, true, false]);
  });
});
