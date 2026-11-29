import { describe, expect, it } from 'vitest';
import type { Wall } from '../scene';
import { exportWalls, WALL_WARN_COUNT } from './walls';

/** The walls an export carries (E-98): what sight uses, mapped to what blocks movement, sight and light. */
const w = (id: string, kind: Wall['kind'], x1: number, y1: number, x2: number, y2: number, extra: Partial<Wall> = {}): Wall => ({ id, kind, x1, y1, x2, y2, ...extra });

describe('export walls', () => {
  it('maps each kind: walls block all, windows only movement, slits limit sight, doors keep their state, secret doors stay secret', () => {
    const out = exportWalls(
      [
        w('a', 'wall', 0, 0, 100, 0),
        w('b', 'window', 0, 100, 100, 100),
        w('c', 'slit', 0, 200, 25, 200, { reach: 70 }),
        w('d', 'door', 0, 300, 70, 300, { open: true }),
        w('e', 'secret-door', 0, 400, 70, 400, { open: false }),
      ],
      { tolerance: 1 },
    ).walls;
    expect(out).toEqual([
      { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, move: true, sight: 'block', light: 'block', oneWay: false, door: 'none', open: false },
      { a: { x: 0, y: 100 }, b: { x: 100, y: 100 }, move: true, sight: 'none', light: 'none', oneWay: false, door: 'none', open: false },
      { a: { x: 0, y: 200 }, b: { x: 25, y: 200 }, move: true, sight: 'limited', light: 'limited', oneWay: false, door: 'none', open: false },
      { a: { x: 0, y: 300 }, b: { x: 70, y: 300 }, move: true, sight: 'block', light: 'block', oneWay: false, door: 'door', open: true },
      { a: { x: 0, y: 400 }, b: { x: 70, y: 400 }, move: true, sight: 'block', light: 'block', oneWay: false, door: 'secret', open: false },
    ]);
  });

  it('a cliff blocks movement, and sight one way only (from below, as in the app); light passes', () => {
    const [c] = exportWalls([w('t', 'cliff', 0, 0, 100, 0)], { tolerance: 1 }).walls;
    expect(c).toMatchObject({ move: true, sight: 'block', light: 'none', oneWay: true });
    // Drawn left to right, the upper side lies left of it: above (y < 0) on the map whose y points down.
    expect(c!.a).toEqual({ x: 0, y: 0 });
    expect(c!.b).toEqual({ x: 100, y: 0 });
  });

  it('walls of sight only (trunks, boulders) block sight and light, not movement; portcullises only movement', () => {
    const out = exportWalls([w('tree~0', 'wall', 0, 0, 10, 0)], { tolerance: 1, sightOnly: new Set(['tree~0']), moveOnly: [{ x1: 0, y1: 50, x2: 140, y2: 50 }] }).walls;
    expect(out).toEqual([
      expect.objectContaining({ move: false, sight: 'block', light: 'block' }),
      expect.objectContaining({ a: { x: 0, y: 50 }, b: { x: 140, y: 50 }, move: true, sight: 'none', light: 'none' }),
    ]);
  });

  it('joins pieces of one kind that meet into chains and straightens them within the tolerance', () => {
    // A wall drawn in four pieces, the middle bent by half a pixel, and a cliff touching its end.
    const out = exportWalls(
      [w('a', 'wall', 0, 0, 50, 0), w('b', 'wall', 50, 0, 100, 0.5), w('c', 'wall', 150, 0, 100, 0.5), w('d', 'wall', 150, 0, 150, 100), w('e', 'cliff', 150, 100, 200, 100)],
      { tolerance: 1 },
    ).walls;
    const plain = out.filter((x) => !x.oneWay);
    expect(plain.map((x) => [x.a, x.b])).toEqual([
      [{ x: 0, y: 0 }, { x: 150, y: 0 }],
      [{ x: 150, y: 0 }, { x: 150, y: 100 }],
    ]);
    expect(out.filter((x) => x.oneWay)).toHaveLength(1);
  });

  it('keeps a one-way chain in its drawing direction: a piece drawn the other way is not joined', () => {
    const out = exportWalls([w('a', 'cliff', 0, 0, 50, 0), w('b', 'cliff', 50, 0, 100, 0), w('c', 'cliff', 150, 0, 100, 0)], { tolerance: 1 }).walls;
    expect(out.map((x) => [x.a.x, x.b.x])).toEqual([
      [0, 100],
      [150, 100],
    ]);
  });

  it('leaves out what is not on the storey exported, and walls of no length; counts and warns', () => {
    const many = Array.from({ length: WALL_WARN_COUNT + 1 }, (_, i) => w(`m${i}`, 'wall', i * 10, 0, i * 10, 5));
    const r = exportWalls([...many, w('up', 'wall', 0, 0, 9, 9, { storey: 'up' }), w('dot', 'wall', 3, 3, 3, 3)], { tolerance: 1 });
    expect(r.walls).toHaveLength(WALL_WARN_COUNT + 1);
    expect(r.tooMany).toBe(true);
    expect(exportWalls([w('up', 'wall', 0, 0, 9, 9, { storey: 'up' })], { tolerance: 1, storey: 'up' }).walls).toHaveLength(1);
  });
});
