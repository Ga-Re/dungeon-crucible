import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { FIELD_BORDER, FIELD_SIDE } from './rock';
import { emptyTerrain, pointOf, setPoints, shownStack, type TerrainState } from './state';
import { brushWeights } from './groundTool';
import { lassoPoints } from './stepTool';
import { findWater, paintWater, waterField, WATER_ON, FLOW_DEPTH_FT, SHORE_REACH } from './water';

/**
 * Water (E-47, E-93, Teil B §12.1): painted into the water plane; bodies per step – a lake fills to
 * its lowest rim (the spill point), water on a slope flows; a field per block for the shader.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const c = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
const S = 'map';
const source = (t: TerrainState) => ({ blocks: shownStack(t, S, []), missingIsUnknown: false });

/** A basin: ground 10 ft (step 1) with a hollow of step 0, cells (4, 4)–(12, 10), its rim lower on the right (fine height). */
function basin(): TerrainState {
  let t = emptyTerrain(['temperate']);
  const pts: [number, number, number][] = [];
  for (let y = 0; y <= 80; y++) for (let x = 0; x <= 80; x++) pts.push([x, y, 1]);
  t = setPoints(t, S, 'step', pts);
  t = setPoints(t, S, 'step', lassoPoints([c(4, 4), c(12, 4), c(12, 10), c(4, 10)], grid).map(([x, y]) => [x, y, 0] as [number, number, number]));
  return t;
}
const fill = (t: TerrainState, a: [number, number], b: [number, number]) => {
  const pts: [number, number, number][] = [];
  for (let y = a[1] * 4; y <= b[1] * 4; y++) for (let x = a[0] * 4; x <= b[0] * 4; x++) pts.push([x, y, 255]);
  return setPoints(t, S, 'water', pts);
};

describe('painting water', () => {
  it('a soft brush paints water up to full and never less than there was; Alt takes it away', () => {
    let t = emptyTerrain(['temperate']);
    t = paintWater(t, S, brushWeights([c(5, 5)], 2, 0.5, grid), false);
    expect(pointOf(t, S, 'water', 20, 20)).toBe(255);
    const edge = pointOf(t, S, 'water', 23, 20);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(255);
    t = paintWater(t, S, brushWeights([c(5, 5)], 1, 0, grid).map(([x, y]) => [x, y, 0.1] as [number, number, number]), false);
    expect(pointOf(t, S, 'water', 20, 20)).toBe(255);
    t = paintWater(t, S, brushWeights([c(5, 5)], 1, 0, grid), true);
    expect(pointOf(t, S, 'water', 20, 20)).toBe(0);
  });
});

describe('water bodies', () => {
  it('water in a hollow stands: one body, level at its lowest rim, as deep as the hollow', () => {
    const t = fill(basin(), [5, 5], [11, 9]);
    const w = findWater(source(t), 10);
    expect(w.bodies).toHaveLength(1);
    const lake = w.bodies[0]!;
    expect(lake.flowing).toBe(false);
    // The rim is the ground around at step 1 – 10 ft – but the hollow's own dry edge (step 0) is lower: 0 ft.
    expect(lake.levelFt).toBe(0);
    expect(w.at(28, 28)).toBe(lake);
    expect(w.at(2, 2)).toBeNull();
  });

  it('water filling the hollow to its edge stands at the height of the ground around', () => {
    const t = fill(basin(), [4, 4], [12, 10]);
    const lake = findWater(source(t), 10).bodies[0]!;
    expect(lake.flowing).toBe(false);
    expect(lake.levelFt).toBe(10);
  });

  it('water on a slope flows; on two steps it is two bodies', () => {
    let t = emptyTerrain(['temperate']);
    // A ramp of fine height falling 1 ft per cell to the right, cells 0–20.
    const ramp: [number, number, number][] = [];
    for (let y = 0; y <= 20; y++) for (let x = 0; x <= 80; x++) ramp.push([x, y, Math.round((20 - x / 4) * 16)]);
    t = setPoints(t, S, 'relief', ramp);
    t = fill(t, [1, 2], [18, 3]);
    const w = findWater(source(t), 10);
    expect(w.bodies).toHaveLength(1);
    expect(w.bodies[0]!.flowing).toBe(true);
    expect(w.bodies[0]!.levelFt).toBeNull();
    const stepped = setPoints(t, S, 'step', Array.from({ length: 21 * 41 }, (_, i) => [40 + (i % 41), Math.floor(i / 41), 1] as [number, number, number]));
    expect(findWater(source(stepped), 10).bodies).toHaveLength(2);
  });

  it('keeps points to tell its bodies by: spread over each body, at most a few hundred', () => {
    const lake = findWater(source(fill(basin(), [4, 4], [12, 10])), 10).bodies[0]!;
    expect(lake.samples.length).toBeGreaterThan(0);
    expect(lake.samples.length).toBeLessThanOrEqual(256);
  });

  it('on the TV unknown ground is no water', () => {
    expect(findWater({ blocks: new Map(), missingIsUnknown: true }, 10).bodies).toEqual([]);
  });
});

describe('the water field a block is drawn from', () => {
  const at = (f: Uint8Array, px: number, py: number) => [...f.slice(((py + FIELD_BORDER) * FIELD_SIDE + px + FIELD_BORDER) * 4, ((py + FIELD_BORDER) * FIELD_SIDE + px + FIELD_BORDER) * 4 + 4)];

  it('per point: water, depth below the level, distance to the shore, flowing', () => {
    const t = fill(basin(), [4, 4], [12, 10]);
    const w = findWater(source(t), 10);
    const f = waterField(source(t), 10, 0, 0, (px, py) => w.at(px, py));
    expect(f.length).toBe(FIELD_SIDE * FIELD_SIDE * 4);
    const [water, depth, shore, flags] = at(f, 32, 28);
    expect(water).toBe(255);
    // Level 10 ft over the hollow's floor at 0: 10 ft, in sixteenths.
    expect(depth).toBe(160);
    // Far from the shore: the most the field holds.
    expect(shore).toBe(SHORE_REACH * 31);
    expect(flags).toBe(0);
    // Right at the shore, little.
    expect(at(f, 16, 28)[2]).toBeLessThan(40);
    expect(at(f, 2, 2)[0]).toBe(0);
    expect(WATER_ON).toBe(128);
  });

  it('flowing water is drawn shallow, and marked', () => {
    let t = emptyTerrain(['temperate']);
    const ramp: [number, number, number][] = [];
    for (let y = 0; y <= 20; y++) for (let x = 0; x <= 80; x++) ramp.push([x, y, Math.round((20 - x / 4) * 16)]);
    t = fill(setPoints(t, S, 'relief', ramp), [1, 2], [18, 3]);
    const w = findWater(source(t), 10);
    const [, depth, , flags] = at(waterField(source(t), 10, 0, 0, (px, py) => w.at(px, py)), 40, 10);
    expect(depth).toBe(FLOW_DEPTH_FT * 16);
    expect(flags & 1).toBe(1);
  });
});
