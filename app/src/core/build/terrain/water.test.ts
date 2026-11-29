import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { FIELD_BORDER, FIELD_SIDE } from './rock';
import { emptyTerrain, pointOf, setPoints, shownStack, type TerrainState } from './state';
import { brushWeights } from './groundTool';
import { lassoPoints } from './stepTool';
import { findWater, shoreField, winterAt, flowField, paintWater, waterfalls, waterField, WATER_ON, FLOW_DEPTH_FT, SHORE_REACH } from './water';
import { cliffLines } from './cliffs';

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

describe('the flow (E-93, Teil B §12.1)', () => {
  /** A ramp falling 1 ft per cell to the right, cells 0–20, with a brook along it. */
  function brook(): TerrainState {
    let t = emptyTerrain(['temperate']);
    const ramp: [number, number, number][] = [];
    for (let y = 0; y <= 20; y++) for (let x = 0; x <= 80; x++) ramp.push([x, y, Math.round((20 - x / 4) * 16)]);
    return fill(setPoints(t, S, 'relief', ramp), [1, 2], [18, 3]);
  }

  it('on a slope water flows downhill, faster the steeper', () => {
    const w = findWater(source(brook()), 10);
    const [dx, dy, speed] = w.flow(40, 10)!;
    expect(dx).toBeGreaterThan(0.95);
    expect(Math.abs(dy)).toBeLessThan(0.1);
    expect(speed).toBeGreaterThan(0);
    // Twice as steep: faster.
    let t = emptyTerrain(['temperate']);
    const ramp: [number, number, number][] = [];
    for (let y = 0; y <= 20; y++) for (let x = 0; x <= 80; x++) ramp.push([x, y, Math.round((40 - x / 2) * 16)]);
    t = fill(setPoints(t, S, 'relief', ramp), [1, 2], [18, 3]);
    expect(findWater(source(t), 10).flow(40, 10)![2]).toBeGreaterThan(speed);
    expect(w.flow(2, 30)).toBeNull();
  });

  it('an arrow in a lake leaves its level', () => {
    // Filled to its edge: 10 ft deep.
    const lake = fill(basin(), [4, 4], [12, 10]);
    const w = findWater(source(lake), 10, [{ px: 28, py: 28, angle: 0 }]);
    expect(w.bodies[0]!.flowing).toBe(false);
    expect(w.bodies[0]!.levelFt).toBe(10);
  });

  it('on flat ground water stands – an arrow in it makes it flow its way', () => {
    const flat = fill(emptyTerrain(['temperate']), [2, 2], [20, 4]);
    expect(findWater(source(flat), 10).bodies[0]!.flowing).toBe(false);
    // An arrow pointing down (90°) at cell (5, 3).
    const w = findWater(source(flat), 10, [{ px: 20, py: 12, angle: Math.PI / 2 }]);
    expect(w.bodies[0]!.flowing).toBe(true);
    expect(w.bodies[0]!.levelFt).toBeNull();
    const [dx, dy, speed] = w.flow(60, 12)!;
    expect(dy).toBeGreaterThan(0.95);
    expect(Math.abs(dx)).toBeLessThan(0.1);
    expect(speed).toBeGreaterThan(0.2);
    // An arrow outside water steers nothing.
    expect(findWater(source(flat), 10, [{ px: 200, py: 200, angle: 0 }]).bodies[0]!.flowing).toBe(false);
  });

  it('between two arrows the flow turns from one to the other', () => {
    const flat = fill(emptyTerrain(['temperate']), [2, 2], [30, 4]);
    const w = findWater(source(flat), 10, [{ px: 12, py: 12, angle: 0 }, { px: 116, py: 12, angle: Math.PI / 2 }]);
    expect(w.flow(14, 12)![0]).toBeGreaterThan(0.9);
    expect(w.flow(114, 12)![1]).toBeGreaterThan(0.9);
    const [mx, my] = w.flow(64, 12)!;
    expect(mx).toBeGreaterThan(0.3);
    expect(my).toBeGreaterThan(0.3);
  });

  it('on a slope the slope wins over an arrow', () => {
    const w = findWater(source(brook()), 10, [{ px: 40, py: 10, angle: Math.PI }]);
    expect(w.flow(40, 10)![0]).toBeGreaterThan(0.9);
  });

  it('a block\'s flow field: direction and speed per point, none where dry', () => {
    const w = findWater(source(brook()), 10);
    const f = flowField(w, 0, 0);
    expect(f.length).toBe(FIELD_SIDE * FIELD_SIDE * 4);
    const o = ((10 + FIELD_BORDER) * FIELD_SIDE + 40 + FIELD_BORDER) * 4;
    expect(f[o]!).toBeGreaterThan(240);
    expect(Math.abs(f[o + 1]! - 128)).toBeLessThan(10);
    expect(f[o + 2]!).toBeGreaterThan(0);
    const dry = ((30 + FIELD_BORDER) * FIELD_SIDE + 2 + FIELD_BORDER) * 4;
    expect([f[dry], f[dry + 1], f[dry + 2]]).toEqual([128, 128, 0]);
  });
});

describe('waterfalls (E-93, Teil B §12.3)', () => {
  /** A plateau of step 1 on the left half (cells 0–10), lower ground to the right; a brook across the edge. */
  function edge(water = true): TerrainState {
    let t = emptyTerrain(['temperate']);
    const pts: [number, number, number][] = [];
    for (let y = 0; y <= 80; y++) for (let x = 0; x <= 40; x++) pts.push([x, y, 1]);
    t = setPoints(t, S, 'step', pts);
    return water ? fill(t, [6, 8], [14, 10]) : t;
  }
  const lines = (t: TerrainState) => cliffLines(source(t), { grid, noiseCells: 0 });

  it('where water lies at a cliff\'s top it falls: a run of the line as wide as the water', () => {
    const t = edge();
    const falls = waterfalls(lines(t), source(t), grid);
    expect(falls).toHaveLength(1);
    const ys = falls[0]!.points.map((p) => p.y);
    // The brook runs from cell 8 to 10 (y 800–1000 px), give or take a point at either end.
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(700);
    expect(Math.max(...ys)).toBeLessThanOrEqual(1100);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(150);
    expect(falls[0]!.drop).toBe(1);
    expect(falls[0]!.margin).toEqual([0, 0]);
    // With a margin for the wet rock beside it: that much longer at either end.
    const wide = waterfalls(lines(t), source(t), grid, 50)[0]!;
    expect(wide.points.length).toBeGreaterThan(falls[0]!.points.length);
    for (const m of wide.margin) {
      expect(m).toBeGreaterThanOrEqual(50);
      expect(m).toBeLessThan(60);
    }
  });

  it('a closed line falls as one where water crosses its seam', () => {
    // An island of step 1, cells 4–10, a brook across it from top to bottom: a fall at either edge.
    let t = emptyTerrain(['temperate']);
    t = setPoints(t, S, 'step', lassoPoints([c(4, 4), c(10, 4), c(10, 10), c(4, 10)], grid).map(([x, y]) => [x, y, 1] as [number, number, number]));
    t = fill(t, [6, 2], [8, 12]);
    const ls = lines(t);
    const falls = waterfalls(ls, source(t), grid);
    expect(falls).toHaveLength(2);
    // The same line begun in the middle of a fall.
    const line = ls[falls[0]!.line]!;
    const mid = falls[0]!.points[Math.floor(falls[0]!.points.length / 2)]!;
    const j = line.points.findIndex((p) => p.x === mid.x && p.y === mid.y);
    const turned = { ...line, points: [...line.points.slice(j), ...line.points.slice(0, j)] };
    const again = waterfalls([turned], source(t), grid);
    expect(again).toHaveLength(2);
    expect(again.map((f) => f.points.length).sort()).toEqual(falls.map((f) => f.points.length).sort());
  });

  it('no water at the top, no waterfall', () => {
    const t = edge(false);
    expect(waterfalls(lines(t), source(t), grid)).toEqual([]);
  });
});

describe('kinds and levels set by hand (E-93, package d)', () => {
  it('a level set makes a body stand there; a kind set is its kind; unset: clear', () => {
    const t = fill(basin(), [5, 5], [11, 9]);
    expect(findWater(source(t), 10).bodies[0]).toMatchObject({ kind: 'clear', levelFt: 0 });
    const w = findWater(source(t), 10, [], { settings: [{ px: 28, py: 28, kind: 'murky', levelFt: 3 }] });
    expect(w.bodies[0]).toMatchObject({ kind: 'murky', levelFt: 3, flowing: false });
    // A point in no water sets nothing.
    expect(findWater(source(t), 10, [], { settings: [{ px: 2, py: 2, kind: 'bog' }] }).bodies[0]!.kind).toBe('clear');
    expect(w.points(0).length).toBeGreaterThan(100);
  });

  it('where it is cold standing water freezes, flowing water stays open', () => {
    const lake = fill(basin(), [5, 5], [11, 9]);
    expect(findWater(source(lake), 10, [], { cold: () => true }).bodies[0]!.kind).toBe('frozen');
    let t = emptyTerrain(['temperate']);
    const ramp: [number, number, number][] = [];
    for (let y = 0; y <= 20; y++) for (let x = 0; x <= 80; x++) ramp.push([x, y, Math.round((20 - x / 4) * 16)]);
    t = fill(setPoints(t, S, 'relief', ramp), [1, 2], [18, 3]);
    expect(findWater(source(t), 10, [], { cold: () => true }).bodies[0]!.kind).toBe('clear');
  });

  it('cold is where the biome Winter holds', () => {
    const t = emptyTerrain(['winter']);
    expect(winterAt(shownStack(t, S, []), grid, ['winter'])!(4, 4)).toBe(true);
    expect(winterAt(shownStack(t, S, []), grid, ['temperate'])).toBeUndefined();
    // The season Winter (E-97) freezes standing water in any biome.
    expect(winterAt(shownStack(t, S, []), grid, ['temperate'], 'winter')!(4, 4)).toBe(true);
    expect(winterAt(shownStack(t, S, []), grid, ['temperate'], 'autumn')).toBeUndefined();
  });

  it('the field carries the kind', () => {
    const t = fill(basin(), [4, 4], [12, 10]);
    const w = findWater(source(t), 10, [], { settings: [{ px: 28, py: 28, kind: 'frozen' }] });
    const f = waterField(source(t), 10, 0, 0, (px, py) => w.at(px, py));
    expect(f[((28 + FIELD_BORDER) * FIELD_SIDE + 32 + FIELD_BORDER) * 4 + 3]).toBe(2 * 3);
  });
});

describe('the shore\'s hem (E-93, package d)', () => {
  it('per point how far it lies from water: 0 in it, a little at the shore, 255 far off', () => {
    const t = fill(basin(), [4, 4], [12, 10]);
    const f = shoreField(source(t), 10, 0, 0);
    const at = (px: number, py: number) => f[(py + FIELD_BORDER) * FIELD_SIDE + px + FIELD_BORDER]!;
    expect(at(32, 28)).toBe(0);
    // One support point outside the water (x 15 next to 16).
    expect(at(15, 28)).toBe(31);
    expect(at(13, 28)).toBe(93);
    expect(at(2, 2)).toBe(255);
  });
});
