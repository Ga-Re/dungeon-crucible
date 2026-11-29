import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../grid';
import { copyRaster, pasteRaster, turnAngle, turnCells } from './clip';
import { cellOf, emptyTerrain, pointOf, setCells, setPoints, shownStack } from './terrain/state';

/** Copying and pasting the raster (E-96, Teil B §19.3). Cells of 100 px from 0, 0; four support points per cell. */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const rect = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });

describe('turning a paste', () => {
  it('mirrors first, then turns clockwise; angles turn with it', () => {
    expect(turnCells({ x: 1, y: 0 }, { rotation: 90, flip: false })).toEqual({ x: -0, y: 1 });
    expect(turnCells({ x: 1, y: 2 }, { rotation: 0, flip: true })).toEqual({ x: -1, y: 2 });
    expect(turnCells({ x: 1, y: 2 }, { rotation: 180, flip: false })).toEqual({ x: -1, y: -2 });
    expect(turnAngle(0, { rotation: 90, flip: false })).toBe(90);
    expect(turnAngle(30, { rotation: 0, flip: true })).toBe(150);
  });
});

describe('the raster of a selection', () => {
  it('a raised block copied at its corner, pasted turned onto a higher plateau: the same shape, steps relative', () => {
    // A block one step up over cells 2–4 × 2–3 (support points 8–16 × 8–12), inside a selection of cells 1–6 × 1–5.
    const pts: [number, number, number][] = [];
    for (let y = 8; y <= 12; y++) for (let x = 8; x <= 16; x++) pts.push([x, y, 1]);
    let t = setPoints(emptyTerrain(['temperate']), 'map', 'step', pts);
    const clip = copyRaster(shownStack(t, 'map', []), t.biomePalette, grid, [rect(100, 100, 600, 500)], { x: 1, y: 1 });
    // Points on the selection's edge count as outside on two sides: 20 × 16 support points.
    expect(clip.points.length).toBe(20 * 16);
    // A plateau two steps up round cell 20, 20.
    const plateau: [number, number, number][] = [];
    for (let y = 60; y <= 120; y++) for (let x = 60; x <= 120; x++) plateau.push([x, y, 2]);
    t = setPoints(t, 'map', 'step', plateau);
    t = pasteRaster(t, 'map', clip, { x: 20, y: 20 }, { rotation: 90, flip: false }, 0, 0).terrain;
    // Turned clockwise: the block (4–12 points right of the anchor, 4–8 down) lies 4–8 left, 4–12 down.
    expect(pointOf(t, 'map', 'step', 80 - 6, 80 + 8)).toBe(3);
    expect(pointOf(t, 'map', 'step', 80 - 2, 80 + 2)).toBe(2);
    expect(pointOf(t, 'map', 'step', 80 + 10, 80 + 9)).toBe(2);
    // A step offset raises the whole paste.
    const higher = pasteRaster(t, 'map', clip, { x: 20, y: 20 }, { rotation: 0, flip: false }, 1, 0).terrain;
    expect(pointOf(higher, 'map', 'step', 80 + 2, 80 + 2)).toBe(3);
  });

  it('biomes go by name: into another palette, added while there is room', () => {
    let t = setCells(emptyTerrain(['desert', 'winter']), 'map', 'biome2', [[2, 2, 255]]);
    t = setCells(t, 'map', 'biome1', [[2, 2, 0]]);
    const clip = copyRaster(shownStack(t, 'map', []), t.biomePalette, grid, [rect(100, 100, 400, 400)], { x: 1, y: 1 });
    const target = pasteRaster(emptyTerrain(['temperate']), 'map', clip, { x: 10, y: 10 }, { rotation: 0, flip: false }, 0, 0);
    expect(target.terrain.biomePalette).toEqual(['temperate', 'desert', 'winter']);
    expect(cellOf(target.terrain, 'map', 'biome3', 11, 11)).toBe(255);
    expect(target.paletteFull).toBe(false);
    const full = pasteRaster(emptyTerrain(['temperate', 'dungeon', 'swamp', 'desert']), 'map', clip, { x: 10, y: 10 }, { rotation: 0, flip: false }, 0, 0);
    expect(full.paletteFull).toBe(true);
  });

  it('a feather blends the fine height into what lies there towards the edge; steps stay hard', () => {
    const pts: [number, number, number][] = [];
    for (let y = 0; y <= 40; y++) for (let x = 0; x <= 40; x++) pts.push([x, y, 400]);
    // One step up everywhere but at the anchor.
    const src = setPoints(setPoints(emptyTerrain(['temperate']), 'map', 'relief', pts), 'map', 'step', pts.filter(([x, y]) => x || y).map(([x, y]) => [x, y, 1]));
    const clip = copyRaster(shownStack(src, 'map', []), src.biomePalette, grid, [rect(0, 0, 1000, 1000)], { x: 0, y: 0 });
    const out = pasteRaster(emptyTerrain(['temperate']), 'map', clip, { x: 0, y: 0 }, { rotation: 0, flip: false }, 0, 2).terrain;
    // The middle (5 cells from the edge) as copied; a quarter cell in an eighth; half a feather in: half.
    expect(pointOf(out, 'map', 'relief', 20, 20)).toBe(400);
    expect(pointOf(out, 'map', 'relief', 1, 20)).toBe(50);
    expect(pointOf(out, 'map', 'relief', 4, 20)).toBe(200);
    expect(pointOf(out, 'map', 'step', 1, 20)).toBe(1);
  });

  it('mirrored: a point and a cell right of the anchor land left of it, exactly on the grid', () => {
    let t = setPoints(emptyTerrain(['temperate', 'desert']), 'map', 'step', [[6, 4, 1]]);
    t = setCells(setCells(t, 'map', 'biome2', [[1, 1, 255]]), 'map', 'biome1', [[1, 1, 0]]);
    const clip = copyRaster(shownStack(t, 'map', []), t.biomePalette, grid, [rect(50, 50, 450, 450)], { x: 1, y: 1 });
    const out = pasteRaster(emptyTerrain(['temperate', 'desert']), 'map', clip, { x: 10, y: 10 }, { rotation: 0, flip: true }, 0, 0).terrain;
    // Support point 2 right of the anchor: 2 left; the cell right of the anchor (0): the cell left of it (−1).
    expect(pointOf(out, 'map', 'step', 38, 40)).toBe(1);
    expect(pointOf(out, 'map', 'step', 42, 40)).toBe(0);
    expect(cellOf(out, 'map', 'biome2', 9, 10)).toBe(255);
    expect(cellOf(out, 'map', 'biome2', 10, 10)).toBe(0);
  });
});

