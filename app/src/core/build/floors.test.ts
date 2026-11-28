import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../grid';
import { applyRock, roomPoints } from './terrain/rock';
import { FIELD_BORDER, FIELD_SIDE } from './terrain/rock';
import { emptyTerrain, setPoints, shownStack } from './terrain/state';
import { classId } from './terrain/groundTool';
import { FLOOR_KIND, floorField } from './floors';

/**
 * Floors (E-92, Teil B §16.4): which floor each quarter cell of a block shows – stone slabs in
 * built rooms, nothing in caves (their natural ground), a room's own choice over that, painted
 * ground classes over all of it.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const c = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
const sq = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0 * 100, y0 * 100], [x1 * 100, y0 * 100], [x1 * 100, y1 * 100], [x0 * 100, y1 * 100]] as [number, number][], holes: [] });
const at = (f: Uint8Array, cx: number, cy: number) => {
  const i = ((cy + FIELD_BORDER) * FIELD_SIDE + cx + FIELD_BORDER) * 4;
  return { kind: f[i]!, across: f[i + 1]! };
};

function dungeon() {
  let t = emptyTerrain(['dungeon']);
  t = applyRock(t, 'map', roomPoints('rect', [c(1, 1), c(5, 4)], grid), 'carve', 'built');
  t = applyRock(t, 'map', roomPoints('rect', [c(8, 1), c(12, 4)], grid), 'carve', 'cave');
  return t;
}
const field = (t = dungeon(), overrides: Parameters<typeof floorField>[5] = []) => floorField({ blocks: shownStack(t, 'map', []), missingIsUnknown: false }, true, grid, 0, 0, overrides);

describe('the floor of a block', () => {
  it('stone slabs in a built room, none in a cave or the rock', () => {
    const f = field();
    expect(at(f, 2 * 4, 2 * 4).kind).toBe(FLOOR_KIND.flagstone);
    expect(at(f, 9 * 4, 2 * 4).kind).toBe(FLOOR_KIND.none);
    expect(at(f, 6 * 4, 2 * 4).kind).toBe(FLOOR_KIND.none);
  });

  it('a room\'s own floor over that: boards (running along y), or a cave floor', () => {
    const f = field(dungeon(), [{ kind: 'wood', polygons: [sq(1, 1, 5, 4)], along: 'y' }, { kind: 'flagstone', polygons: [sq(8, 1, 12, 4)], along: 'x' }]);
    expect(at(f, 2 * 4, 2 * 4)).toEqual({ kind: FLOOR_KIND.wood, across: 255 });
    expect(at(f, 9 * 4, 2 * 4).kind).toBe(FLOOR_KIND.flagstone);
    const cave = field(dungeon(), [{ kind: 'cave', polygons: [sq(1, 1, 5, 4)], along: 'x' }]);
    expect(at(cave, 2 * 4, 2 * 4).kind).toBe(FLOOR_KIND.none);
  });

  it('painted ground classes go first', () => {
    let t = dungeon();
    const pts: [number, number, number][] = [];
    for (let y = 8; y <= 10; y++) for (let x = 8; x <= 10; x++) pts.push([x, y, 0]);
    t = setPoints(t, 'map', 'ground1Class', pts.map(([x, y]) => [x, y, classId('gravel')]));
    t = setPoints(t, 'map', 'ground1Weight', pts.map(([x, y]) => [x, y, 255]));
    expect(at(field(t), 8, 8).kind).toBe(FLOOR_KIND.none);
    expect(at(field(t), 14, 14).kind).toBe(FLOOR_KIND.flagstone);
  });
});
