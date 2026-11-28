import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { emptyTerrain, setPoints, shownStack, type TerrainState } from './state';
import { cliffLines } from './cliffs';
import { findWater, waterfalls } from './water';
import { waterSounds, WATER_SOUND } from './waterSound';

/** The sound of water (E-72, E-93): derived sources with fixed keys. */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 };
const S = 'map';
const source = (t: TerrainState) => ({ blocks: shownStack(t, S, []), missingIsUnknown: false });
const fill = (t: TerrainState, a: [number, number], b: [number, number]) => {
  const pts: [number, number, number][] = [];
  for (let y = a[1] * 4; y <= b[1] * 4; y++) for (let x = a[0] * 4; x <= b[0] * 4; x++) pts.push([x, y, 255]);
  return setPoints(t, S, 'water', pts);
};

/** A plateau of step 2 (cells 0–10 across), a brook running off it down a ramp of fine height below, a pond. */
function scene(): TerrainState {
  let t = emptyTerrain(['temperate']);
  const high: [number, number, number][] = [];
  for (let y = 0; y <= 100; y++) for (let x = 0; x <= 40; x++) high.push([x, y, 2]);
  t = setPoints(t, S, 'step', high);
  const ramp: [number, number, number][] = [];
  for (let y = 0; y <= 100; y++) for (let x = 41; x <= 120; x++) ramp.push([x, y, Math.round((10 - (x - 40) / 8) * 16)]);
  t = setPoints(t, S, 'relief', ramp);
  t = fill(t, [6, 4], [28, 5]);
  return fill(t, [5, 18], [8, 21]);
}

describe('the sound of water', () => {
  it('a waterfall, a brook along its course, a quiet lake – each with a key from where it is', () => {
    const t = scene();
    const found = findWater(source(t), 10);
    const falls = waterfalls(cliffLines(source(t), { grid, noiseCells: 0 }), source(t), grid);
    const sounds = waterSounds(found, falls, grid, 10);
    const fall = sounds.filter((s) => s.id.startsWith(`${WATER_SOUND}fall~`));
    expect(fall).toHaveLength(1);
    expect(fall[0]).toMatchObject({ sound: 'builtin:waterfall', fade: true });
    expect(fall[0]!.radiusFt).toBeGreaterThanOrEqual(40);
    const brook = sounds.filter((s) => s.id.startsWith(`${WATER_SOUND}brook~`));
    expect(brook.length).toBeGreaterThanOrEqual(2);
    const lake = sounds.filter((s) => s.id.startsWith(`${WATER_SOUND}lake~`));
    expect(lake).toHaveLength(1);
    expect(lake[0]!.volume).toBeLessThan(brook[0]!.volume);
    // The same water, the same keys.
    expect(waterSounds(findWater(source(t), 10), falls, grid, 10).map((s) => s.id)).toEqual(sounds.map((s) => s.id));
  });

  it('ice and dried-up beds are silent', () => {
    const t = scene();
    const found = findWater(source(t), 10, [], { settings: [{ px: 26, py: 78, kind: 'frozen' }] });
    expect(waterSounds(found, [], grid, 10).some((s) => s.id.includes('lake'))).toBe(false);
  });
});
