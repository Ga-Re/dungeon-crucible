import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { Water } from './sidecar';
import { addWater, cutWaters, frayed, simplifyShape, presetLook, presetsFor, WATER_PRESETS, type WaterLook } from './waters';

/** Water (DC-157, E-104): outlines like patterns, a look per area. */
const look = (over: Partial<WaterLook> = {}): WaterLook => ({ shallowColor: '#5f9e9a', deepColor: '#1d4f66', depth: 140, shore: { width: 6, color: '#d7e3da' }, ...over });
const area = (shape: readonly Polygon[]) => shape.reduce((n, p) => n + Math.abs(ringArea(p.outer)) - p.holes.reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0);

describe('drawing water', () => {
  it('a shape meeting no water is new water on top, with the look drawn', () => {
    const { waters, id } = addWater([], rectPolygon(0, 0, 140, 140), look(), 'w1');
    expect(id).toBe('w1');
    expect(waters).toEqual([{ id: 'w1', shape: [rectPolygon(0, 0, 140, 140)], ...look() }]);
  });

  it('overlapping or sharing an edge, it melts into the topmost and gives the whole its look; a corner alone keeps them apart', () => {
    let waters: Water[] = addWater([], rectPolygon(0, 0, 140, 140), look(), 'w1').waters;
    waters = addWater(waters, rectPolygon(280, 0, 420, 140), look(), 'w2').waters;
    const moor = look({ shallowColor: '#6b7a4a', deepColor: '#2f3a24' });
    const melted = addWater(waters, rectPolygon(140, 0, 280, 140), moor, 'w3');
    expect(melted.id).toBe('w2');
    expect(melted.waters).toHaveLength(1);
    expect(melted.waters[0]).toMatchObject({ id: 'w2', ...moor });
    expect(area(melted.waters[0]!.shape)).toBeCloseTo(420 * 140, 0);
    const corner = addWater(waters, rectPolygon(140, 140, 280, 280), look(), 'w4');
    expect(corner.waters.map((w) => w.id)).toEqual(['w1', 'w2', 'w4']);
    // Lava against water does not melt into it (E-105).
    const lava = addWater(waters, rectPolygon(140, 0, 280, 140), look({ kind: 'lava' }), 'w5');
    expect(lava.waters.map((w) => [w.id, w.kind ?? 'water'])).toEqual([['w1', 'water'], ['w2', 'water'], ['w5', 'lava']]);
  });

  it('Alt cuts out of every water it touches; water with nothing left goes', () => {
    let waters: Water[] = addWater([], rectPolygon(0, 0, 280, 140), look(), 'w1').waters;
    waters = addWater(waters, rectPolygon(420, 0, 560, 140), look(), 'w2').waters;
    const cut = cutWaters(waters, rectPolygon(70, -10, 140, 150));
    expect(cut).toHaveLength(2);
    expect(cut[0]!.shape).toHaveLength(2);
    expect(cutWaters(waters, rectPolygon(400, -10, 600, 200)).map((w) => w.id)).toEqual(['w1']);
    expect(cutWaters(waters, rectPolygon(1000, 0, 1100, 100))).toBe(waters);
  });
});

describe('presets', () => {
  it('each sets both colours, the depth and shore, sized by the cell', () => {
    const l = presetLook('lake', 70);
    expect(l.depth).toBeCloseTo(WATER_PRESETS.lake.depthCells * 70);
    expect(l.shore?.width).toBeCloseTo(WATER_PRESETS.lake.shoreCells * 70);
    expect(l.shallowColor).toMatch(/^#[0-9a-f]{6}$/);
    // Lava is its own kind (E-105), the rest is plain water; all of it still (DM 2026-12-01).
    expect(presetLook('lava', 70).kind).toBe('lava');
    expect(presetLook('swamp', 70)).not.toHaveProperty('kind');
    expect(presetLook('swamp', 70)).not.toHaveProperty('motion');
  });

  it('the first fits the map’s biome; all are offered once', () => {
    expect(presetsFor('swamp')[0]).toBe('swamp');
    expect(presetsFor('dungeon')[0]).toBe('murky');
    expect(presetsFor(undefined)[0]).toBe('lake');
    expect(new Set(presetsFor('winter')).size).toBe(Object.keys(WATER_PRESETS).length);
  });
});

describe('outlines thinned (frayed strokes would pile up points)', () => {
  it('points on a straight edge go, corners stay; a ring too small goes', () => {
    const square = { outer: [[0, 0], [50, 0], [100, 0.2], [100, 100], [0, 100]] as [number, number][], holes: [] };
    expect(simplifyShape([square])[0]!.outer).toEqual([[0, 0], [100, 0.2], [100, 100], [0, 100]]);
    expect(simplifyShape([{ outer: [[0, 0], [0.5, 0], [0.5, 0.4]], holes: [] }])).toEqual([]);
  });
});

describe('a frayed brush edge (DM 2026-12-01, as Dungeondraft)', () => {
  const disc = { outer: Array.from({ length: 48 }, (_, i) => [300 + 100 * Math.cos((i / 48) * Math.PI * 2), 300 + 100 * Math.sin((i / 48) * Math.PI * 2)] as [number, number]), holes: [] };
  it('its edge moves in and out by up to the amount, about the same area, many more points', () => {
    const f = frayed(disc, 20, 6);
    expect(f.outer.length).toBeGreaterThan(60);
    const r = f.outer.map(([x, y]) => Math.hypot(x - 300, y - 300));
    // Moved by up to the amount in x and y.
    expect(Math.max(...r)).toBeLessThanOrEqual(129);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(71);
    expect(Math.max(...r) - Math.min(...r)).toBeGreaterThan(8);
    expect(area([f])).toBeGreaterThan(area([disc]) * 0.8);
  });
  it('the same place frays the same way: the mask shown is the water made', () => {
    expect(frayed(disc, 20, 6)).toEqual(frayed(disc, 20, 6));
  });
  it('two shapes sharing an edge still meet along it', () => {
    const left = frayed(rectPolygon(0, 0, 140, 140), 17, 7);
    const right = frayed(rectPolygon(140, 0, 280, 140), 17, 7);
    const melted = addWater(addWater([], left, look(), 'a').waters, right, look(), 'b').waters;
    expect(melted).toHaveLength(1);
    expect(melted[0]!.shape).toHaveLength(1);
    expect(melted[0]!.shape[0]!.holes).toEqual([]);
  });
});
