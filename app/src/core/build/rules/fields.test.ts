import { describe, expect, it } from 'vitest';
import { emptyTerrain, setPoints, shownStack, type TerrainState } from '../terrain/state';
import { RELIEF_PER_FT } from '../terrain/heightTool';
import { UNKNOWN_STEP } from '../terrain/tvRaster';
import { blockFields, REACH } from './fields';

/** The environment fields (E-94, Teil B §13.2). */
const S = 'map';
const fieldsOf = (t: TerrainState) => blockFields(0, 0, shownStack(t, S, []), { stepFt: 10, feetPerCell: 5 });
const at = (f: Float32Array | Uint8Array, x: number, y: number) => f[y * 128 + x]!;
const points = (x0: number, x1: number, y0: number, y1: number, v: number | ((x: number, y: number) => number)) => {
  const out: [number, number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y, typeof v === 'number' ? v : v(x, y)]);
  return out;
};

describe('environment fields', () => {
  it('slope from the fine height, not from a cliff', () => {
    // A ramp rising 1 ft per cell to the right (points 0–63), then a plateau of step 1 (points 80+).
    let t = setPoints(emptyTerrain(['temperate']), S, 'relief', points(0, 63, 0, 127, (x) => Math.round((x / 4) * RELIEF_PER_FT)));
    t = setPoints(t, S, 'step', points(80, 127, 0, 127, 1));
    t = setPoints(t, S, 'relief', points(64, 127, 0, 127, 0));
    const f = fieldsOf(t);
    // 1 ft per 5 ft.
    expect(at(f.slope, 30, 60)).toBeCloseTo(0.2, 2);
    // At the cliff (between points 79 and 80): no slope.
    expect(at(f.slope, 80, 60)).toBeLessThan(0.01);
    expect(at(f.slope, 79, 60)).toBeLessThan(0.01);
  });

  it('distances to cliff top and foot, water and rock, in cells, capped', () => {
    let t = setPoints(emptyTerrain(['temperate']), S, 'step', points(80, 127, 0, 127, 1));
    t = setPoints(t, S, 'water', points(0, 3, 0, 127, 255));
    t = setPoints(t, S, 'solid', points(40, 43, 0, 127, 255));
    const f = fieldsOf(t);
    expect(at(f.distCliffTop, 80, 60)).toBe(0);
    expect(at(f.distCliffTop, 84, 60)).toBe(1);
    expect(at(f.distCliffFoot, 79, 60)).toBe(0);
    expect(at(f.distCliffFoot, 75, 60)).toBe(1);
    expect(at(f.distWater, 3, 60)).toBe(0);
    expect(at(f.distWater, 11, 60)).toBe(2);
    expect(at(f.distWater, 120, 60)).toBe(REACH);
    expect(at(f.distRock, 44, 60)).toBeCloseTo(0.25, 5);
  });

  it('moisture is higher near water and in hollows; sun higher on ground turned to the south', () => {
    let t = setPoints(emptyTerrain(['temperate']), S, 'water', points(0, 3, 0, 127, 255));
    // A slope falling towards the south (down the map) in rows 64–127.
    t = setPoints(t, S, 'relief', points(0, 127, 64, 127, (_, y) => Math.round((-(y - 64) / 4) * 2 * RELIEF_PER_FT)));
    const f = fieldsOf(t);
    expect(at(f.moisture, 6, 30)).toBeGreaterThan(at(f.moisture, 100, 30));
    expect(at(f.sun, 100, 100)).toBeGreaterThan(at(f.sun, 100, 30));
  });

  it('the TV\'s unknown ground is not known, nor the points next to it', () => {
    const t = setPoints(emptyTerrain(['temperate']), S, 'step', points(0, 63, 0, 127, UNKNOWN_STEP));
    const f = fieldsOf(t);
    expect(at(f.known, 30, 30)).toBe(0);
    expect(at(f.known, 64, 30)).toBe(0);
    expect(at(f.known, 66, 30)).toBe(1);
  });
});
