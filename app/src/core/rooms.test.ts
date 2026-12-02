import { describe, expect, it } from 'vitest';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import { enclosedAreas, roomChanges } from './rooms';
import type { WallLine } from './sidecar';

const wall = (id: string, points: [number, number][], closed = false): WallLine => ({ id, style: null, thickness: 10, shadow: false, rounded: false, order: 'over', sight: 'block', ...(closed ? { closed: true } : {}), points: points.map(([x, y]) => ({ x, y })) }) as WallLine;
const thick = (l: WallLine) => l.thickness ?? 10;
const size = (p: Polygon) => ringArea(p.outer) - p.holes.reduce((n, h) => n + ringArea(h), 0);
const rooms = (lines: WallLine[]) => enclosedAreas(lines, thick, 400);

describe('rooms that walls close (DC-189)', () => {
  it('a wall closed on itself encloses one room, reaching to the wall\'s middle', () => {
    const r = rooms([wall('a', [[0, 0], [200, 0], [200, 100], [0, 100]], true)]);
    expect(r).toHaveLength(1);
    expect(size(r[0]!)).toBeCloseTo(200 * 100, -2);
  });

  it('an open wall encloses nothing; several walls together do', () => {
    const u = wall('u', [[0, 0], [0, 100], [200, 100], [200, 0]]);
    expect(rooms([u])).toHaveLength(0);
    const lid = wall('lid', [[-5, 0], [205, 0]]);
    const r = rooms([u, lid]);
    expect(r).toHaveLength(1);
    expect(size(r[0]!)).toBeCloseTo(200 * 100, -2);
  });

  it('a wall across a room makes two; a pillar inside is not part of the room', () => {
    const box = wall('box', [[0, 0], [300, 0], [300, 100], [0, 100]], true);
    const across = wall('x', [[150, -5], [150, 105]]);
    expect(rooms([box, across])).toHaveLength(2);
    const pillar = wall('p', [[60, 40], [80, 40], [80, 60], [60, 60]], true);
    const withPillar = rooms([box, pillar]);
    // The room round the pillar, and the tiny place inside the pillar's own ring is too small to count.
    expect(withPillar).toHaveLength(1);
    expect(withPillar[0]!.holes).toHaveLength(1);
  });

  it('tells new rooms from those there before and from those that already are an area', () => {
    const box = wall('box', [[0, 0], [300, 0], [300, 100], [0, 100]], true);
    const before = rooms([box]);
    const other = wall('o', [[400, 0], [500, 0], [500, 100], [400, 100]], true);
    const after = rooms([box, other]);
    const fresh = roomChanges(before, after, []);
    expect(fresh.add).toHaveLength(1);
    expect(fresh.add[0]!.outer.every(([x]) => x > 350)).toBe(true);
    // Already an area drawn by hand: none.
    expect(roomChanges(before, after, [{ id: 'hand', shape: [{ outer: [[395, -5], [505, -5], [505, 105], [395, 105]], holes: [] }] }])).toEqual({ add: [], reshape: [] });
    // Nothing changed: nothing new.
    expect(roomChanges(before, before, [])).toEqual({ add: [], reshape: [] });
  });

  it('a wall across a room that is an area: the area becomes the larger piece, the other is added', () => {
    const box = wall('box', [[0, 0], [300, 0], [300, 100], [0, 100]], true);
    const before = rooms([box]);
    const halves = rooms([box, wall('x', [[100, -5], [100, 105]])]);
    const cut = roomChanges(before, halves, [{ id: 'room', shape: before }]);
    expect(cut.reshape).toHaveLength(1);
    expect(cut.reshape[0]!.id).toBe('room');
    expect(cut.add).toHaveLength(1);
    expect(size(cut.reshape[0]!.shape)).toBeGreaterThan(size(cut.add[0]!));
    // Without any area, both are new; an area drawn by hand over it all (not the room itself) stays as it is.
    expect(roomChanges(before, halves, []).add).toHaveLength(2);
    const hand = [{ id: 'hand', shape: [{ outer: [[-50, -50], [350, -50], [350, 150], [-50, 150]] as [number, number][], holes: [] }] }];
    expect(roomChanges(before, halves, hand)).toEqual({ add: [], reshape: [] });
  });
});
