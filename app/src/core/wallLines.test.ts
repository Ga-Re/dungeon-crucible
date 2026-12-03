import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { alignOffset, closedByEnd, flattenWall, insertWallPoint, lineSightWalls, moveWall, moveWallPoint, offsetLine, removeWallPoint, wallBody, wallLineAt, wallMiddle, wallPointAt, wallSectionAt } from './wallLines';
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

describe('editing through the selection (DC-150)', () => {
  it('finds a point, a section (also a bent one) and the topmost wall under the pointer', () => {
    const w = wall({ points: [{ x: 0, y: 0, bend: 20 }, { x: 100, y: 0 }, { x: 100, y: 100 }] });
    expect(wallPointAt(w, { x: 98, y: 3 }, 5)).toBe(1);
    expect(wallPointAt(w, { x: 50, y: 50 }, 5)).toBeNull();
    // The bent section bows 20 to the left (up): its middle is near (50, -20).
    expect(wallSectionAt(w, { x: 50, y: -19 }, 4)?.index).toBe(0);
    expect(wallSectionAt(w, { x: 102, y: 50 }, 4)?.index).toBe(1);
    const under = wall({ id: 'under', points: [{ x: 0, y: 200 }, { x: 100, y: 200 }] });
    const over = wall({ id: 'over', points: [{ x: 50, y: 150 }, { x: 50, y: 250 }] });
    expect(wallLineAt([under, over], { x: 51, y: 200 }, 3, () => 10)?.id).toBe('over');
    expect(wallLineAt([under, over], { x: 20, y: 204 }, 3, () => 10)?.id).toBe('under');
    expect(wallLineAt([under, over], { x: 20, y: 230 }, 3, () => 10)).toBeNull();
  });

  it('moves, adds and removes points; too few left, the wall goes; a closed wall opens at two', () => {
    const w = wall();
    expect(moveWallPoint(w, 1, { x: 120, y: 10 }).points[1]).toMatchObject({ x: 120, y: 10 });
    const split = insertWallPoint(wall({ points: [{ x: 0, y: 0, bend: 8 }, { x: 100, y: 0 }] }), 0, { x: 50, y: 8 });
    expect(split.points).toEqual([{ x: 0, y: 0, bend: 2 }, { x: 50, y: 8, bend: 2 }, { x: 100, y: 0 }]);
    expect(insertWallPoint(wall({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }), 0, { x: 50, y: 0 }).points[1]).toEqual({ x: 50, y: 0 });
    expect(removeWallPoint(wall({ points: [{ x: 0, y: 0 }, { x: 9, y: 0 }] }), 0)).toBeNull();
    const tri = wall({ closed: true, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }] });
    const opened = removeWallPoint(tri, 2)!;
    expect(opened.closed).toBeUndefined();
    expect(opened.points).toHaveLength(2);
    expect(moveWall(w, 5, -5).points[0]).toMatchObject({ x: 5, y: -5 });
  });
});

describe('closing by an end (DM 2026-12-02)', () => {
  const open = { points: [{ x: 0, y: 0, bend: 5 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 2, y: 1 }] };
  it('the last point let go on the first closes the line without it', () => {
    expect(closedByEnd(open, 3, 5)).toEqual({ closed: true, points: open.points.slice(0, 3) });
  });
  it('the first let go on the last closes it too; its bend goes to the section that closes it', () => {
    const first = { points: [{ x: 99, y: 101, bend: 5 }, ...open.points.slice(1, 3), { x: 100, y: 100 }] };
    expect(closedByEnd(first, 0, 5)).toEqual({ closed: true, points: [{ x: 100, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 100, bend: 5 }] });
  });
  it('the first dropped without a bend: the closing section is straight, whatever the last had', () => {
    const line = { points: [{ x: 99, y: 101 }, { x: 100, y: 0 }, { x: 0, y: 0 }, { x: 100, y: 100, bend: 7 }] };
    expect(closedByEnd(line, 0, 5)!.points.at(-1)).toEqual({ x: 100, y: 100 });
  });
  it('not so: too far, a middle point, already closed, too few points', () => {
    expect(closedByEnd(open, 3, 1)).toBeNull();
    expect(closedByEnd(open, 1, 500)).toBeNull();
    expect(closedByEnd({ ...open, closed: true }, 3, 5)).toBeNull();
    expect(closedByEnd({ points: open.points.slice(1) }, 2, 500)).toBeNull();
  });
});

describe("a wall's cast shadow (DC-191)", () => {
  it('falls away from the sun, as far as the wall is high; no height, none', async () => {
    const { shadowCast } = await import('./wallLines');
    expect(shadowCast(undefined, 315, 14)).toEqual({ x: 0, y: 0 });
    expect(shadowCast(0, 315, 14)).toEqual({ x: 0, y: 0 });
    // Sun from the north (up on the map): the shadow falls down the map. 10 ft at 14 px a foot: 42 px.
    const south = shadowCast(10, 0, 14);
    expect(south.x).toBeCloseTo(0);
    expect(south.y).toBeCloseTo(42);
    // Sun from the north-west: to the south-east; twice as high, twice as far.
    const se = shadowCast(10, 315, 14);
    expect(se.x).toBeGreaterThan(0);
    expect(se.y).toBeGreaterThan(0);
    expect(Math.hypot(se.x, se.y)).toBeCloseTo(42);
    expect(Math.hypot(shadowCast(20, 315, 14).x, shadowCast(20, 315, 14).y)).toBeCloseTo(84);
  });
});
