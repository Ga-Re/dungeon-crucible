import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { rectPolygon } from './fogModel';
import {
  addPattern, bendThrough, cutPatterns, edgeAt, freeformOutline, freeformPart, insertVertex, paintPattern, patternAt, removeVertex,
  PATTERN_LAYER, type PatternLook,
} from './patterns';
import { ringArea } from './poly/shapes';
import type { Pattern } from './sidecar';

/** Pattern areas (E-102, DC-147), as Dungeondraft's pattern tool with our additions. */
const look: PatternLook = { texture: 'pack:Grundset/patterns/floor-stone.webp', rotation: 0, opacity: 1, outline: false, softEdge: 0 };
const wood: PatternLook = { ...look, texture: 'pack:Grundset/patterns/floor-wood.webp' };
const area = (ps: readonly Pattern[]) => ps.reduce((n, p) => n + p.shape.reduce((m, poly) => m + Math.abs(ringArea(poly.outer)) - poly.holes.reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0), 0);

describe('drawing patterns', () => {
  it('a shape is a new pattern on top, on the one layer there is, with its look', () => {
    const ps = addPattern(addPattern([], rectPolygon(0, 0, 100, 100), look, 'p1'), rectPolygon(50, 50, 150, 150), { ...wood, color: '#aa8844', rotation: 45 }, 'p2');
    expect(ps.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(ps[1]).toMatchObject({ drawLayer: PATTERN_LAYER, texture: wood.texture, color: '#aa8844', rotation: 45, opacity: 1, outline: false, softEdge: 0 });
    expect(ps[0]).not.toHaveProperty('color');
    expect(patternAt(ps, { x: 75, y: 75 }, areaContains)?.id).toBe('p2');
    expect(patternAt(ps, { x: 10, y: 10 }, areaContains)?.id).toBe('p1');
    expect(patternAt(ps, { x: 500, y: 10 }, areaContains)).toBeNull();
  });

  it('a brush stroke melts with touching patterns of the same look, not with others', () => {
    let ps = addPattern([], rectPolygon(0, 0, 100, 100), look, 'p1');
    ps = addPattern(ps, rectPolygon(300, 0, 400, 100), look, 'p2');
    ps = addPattern(ps, rectPolygon(0, 200, 100, 300), wood, 'p3');
    // Touches p1 and p2 (same look) and p3 (other look).
    const { patterns: melted, id } = paintPattern(ps, rectPolygon(50, 40, 350, 250), look, 'p4');
    expect(melted.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(id).toBe('p2');
    expect(melted[0]!.shape).toHaveLength(1);
    expect(area([melted[0]!])).toBe(10000 + 10000 + 300 * 210 - 50 * 60 - 50 * 60);
    // Touching none: a new pattern.
    expect(paintPattern(ps, rectPolygon(1000, 1000, 1100, 1100), look, 'p5').patterns.map((p) => p.id)).toEqual(['p1', 'p2', 'p3', 'p5']);
  });

  it('Alt cuts holes into every pattern it touches; what is cut away entirely goes', () => {
    let ps = addPattern([], rectPolygon(0, 0, 100, 100), look, 'p1');
    ps = addPattern(ps, rectPolygon(0, 0, 100, 100), wood, 'p2');
    ps = addPattern(ps, rectPolygon(200, 0, 220, 20), wood, 'p3');
    const cut = cutPatterns(ps, rectPolygon(40, 40, 60, 60));
    expect(cut.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
    expect(cut[0]!.shape[0]!.holes).toHaveLength(1);
    expect(cut[1]!.shape[0]!.holes).toHaveLength(1);
    expect(cut[2]).toBe(ps[2]);
    expect(cutPatterns(ps, rectPolygon(190, -10, 230, 30)).map((p) => p.id)).toEqual(['p1', 'p2']);
  });
});

describe('freeform shapes', () => {
  it('straight lines are the points; a bent line bows through the point it was bent to', () => {
    expect(freeformOutline([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }])).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]);
    const bend = bendThrough({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: -30 });
    const line = freeformOutline([{ x: 0, y: 0 }, { x: 100, y: 0, bend }]);
    expect(line.at(-1)).toEqual({ x: 100, y: 0 });
    const middle = line.reduce((a, p) => (Math.abs(p.x - 50) < Math.abs(a.x - 50) ? p : a));
    expect(middle.y).toBeCloseTo(-30, 0);
  });

  it('a shape needs three points; one that crosses itself stays one valid part', () => {
    expect(freeformPart([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toBeNull();
    expect(freeformPart([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 100 }])!.outer).toHaveLength(3);
    const bow = freeformPart([{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 100, y: 0 }, { x: 0, y: 100 }]);
    expect(bow).not.toBeNull();
  });
});

describe('editing points', () => {
  const square = [rectPolygon(0, 0, 100, 100)];

  it('a click on an edge adds a corner there; a corner removed; a ring of two corners goes', () => {
    const edge = edgeAt(square, { x: 50, y: 2 }, 5)!;
    expect(edge.point.y).toBe(0);
    const five = insertVertex(square, edge.at, edge.point);
    expect(five[0]!.outer).toHaveLength(5);
    expect(five[0]!.outer).toContainEqual([50, 0]);
    expect(removeVertex(five, { part: 0, ring: 0, index: edge.at.index })[0]!.outer).toEqual(square[0]!.outer);
    const tri = removeVertex(square, { part: 0, ring: 0, index: 0 });
    expect(tri[0]!.outer).toHaveLength(3);
    expect(removeVertex(tri, { part: 0, ring: 0, index: 0 })).toEqual([]);
    expect(edgeAt(square, { x: 50, y: 50 }, 5)).toBeNull();
  });
});
