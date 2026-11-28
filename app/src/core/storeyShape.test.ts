import { describe, expect, it } from 'vitest';
import { isInside } from './poly/fog';
import { rectPolygon } from './fogModel';
import { storeyFootprint, storeysBelow, storeysShown, UNDERGROUND_FADE_S, undergroundOf } from './storeyShape';
import type { MapStorey } from './sidecar';

const st = (id: string, level: number, footprint = [] as MapStorey['footprint']): MapStorey => ({ id, name: id, level, footprint });

/** Storeys: footprint and what lies below (DC-020, E-40). */
describe('storey footprint', () => {
  it('is the area drawn by hand, its parts joined', () => {
    const fp = storeyFootprint(st('up', 1, [rectPolygon(0, 0, 100, 100), rectPolygon(50, 50, 150, 150)]));
    expect(fp).toHaveLength(1);
    expect(isInside(fp, [125, 125])).toBe(true);
    expect(isInside(fp, [125, 25])).toBe(false);
    expect(storeyFootprint(st('empty', 1))).toEqual([]);
  });
});

describe('storeys below', () => {
  const storeys = [st('up', 1), st('top', 2), st('cellar', -1)];
  it('from the top: the one below first, down to the map itself', () => {
    expect(storeysBelow(storeys, 'top')).toEqual(['up', '']);
  });
  it('the map itself covers everything: nothing below shows', () => {
    expect(storeysBelow(storeys, '')).toEqual([]);
  });
  it('a cellar has nothing below it here', () => {
    expect(storeysBelow(storeys, 'cellar')).toEqual([]);
  });
});

describe('an underground seen through the surface (E-62, A.8)', () => {
  const storeys = [st('up', 1), st('cave', -1), st('vault', -1), st('deep', -2)];
  const undergrounds = [{ id: 'ug', storey: 'cave', entrances: [], confirm: false, leaveOff: true }, { id: 'ug2', storey: 'deep', entrances: [], confirm: false, leaveOff: true, fade: 2 }];
  it('a cellar marked so shows the map itself around it, seen through; another cellar nothing', () => {
    expect(storeysShown(storeys, undergrounds, 'cave')).toEqual({ ids: [''], through: true });
    expect(storeysShown(storeys, undergrounds, 'vault')).toEqual({ ids: [], through: false });
  });
  it('only a cellar right below the map: deeper ones are maps of their own', () => {
    expect(undergroundOf(storeys, undergrounds, 'deep')).toBeNull();
    expect(storeysShown(storeys, undergrounds, 'deep')).toEqual({ ids: [], through: false });
  });
  it('storeys above keep theirs; the fade is its own or 0.8 s', () => {
    expect(storeysShown(storeys, undergrounds, 'up')).toEqual({ ids: [''], through: false });
    expect(undergroundOf(storeys, undergrounds, 'cave')?.fade ?? UNDERGROUND_FADE_S).toBe(0.8);
  });
});
