import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../grid';
import type { WallLine } from './intent';
import { clipWallLines, shownWallLines, wallLineShadows, snapWallPoint, towerPoints, WALL_LINE_LOOKS, wallLineWalls } from './wallLines';

/**
 * Wall lines (E-48, E-64, E-92, Teil B §16.1, §17.2): thin walls and line structures drawn as
 * polylines on the quarter-cell grid; their styles say how thick they are and whether they block
 * sight (movement is only recorded); a castle wall has towers at corners, ends and every six cells.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const line = (points: [number, number][], extra: Partial<WallLine> = {}): WallLine => ({ id: 'wl-a', points: points.map(([x, y]) => ({ x: x * 100, y: y * 100 })), closed: false, style: 'stone', thickness: 0.25, seed: 1, ...extra });

describe('the styles of wall lines', () => {
  it('palisade, hedge and walls block sight; fence and dry stone wall only movement', () => {
    for (const s of ['stone', 'brick', 'wood', 'palisade', 'hedge'] as const) expect(WALL_LINE_LOOKS[s].sight).toBe(true);
    for (const s of ['fence', 'drystone'] as const) expect(WALL_LINE_LOOKS[s].sight).toBe(false);
    for (const s of Object.values(WALL_LINE_LOOKS)) expect(s.thickness).toBeGreaterThan(0);
  });
});

describe('drawing a wall line', () => {
  it('snaps to the quarter-cell grid; from the last point at 0, 45 or 90 degrees', () => {
    expect(snapWallPoint(null, { x: 112, y: 237 }, grid, false)).toEqual({ x: 100, y: 225 });
    // Nearly level: level.
    expect(snapWallPoint({ x: 100, y: 100 }, { x: 410, y: 130 }, grid, false)).toEqual({ x: 400, y: 100 });
    // Nearly diagonal: on the diagonal, on the grid.
    expect(snapWallPoint({ x: 100, y: 100 }, { x: 390, y: 420 }, grid, false)).toEqual({ x: 400, y: 400 });
  });

  it('with Alt any angle, still on the grid', () => {
    expect(snapWallPoint({ x: 100, y: 100 }, { x: 410, y: 130 }, grid, true)).toEqual({ x: 400, y: 125 });
  });
});

describe('what a wall line does', () => {
  it('a blocking style is a wall of sight along its line, each segment its own', () => {
    const walls = wallLineWalls([line([[1, 1], [5, 1], [5, 4]])]);
    expect(walls).toHaveLength(2);
    expect(walls[0]).toMatchObject({ id: 'wl-a:0', kind: 'wall', x1: 100, y1: 100, x2: 500, y2: 100 });
  });

  it('a fence or dry stone wall blocks no sight; a closed line has its closing segment', () => {
    expect(wallLineWalls([line([[1, 1], [5, 1]], { style: 'fence' })])).toEqual([]);
    expect(wallLineWalls([line([[1, 1], [5, 1], [5, 4]], { closed: true })])).toHaveLength(3);
  });

  it('only the lines of the storey shown', () => {
    expect(wallLineWalls([line([[1, 1], [5, 1]], { storey: 'cellar' })], 'cellar')).toHaveLength(1);
    expect(wallLineWalls([line([[1, 1], [5, 1]], { storey: 'cellar' })])).toEqual([]);
  });
});

describe('towers of a castle wall', () => {
  it('at its ends and corners, and along a long run every six cells', () => {
    const towers = towerPoints(line([[0, 0], [14, 0], [14, 3]], { fortified: true }), grid);
    const at = (x: number, y: number) => towers.some((p) => Math.hypot(p.x - x * 100, p.y - y * 100) < 1);
    expect(at(0, 0)).toBe(true);
    expect(at(14, 0)).toBe(true);
    expect(at(14, 3)).toBe(true);
    // 14 cells between the first two: two more, evenly spaced.
    expect(at(14 / 3, 0)).toBe(true);
    expect(at((2 * 14) / 3, 0)).toBe(true);
    expect(towers).toHaveLength(5);
  });

  it('a closed wall has no ends, only its corners', () => {
    expect(towerPoints(line([[0, 0], [4, 0], [4, 4], [0, 4]], { fortified: true, closed: true }), grid)).toHaveLength(4);
  });

  it('none without battlements', () => {
    expect(towerPoints(line([[0, 0], [14, 0]]), grid)).toEqual([]);
  });
});

describe('what the DM sees', () => {
  it('every line of the storey shown, a closed one round, and the towers', () => {
    const shown = shownWallLines([line([[0, 0], [4, 0], [4, 4]], { closed: true, fortified: true }), line([[0, 9], [3, 9]], { storey: 'cellar' })], undefined, grid);
    expect(shown.lines).toHaveLength(1);
    expect(shown.lines[0]!.points).toHaveLength(4);
    expect(shown.towers).toHaveLength(3);
  });
});

describe('wall lines on the TV (E-85, A.4)', () => {
  const sq = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });

  it('only the pieces inside what the players explored', () => {
    const pieces = clipWallLines([line([[0, 1], [10, 1]])], [sq(200, 0, 500, 300)], []);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]!.points).toEqual([{ x: 200, y: 100 }, { x: 500, y: 100 }]);
    expect(pieces[0]).toMatchObject({ style: 'stone', fortified: false });
    expect(pieces[0]).not.toHaveProperty('id');
  });

  it('nothing inside an undiscovered secret area, nothing unexplored', () => {
    const pieces = clipWallLines([line([[0, 1], [10, 1]])], [sq(0, 0, 1000, 300)], [sq(400, 0, 600, 300)]);
    expect(pieces.map((p) => p.points.map((q) => q.x))).toEqual([[0, 400], [600, 1000]]);
    expect(clipWallLines([line([[0, 1], [10, 1]])], [], [])).toEqual([]);
  });

  it('a line bending inside the explored area stays one piece, a closed one round', () => {
    const [piece] = clipWallLines([line([[1, 1], [5, 1], [5, 4]])], [sq(0, 0, 1000, 1000)], []);
    expect(piece!.points).toHaveLength(3);
    const [ring] = clipWallLines([line([[1, 1], [5, 1], [5, 4]], { closed: true })], [sq(0, 0, 1000, 1000)], []);
    expect(ring!.points).toHaveLength(4);
  });
});

describe('cast shadows of wall lines', () => {
  const shadowOf = (l: WallLine) => wallLineShadows({ lines: [{ points: l.points, style: l.style, thickness: l.thickness, fortified: !!l.fortified }], towers: [] }, 100, 20, 0, Math.PI / 4, 110);

  it('a wall swept away from the sun by its height: light falling east, a 10 ft wall casts 10 ft east', () => {
    const [poly] = shadowOf(line([[1, 1], [1, 5]]));
    const xs = poly!.map((p) => p.x);
    // 0.25 cells thick (12.5 px each side), 10 ft at 20 px per ft and 45° sun: 200 px.
    expect(Math.min(...xs)).toBeCloseTo(87.5);
    expect(Math.max(...xs)).toBeCloseTo(312.5);
  });

  it('lower styles cast shorter shadows; a castle wall and its towers longer ones', () => {
    const width = (l: WallLine) => { const xs = shadowOf(l)[0]!.map((p) => p.x); return Math.max(...xs) - Math.min(...xs); };
    expect(width(line([[1, 1], [1, 5]], { style: 'fence', thickness: 0.12 }))).toBeLessThan(width(line([[1, 1], [1, 5]])));
    expect(width(line([[1, 1], [1, 5]], { fortified: true }))).toBeGreaterThan(width(line([[1, 1], [1, 5]])));
    const tower = wallLineShadows({ lines: [], towers: [{ x: 0, y: 0 }] }, 100, 20, 0, Math.PI / 4, 110);
    expect(Math.max(...tower[0]!.map((p) => p.x))).toBeCloseTo(110 + 700);
  });
});

describe('the shadow of a fence', () => {
  it('no solid band: a short shadow per post and each rail as a thin line moved away from the sun', () => {
    const fence = line([[1, 1], [9, 1]], { style: 'fence', thickness: 0.12 });
    const polys = wallLineShadows({ lines: [{ points: fence.points, style: 'fence', thickness: 0.12, fortified: false }], towers: [] }, 100, 20, 90, Math.PI / 4, 110);
    const solid = wallLineShadows({ lines: [{ points: fence.points, style: 'stone', thickness: 0.12, fortified: false }], towers: [] }, 100, 20, 90, Math.PI / 4, 110);
    expect(solid).toHaveLength(1);
    // Posts every fifth of the picture's length (0.12 cell × 12.8 = 1.54 cells): about 26 posts over 8 cells, and two rails.
    expect(polys.length).toBeGreaterThan(20);
    const area = (ps: { x: number; y: number }[][]) => ps.reduce((sum, p) => sum + Math.abs(p.reduce((s, q, i) => s + q.x * p[(i + 1) % p.length]!.y - p[(i + 1) % p.length]!.x * q.y, 0)) / 2, 0);
    expect(area(polys)).toBeLessThan(area(solid) / 3);
    // Light falling south (20 px per ft, sun at 45°): the posts (4 ft) reach 80 px from the fence, the rails lie as
    // thin lines 64 px (3.2 ft) and 40 px (2 ft) south of it.
    const ys = polys.flatMap((p) => p.map((q) => q.y));
    expect(Math.min(...ys)).toBeGreaterThan(90);
    expect(Math.max(...ys)).toBeCloseTo(100 + 2.4 + 80, 0);
    const thin = polys.filter((p) => Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y)) < 3);
    expect(thin.map((p) => Math.round(p[0]!.y)).sort()).toEqual([140, 161]);
  });
});
