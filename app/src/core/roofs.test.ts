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

describe('the ground above as ceilings on the TV (E-114)', () => {
  const land = (id: string, x: number, y: number, w: number, h: number) => ({ id, shape: [square(x, y, w, h)] });
  const level = (id: string, lands?: ReturnType<typeof land>[]) => ({ id, name: id, buildings: [], ...(lands ? { land: lands } : {}) }) as unknown as Storey;
  const storeys = [level('eg'), level('p1', [land('a', 100, 100, 300, 300)]), level('p2', [land('b', 200, 200, 100, 100)])];
  const aside: MapAside = { storey: 'eg', storeys, walls: [], openings: [], paths: [] };
  const whole = [square(0, 0, 1000, 1000)];
  const scene = (o: { revealed?: Polygon[]; tokens?: { x: number; y: number; kind: 'pc' | 'npc' }[]; fogs?: Record<string, { revealed: Polygon[]; remembered: Polygon[] }>; roofsOpen?: Record<string, boolean> }) =>
    ({ mapAside: aside, map: { widthPx: 1000, heightPx: 1000, grid: { cellWidth: 20 } }, tokens: o.tokens ?? [], roofsOpen: o.roofsOpen ?? {}, fog: { revealed: o.revealed ?? [], remembered: [] }, sceneAside: { fogs: o.fogs ?? {} } }) as unknown as Scene;
  const urls = { p1: 'one.png', p2: 'two.png' };
  const inside = (parts: { part: Polygon }[], x: number, y: number) => parts.some((r) => inShape([r.part], { x, y }));

  it('on a map revealed everywhere every storey above shows whole, the higher over the lower, each its own picture', () => {
    const out = frameRoofs(scene({ revealed: whole }), whole, whole, null, undefined, { urls });
    expect(out.map((r) => r.texture)).toEqual(['one.png', 'two.png']);
    expect(out.every((r) => r.level && r.brightness === 1)).toBe(true);
    expect(inside(out, 150, 150)).toBe(true);
  });

  it('where the map has to be explored, higher ground shows only what was explored on its own storey', () => {
    expect(frameRoofs(scene({}), [], [], null, undefined, { urls })).toEqual([]);
    const out = frameRoofs(scene({ fogs: { p1: { revealed: [square(0, 0, 250, 1000)], remembered: [] } } }), [], [], null, undefined, { urls });
    expect(out.map((r) => r.texture)).toEqual(['one.png']);
    expect(inside(out, 150, 150)).toBe(true);
    expect(inside(out, 350, 150)).toBe(false);
  });

  it('over the hollow a player character stands in the ceilings open – only there, the rest darker; a monster opens nothing', () => {
    const hollows = [square(120, 120, 60, 60), square(300, 300, 50, 50)];
    const out = frameRoofs(scene({ revealed: whole, tokens: [{ x: 150, y: 150, kind: 'pc' }] }), whole, whole, null, undefined, { urls, hollows });
    const one = out.filter((r) => r.texture === 'one.png');
    expect(inside(one, 150, 150)).toBe(false);
    // Half a cell round the hollow is open too; the other hollow and the rest stay covered.
    expect(inside(one, 115, 150)).toBe(false);
    expect(inside(one, 105, 150)).toBe(true);
    expect(inside(one, 320, 320)).toBe(true);
    expect(one.every((r) => r.brightness < 1)).toBe(true);
    // The storey above that does not lie over the character stays as it is.
    expect(out.filter((r) => r.texture === 'two.png').every((r) => r.brightness === 1)).toBe(true);
    expect(inside(frameRoofs(scene({ revealed: whole, tokens: [{ x: 150, y: 150, kind: 'npc' }] }), whole, whole, null, undefined, { urls, hollows }), 150, 150)).toBe(true);
  });

  it('a character under a ceiling in no known hollow opens it whole; by hand it is open or closed as the DM set it', () => {
    const pc = [{ x: 150, y: 150, kind: 'pc' as const }];
    expect(frameRoofs(scene({ revealed: whole, tokens: pc }), whole, whole, null, undefined, { urls }).map((r) => r.texture)).toEqual(['two.png']);
    expect(frameRoofs(scene({ revealed: whole, roofsOpen: { 'mass-a': true } }), whole, whole, null, undefined, { urls }).map((r) => r.texture)).toEqual(['two.png']);
    expect(inside(frameRoofs(scene({ revealed: whole, tokens: pc, roofsOpen: { 'mass-a': false } }), whole, whole, null, undefined, { urls }), 150, 150)).toBe(true);
  });
});
