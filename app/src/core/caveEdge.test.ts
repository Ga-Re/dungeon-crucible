import { describe, expect, it } from 'vitest';
import { emptyCave, paintCave, paintCaveShape } from './cave';
import { caveEdges, ringArea } from './caveEdge';

const caveRings = (m: Parameters<typeof caveEdges>[0]) => caveEdges(m).map((e) => e.points);

/** The cave's edge (DC-155). */
describe('the edge of a cave', () => {
  it('a dug square has one ring round it, simplified to its corners; nothing dug, none', () => {
    const m = emptyCave(40, 40);
    expect(caveRings(m)).toEqual([]);
    paintCaveShape(m, [[{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }, { x: 10, y: 30 }]], true);
    const rings = caveRings(m);
    expect(caveEdges(m).every((e) => e.closed)).toBe(true);
    expect(rings).toHaveLength(1);
    expect(rings[0]!.length).toBeLessThanOrEqual(8);
    expect(Math.abs(ringArea(rings[0]!))).toBeGreaterThan(380);
    expect(Math.abs(ringArea(rings[0]!))).toBeLessThan(420);
    for (const p of rings[0]!) expect(p.x >= 9 && p.x <= 31 && p.y >= 9 && p.y <= 31).toBe(true);
  });

  it('a pillar left inside is a ring of its own; specks are left out', () => {
    const m = emptyCave(40, 40);
    paintCaveShape(m, [[{ x: 5, y: 5 }, { x: 35, y: 5 }, { x: 35, y: 35 }, { x: 5, y: 35 }]], true);
    paintCave(m, { x: 20, y: 20, radius: 3 }, false);
    paintCave(m, { x: 10, y: 10, radius: 0.5 }, false);
    const rings = caveRings(m);
    expect(rings).toHaveLength(2);
    // The outer edge and the pillar turn the other way round.
    expect(Math.sign(ringArea(rings[0]!))).not.toBe(Math.sign(ringArea(rings[1]!)));
  });

  it('dug up to the border: a run across, ending at the border – the border itself is no edge', () => {
    const m = emptyCave(20, 20);
    paintCaveShape(m, [[{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }, { x: 0, y: 10 }]], true);
    const edges = caveEdges(m);
    expect(edges).toHaveLength(1);
    expect(edges[0]!.closed).toBe(false);
    for (const p of edges[0]!.points) expect(p.y).toBeCloseTo(10, 0);
  });
});
