import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from './grid';
import { addShape, areaBounds, moveVertex, normalizeShape, partFromDrag, partFromPoints, vertexAt, areaContains, distanceToArea, labelPoint, subtractShape } from './areas';
import { rectPolygon } from './fogModel';

const square = (x: number, y: number, s: number) => rectPolygon(x, y, x + s, y + s);

describe('area shapes', () => {
  it('adds overlapping shapes into one part, separate ones as more parts', () => {
    const joined = addShape([square(0, 0, 10)], square(5, 0, 10));
    expect(joined).toHaveLength(1);
    expect(areaBounds(joined)).toEqual({ x: 0, y: 0, w: 15, h: 10 });
    expect(addShape(joined, square(100, 100, 5))).toHaveLength(2);
  });

  it('subtracts a shape, leaving a hole when inside', () => {
    const holed = subtractShape([square(0, 0, 30)], square(10, 10, 10));
    expect(holed).toHaveLength(1);
    expect(holed[0]!.holes).toHaveLength(1);
    expect(areaContains(holed, { x: 15, y: 15 })).toBe(false);
    expect(areaContains(holed, { x: 5, y: 5 })).toBe(true);
    expect(subtractShape([square(0, 0, 10)], square(-5, -5, 30))).toEqual([]);
  });

  it('distance to an area: 0 inside, else to the nearest edge', () => {
    const shape = [square(0, 0, 10)];
    expect(distanceToArea(shape, { x: 5, y: 5 })).toBe(0);
    expect(distanceToArea(shape, { x: 13, y: 5 })).toBe(3);
    expect(distanceToArea(shape, { x: 13, y: 14 })).toBe(5);
  });

  it('a label point lies inside the area, near its top left, never in a hole', () => {
    expect(labelPoint([square(0, 0, 100)])).toEqual({ x: 10, y: 9 });
    const ring = subtractShape([square(0, 0, 100)], square(5, 5, 90));
    const p = labelPoint(ring);
    expect(areaContains(ring, p)).toBe(true);
    // An L shape whose bounding box corner is outside it.
    const l = addShape([rectPolygon(50, 0, 100, 100)], rectPolygon(0, 50, 100, 100));
    expect(areaContains(l, labelPoint(l))).toBe(true);
  });
});

describe('drawing an area part', () => {
  const grid = { ...DEFAULT_GRID, cellWidth: 10, cellHeight: 10 };

  it('a rectangle snaps its corners to the grid; without a grid it stays free', () => {
    expect(partFromDrag('rect', { x: 3, y: 4 }, { x: 27, y: 36 }, grid)).toEqual(rectPolygon(0, 0, 30, 40));
    expect(partFromDrag('rect', { x: 3, y: 4 }, { x: 27, y: 36 }, null)).toEqual(rectPolygon(3, 4, 27, 36));
  });

  it('an ellipse fills its snapped box; too small parts give nothing', () => {
    const e = partFromDrag('ellipse', { x: 1, y: 1 }, { x: 39, y: 19 }, grid)!;
    expect(areaBounds([e])).toEqual({ x: 0, y: 0, w: 40, h: 20 });
    expect(partFromDrag('rect', { x: 1, y: 1 }, { x: 4, y: 4 }, grid)).toBeNull();
  });

  it('a polygon snaps its points (repeated ones dropped); a lasso stays free', () => {
    const pts = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 29, y: 1 }, { x: 31, y: 18 }];
    expect(partFromPoints('polygon', pts, grid)?.outer).toEqual([[0, 0], [30, 0], [30, 20]]);
    expect(partFromPoints('lasso', pts, grid)?.outer).toEqual([[1, 1], [2, 2], [29, 1], [31, 18]]);
    expect(partFromPoints('polygon', [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }], grid)).toBeNull();
  });
});

describe('editing corners', () => {
  it('finds the corner near a point and moves it', () => {
    const shape = [rectPolygon(0, 0, 100, 100)];
    const at = vertexAt(shape, { x: 98, y: 3 }, 6)!;
    expect(at).toMatchObject({ part: 0, ring: 0 });
    expect(shape[0]!.outer[at.index]).toEqual([100, 0]);
    expect(vertexAt(shape, { x: 50, y: 50 }, 6)).toBeNull();
    const moved = moveVertex(shape, at, { x: 120, y: -10 });
    expect(moved[0]!.outer[at.index]).toEqual([120, -10]);
    expect(shape[0]!.outer[at.index]).toEqual([100, 0]);
  });

  it('a moved corner that crosses edges is cleaned up into a valid shape', () => {
    // Pulling a corner across the square makes a bow tie; cleaning gives two triangles.
    const bow = moveVertex([rectPolygon(0, 0, 100, 100)], vertexAt([rectPolygon(0, 0, 100, 100)], { x: 100, y: 0 }, 1)!, { x: -50, y: 100 });
    const clean = normalizeShape(bow);
    expect(clean.length).toBeGreaterThanOrEqual(1);
    for (const p of clean) expect(p.outer.length).toBeGreaterThanOrEqual(3);
    expect(normalizeShape([rectPolygon(0, 0, 10, 10)])).toHaveLength(1);
  });
});
