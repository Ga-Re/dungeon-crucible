import { describe, expect, it } from 'vitest';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import { isInside } from './poly/fog';
import { enclosedAreas, insidePoint, newRooms, roomShapes } from './rooms';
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

  it('tells new rooms from those there before, those that hold a room\'s anchor and those drawn by hand', () => {
    const box = wall('box', [[0, 0], [300, 0], [300, 100], [0, 100]], true);
    const before = rooms([box]);
    const other = wall('o', [[400, 0], [500, 0], [500, 100], [400, 100]], true);
    const after = rooms([box, other]);
    const fresh = newRooms(before, after, []);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]!.outer.every(([x]: [number, number]) => x > 350)).toBe(true);
    // Already an area drawn by hand: none. A room's anchor in it (even switched off): none.
    expect(newRooms(before, after, [{ id: 'hand', shape: [{ outer: [[395, -5], [505, -5], [505, 105], [395, 105]], holes: [] }] }])).toEqual([]);
    expect(newRooms(before, after, [{ id: 'room', shape: [], room: { x: 450, y: 50, off: true } }])).toEqual([]);
    expect(newRooms(before, before, [])).toEqual([]);
  });

  it('anchors a room well inside it, also one bent round a corner', () => {
    const l: Polygon = { outer: [[0, 0], [300, 0], [300, 40], [40, 40], [40, 300], [0, 300]], holes: [] };
    const p = insidePoint(l);
    expect(isInside([l], [p.x, p.y])).toBe(true);
    const plain = insidePoint({ outer: [[0, 0], [200, 0], [200, 100], [0, 100]], holes: [] });
    expect(plain).toEqual({ x: 100, y: 50 });
  });

  it('rooms follow their walls: moved, cut in two, opened, closed again, switched off', () => {
    const box = (w: number) => wall('box', [[0, 0], [w, 0], [w, 100], [0, 100]], true);
    const area = { id: 'r1', shape: [] as Polygon[], room: { x: 50, y: 50 } };
    // The wall moved out: the room is larger.
    const small = roomShapes(rooms([box(200)]), [area]).get('r1')!;
    const large = roomShapes(rooms([box(400)]), [area]).get('r1')!;
    expect(size(large[0]!)).toBeGreaterThan(size(small[0]!) * 1.8);
    // A wall across: the piece round the anchor is the room; the other is new.
    const cut = rooms([box(400), wall('x', [[150, -5], [150, 105]])]);
    const piece = roomShapes(cut, [area]).get('r1')!;
    expect(piece[0]!.outer.every(([x]: [number, number]) => x < 160)).toBe(true);
    expect(newRooms(rooms([box(400)]), cut, [{ ...area, shape: piece }])).toHaveLength(1);
    // Opened (a side gone): no shape; closed again: back. Switched off: none, whatever the walls do.
    const open = rooms([wall('u', [[0, 0], [0, 100], [200, 100], [200, 0]])]);
    expect(roomShapes(open, [area]).get('r1')).toEqual([]);
    expect(roomShapes(rooms([box(200)]), [{ ...area, room: { ...area.room, off: true } }]).get('r1')).toEqual([]);
    // Two anchors in one place (the wall between gone): the first has it.
    const both = roomShapes(rooms([box(400)]), [area, { id: 'r2', shape: [], room: { x: 300, y: 50 } }]);
    expect(both.get('r1')).toHaveLength(1);
    expect(both.get('r2')).toEqual([]);
    // Areas drawn by hand are left alone.
    expect(roomShapes(rooms([box(200)]), [{ id: 'hand', shape: small }]).size).toBe(0);
  });
});
