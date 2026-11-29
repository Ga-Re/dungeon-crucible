import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from '../grid';
import { blockWaterRegions, waterRegions, type WaterPoint } from './waterRegions';
import { emptyTerrain, setPoints, shownStack } from '../build/terrain/state';
import { findWater } from '../build/terrain/water';

/** Regions of water for an export (E-98): deep (standing, 5 ft or more) and rushing (flowing fast). */
const grid = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0 };

describe('water regions', () => {
  it('finds deep and rushing water as outlines in map px; shallow and calm water is neither', () => {
    // 4 points a cell: a lake 8 × 8 points (2 × 2 cells), deep in its middle 4 × 4; a fast brook 2 points wide.
    const at = (x: number, y: number): WaterPoint | null => {
      if (x >= 0 && x < 8 && y >= 0 && y < 8) return { depthFt: x >= 2 && x < 6 && y >= 2 && y < 6 ? 6 : 2, flowing: false, speed: 0 };
      if (x >= 10 && x < 12 && y >= 0 && y < 16) return { depthFt: 1.5, flowing: true, speed: y < 8 ? 0.9 : 0.3 };
      return null;
    };
    const r = waterRegions({ x0: 0, y0: 0, width: 16, height: 16, at }, 4, grid);
    expect(r.map((x) => x.kind)).toEqual(['deep', 'rushing']);
    const [deep, rushing] = r;
    expect(deep!.outlines).toHaveLength(1);
    const xs = deep!.outlines[0]!.points.map((p) => p.x);
    // Points 2…6 of a cell of 4: 50 … 150 px.
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([50, 150]);
    const ys = rushing!.outlines[0]!.points.map((p) => p.y);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, 200]);
  });

  it('none without such water', () => {
    expect(waterRegions({ x0: 0, y0: 0, width: 4, height: 4, at: () => ({ depthFt: 1, flowing: false, speed: 0 }) }, 4, grid)).toEqual([]);
  });
});

describe('water regions of a terrain', () => {
  it('a pit full of water 10 ft deep is deep; a brook down a slope rushes', () => {
    const pit: [number, number, number][] = [];
    const water: [number, number, number][] = [];
    for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) {
      pit.push([x, y, -1]);
      water.push([x, y, 255]);
    }
    // A brook 3 points wide down a slope of half a foot a point (fine height, 16 a foot).
    const slope: [number, number, number][] = [];
    for (let x = 40; x < 60; x++) for (let y = 30; y < 33; y++) {
      slope.push([x, y, (60 - x) * 8]);
      water.push([x, y, 255]);
    }
    let t = setPoints(emptyTerrain(['temperate']), 'map', 'step', pit);
    t = setPoints(t, 'map', 'relief', slope);
    t = setPoints(t, 'map', 'water', water);
    const blocks = shownStack(t, 'map', []);
    const regions = blockWaterRegions(blocks, t.stepFt, findWater({ blocks, missingIsUnknown: false }, t.stepFt), grid);
    expect(regions.map((r) => r.kind).sort()).toEqual(['deep', 'rushing']);
    const deep = regions.find((r) => r.kind === 'deep')!.outlines[0]!.points;
    // Round the pit's points 8…24: 2 … 6 cells of 100 px.
    expect(Math.min(...deep.map((p) => p.x))).toBeCloseTo(200, -1);
    expect(Math.max(...deep.map((p) => p.x))).toBeCloseTo(600, -1);
  });
});
