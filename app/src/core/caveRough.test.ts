import { describe, expect, it } from 'vitest';
import { emptyCave, paintCave } from './cave';
import { caveEdges, ringArea, roughCaveEdges } from './caveEdge';
import { caveNoiseTable, caveRoughReach, caveRoughSpot } from './caveNoise';

/** A cave of two round chambers and a passage. */
function cave() {
  const m = emptyCave(160, 120);
  paintCave(m, { x: 45, y: 60, radius: 26 }, true);
  paintCave(m, { x: 115, y: 55, radius: 22 }, true);
  for (let x = 45; x <= 115; x += 3) paintCave(m, { x, y: 58, radius: 6 }, true);
  return m;
}

describe("a cave's rough edge (DC-188)", () => {
  it('has a noise table that is the same every time, and spots never look further than the reach', () => {
    const t = caveNoiseTable();
    expect(t).toBe(caveNoiseTable());
    expect(t.length).toBe(64 * 64);
    // Fixed numbers: the shader reads the same table.
    expect([t[0], t[1], t[2], t[4095]]).toEqual([...caveNoiseTable().slice(0, 3), caveNoiseTable()[4095]]);
    expect(new Set(t).size).toBeGreaterThan(200);
    const spot = new Float64Array(2);
    for (const rough of [0.2, 1]) {
      for (let i = 0; i < 2000; i++) {
        const x = (i * 7.31) % 500;
        const y = (i * 3.77) % 400;
        caveRoughSpot(x, y, rough, spot);
        expect(Math.abs(spot[0]! - x)).toBeLessThanOrEqual(caveRoughReach(rough) + 1e-9);
        expect(Math.abs(spot[1]! - y)).toBeLessThanOrEqual(caveRoughReach(rough) + 1e-9);
      }
    }
    caveRoughSpot(12.5, 40.25, 0, spot);
    expect([...spot]).toEqual([12.5, 40.25]);
  });

  it('without roughness is the plain edge', () => {
    const m = cave();
    expect(roughCaveEdges(m, 0)).toEqual(caveEdges(m));
  });

  it('follows the edge as it is drawn: every point lies where the mask, looked up as the shader does, is half dug', () => {
    const m = cave();
    const spot = new Float64Array(2);
    const dug = (x: number, y: number) => m.data[(Math.min(119, Math.max(0, y)) * 160 + Math.min(159, Math.max(0, x))) * 4]!;
    const drawn = (x: number, y: number) => {
      caveRoughSpot(x, y, 1, spot);
      const u = spot[0]! - 0.5;
      const v = spot[1]! - 0.5;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const top = dug(x0, y0) + (dug(x0 + 1, y0) - dug(x0, y0)) * (u - x0);
      const bottom = dug(x0, y0 + 1) + (dug(x0 + 1, y0 + 1) - dug(x0, y0 + 1)) * (u - x0);
      return top + (bottom - top) * (v - y0);
    };
    const edges = roughCaveEdges(m, 1, 2, 0);
    expect(edges.length).toBeGreaterThan(0);
    let off = 0;
    let points = 0;
    for (const e of edges) {
      for (const p of e.points) {
        points++;
        // On the edge: within a fine cell of it, the drawn value is on both sides of half.
        const around = [drawn(p.x - 0.5, p.y), drawn(p.x + 0.5, p.y), drawn(p.x, p.y - 0.5), drawn(p.x, p.y + 0.5), drawn(p.x - 0.5, p.y - 0.5), drawn(p.x + 0.5, p.y + 0.5)];
        if (!(Math.min(...around) < 127.5 && Math.max(...around) > 127.5)) off++;
      }
    }
    expect(off / points).toBeLessThan(0.02);
  });

  it('differs from the plain edge when rough: it bends, and may leave islands or pockets', () => {
    const m = cave();
    const plain = caveEdges(m);
    const rough = roughCaveEdges(m, 1);
    const length = (es: typeof plain) => es.reduce((n, e) => n + e.points.reduce((d, p, i) => d + (i ? Math.hypot(p.x - e.points[i - 1]!.x, p.y - e.points[i - 1]!.y) : 0), 0), 0);
    expect(length(rough)).toBeGreaterThan(length(plain) * 1.15);
    // About the same cave all the same: the largest ring holds a similar area.
    const largest = (es: typeof plain) => Math.max(...es.filter((e) => e.closed).map((e) => Math.abs(ringArea(e.points))));
    expect(largest(rough) / largest(plain)).toBeGreaterThan(0.6);
    expect(largest(rough) / largest(plain)).toBeLessThan(1.5);
  });
});

describe("a cave's edge at the map's border and at buildings (DC-195)", () => {
  it('is calm at the border: a cave dug across it ends there as it was dug', async () => {
    const { paintCaveShape } = await import('./cave');
    const m = emptyCave(160, 120);
    // Across the left border, straight edges.
    paintCaveShape(m, [[{ x: -10, y: 40 }, { x: 60, y: 40 }, { x: 60, y: 80 }, { x: -10, y: 80 }]], true);
    const rough = roughCaveEdges(m, 1, 2, 0);
    // Where the edge meets the border it lies where the mask has it (rows 40 and 80), not bent by the noise.
    const atBorder = rough.flatMap((e) => e.points).filter((p) => p.x < 1.5);
    expect(atBorder.length).toBeGreaterThan(0);
    for (const p of atBorder) expect(Math.min(Math.abs(p.y - 40), Math.abs(p.y - 80))).toBeLessThan(1.5);
    // Further in it is rough.
    const inside = rough.flatMap((e) => e.points).filter((p) => p.x > 20 && p.x < 50);
    expect(inside.some((p) => Math.min(Math.abs(p.y - 40), Math.abs(p.y - 80)) > 1.5)).toBe(true);
  });

  it('is calm where the mask marks it (round what is built): the edge is the plain one there', async () => {
    const { markCalm, paintCaveShape } = await import('./cave');
    const m = emptyCave(160, 120);
    paintCaveShape(m, [[{ x: 40, y: 40 }, { x: 120, y: 40 }, { x: 120, y: 80 }, { x: 40, y: 80 }]], true);
    markCalm(m, [[{ x: 20, y: 20 }, { x: 140, y: 20 }, { x: 140, y: 100 }, { x: 20, y: 100 }]]);
    expect(m.data[(60 * 160 + 80) * 4 + 2]).toBe(255);
    expect(m.data[(10 * 160 + 10) * 4 + 2]).toBe(0);
    const rough = roughCaveEdges(m, 1, 2, 0).flatMap((e) => e.points);
    for (const p of rough) expect(Math.min(Math.abs(p.x - 40), Math.abs(p.x - 120), Math.abs(p.y - 40), Math.abs(p.y - 80))).toBeLessThan(1.5);
  });
});

describe('the edge at something built, and where no rock is (DC-197)', () => {
  it('cuts the edge where it is calm; the runs left fade out at the cuts, a ring cut once is one run', async () => {
    const { withoutCalm } = await import('./caveEdge');
    const ring = { closed: true, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }] };
    // Nothing calm: as it is.
    expect(withoutCalm(ring, () => false)).toEqual([ring]);
    // Calm on the right side (x > 90): one run from the top right round the left to the bottom right, fading at both ends.
    const cut = withoutCalm(ring, (p) => p.x > 90);
    expect(cut).toHaveLength(1);
    expect(cut[0]!.closed).toBe(false);
    expect(cut[0]!.fade).toEqual([true, true]);
    expect(cut[0]!.points.every((p) => p.x <= 90)).toBe(true);
    expect(cut[0]!.points.some((p) => p.x === 0 && p.y === 0)).toBe(true);
    // Calm in two places: two runs.
    expect(withoutCalm(ring, (p) => p.x > 90 || p.x < 10)).toHaveLength(2);
    // An open run cut in the middle: the outer ends stay hard.
    const run = { closed: false, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] };
    expect(withoutCalm(run, (p) => p.x > 40 && p.x < 60).map((e) => e.fade)).toEqual([[false, true], [true, false]]);
    // With a reach (a wall built at the rock, DM 2026-12-05): each run goes on that far into the calm part and ends hard.
    const butted = withoutCalm(run, (p) => p.x > 40 && p.x < 60, 1, 5);
    expect(butted.map((e) => e.fade)).toEqual([undefined, undefined]);
    expect(Math.max(...butted[0]!.points.map((p) => p.x))).toBe(45);
    expect(Math.min(...butted[1]!.points.map((p) => p.x))).toBe(55);
  });

  it('marks where no rock is: dug, or beyond the band', async () => {
    const { markOpen, paintCaveShape, computeBand } = await import('./cave');
    const m = emptyCave(40, 40);
    paintCaveShape(m, [[{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 20, y: 20 }, { x: 10, y: 20 }]], true);
    const a = (x: number, y: number) => m.data[(y * 40 + x) * 4 + 3];
    markOpen(m, true);
    expect(a(15, 15)).toBe(255);
    expect(a(30, 30)).toBe(0);
    computeBand(m, 3);
    markOpen(m, false);
    expect(a(15, 15)).toBe(255);
    expect(a(22, 15)).toBe(0);
    expect(a(35, 35)).toBe(255);
  });
});
