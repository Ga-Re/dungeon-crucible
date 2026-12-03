import { describe, expect, it } from 'vitest';
import { coverRoofs, floorsOf, withFloor } from './buildingFloors';
import { DEFAULT_GRID } from './grid';
import { MapFileSchema, type Storey } from './sidecar';

const shape = [{ outer: [[0, 0], [300, 0], [300, 300], [0, 300]] as [number, number][], holes: [] }];
const house = (id: string, more: object = {}) => ({ id, shape, floor: 'builtin:textures/patterns/wood', wall: null, ...more });
const roof = (id: string, building: string) => ({ id, building, form: 'hip', texture: null, overhang: 20, ridge: 0 });
const file = (storeys: unknown[]): Storey[] => MapFileSchema.parse({ kind: 'map', schemaVersion: 29, name: 'H', widthPx: 1000, heightPx: 1000, grid: DEFAULT_GRID, storeys }).storeys;
const ids = { group: 'g1', building: 'b2' };
const added = file([{ id: 'neu', name: 'Neu' }])[0]!;

describe('a floor added to a building (DC-201)', () => {
  it('above: the storey above gets a copy with the same mark; the roof goes up with it', () => {
    const list = file([{ id: 'eg', name: 'EG', buildings: [house('b1', { locked: true })], roofs: [roof('r1', 'b1')] }, { id: 'og', name: 'OG' }]);
    const out = withFloor(list, 'eg', 'b1', 1, ids, added)!;
    expect(out).toMatchObject({ storey: 'og', building: 'b2' });
    expect(out.storeys.map((s) => s.id)).toEqual(['eg', 'og']);
    expect(out.storeys[0]!.buildings[0]).toMatchObject({ id: 'b1', group: 'g1', locked: true });
    expect(out.storeys[1]!.buildings[0]).toMatchObject({ id: 'b2', group: 'g1', shape, floor: 'builtin:textures/patterns/wood' });
    expect(out.storeys[1]!.buildings[0]!.locked).toBeUndefined();
    expect(out.storeys[0]!.roofs).toEqual([]);
    expect(out.storeys[1]!.roofs).toMatchObject([{ id: 'r1', building: 'b2' }]);
  });

  it('on the top storey a new one is put on top; below the lowest, one at the bottom – the roof stays', () => {
    const list = file([{ id: 'eg', name: 'EG', buildings: [house('b1')], roofs: [roof('r1', 'b1')] }]);
    expect(withFloor(list, 'eg', 'b1', 1, ids, added)!.storeys.map((s) => s.id)).toEqual(['eg', 'neu']);
    const down = withFloor(list, 'eg', 'b1', -1, ids, added)!;
    expect(down.storeys.map((s) => s.id)).toEqual(['neu', 'eg']);
    expect(down.storeys[0]!.buildings).toMatchObject([{ id: 'b2', group: 'g1' }]);
    expect(down.storeys[1]!.roofs).toHaveLength(1);
  });

  it('a floor that is there is only named; the building keeps its mark', () => {
    const list = file([{ id: 'eg', name: 'EG', buildings: [house('b1', { group: 'alt' })] }, { id: 'og', name: 'OG', buildings: [house('b9', { group: 'alt' })] }]);
    const out = withFloor(list, 'eg', 'b1', 1, ids, added)!;
    expect(out).toMatchObject({ storey: 'og', building: 'b9' });
    expect(out.storeys[1]!.buildings).toHaveLength(1);
    expect(floorsOf(out.storeys, 'alt').map((f) => [f.storey.id, f.building.id])).toEqual([['eg', 'b1'], ['og', 'b9']]);
    expect(withFloor(list, 'eg', 'nope', 1, ids, added)).toBeNull();
  });
});

describe('what covers a building from a floor below (DC-201)', () => {
  const three = (roofs: unknown[]) => file([
    { id: 'eg', name: 'EG', buildings: [house('b1', { group: 'g' }), house('solo')] },
    { id: 'og', name: 'OG', buildings: [house('b2', { group: 'g' })] },
    { id: 'dg', name: 'DG', buildings: [house('b3', { group: 'g' })], roofs },
  ]);

  it('the roof of the top floor, over its outline', () => {
    const list = three([roof('r1', 'b3')]);
    expect(coverRoofs(list, 0)).toMatchObject([{ id: 'cover-b1', form: 'hip', overhang: 20, shape }]);
    expect(coverRoofs(list, 0)[0]!.building).toBeUndefined();
    expect(coverRoofs(list, 1)).toMatchObject([{ id: 'cover-b2', form: 'hip' }]);
    // The top floor has its roof itself.
    expect(coverRoofs(list, 2)).toEqual([]);
  });

  it('without a roof: the floor above as a ceiling', () => {
    expect(coverRoofs(three([]), 0)).toMatchObject([{ id: 'cover-b1', ceiling: true, form: 'flat', shape }]);
  });
});
