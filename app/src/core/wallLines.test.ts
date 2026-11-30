import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { alignOffset, flattenWall, lineSightWalls, offsetLine, wallBody, wallMiddle } from './wallLines';
import type { WallLine } from './sidecar';
import { ringArea } from './poly/shapes';

/** Walls as lines (E-102, DC-148): body, sight line, bends, align. */
const wall = (extra: Partial<WallLine> = {}): WallLine => ({ id: 'w1', style: 'pack:Grundset/walls/brick.webp', sight: 'block', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], ...extra });
const area = (ps: ReturnType<typeof wallBody>) => ps.reduce((n, p) => n + Math.abs(ringArea(p.outer)) - p.holes.reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0);

describe('the line', () => {
  it('straight sections are their points; a bend bows the section after its point; closed ends where it began', () => {
    expect(flattenWall(wall())).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]);
    const bent = flattenWall(wall({ points: [{ x: 0, y: 0, bend: 20 }, { x: 100, y: 0 }] }));
    expect(bent.at(-1)).toEqual({ x: 100, y: 0 });
    const top = bent.reduce((a, p) => (p.y < a.y ? p : a));
    expect(top.y).toBeCloseTo(-20, 0);
    const loop = flattenWall(wall({ closed: true }));
    expect(loop.at(-1)).toEqual({ x: 0, y: 0 });
  });

  it('moved to the left with mitred corners: a right angle keeps its edges straight', () => {
    // Travelling east then south: left is north, then east.
    const moved = offsetLine([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 10, false);
    expect(moved[0]!.x).toBeCloseTo(0);
    expect(moved[0]!.y).toBeCloseTo(-10);
    expect(moved[1]!.x).toBeCloseTo(110);
    expect(moved[1]!.y).toBeCloseTo(-10);
    expect(moved[2]!.x).toBeCloseTo(110);
    expect(moved[2]!.y).toBeCloseTo(100);
  });
});

describe('the body', () => {
  it('as wide as the thickness along the line; left or right of it by its align', () => {
    const straight = wall({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] });
    expect(area(wallBody(straight, 20))).toBeCloseTo(2000, 0);
    const left = wallBody({ ...straight, align: 'left' }, 20);
    expect(areaContains(left, { x: 50, y: -10 })).toBe(true);
    expect(areaContains(left, { x: 50, y: 5 })).toBe(false);
    const right = wallBody({ ...straight, align: 'right' }, 20);
    expect(areaContains(right, { x: 50, y: 10 })).toBe(true);
    expect(alignOffset('left', 20)).toBe(10);
    expect(alignOffset(undefined, 20)).toBe(0);
  });

  it('a corner: sharp (mitred) or rounded; a closed wall is a ring with the room inside free', () => {
    expect(areaContains(wallBody(wall(), 20), { x: 108, y: -8 })).toBe(true);
    expect(areaContains(wallBody(wall({ rounded: true }), 20), { x: 108, y: -8 })).toBe(false);
    const room = wallBody(wall({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }], closed: true }), 10);
    expect(areaContains(room, { x: 50, y: 50 })).toBe(false);
    expect(areaContains(room, { x: 50, y: 0 })).toBe(true);
    expect(areaContains(room, { x: 0, y: 50 })).toBe(true);
  });
});

describe('sharp corners (review)', () => {
  it('an acute corner is bevelled: the body covers the line drawn all along, with no gaps', () => {
    const acute = wall({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 0, y: 30 }] });
    const body = wallBody(acute, 20);
    for (const p of [{ x: 100, y: -9 }, { x: 150, y: -9 }, { x: 180, y: 9 }, { x: 180, y: -9 }, { x: 50, y: 0 }]) expect(areaContains(body, p)).toBe(true);
    // Along the second arm too (its middle and both edges; the arms overlap near the corner, so no fixed area).
    for (const p of [{ x: 100, y: 15 }, { x: 101, y: 24 }, { x: 99, y: 6 }]) expect(areaContains(body, p)).toBe(true);
  });

  it('a hairpin keeps both arms whole', () => {
    const pin = wall({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 0, y: 4 }] });
    const body = wallBody(pin, 10);
    expect(areaContains(body, { x: 100, y: -4 })).toBe(true);
    expect(areaContains(body, { x: 150, y: 3 })).toBe(true);
  });
});

describe('sight', () => {
  it('the middle of the body blocks sight, one segment per section; switched off, nothing', () => {
    const w = wall({ align: 'left' });
    const segs = lineSightWalls([w], () => 20);
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ kind: 'wall', y1: -10, y2: -10 });
    expect(wallMiddle(w, 20)[0]).toEqual({ x: 0, y: -10 });
    expect(lineSightWalls([{ ...w, sight: 'none' }], () => 20)).toEqual([]);
    const ids = lineSightWalls([wall({ id: 'a' }), wall({ id: 'b' })], () => 10).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
