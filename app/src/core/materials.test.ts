import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { addMaterial, cutMaterials, materialEdgeRings, materialFill, sameMaterialLook, type MaterialLook } from './materials';
import { ringArea } from './poly/shapes';
import type { Material } from './sidecar';

const look: MaterialLook = { fill: 'pack:p/dirt.webp', rotation: 0, opacity: 1, softEdge: 0, edge: 'pack:p/edge.webp', edgeWidth: 20, edgeSide: 'center' };
const area = (ms: readonly Material[]) => ms.flatMap((m) => m.shape).reduce((n, p) => n + ringArea(p.outer) - p.holes.reduce((h, r) => h + ringArea(r), 0), 0);

describe('materials (DC-161)', () => {
  it('without an edge, its width and side do not part two looks; a shape too small to keep makes none', () => {
    const plain = { ...look, edge: null, edgeWidth: 0 };
    expect(sameMaterialLook({ ...plain, edgeWidth: 35, edgeSide: 'outside' }, plain)).toBe(true);
    expect(sameMaterialLook({ ...look, edgeWidth: 35 }, look)).toBe(false);
    expect(addMaterial([], { outer: [[0, 0], [0.2, 0], [0.4, 0]], holes: [] }, look, 'm1')).toEqual([]);
  });

  it('the strip runs the same way round however the shape was drawn: the material on its left (a cliff\u2019s top points into the rise)', () => {
    const square = rectPolygon(0, 0, 200, 200).outer;
    const signed = (r: readonly (readonly [number, number])[]) => r.reduce((a, p, i) => a + p[0] * r[(i + 1) % r.length]![1] - r[(i + 1) % r.length]![0] * p[1], 0);
    for (const outer of [square, [...square].reverse()]) {
      for (const hole of [rectPolygon(50, 50, 150, 150).outer, [...rectPolygon(50, 50, 150, 150).outer].reverse()]) {
        const [o, h] = materialEdgeRings({ id: 'm1', shape: [{ outer, holes: [hole] }], ...look, edgeWidth: 20, edgeSide: 'inside' });
        expect(signed(o!)).toBeLessThan(0);
        expect(signed(h!)).toBeGreaterThan(0);
      }
    }
  });

  it('a hole\u2019s edge runs the other way; a part narrower than the strip has none inside', () => {
    const ring: Material = { id: 'm1', shape: [{ outer: rectPolygon(0, 0, 200, 200).outer, holes: [rectPolygon(50, 50, 150, 150).outer] }], ...look, edgeWidth: 20, edgeSide: 'outside' };
    const [outer, hole] = materialEdgeRings(ring);
    // Out: the outline grows, the hole shrinks (both away from the material).
    expect(ringArea(outer!)).toBeCloseTo(220 * 220);
    expect(ringArea(hole!)).toBeCloseTo(80 * 80);
    const [inOuter, inHole] = materialEdgeRings({ ...ring, edgeSide: 'inside' });
    expect(ringArea(inOuter!)).toBeCloseTo(180 * 180);
    expect(ringArea(inHole!)).toBeCloseTo(120 * 120);
    const thin: Material = { ...ring, shape: [rectPolygon(0, 0, 200, 15)], edgeSide: 'inside' };
    expect(materialEdgeRings(thin)).toEqual([]);
  });

  it('a shape of the same look melts into what it meets; another look lies on top', () => {
    let ms = addMaterial([], rectPolygon(0, 0, 100, 100), look, 'm1');
    ms = addMaterial(ms, rectPolygon(50, 0, 150, 100), look, 'm2');
    expect(ms.map((m) => m.id)).toEqual(['m1']);
    expect(area(ms)).toBeCloseTo(15000);
    ms = addMaterial(ms, rectPolygon(0, 0, 50, 50), { ...look, fill: 'pack:p/grass.webp' }, 'm3');
    expect(ms.map((m) => m.id)).toEqual(['m1', 'm3']);
    expect(sameMaterialLook(ms[0]!, look)).toBe(true);
  });

  it('Alt cuts out; one locked in the editor is spared; one with nothing left goes', () => {
    const ms = addMaterial([], rectPolygon(0, 0, 100, 100), look, 'm1');
    expect(area(cutMaterials(ms, rectPolygon(0, 0, 50, 100)))).toBeCloseTo(5000);
    expect(cutMaterials(ms, rectPolygon(-10, -10, 110, 110))).toEqual([]);
    const locked = [{ ...ms[0]!, locked: true }];
    expect(cutMaterials(locked, rectPolygon(0, 0, 50, 100))).toBe(locked);
    expect(addMaterial(locked, rectPolygon(50, 0, 150, 100), look, 'm2').map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('its fill is a pattern of its look; its edge runs along the outline, out, centred or in', () => {
    const m: Material = { id: 'm1', shape: [rectPolygon(0, 0, 100, 100)], ...look, color: '#ff0000', softEdge: 10 };
    expect(materialFill(m)).toMatchObject({ id: 'm1~fill', texture: look.fill, color: '#ff0000', softEdge: 10, outline: false });
    const side = (edgeSide: Material['edgeSide']) => ringArea(materialEdgeRings({ ...m, edgeSide })[0]!);
    expect(side('center')).toBeCloseTo(10000);
    expect(side('outside')).toBeCloseTo(120 * 120);
    expect(side('inside')).toBeCloseTo(80 * 80);
    expect(materialEdgeRings({ ...m, edge: null })).toEqual([]);
  });
});
