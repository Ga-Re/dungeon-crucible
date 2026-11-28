import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { BLOCK_CELLS, SUBDIVISIONS } from './block';
import { emptyTerrain, pointOf, shownStack, type TerrainState } from './state';
import { applyRock, FIELD_BORDER, RockCache, FIELD_SIDE, HOLLOW, ROCK, rockField, rockLines, rockWalls, roomPoints, ROCK_STYLE, VOID_RIM } from './rock';
import { UNKNOWN_STEP } from './tvRaster';
import { withPoints } from './block';

/**
 * Solid rock (E-48, E-92, Teil B §16.1–16.2): carving and filling set the rock raster's support
 * points, a room tool cuts shapes; where room meets rock a wall runs – straight on the grid for
 * built walls, wandering for caves – and blocks sight both ways.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const S = 'map';
const cell = (x: number, y: number) => ({ x: x * 100, y: y * 100 });

/** A map with rock ground, with `rooms` carved (cell rectangles [x0, y0, x1, y1]). */
function dungeon(rooms: [number, number, number, number, 'cave' | 'built'][]): TerrainState {
  let t = emptyTerrain(['dungeon']);
  for (const [x0, y0, x1, y1, style] of rooms) t = applyRock(t, S, roomPoints('rect', [cell(x0, y0), cell(x1, y1)], grid), 'carve', style);
  return t;
}

const AREA = { x: 0, y: 0, width: BLOCK_CELLS * 100, height: BLOCK_CELLS * 100 };
const linesOf = (t: TerrainState, rockGround = true) => rockLines({ blocks: shownStack(t, S, []), missingIsUnknown: false }, { grid, area: AREA, rockGround });

describe('carving and filling rock', () => {
  it('carves a room out of the rock ground, with its style; what is not carved stays untouched', () => {
    const t = dungeon([[2, 2, 5, 4, 'built']]);
    expect(pointOf(t, S, 'solid', 0, 0)).toBe(0);
    expect(pointOf(t, S, 'solid', 3 * SUBDIVISIONS, 3 * SUBDIVISIONS)).toBe(HOLLOW);
    expect(pointOf(t, S, 'solidStyle', 3 * SUBDIVISIONS, 3 * SUBDIVISIONS)).toBe(ROCK_STYLE.built);
    // The room's border points are carved too: it is exactly three by two cells.
    expect(pointOf(t, S, 'solid', 5 * SUBDIVISIONS, 4 * SUBDIVISIONS)).toBe(HOLLOW);
    expect(pointOf(t, S, 'solid', 5 * SUBDIVISIONS + 1, 4 * SUBDIVISIONS)).toBe(0);
  });

  it('filling puts the rock back', () => {
    let t = dungeon([[2, 2, 5, 4, 'built']]);
    t = applyRock(t, S, roomPoints('rect', [cell(2, 2), cell(5, 4)], grid), 'fill', 'built');
    expect(pointOf(t, S, 'solid', 3 * SUBDIVISIONS, 3 * SUBDIVISIONS)).toBe(ROCK);
    expect(linesOf(t)).toEqual([]);
  });

  it('on open ground, untouched is open: filled rock stands in it, carving into it opens it again', () => {
    let t = applyRock(emptyTerrain(['temperate']), S, roomPoints('rect', [cell(2, 2), cell(6, 5)], grid), 'fill', 'cave');
    const [block] = linesOf(t, false);
    expect(block!.closed).toBe(true);
    expect(linesOf(t, true)).toEqual([]);
    t = applyRock(t, S, roomPoints('rect', [cell(2, 2), cell(6, 5)], grid), 'carve', 'cave');
    expect(linesOf(t, false)).toEqual([]);
  });

  it('room shapes: a rectangle from two corners, a circle from its centre and a point on it, a polygon', () => {
    const rect = roomPoints('rect', [cell(3, 1), cell(1, 2)], grid);
    expect(rect).toHaveLength((2 * SUBDIVISIONS + 1) * (SUBDIVISIONS + 1));
    const circle = roomPoints('circle', [cell(5, 5), cell(7, 5)], grid);
    expect(circle).toContainEqual([5 * SUBDIVISIONS, 5 * SUBDIVISIONS]);
    expect(circle).toContainEqual([7 * SUBDIVISIONS, 5 * SUBDIVISIONS]);
    expect(circle).not.toContainEqual([7 * SUBDIVISIONS, 7 * SUBDIVISIONS]);
    const tri = roomPoints('polygon', [cell(0, 0), cell(4, 0), cell(0, 4)], grid);
    expect(tri).toContainEqual([SUBDIVISIONS, SUBDIVISIONS]);
    expect(tri).not.toContainEqual([3 * SUBDIVISIONS, 3 * SUBDIVISIONS]);
    expect(roomPoints('polygon', [cell(0, 0), cell(1, 1)], grid)).toEqual([]);
  });
});

describe('walls where room meets rock', () => {
  it('a built room: one ring exactly on the cell edges, the rock on its left', () => {
    const lines = linesOf(dungeon([[2, 2, 5, 4, 'built']]));
    expect(lines).toHaveLength(1);
    const [ring] = lines;
    expect(ring!.closed).toBe(true);
    expect(ring!.style).toBe('built');
    const corners = ring!.points.map((p) => `${p.x},${p.y}`).sort();
    expect(corners).toEqual(['200,200', '200,400', '500,200', '500,400'].sort());
    // Left of the first edge (y grows downwards) lies rock, right of it the room.
    const [a, b] = ring!.points;
    const mid = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
    const len = Math.hypot(b!.x - a!.x, b!.y - a!.y);
    const left = { x: mid.x + ((b!.y - a!.y) / len) * 10, y: mid.y - ((b!.x - a!.x) / len) * 10 };
    const inside = left.x > 200 && left.x < 500 && left.y > 200 && left.y < 400;
    expect(inside).toBe(false);
  });

  it('a slanted edge of a built room runs straight, not in steps; a quarter-cell notch stays', () => {
    let t = emptyTerrain(['dungeon']);
    t = applyRock(t, S, roomPoints('polygon', [cell(2, 2), cell(12, 2), cell(2, 8)], grid), 'carve', 'built');
    const [tri] = linesOf(t);
    expect(tri!.points).toHaveLength(3);
    t = applyRock(t, S, roomPoints('rect', [cell(2, 1.75), cell(4, 2)], grid), 'carve', 'built');
    const [notched] = linesOf(t);
    expect(notched!.points.length).toBeGreaterThan(3);
  });

  it('a cave wanders off the grid but stays close to it, the same every time', () => {
    const t = dungeon([[2, 2, 8, 6, 'cave']]);
    const [ring] = linesOf(t);
    expect(ring!.style).toBe('cave');
    const offGrid = ring!.points.some((p) => p.x % 25 !== 0 || p.y % 25 !== 0);
    expect(offGrid).toBe(true);
    for (const p of ring!.points) {
      const out = Math.max(200 - p.x, p.x - 800, 200 - p.y, p.y - 600);
      expect(out).toBeLessThan(40);
    }
    expect(linesOf(t)).toEqual([ring]);
  });

  it('a cave passage meeting a built room: the two walls join at the same points', () => {
    const lines = linesOf(dungeon([
      [2, 2, 6, 6, 'built'],
      [6, 3, 12, 5, 'cave'],
    ]));
    const built = lines.filter((l) => l.style === 'built');
    const cave = lines.filter((l) => l.style === 'cave');
    expect(built.length).toBeGreaterThan(0);
    expect(cave.length).toBeGreaterThan(0);
    const ends = (ls: typeof lines) => ls.filter((l) => !l.closed).flatMap((l) => [l.points[0]!, l.points[l.points.length - 1]!]).map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`);
    expect(ends(cave).sort()).toEqual(ends(built).sort());
  });

  it('the TV: no wall next to points it was not sent', () => {
    const t = dungeon([[2, 2, 5, 4, 'built']]);
    const blocks = shownStack(t, S, []);
    const unknown: [number, number, number][] = [];
    for (let y = 0; y <= 6 * SUBDIVISIONS; y++) for (let x = 0; x <= 3 * SUBDIVISIONS; x++) unknown.push([x, y, UNKNOWN_STEP]);
    const tv = new Map([...blocks].map(([k, b]) => [k, k === '0_0' ? withPoints(b, 'step', unknown) : b]));
    const lines = rockLines({ blocks: tv, missingIsUnknown: true }, { grid, area: AREA, rockGround: true });
    for (const l of lines) for (const p of l.points) expect(p.x).toBeGreaterThanOrEqual(300);
    expect(lines.length).toBeGreaterThan(0);
  });

  it('rock reaching the map border ends there without a wall; a room at the border keeps its wall', () => {
    expect(linesOf(dungeon([]))).toEqual([]);
    const lines = linesOf(dungeon([[0, 2, 3, 4, 'built']]));
    const xs = lines.flatMap((l) => l.points.map((p) => p.x));
    expect(Math.min(...xs)).toBe(0);
  });

  it('a missing block on the TV is unknown, not hollow: no wall along its edge', () => {
    const t = dungeon([]);
    expect(rockLines({ blocks: shownStack(t, S, []), missingIsUnknown: true }, { grid, area: AREA, rockGround: true })).toEqual([]);
  });

  it('a block is worked out again only when it or a neighbour it reads changed', () => {
    const cache = new RockCache();
    const opts = { grid, area: { x: 0, y: 0, width: 9600, height: 9600 }, rockGround: true };
    let t = dungeon([[2, 2, 5, 4, 'built'], [40, 40, 44, 43, 'cave'], [70, 70, 72, 72, 'cave']]);
    const first = rockLines({ blocks: shownStack(t, S, []), missingIsUnknown: false }, opts, cache);
    const before = cache.computed;
    // Another room in block 2_2: it and the three blocks reading it (1_1, 2_1, 1_2) are worked out again, the rest kept.
    t = applyRock(t, S, roomPoints('rect', [cell(80, 80), cell(83, 82)], grid), 'carve', 'built');
    const next = rockLines({ blocks: shownStack(t, S, []), missingIsUnknown: false }, opts, cache);
    expect(cache.computed - before).toBe(4);
    expect(cache.byBlock.size).toBeGreaterThan(4);
    expect(next.length).toBe(first.length + 1);
    expect(rockLines({ blocks: shownStack(t, S, []), missingIsUnknown: false }, opts)).toEqual(next);
  });

  it('the walls block sight both ways', () => {
    const walls = rockWalls(linesOf(dungeon([[2, 2, 5, 4, 'built']])), grid);
    expect(walls.length).toBe(4);
    for (const w of walls) {
      expect(w.kind).toBe('wall');
      expect(w.id.startsWith('rock:')).toBe(true);
    }
  });
});

describe('the rock field a block is drawn from', () => {
  const field = (t: TerrainState) => rockField({ blocks: shownStack(t, S, []), missingIsUnknown: false }, true, 0, 0);
  const at = (f: Uint8Array, cx: number, cy: number) => f[(cy + FIELD_BORDER) * FIELD_SIDE + cx + FIELD_BORDER];

  it('per quarter cell: rock or not', () => {
    const f = field(dungeon([[2, 2, 5, 4, 'built']]));
    expect(f.length).toBe(FIELD_SIDE * FIELD_SIDE);
    expect(at(f, 3 * SUBDIVISIONS, 3 * SUBDIVISIONS)).toBe(0);
    expect(at(f, 5 * SUBDIVISIONS, 3 * SUBDIVISIONS)).toBe(255);
  });

  it('reads the neighbours across the block edge (a border of one quarter cell)', () => {
    const f = field(dungeon([[0, 0, 33, 3, 'cave']]));
    expect(at(f, -1, 1)).toBe(255);
    expect(at(f, BLOCK_CELLS * SUBDIVISIONS, 1)).toBe(0);
  });

  it('on a storey untouched shows as rock only round its rooms; filled rock everywhere', () => {
    let t = dungeon([[2, 2, 5, 4, 'built']]);
    t = applyRock(t, S, roomPoints('rect', [{ x: 1000, y: 1000 }, { x: 1200, y: 1200 }], grid), 'fill', 'built');
    const f = rockField({ blocks: shownStack(t, S, []), missingIsUnknown: false }, true, 0, 0, true);
    const q = SUBDIVISIONS;
    expect(at(f, 3 * q, 3 * q)).toBe(0);
    // Behind the wall: within the rim.
    expect(at(f, 5 * q, 3 * q)).toBe(255);
    expect(at(f, 5 * q + VOID_RIM - 1, 3 * q)).toBe(255);
    // Beyond it: nothing.
    expect(at(f, 5 * q + VOID_RIM + 1, 3 * q)).toBe(0);
    expect(at(f, 8 * q, 8 * q)).toBe(0);
    // Filled rock shows wherever it is.
    expect(at(f, 11 * q, 11 * q)).toBe(255);
  });

  it('on the TV unknown counts as untouched ground: rock on rock ground, open elsewhere', () => {
    const f = (rockGround: boolean) => rockField({ blocks: new Map(), missingIsUnknown: true }, rockGround, 0, 0);
    expect(f(true)[0]).toBe(255);
    expect(f(false)[0]).toBe(0);
  });
});
