import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../grid';
import type { Opening, WallLine } from './intent';
import { applyRock, roomPoints } from './terrain/rock';
import { emptyTerrain, shownStack } from './terrain/state';
import { sightBlockers } from '../scene';
import { cutWallLines, OPENING_LOOKS, openingWalls, placeOpenings, tvOpenings, type PlacedOpening } from './openings';

/**
 * Openings (E-92, Teil B §16.5, O-A2): doors, double doors, secret doors, portcullises, windows,
 * arrow slits, archways and breaches – in a wall line, or across a passage in the rock; what they
 * let through by kind and state; the gaps they leave in their line; what the TV may know.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const c = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
const wall: WallLine = { id: 'wl-a', points: [c(1, 1), c(9, 1)], closed: false, style: 'stone', thickness: 0.25, seed: 1 };
const door = (extra: Partial<Opening> = {}): Opening => ({ id: 'op-a', wall: 'wl-a', x: 500, y: 110, width: 100, kind: 'door', secret: false, ...extra });
const none = { source: { blocks: new Map(), missingIsUnknown: false }, rockGround: false };
const place = (ops: Opening[], lines = [wall], rock = none) => placeOpenings(ops, lines, rock, grid, undefined, {});

describe('where an opening sits', () => {
  it('in a wall line: on the line nearest its point, as wide as it is, along it', () => {
    const [o] = place([door()]);
    expect(o).toMatchObject({ a: { x: 450, y: 100 }, b: { x: 550, y: 100 }, kind: 'door', open: false });
  });

  it('across a passage in the rock: from rock to rock, the shortest way', () => {
    let t = emptyTerrain(['dungeon']);
    // A corridor two cells high, running east.
    t = applyRock(t, 'map', roomPoints('rect', [c(1, 4), c(12, 6)], grid), 'carve', 'built');
    const rock = { source: { blocks: shownStack(t, 'map', []), missingIsUnknown: false }, rockGround: true };
    const [o] = place([door({ wall: undefined, x: 600, y: 520, width: 1 })], [], rock);
    expect(o!.a.x).toBeCloseTo(600);
    expect(o!.b.x).toBeCloseTo(600);
    expect(Math.abs(o!.b.y - o!.a.y)).toBeCloseTo(200, -1);
  });

  it('nowhere to go (no line, no passage): left out', () => {
    expect(place([door({ wall: 'missing' })])).toEqual([]);
    expect(place([door({ wall: undefined })], [], none)).toEqual([]);
  });
});

describe('what an opening lets through (O-A2)', () => {
  const walls = (o: Partial<Opening>, state: Record<string, boolean> = {}) => openingWalls(placeOpenings([door(o)], [wall], none, grid, undefined, state), grid);

  it('a door blocks closed, lets through open', () => {
    expect(walls({})).toMatchObject([{ id: 'op-a', kind: 'door', open: false }]);
    expect(walls({}, { 'op-a': true })).toMatchObject([{ kind: 'door', open: true }]);
  });

  it('a secret door is wall until found, then a door', () => {
    expect(walls({ secret: true })).toMatchObject([{ kind: 'wall' }]);
    expect(walls({ secret: true }, { 'op-a:found': true, 'op-a': true })).toMatchObject([{ kind: 'secret-door', open: true }]);
  });

  it('portcullis, archway and breach block no sight; a window lets it through; an arrow slit only from right in front', () => {
    for (const kind of ['portcullis', 'archway', 'breach'] as const) expect(walls({ kind })).toEqual([]);
    expect(walls({ kind: 'window' })).toMatchObject([{ kind: 'window' }]);
    expect(walls({ kind: 'arrow-slit', width: 25 })).toMatchObject([{ kind: 'slit', reach: 100 }]);
    expect(OPENING_LOOKS['arrow-slit'].width).toBeLessThan(OPENING_LOOKS.door.width);
  });
});

describe('the gaps openings leave in their line', () => {
  it('a door cuts its width out of the line; a secret door not found leaves the wall whole', () => {
    const cut = (o: Partial<Opening>) => cutWallLines([wall], place([door(o)])).map((l) => l.points.map((p) => p.x));
    expect(cut({})).toEqual([[100, 450], [550, 900]]);
    expect(cut({ secret: true })).toEqual([[100, 900]]);
  });
});

describe('openings on the TV (E-85)', () => {
  const sq = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
  const placed = (o: Partial<Opening>, state: Record<string, boolean> = {}): PlacedOpening[] => placeOpenings([door(o)], [wall], none, grid, undefined, state);

  it('only inside what was explored, without id; a secret door only once found', () => {
    expect(tvOpenings(placed({}), [sq(0, 0, 1000, 300)], [])).toEqual([{ kind: 'door', a: { x: 450, y: 100 }, b: { x: 550, y: 100 }, open: false, hinge: 'start', opensTo: 'left', material: 'wood' }]);
    expect(tvOpenings(placed({}), [sq(0, 300, 1000, 600)], [])).toEqual([]);
    expect(tvOpenings(placed({ secret: true }), [sq(0, 0, 1000, 300)], [])).toEqual([]);
    expect(tvOpenings(placed({ secret: true }, { 'op-a:found': true }), [sq(0, 0, 1000, 300)], [])).toHaveLength(1);
  });
});

describe('an arrow slit in sight (O-A2)', () => {
  it('blocks from afar, lets through from right in front', () => {
    const [slit] = openingWalls(placeOpenings([door({ kind: 'arrow-slit', width: 25 })], [wall], none, grid, undefined, {}), grid);
    expect(sightBlockers([slit!], { x: 500, y: 160 })).toHaveLength(0);
    expect(sightBlockers([slit!], { x: 500, y: 400 })).toHaveLength(1);
  });
});
