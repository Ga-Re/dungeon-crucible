import { describe, expect, it } from 'vitest';
import type { Polygon } from './poly/types';
import type { Building, MapAside, Roof, Storey } from './sidecar';
import type { Scene } from './scene';
import { frameRoofs } from './projection';
import { autoRidge, grownRing, inShape, MAX_ROOF_EDGES, roofClosed, roofEdges, roofFootprint, roofFrame, roofOutline } from './roofs';

const square = (x: number, y: number, w: number, h: number): Polygon => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], holes: [] });
const house: Building = { id: 'b1', shape: [square(100, 100, 200, 100)], floor: null, wall: null };

describe('roofs (DC-160)', () => {
  it('a roof stands on its building’s outline, or its own; one whose building is gone covers nothing', () => {
    expect(roofFootprint({ building: 'b1' }, [house])).toBe(house.shape);
    expect(roofFootprint({ building: 'gone' }, [house])).toEqual([]);
    const own = [square(0, 0, 10, 10)];
    expect(roofFootprint({ shape: own }, [house])).toBe(own);
  });

  it('the overhang grows the outline on every side, whichever way the ring turns; a courtyard shrinks', () => {
    expect(grownRing(square(0, 0, 10, 10).outer, 2)).toEqual([[-2, -2], [12, -2], [12, 12], [-2, 12]]);
    const reversed = [...square(0, 0, 10, 10).outer].reverse();
    expect(grownRing(reversed, 2)).toEqual([[-2, 12], [12, 12], [12, -2], [-2, -2]]);
    const yard: Polygon = { outer: square(0, 0, 100, 100).outer, holes: [square(40, 40, 20, 20).outer] };
    const [out] = roofOutline({ shape: [yard], overhang: 5 }, []);
    expect(out!.outer[0]).toEqual([-5, -5]);
    expect(out!.holes[0]).toEqual([[45, 45], [55, 45], [55, 55], [45, 55]]);
    // A courtyard the overhang closes is gone.
    expect(roofOutline({ shape: [yard], overhang: 10 }, [])[0]!.holes).toEqual([]);
    // Overhang past the middle: the courtyard would turn inside out – it stays closed.
    expect(roofOutline({ shape: [yard], overhang: 15 }, [])[0]!.holes).toEqual([]);
  });

  it('a sharp corner reaches out at most three times the overhang', () => {
    const spike: [number, number][] = [[0, 0], [100, 1], [0, 2]];
    for (const [x, y] of grownRing(spike, 1)) expect(Math.hypot(x - Math.min(Math.max(x, 0), 100), y - 1)).toBeLessThanOrEqual(3 + 1e-9);
  });

  it('a ring with too many points is simplified to fit the shader', () => {
    const circle: Polygon = { outer: Array.from({ length: 200 }, (_, i) => [Math.cos((i / 200) * Math.PI * 2) * 300, Math.sin((i / 200) * Math.PI * 2) * 300] as [number, number]), holes: [] };
    const edges = roofEdges(circle);
    expect(edges.length / 4).toBeLessThanOrEqual(MAX_ROOF_EDGES);
    expect(edges.length / 4).toBeGreaterThan(12);
    expect(roofEdges(square(0, 0, 10, 10))).toEqual([0, 0, 10, 0, 10, 0, 10, 10, 10, 10, 0, 10, 0, 10, 0, 0]);
  });

  it('a new gable roof’s ridge runs along the longer side; the ridge halves the part across', () => {
    expect(autoRidge([square(0, 0, 200, 100)])).toBe(0);
    expect(autoRidge([square(0, 0, 100, 200)])).toBe(90);
    const f = roofFrame(square(100, 100, 200, 100), 0, 'gable');
    expect(f.center[0]).toBeCloseTo(200);
    expect(f.center[1]).toBeCloseTo(150);
    expect(f.reach).toBeCloseTo(50);
    const cone = roofFrame(square(0, 0, 100, 100), 0, 'cone');
    expect(cone.center).toEqual([50, 50]);
    expect(cone.reach).toBeCloseTo(Math.hypot(50, 50));
  });

  it('closed on the TV until a player character stands on the footprint – not under the overhang; by hand as the DM set it', () => {
    const fp = house.shape;
    expect(roofClosed(fp, [], undefined)).toBe(true);
    expect(roofClosed(fp, [{ x: 150, y: 150 }], undefined)).toBe(false);
    expect(roofClosed(fp, [{ x: 95, y: 150 }], undefined)).toBe(true);
    expect(roofClosed(fp, [{ x: 150, y: 150 }], false)).toBe(true);
    expect(roofClosed(fp, [], true)).toBe(false);
    expect(inShape([{ outer: square(0, 0, 100, 100).outer, holes: [square(40, 40, 20, 20).outer] }], { x: 50, y: 50 })).toBe(false);
  });
});

describe('roofs on the TV (DC-160)', () => {
  const roof: Roof = { id: 'r1', building: 'b1', form: 'hip', texture: 'pack:roofs/slate', overhang: 10, ridge: 0 };
  const hidden: Roof = { id: 'r2', shape: [square(1000, 1000, 100, 100)], form: 'flat', texture: null, overhang: 0, ridge: 0 };
  const storey = { id: 'eg', name: 'EG', buildings: [house], roofs: [roof, hidden] } as unknown as Storey;
  const aside: MapAside = { storey: 'eg', storeys: [storey], walls: [], openings: [], paths: [] };
  const scene = (tokens: { x: number; y: number; kind: 'pc' | 'npc' }[], roofsOpen: Record<string, boolean> = {}) => ({ mapAside: aside, map: { widthPx: 1000, heightPx: 1000 }, tokens, roofsOpen }) as unknown as Scene;
  const seen = [square(0, 0, 150, 400)];
  const url = (ref: string) => `dc-asset://file/${ref}`;

  it('a closed roof players have seen part of goes, whole, with its look; one never seen does not', () => {
    const out = frameRoofs(scene([]), seen, seen, null, url);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ form: 'hip', texture: 'dc-asset://file/pack:roofs/slate', color: null, brightness: 1 });
    // The whole roof, overhang included, though only part of it was seen.
    expect(out[0]!.part.outer).toEqual([[90, 90], [310, 90], [310, 210], [90, 210]]);
    expect(JSON.stringify(out)).not.toContain('r2');
  });

  it('gone while a player character stands under it – a monster does not open it; by hand as the DM set it', () => {
    expect(frameRoofs(scene([{ x: 200, y: 150, kind: 'pc' }]), seen, seen, null)).toEqual([]);
    expect(frameRoofs(scene([{ x: 200, y: 150, kind: 'npc' }]), seen, seen, null)).toHaveLength(1);
    expect(frameRoofs(scene([], { r1: true }), seen, seen, null)).toEqual([]);
    expect(frameRoofs(scene([{ x: 200, y: 150, kind: 'pc' }], { r1: false }), seen, seen, null)).toHaveLength(1);
  });

  it('darker where only remembered, or where no light reaches on a dark map', () => {
    expect(frameRoofs(scene([]), seen, [], null)[0]!.brightness).toBeLessThan(1);
    expect(frameRoofs(scene([]), seen, seen, [])[0]!.brightness).toBeLessThan(1);
    expect(frameRoofs(scene([]), seen, seen, [square(250, 120, 20, 20)])[0]!.brightness).toBe(1);
  });
});
