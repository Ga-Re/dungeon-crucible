import { describe, expect, it } from 'vitest';
import type { Wall } from './scene';
import { chainOf, endsAt, moveEnds, moveWalls, nearestEnd, removeJoint, removeWalls, splitWall, wallAt, withoutDegenerate } from './walls';

const w = (id: string, x1: number, y1: number, x2: number, y2: number, kind: Wall['kind'] = 'wall'): Wall => ({ id, kind, x1, y1, x2, y2 });

// An L of two walls joined at (100, 0), a loose wall, and a door hanging off the L's end.
const walls: Wall[] = [
  w('a', 0, 0, 100, 0),
  w('b', 100, 0, 100, 100),
  w('c', 300, 300, 400, 300),
  w('d', 100, 100, 150, 100, 'door'),
];

describe('wallAt', () => {
  it('finds the wall nearest to the point within the tolerance', () => {
    expect(wallAt(walls, { x: 50, y: 3 }, 5)).toBe('a');
    expect(wallAt(walls, { x: 103, y: 50 }, 5)).toBe('b');
    expect(wallAt(walls, { x: 50, y: 20 }, 5)).toBeNull();
  });

  it('measures to the segment, not to its line', () => {
    expect(wallAt(walls, { x: 200, y: 0 }, 5)).toBeNull();
  });
});

describe('endsAt (joints)', () => {
  it('returns every wall end at the grabbed point', () => {
    expect(endsAt(walls, { x: 101, y: 1 }, 4)).toEqual([
      { id: 'a', end: 2 },
      { id: 'b', end: 1 },
    ]);
  });

  it('returns a single loose end', () => {
    expect(endsAt(walls, { x: 0, y: 2 }, 4)).toEqual([{ id: 'a', end: 1 }]);
  });

  it('returns nothing away from any end', () => {
    expect(endsAt(walls, { x: 50, y: 0 }, 4)).toEqual([]);
  });

  it('can be limited to some walls (Shift: only the selected wall leaves the joint)', () => {
    expect(endsAt(walls, { x: 100, y: 0 }, 4, new Set(['b']))).toEqual([{ id: 'b', end: 1 }]);
  });
});

describe('moveEnds', () => {
  it('moves every end of a joint together and leaves the other walls alone', () => {
    const moved = moveEnds(walls, endsAt(walls, { x: 100, y: 0 }, 1), { x: 120, y: -20 });
    expect(moved.find((q) => q.id === 'a')).toMatchObject({ x1: 0, y1: 0, x2: 120, y2: -20 });
    expect(moved.find((q) => q.id === 'b')).toMatchObject({ x1: 120, y1: -20, x2: 100, y2: 100 });
    expect(moved.find((q) => q.id === 'c')).toBe(walls[2]);
  });

  it('does not change the walls it was given', () => {
    moveEnds(walls, [{ id: 'a', end: 1 }], { x: 9, y: 9 });
    expect(walls[0]!.x1).toBe(0);
  });
});

describe('withoutDegenerate', () => {
  it('drops walls whose ends met', () => {
    const squashed = moveEnds(walls, [{ id: 'a', end: 1 }], { x: 100, y: 0 });
    expect(withoutDegenerate(squashed).map((q) => q.id)).toEqual(['b', 'c', 'd']);
  });
});

describe('chainOf', () => {
  it('follows shared ends through every kind of wall', () => {
    expect(chainOf(walls, 'a').sort()).toEqual(['a', 'b', 'd']);
    expect(chainOf(walls, 'd').sort()).toEqual(['a', 'b', 'd']);
  });

  it('is the wall alone when nothing joins it', () => {
    expect(chainOf(walls, 'c')).toEqual(['c']);
  });

  it('is empty for an unknown wall', () => {
    expect(chainOf(walls, 'x')).toEqual([]);
  });
});

describe('nearestEnd', () => {
  it('snaps a point to the nearest wall end within the tolerance', () => {
    expect(nearestEnd(walls, { x: 297, y: 302 }, 5)).toEqual({ x: 300, y: 300 });
    expect(nearestEnd(walls, { x: 290, y: 300 }, 5)).toBeNull();
  });
});

describe('removeWalls', () => {
  it('removes the given walls', () => {
    expect(removeWalls(walls, new Set(['a', 'd'])).map((q) => q.id)).toEqual(['b', 'c']);
  });
});

/** Points of a chain edited through the selection (DC-150): split, a joint removed, moved whole. */
describe('editing a chain point by point', () => {
  it('a click on a wall splits it there: the first part keeps its id and kind, the second is new; not at an end', () => {
    const r = splitWall(walls, 'd', { x: 120, y: 103 }, 'd2')!;
    expect(r.at).toEqual({ x: 120, y: 100 });
    expect(r.walls.filter((q) => q.id === 'd' || q.id === 'd2')).toEqual([w('d', 100, 100, 120, 100, 'door'), w('d2', 120, 100, 150, 100, 'door')]);
    expect(r.ends).toEqual([{ id: 'd', end: 2 }, { id: 'd2', end: 1 }]);
    expect(splitWall(walls, 'a', { x: 0.2, y: 0 }, 'x')).toBeNull();
    expect(splitWall(walls, 'zz', { x: 0, y: 0 }, 'x')).toBeNull();
  });

  it('a joint of two walls removed: they become one straight wall (the first keeps its id); an end or a branch: its walls go', () => {
    const chain = new Set(['a', 'b', 'd']);
    const merged = removeJoint(walls, chain, { x: 100, y: 0 });
    expect(merged.map((q) => q.id)).toEqual(['a', 'c', 'd']);
    expect(merged[0]).toEqual(w('a', 0, 0, 100, 100));
    // The free end of the L: the wall ending there goes.
    expect(removeJoint(walls, chain, { x: 0, y: 0 }).map((q) => q.id)).toEqual(['b', 'c', 'd']);
    // Three walls at one point: all of them go.
    const t = [...walls, w('e', 100, 0, 200, 0)];
    expect(removeJoint(t, new Set(['a', 'b', 'e']), { x: 100, y: 0 }).map((q) => q.id)).toEqual(['c', 'd']);
    // Only the chain's walls count; a wall back onto itself goes.
    expect(removeJoint([w('a', 0, 0, 100, 0), w('b', 100, 0, 0, 0)], new Set(['a', 'b']), { x: 100, y: 0 })).toEqual([]);
    expect(removeJoint(walls, chain, { x: 999, y: 999 })).toBe(walls);
  });

  it('a chain moved whole; the others stay the same objects', () => {
    const moved = moveWalls(walls, new Set(['a', 'b']), 10, -5);
    expect(moved.slice(0, 2)).toEqual([w('a', 10, -5, 110, -5), w('b', 110, -5, 110, 95)]);
    expect(moved[2]).toBe(walls[2]);
  });
});
