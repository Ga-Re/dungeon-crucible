import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { emptyTerrain, setPoints, shownStack, type TerrainState } from './state';
import { RELIEF_PER_FT } from './heightTool';
import { riverFrom, riverWater } from './river';
import { WATER_ON } from './water';

/**
 * The source tool's river (E-93, Teil B §12.2): from a click down the steepest way, with some
 * inertia and meandering; over cliffs; a hollow filled to its spill point as a lake, on from there;
 * it stops at the map's edge, at water there is, or at its longest.
 */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const S = 'map';
const AREA = { x: 0, y: 0, width: 4000, height: 2000 };
const source = (t: TerrainState) => ({ blocks: shownStack(t, S, []), missingIsUnknown: false });
const opts = (seed = 1) => ({ grid, stepFt: 10, widthCells: 1, seed, area: AREA });

/** Ground falling `ftPerCell` to the right over the whole area (40 × 20 cells), plus `extra(x, y)` ft. */
function ramp(ftPerCell: number, extra: (x: number, y: number) => number = () => 0): TerrainState {
  const pts: [number, number, number][] = [];
  for (let y = 0; y <= 80; y++) for (let x = 0; x <= 160; x++) pts.push([x, y, Math.round((60 - (x / 4) * ftPerCell + extra(x, y)) * RELIEF_PER_FT)]);
  return setPoints(emptyTerrain(['temperate']), S, 'relief', pts);
}

describe('the source tool\'s river', () => {
  it('runs downhill to the map\'s edge', () => {
    const r = riverFrom(source(ramp(1)), { x: 300, y: 1000 }, opts());
    expect(r.end).toBe('edge');
    const last = r.path[r.path.length - 1]!;
    expect(last.x).toBeGreaterThan(3800);
    // Meandering, not running off sideways.
    expect(Math.abs(last.y - 1000)).toBeLessThan(800);
    expect(r.lakes).toEqual([]);
  });

  it('the same seed gives the same river, another seed meanders otherwise', () => {
    const t = source(ramp(1));
    expect(riverFrom(t, { x: 300, y: 1000 }, opts(1)).path).toEqual(riverFrom(t, { x: 300, y: 1000 }, opts(1)).path);
    expect(riverFrom(t, { x: 300, y: 1000 }, opts(2)).path).not.toEqual(riverFrom(t, { x: 300, y: 1000 }, opts(1)).path);
  });

  it('fills a hollow on its way as a lake to its spill point and runs on from there', () => {
    // A hollow 4 ft deep round cell (15, 10).
    const t = source(ramp(0.5, (x, y) => -4 * Math.max(0, 1 - Math.hypot(x - 60, y - 40) / 16)));
    const r = riverFrom(t, { x: 300, y: 1000 }, opts());
    expect(r.lakes.length).toBeGreaterThan(20);
    expect(r.lakes.some(([x, y]) => x === 60 && y === 40)).toBe(true);
    expect(r.end).toBe('edge');
    expect(r.path[r.path.length - 1]!.x).toBeGreaterThan(3800);
  });

  it('falls over a cliff and runs on below', () => {
    let t = ramp(0.25);
    const high: [number, number, number][] = [];
    for (let y = 0; y <= 80; y++) for (let x = 0; x <= 60; x++) high.push([x, y, 1]);
    t = setPoints(t, S, 'step', high);
    const r = riverFrom(source(t), { x: 300, y: 1000 }, opts());
    expect(r.path[r.path.length - 1]!.x).toBeGreaterThan(3800);
  });

  it('stops where it meets water there is', () => {
    const water: [number, number, number][] = [];
    for (let y = 0; y <= 80; y++) for (let x = 80; x <= 84; x++) water.push([x, y, 255]);
    const t = setPoints(ramp(1), S, 'water', water);
    const r = riverFrom(source(t), { x: 300, y: 1000 }, opts());
    expect(r.end).toBe('water');
    const last = r.path[r.path.length - 1]!;
    expect(last.x).toBeGreaterThan(1900);
    expect(last.x).toBeLessThan(2200);
  });

  it('runs down a gentle valley to the edge', () => {
    const t = setPoints(emptyTerrain(['temperate']), S, 'relief', (() => {
      const pts: [number, number, number][] = [];
      for (let y = 0; y <= 80; y++) for (let x = 0; x <= 160; x++) pts.push([x, y, Math.round((60 - x * 0.05 + Math.abs(y - 40) * 0.5) * RELIEF_PER_FT)]);
      return pts;
    })());
    const r = riverFrom(source(t), { x: 300, y: 1000 }, opts());
    expect(r.end).toBe('edge');
    expect(r.lakes).toEqual([]);
  });

  it('two hollows one after the other fill together and it runs on over the ridge behind them', () => {
    // A channel along y = 40 walled in on both sides: hollow A (0 ft), rim R (5), pit P (3), ridge Q (8), then falling to the edge.
    const profile = (x: number) => (x < 40 ? 6 - x * 0.15 : x < 44 ? 5 : x < 52 ? 3 : x < 56 ? 8 : 8 - (x - 56) * 0.1);
    const pts: [number, number, number][] = [];
    for (let y = 0; y <= 80; y++) for (let x = 0; x <= 160; x++) pts.push([x, y, Math.round((Math.abs(y - 40) > 6 ? 30 : profile(x)) * RELIEF_PER_FT)]);
    const t = setPoints(emptyTerrain(['temperate']), S, 'relief', pts);
    const r = riverFrom(source(t), { x: 300, y: 1000 }, opts());
    expect(r.end).toBe('edge');
    expect(new Set(r.lakes.map(([x, y]) => `${x}_${y}`)).size).toBe(r.lakes.length);
    // P is under water.
    expect(r.lakes.some(([x, y]) => x === 48 && y === 40)).toBe(true);
  });

  it('stops at its longest', () => {
    const r = riverFrom(source(ramp(1)), { x: 300, y: 1000 }, { ...opts(), maxCells: 10 });
    expect(r.end).toBe('length');
    expect(r.path[r.path.length - 1]!.x).toBeLessThan(1400);
  });

  it('its water: the river as wide as asked, wider further on, and its lakes', () => {
    const t = source(ramp(0.5, (x, y) => -4 * Math.max(0, 1 - Math.hypot(x - 60, y - 40) / 16)));
    const r = riverFrom(t, { x: 300, y: 1000 }, opts());
    const pts = riverWater(r, grid);
    const at = new Map(pts.map(([x, y, w]) => [`${x}_${y}`, w]));
    expect(at.get('12_40')).toBe(1);
    expect(at.get('60_40')).toBe(1);
    // Every point at full strength at least half way: water there.
    expect([...at.values()].filter((w) => w * 255 >= WATER_ON).length).toBeGreaterThan(100);
    expect(r.widths[r.widths.length - 1]!).toBeGreaterThan(r.widths[0]!);
  });
});
