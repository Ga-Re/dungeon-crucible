import { describe, expect, it } from 'vitest';
import type { Wall } from '../scene';
import { crossingQuad, fitCrossing, onCrossing, openCliffs, proposeCrossings, type CrossingProbe } from './crossings';

/** Crossings (E-63, E-95, Teil B §14.4, §15). Cells of 100 px. */
const o = { cell: 100, bandCells: (steps: number) => 0.5 * steps };
const line = (kind: 'trail' | 'track' | 'cobblestone' | 'flagstone' | 'boardwalk', width: number, from: number, to: number, y = 500) => ({ kind, width, points: [{ x: from, y }, { x: to, y }] });

/** Ground rising a step at x = 1000 (a cliff), two at x = 2000; water from x = 3000 to 3300, `depth` ft deep. */
const probe = (depth = 1, speed = 0): CrossingProbe => (p) => {
  if (p.x >= 3000 && p.x < 3300) return { step: 2, water: { depthFt: depth, speed } };
  return { step: p.x < 1000 ? 0 : p.x < 2000 ? 1 : 2, water: null };
};

describe('crossings', () => {
  it('a path up a cliff: stairs from below its face to just over its edge; a ramp on a track; a ladder on a narrow path', () => {
    const [stairs] = proposeCrossings(line('cobblestone', 120, 500, 1500), probe(), o);
    expect(stairs).toMatchObject({ kind: 'stairs', width: 120, style: 'stone' });
    // The face is half a cell below the edge (x = 1000, found within a tenth of a cell), the stairs a quarter cell
    // beyond it; over the edge by a third of a cell.
    expect(Math.abs(stairs!.a.x - (1000 - 75))).toBeLessThanOrEqual(10);
    expect(Math.abs(stairs!.b.x - (1000 + 35))).toBeLessThanOrEqual(10);
    expect(proposeCrossings(line('trail', 80, 500, 1500), probe(), o)[0]).toMatchObject({ kind: 'stairs', style: 'earth' });
    expect(proposeCrossings(line('track', 150, 500, 1500), probe(), o)[0]).toMatchObject({ kind: 'ramp', style: 'track' });
    expect(proposeCrossings(line('trail', 40, 500, 1500), probe(), o)[0]?.kind).toBe('ladder');
  });

  it('down a cliff the lower end is still `a`', () => {
    const [stairs] = proposeCrossings(line('cobblestone', 120, 1500, 500), probe(), o);
    expect(Math.abs(stairs!.a.x - 925)).toBeLessThanOrEqual(10);
    expect(Math.abs(stairs!.b.x - 1035)).toBeLessThanOrEqual(10);
  });

  it('water: a ford where it is shallow and calm, a bridge where it is deep or fast, from bank to bank; a jetty where the path ends in it', () => {
    const ford = proposeCrossings(line('trail', 80, 2500, 3600), probe(1), o);
    expect(ford).toHaveLength(1);
    expect(ford[0]).toMatchObject({ kind: 'ford' });
    expect(ford[0]!.a.x).toBeLessThan(3000);
    expect(ford[0]!.b.x).toBeGreaterThan(3300);
    expect(proposeCrossings(line('trail', 80, 2500, 3600), probe(4), o)[0]).toMatchObject({ kind: 'bridge', style: 'wood' });
    expect(proposeCrossings(line('cobblestone', 120, 2500, 3600), probe(1, 0.9), o)[0]).toMatchObject({ kind: 'bridge', style: 'stone' });
    const jetty = proposeCrossings(line('boardwalk', 100, 2500, 3200), probe(4), o)[0]!;
    expect(jetty.kind).toBe('jetty');
    expect(jetty.b.x).toBeCloseTo(3200, 0);
    // Starting well out in the water: a jetty from the bank out to its start.
    const out = proposeCrossings(line('boardwalk', 100, 3100, 3600), probe(4), o);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'jetty', b: { x: 3100 } });
    expect(out[0]!.a.x).toBeGreaterThan(3300);
    // Water wider than four cells is bridged, however shallow and calm.
    const wide: CrossingProbe = (p) => (p.x >= 3000 && p.x < 3600 ? { step: 2, water: { depthFt: 1.5, speed: 0.2 } } : { step: 2, water: null });
    expect(proposeCrossings(line('trail', 80, 2500, 3800), wide, o)[0]?.kind).toBe('bridge');
    expect(proposeCrossings(line('trail', 80, 2900, 3300), (p) => (p.x >= 3000 && p.x < 3200 ? { step: 2, water: { depthFt: 1.5, speed: 0.2 } } : { step: 2, water: null }), o)[0]?.kind).toBe('ford');
  });

  it('a long path gets each crossing on its way; a flight of two edges near each other is one', () => {
    const near: CrossingProbe = (p) => ({ step: p.x < 1000 ? 0 : p.x < 1040 ? 1 : 2, water: null });
    expect(proposeCrossings(line('cobblestone', 120, 500, 1500), near, o)).toHaveLength(1);
    expect(proposeCrossings(line('cobblestone', 120, 500, 3600), probe(4), o).map((c) => c.kind)).toEqual(['stairs', 'stairs', 'bridge']);
  });

  it('fitted anew: one made from a path follows it (its fixed kind kept); one by hand stays, its kind from what it spans', () => {
    const path = line('cobblestone', 120, 500, 1500, 520);
    const c = { kind: 'auto' as const, a: { x: 900, y: 500 }, b: { x: 1050, y: 500 }, width: 100 };
    expect(fitCrossing(c, path, probe(), o)).toMatchObject({ kind: 'stairs', a: { y: 520 }, width: 100, style: 'stone' });
    expect(fitCrossing({ ...c, kind: 'ladder' }, path, probe(), o).kind).toBe('ladder');
    // The path moved away: the crossing stays where it was.
    expect(fitCrossing(c, line('cobblestone', 120, 500, 1500, 900), probe(), o)).toMatchObject({ a: { x: 900, y: 500 } });
    expect(fitCrossing({ kind: 'auto', a: { x: 2900, y: 500 }, b: { x: 3400, y: 500 }, width: 100 }, null, probe(4), o).kind).toBe('bridge');
    expect(fitCrossing({ kind: 'auto', a: { x: 900, y: 500 }, b: { x: 1100, y: 500 }, width: 100 }, null, probe(), o).kind).toBe('stairs');
    // By hand from the water onto land: a jetty.
    expect(fitCrossing({ kind: 'auto', a: { x: 3100, y: 500 }, b: { x: 3600, y: 500 }, width: 100 }, null, probe(4), o).kind).toBe('jetty');
  });

  it('stairs and ramps open a cliff\'s sight on their width; a ladder does not; other walls stay', () => {
    const cliff: Wall = { id: 'terrain:0:0', kind: 'cliff', x1: 1000, y1: 0, x2: 1000, y2: 1000 };
    const stone: Wall = { id: 'w', kind: 'wall', x1: 950, y1: 0, x2: 950, y2: 1000 };
    const stairs = { kind: 'stairs' as const, a: { x: 900, y: 500 }, b: { x: 1100, y: 500 }, width: 100 };
    const out = openCliffs([cliff, stone], [stairs]);
    expect(out.filter((w) => w.kind === 'cliff').map((w) => [w.y1, w.y2])).toEqual([[0, 450], [550, 1000]]);
    expect(out).toContain(stone);
    const walls = [cliff];
    expect(openCliffs(walls, [{ ...stairs, kind: 'ladder' }])).toBe(walls);
    expect(crossingQuad(stairs)).toHaveLength(4);
    // One of no length (a file could hold it) opens nothing and is hit by no click.
    const none = { ...stairs, b: stairs.a };
    expect(openCliffs(walls, [none])).toBe(walls);
    expect(onCrossing(none, { x: 5000, y: 5000 })).toBe(false);
    expect(onCrossing(stairs, { x: 1000, y: 520 })).toBe(true);
    expect(onCrossing(stairs, { x: 1000, y: 600 })).toBe(false);
  });
});
