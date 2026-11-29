import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from '../grid';
import { exportArea, imageFormatFor, toImage } from './area';

/** The area an export covers (E-98): the map's, widened to whole cells, so the picture starts on a grid corner. */
const grid = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 30, originY: 40 };

describe('export area', () => {
  it('widens the map to whole cells of its grid and scales to the pixels per cell asked', () => {
    const a = exportArea({ widthPx: 1000, heightPx: 500, grid }, 256);
    if (!('cols' in a)) throw new Error(a.error);
    // The cells from x −70 (corner 30 − 100) to 1030, y −60 to 540.
    expect(a).toMatchObject({ x: -70, y: -60, cols: 11, rows: 6, cell: 100, pxPerCell: 256, width: 11 * 256, height: 6 * 256 });
    expect(toImage(a, { x: 30, y: 40 })).toEqual({ x: 256, y: 256 });
  });

  it('starts at a drawn map\'s origin', () => {
    const a = exportArea({ widthPx: 400, heightPx: 400, grid: { ...grid, originX: 0, originY: 0 }, origin: { x: -200, y: -200 } }, 100);
    expect(a).toMatchObject({ x: -200, y: -200, cols: 4, rows: 4 });
  });

  it('refuses a turned grid and cells that are not square', () => {
    expect(exportArea({ widthPx: 100, heightPx: 100, grid: { ...grid, rotationDeg: 10 } }, 100)).toEqual({ error: 'turnedGrid' });
    expect(exportArea({ widthPx: 100, heightPx: 100, grid: { ...grid, cellHeight: 90 } }, 100)).toEqual({ error: 'unevenCells' });
  });

  it('picks the picture format by size: WebP while it fits, else PNG; warns above what VTTs take', () => {
    expect(imageFormatFor(8000, 6000, 'webp')).toEqual({ format: 'webp', large: false });
    expect(imageFormatFor(9000, 6000, 'webp')).toEqual({ format: 'webp', large: true });
    expect(imageFormatFor(20000, 6000, 'webp')).toEqual({ format: 'png', large: true });
    expect(imageFormatFor(100, 100, 'png')).toEqual({ format: 'png', large: false });
  });
});
