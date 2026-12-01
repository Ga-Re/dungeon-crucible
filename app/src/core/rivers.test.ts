import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { PathLine, Water } from './sidecar';
import { cutRivers, riverParts, type RiverLook } from './rivers';

/** Rivers (E-105): water drawn as a path flows the way it was drawn and runs out into a lake. */
const look: RiverLook = { shallowColor: '#5e9fa6', deepColor: '#2b5e73', depth: 105, shore: { width: 6, color: '#dbe7e0' }, motion: 0.8 };
const river = (points: { x: number; y: number }[], over: Partial<PathLine> = {}): PathLine => ({ id: 'r1', kind: 'river', texture: null, points, width: 140, water: look, ...over });
const lake: Water = { id: 'l1', shape: [rectPolygon(700, 0, 1400, 700)], shallowColor: '#5f9e9a', deepColor: '#1d4f66', depth: 210, shore: { width: 6, color: '#d7e3da' }, motion: 0.35 };
const area = (shape: readonly Polygon[]) => shape.reduce((n, p) => n + Math.abs(ringArea(p.outer)) - p.holes.reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0);

describe('river parts', () => {
  it('a river is water along its line, as wide as it is, flowing the way it was drawn', () => {
    const { waters, flows } = riverParts([river([{ x: 0, y: 350 }, { x: 560, y: 350 }])], [], 70);
    expect(waters).toHaveLength(1);
    expect(waters[0]).toMatchObject({ id: 'r1~river', shallowColor: '#5e9fa6', motion: 0.8 });
    // 560 long, 140 wide, round ends.
    expect(area(waters[0]!.shape)).toBeGreaterThan(560 * 140);
    expect(flows).toEqual([expect.objectContaining({ width: 140, mouth: false })]);
    expect(flows[0]!.points[0]).toEqual({ x: 0, y: 350 });
    expect(flows[0]!.points.at(-1)).toEqual({ x: 560, y: 350 });
  });

  it('ending in a lake, it stops at its shore; its current runs on into the lake for two cells', () => {
    const { waters, flows } = riverParts([river([{ x: 0, y: 350 }, { x: 900, y: 350 }])], [lake], 70);
    // Nothing of it inside the lake.
    expect(Math.max(...waters[0]!.shape.flatMap((p) => p.outer.map(([x]) => x)))).toBeCloseTo(700, 0);
    expect(flows[0]!.mouth).toBe(true);
    expect(flows[0]!.points.at(-1)!.x).toBeCloseTo(900 + 140, 0);
  });

  it('where it flows into the lake, its colour runs on into it for two cells, fading out', () => {
    const { mouths } = riverParts([river([{ x: 0, y: 350 }, { x: 900, y: 350 }])], [lake], 70);
    expect(mouths).toHaveLength(1);
    expect(mouths[0]).toMatchObject({ id: 'r1~mouth', color: '#5e9fa6' });
    expect(mouths[0]!.from.x).toBeCloseTo(700, -1);
    expect(mouths[0]!.to.x).toBeCloseTo(mouths[0]!.from.x + 140, 0);
    // Only inside the lake.
    expect(Math.min(...mouths[0]!.shape.flatMap((p) => p.outer.map(([x]) => x)))).toBeGreaterThanOrEqual(699);
    expect(riverParts([river([{ x: 0, y: 350 }, { x: 560, y: 350 }])], [lake], 70).mouths).toEqual([]);
  });

  it('lava and paths of other kinds are no rivers, and a river is no cover', () => {
    const lava: Water = { ...lake, kind: 'lava' };
    const { waters } = riverParts([river([{ x: 0, y: 350 }, { x: 900, y: 350 }]), { ...river([{ x: 0, y: 0 }, { x: 100, y: 0 }]), id: 'p1', kind: 'path' }], [lava], 70);
    expect(waters).toHaveLength(1);
    // Lava does not cut it.
    expect(Math.max(...waters[0]!.shape.flatMap((p) => p.outer.map(([x]) => x)))).toBeGreaterThan(900);
  });
});

describe('water cut out takes the rivers there with it (DM 2026-12-01)', () => {
  const newId = (() => { let n = 0; return () => `r-new${String(++n)}`; })();
  it('cut through the middle: two rivers, the first keeps its id and look; fully under it: gone; elsewhere: unchanged', () => {
    const r = river([{ x: 0, y: 350 }, { x: 700, y: 350 }]);
    const path: PathLine = { id: 'p1', kind: 'path', texture: 'pack:x/y', points: [{ x: 0, y: 0 }, { x: 700, y: 0 }] };
    const out = cutRivers([path, r], rectPolygon(280, 200, 420, 500), 70, newId);
    const rivers = out.filter((p) => p.kind === 'river');
    expect(rivers.map((p) => p.id)).toEqual(['r1', 'r-new1']);
    expect(Math.max(...rivers[0]!.points.map((q) => q.x))).toBeLessThanOrEqual(281);
    expect(Math.min(...rivers[1]!.points.map((q) => q.x))).toBeGreaterThanOrEqual(419);
    expect(rivers[1]).toMatchObject({ width: 140, water: look });
    // Paths are no rivers: they stay.
    expect(out[0]).toBe(path);
    expect(cutRivers([r], rectPolygon(-100, 0, 900, 700), 70, newId)).toEqual([]);
    const far = [r];
    expect(cutRivers(far, rectPolygon(0, 600, 100, 700), 70, newId)).toBe(far);
  });
});
