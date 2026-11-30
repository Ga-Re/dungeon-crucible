import { describe, expect, it } from 'vitest';
import { combineSelection, segmentPiecesIn, turnCells, turnPlacement } from './clip';

/** Copying and pasting in the Map Forge (E-96, E-99): turns, the selection, and walls cut at its edge. */
const rect = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });

describe('turning a paste', () => {
  it('mirrors first, then turns clockwise; pictures turn with it', () => {
    expect(turnCells({ x: 1, y: 0 }, { rotation: 90, flip: false })).toEqual({ x: -0, y: 1 });
    expect(turnCells({ x: 1, y: 2 }, { rotation: 0, flip: true })).toEqual({ x: -1, y: 2 });
    expect(turnCells({ x: 1, y: 2 }, { rotation: 180, flip: false })).toEqual({ x: -1, y: -2 });
    expect(turnPlacement(30, false, { rotation: 90, flip: true })).toEqual({ rotation: 60, flip: true });
  });
});

describe('the selection', () => {
  it('a new area takes its place, Shift adds, Alt takes away', () => {
    const a = [rect(0, 0, 100, 100)];
    expect(combineSelection(a, [rect(200, 0, 300, 100)], 'replace')).toEqual([rect(200, 0, 300, 100)]);
    expect(combineSelection(a, [rect(100, 0, 200, 100)], 'add')).toHaveLength(1);
    expect(combineSelection(a, [rect(0, 0, 100, 100)], 'subtract')).toEqual([]);
    expect(combineSelection([], a, 'subtract')).toEqual([]);
  });

  it('a wall is cut at its edge; pieces outside are left out, a hole cuts it in two', () => {
    const ring = [{ ...rect(0, 0, 300, 100), holes: [rect(100, 0, 200, 100).outer] }];
    const pieces = segmentPiecesIn({ x: -50, y: 50 }, { x: 350, y: 50 }, ring);
    expect(pieces.map(([a, b]) => [a.x, b.x])).toEqual([[0, 100], [200, 300]]);
    expect(segmentPiecesIn({ x: 400, y: 0 }, { x: 500, y: 0 }, ring)).toEqual([]);
  });
});
