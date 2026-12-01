import { describe, expect, it } from 'vitest';
import { areaSpots, inCircle, rollScatter, SCATTER_DEFAULTS } from './scatter';

/** A random source that walks a fixed list (each test sees the same rolls). */
const seq = (xs: readonly number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length]!;
};

/** A plain deterministic random source for the area tests. */
const lcg = (seed = 1) => {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
};

describe('one scattered object (DC-151)', () => {
  it('one of the chosen assets, turned, sized and mirrored within the ranges', () => {
    const o = { ...SCATTER_DEFAULTS, rotation: [-90, 90] as [number, number], scale: [0.5, 1.5] as [number, number], randomFlip: true };
    expect(rollScatter(['a', 'b', 'c'], o, seq([0.5, 0, 1, 0.2]))).toEqual({ path: 'b', rotation: -90, scale: 1.5, flip: true });
    expect(rollScatter(['a'], { ...o, randomFlip: false }, seq([0.99, 0.5, 0.5, 0.1]))!.flip).toBe(false);
    // Nothing chosen: nothing to place.
    expect(rollScatter([], o, Math.random)).toBeNull();
  });
});

describe('filling the brush (area mode)', () => {
  const cell = 70;
  it('fills the circle to its density, every spot inside and apart from the others', () => {
    const spots = areaSpots({ x: 500, y: 500 }, 140, 1, cell, [], lcg());
    // About π·2² ≈ 12.6 cells at one per cell.
    expect(spots.length).toBeGreaterThanOrEqual(9);
    expect(spots.length).toBeLessThanOrEqual(13);
    for (const p of spots) expect(Math.hypot(p.x - 500, p.y - 500)).toBeLessThanOrEqual(140);
    for (const p of spots) for (const q of spots) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(cell * 0.5);
  });

  it('counts what is already there: painting over a full place adds nothing', () => {
    const first = areaSpots({ x: 500, y: 500 }, 140, 1, cell, [], lcg(3));
    expect(areaSpots({ x: 500, y: 500 }, 140, 1, cell, first, lcg(7))).toEqual([]);
    // Half the density there, more density asked: some more.
    expect(areaSpots({ x: 500, y: 500 }, 140, 2, cell, first, lcg(7)).length).toBeGreaterThan(0);
  });

  it('keeps big objects apart by their size, whatever the density (DC-151)', () => {
    const spots = areaSpots({ x: 500, y: 500 }, 280, 3, cell, [], lcg(5), 2 * cell);
    for (const a of spots) for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * cell);
    expect(spots.length).toBeLessThan(Math.round((3 * Math.PI * 280 * 280) / (cell * cell)));
  });

  it('what lies in a circle (the eraser)', () => {
    const pts = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 50, y: 0 }, { id: 'c', x: 200, y: 0 }];
    expect(inCircle(pts, { x: 10, y: 0 }, 60).map((p) => p.id)).toEqual(['a', 'b']);
  });
});
