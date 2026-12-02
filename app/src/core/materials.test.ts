import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { addMaterial, cutMaterials, materialEdgeRings, materialFill, sameMaterialLook, type MaterialLook } from './materials';
import { ringArea } from './poly/shapes';
import type { Material } from './sidecar';

const look: MaterialLook = { fill: 'pack:p/dirt.webp', rotation: 0, opacity: 1, softEdge: 0, edge: 'pack:p/edge.webp', edgeWidth: 20, edgeSide: 'center' };
const area = (ms: readonly Material[]) => ms.flatMap((m) => m.shape).reduce((n, p) => n + ringArea(p.outer) - p.holes.reduce((h, r) => h + ringArea(r), 0), 0);

describe('materials (DC-161)', () => {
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
