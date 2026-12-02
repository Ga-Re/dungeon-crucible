import { describe, expect, it } from 'vitest';
import { clampToMap, onFrameBorder, tvViewCorners } from './tvView';

const display = { diagonalInches: 55, widthPx: 3840, heightPx: 2160 };
const table = { centerX: 1000, centerY: 800, rotation: 0 as const, display };

describe("the TV's view on the map (DC-055)", () => {
  it('is the display at the calibrated zoom round the centre', () => {
    // 2 display pixels per map pixel: 1920 × 1080 map pixels.
    const c = tvViewCorners(table, 2);
    expect(c[0]).toEqual({ x: 1000 - 960, y: 800 - 540 });
    expect(c[2]).toEqual({ x: 1000 + 960, y: 800 + 540 });
  });

  it('stands upright on the map when the TV is turned a quarter', () => {
    const c = tvViewCorners({ ...table, rotation: 90 }, 2);
    // The TV's top left is the view's lower left on the map: the map is turned clockwise on the TV.
    expect(c[0]!.x).toBeCloseTo(1000 - 540);
    expect(c[0]!.y).toBeCloseTo(800 + 960);
    const xs = c.map((p) => Math.round(p.x));
    const ys = c.map((p) => Math.round(p.y));
    expect(Math.max(...xs) - Math.min(...xs)).toBe(1080);
    expect(Math.max(...ys) - Math.min(...ys)).toBe(1920);
  });

  it('is what the screen of the table window really shows: more along the longer side of a wider screen', () => {
    // The display fitted into 3440 × 1440: by height (two thirds), so 5160 display pixels show across.
    const wide = tvViewCorners(table, 2, { width: 3440, height: 1440 });
    expect(wide[2]!.x - wide[0]!.x).toBeCloseTo(5160 / 2);
    expect(wide[2]!.y - wide[0]!.y).toBeCloseTo(2160 / 2);
    // A smaller screen of the same shape (or the TV itself at a scale factor) shows the same.
    const same = tvViewCorners(table, 2, { width: 1920, height: 1080 });
    expect(same[0]!.x).toBeCloseTo(1000 - 960);
    expect(same[2]!.y).toBeCloseTo(800 + 540);
    // No screen known: the display.
    expect(tvViewCorners(table, 2, null)).toEqual(tvViewCorners(table, 2));
  });

  it('keeps its centre on the map', () => {
    const map = { widthPx: 2000, heightPx: 1000 };
    expect(clampToMap(map, { x: -50, y: 400 })).toEqual({ x: 0, y: 400 });
    expect(clampToMap(map, { x: 2500, y: 1200 })).toEqual({ x: 2000, y: 1000 });
    expect(clampToMap(map, { x: 700, y: 300 })).toEqual({ x: 700, y: 300 });
  });

  it('is taken by its border only', () => {
    const c = tvViewCorners(table, 2);
    expect(onFrameBorder(c, { x: 40, y: 500 }, 6)).toBe(true);
    expect(onFrameBorder(c, { x: 44, y: 500 }, 6)).toBe(true);
    expect(onFrameBorder(c, { x: 1000, y: 800 }, 6)).toBe(false);
    expect(onFrameBorder(c, { x: 10, y: 500 }, 6)).toBe(false);
  });
});
