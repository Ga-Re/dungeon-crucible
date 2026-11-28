import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../grid';
import { applyRock, roomPoints } from './terrain/rock';
import { emptyTerrain, shownStack, type TerrainState } from './terrain/state';
import { findRooms, hollowFootprint, type RoomInput } from './rooms';
import { VOID_RIM } from './terrain/rock';

/**
 * Rooms (E-92, Teil B §16.3): the hollows of the rock, split by wall lines and closed doors, each
 * with its outline, area, style and a point to label it; a room is found again by any point in it.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const c = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
const area = { x: 0, y: 0, width: 2000, height: 2000 };

function hollows(rooms: [number, number, number, number, 'cave' | 'built'][]): TerrainState {
  let t = emptyTerrain(['dungeon']);
  for (const [x0, y0, x1, y1, style] of rooms) t = applyRock(t, 'map', roomPoints('rect', [c(x0, y0), c(x1, y1)], grid), 'carve', style);
  return t;
}
const input = (t: TerrainState, barriers: RoomInput['barriers'] = []): RoomInput => ({ source: { blocks: shownStack(t, 'map', []), missingIsUnknown: false }, rockGround: true, grid, area, barriers });

describe('finding rooms', () => {
  it('each hollow is a room: its area in cells, its style, its outline', () => {
    const { rooms } = findRooms(input(hollows([[1, 1, 5, 4, 'built'], [8, 1, 11, 6, 'cave']])));
    expect(rooms).toHaveLength(2);
    const [hall, cave] = rooms;
    expect(hall!.areaCells).toBeCloseTo(12);
    expect(hall!.style).toBe('built');
    expect(cave!.style).toBe('cave');
    expect(hall!.outline).toHaveLength(1);
    const xs = hall!.outline[0]!.outer.map(([x]) => x);
    expect(Math.min(...xs)).toBe(100);
    expect(Math.max(...xs)).toBe(500);
  });

  it('a corridor joins two halls into one room; a wall line across it parts them', () => {
    const t = hollows([[1, 1, 4, 4, 'built'], [4, 2, 8, 3, 'built'], [8, 1, 11, 4, 'built']]);
    expect(findRooms(input(t)).rooms).toHaveLength(1);
    const parted = findRooms(input(t, [{ x1: 600, y1: 150, x2: 600, y2: 350 }]));
    expect(parted.rooms).toHaveLength(2);
  });

  it('a point finds its room; in the rock or outside: none', () => {
    const found = findRooms(input(hollows([[1, 1, 5, 4, 'built'], [8, 1, 11, 6, 'cave']])));
    expect(found.at(c(9, 3))).toBe(found.rooms[1]);
    expect(found.at(c(6.5, 3))).toBeNull();
  });

  it('a pillar inside a hall leaves a hole in its outline', () => {
    let t = hollows([[1, 1, 9, 9, 'built']]);
    t = applyRock(t, 'map', roomPoints('rect', [c(4, 4), c(6, 6)], grid), 'fill', 'built');
    const [hall] = findRooms(input(t)).rooms;
    expect(hall!.outline[0]!.holes).toHaveLength(1);
    expect(hall!.areaCells).toBeCloseTo(64 - 4);
  });
});

describe('the footprint of a storey from its hollows', () => {
  const fp = (t: TerrainState) => hollowFootprint({ source: { blocks: shownStack(t, 'map', []), missingIsUnknown: false }, grid, area });
  const rim = (VOID_RIM / 4) * 100;

  it('every hollow with its walls behind it: the room grown by the rim', () => {
    const out = fp(hollows([[1, 1, 5, 4, 'built'], [8, 1, 11, 6, 'cave']]));
    expect(out).toHaveLength(2);
    const xs = out[0]!.outer.map(([x]) => x);
    const ys = out[0]!.outer.map(([, y]) => y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([100 - rim, 500 + rim, 100 - rim, 400 + rim]);
  });

  it('the TV\'s: only the room inside what was explored counts, with its rim', () => {
    const t = hollows([[1, 1, 5, 4, 'built'], [8, 1, 11, 6, 'cave']]);
    const out = hollowFootprint({ source: { blocks: shownStack(t, 'map', []), missingIsUnknown: false }, grid, area }, [{ outer: [[0, 0], [300, 0], [300, 600], [0, 600]], holes: [] }]);
    expect(out).toHaveLength(1);
    const xs = out[0]!.outer.map(([x]) => x);
    expect(Math.max(...xs)).toBe(300 + rim);
  });

  it('none without hollows; unknown points are none', () => {
    expect(fp(emptyTerrain(['dungeon']))).toEqual([]);
    const t = hollows([[1, 1, 5, 4, 'built']]);
    expect(hollowFootprint({ source: { blocks: new Map(), missingIsUnknown: true }, grid, area })).toEqual([]);
    expect(fp(t)).toHaveLength(1);
  });
});
