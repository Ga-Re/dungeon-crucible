/**
 * The area an export covers (E-98): the map's, widened to whole cells of its grid, so the picture
 * starts on a grid corner and every VTT lays its grid right over it. A turned grid or cells that
 * are not square cannot be exported (VTTs know neither). Pure.
 */
import type { Point } from '../geometry';
import type { GridConfig } from '../grid';

export interface ExportArea {
  /** Top left (map px): a grid corner. */
  readonly x: number;
  readonly y: number;
  readonly cols: number;
  readonly rows: number;
  /** A cell's side (map px). */
  readonly cell: number;
  /** A cell's side in the picture (px). */
  readonly pxPerCell: number;
  /** The picture's size (px). */
  readonly width: number;
  readonly height: number;
}

export type AreaError = 'turnedGrid' | 'unevenCells' | 'empty';

/** Largest side WebP can hold. */
export const WEBP_MAX_SIDE = 16383;
/** Larger than this, many VTTs cannot load a picture: the export warns. */
export const VTT_WARN_SIDE = 8192;

export function exportArea(map: { readonly widthPx: number; readonly heightPx: number; readonly grid: GridConfig; readonly origin?: Point }, pxPerCell: number): ExportArea | { error: AreaError } {
  const g = map.grid;
  if (g.rotationDeg % 360 !== 0) return { error: 'turnedGrid' };
  if (Math.abs(g.cellWidth - g.cellHeight) > 1e-6) return { error: 'unevenCells' };
  const cell = g.cellWidth;
  const ox = map.origin?.x ?? 0;
  const oy = map.origin?.y ?? 0;
  if (map.widthPx <= 0 || map.heightPx <= 0 || cell <= 0 || pxPerCell <= 0) return { error: 'empty' };
  // Within a hair of a corner counts as on it (calibrated grids are not exact).
  const down = (v: number, o: number) => o + Math.floor((v - o) / cell + 1e-6) * cell;
  const up = (v: number, o: number) => o + Math.ceil((v - o) / cell - 1e-6) * cell;
  const x = down(ox, g.originX);
  const y = down(oy, g.originY);
  const cols = Math.round((up(ox + map.widthPx, g.originX) - x) / cell);
  const rows = Math.round((up(oy + map.heightPx, g.originY) - y) / cell);
  return { x, y, cols, rows, cell, pxPerCell, width: cols * pxPerCell, height: rows * pxPerCell };
}

/** A map point in the picture (px). */
export function toImage(area: ExportArea, p: Point): Point {
  const s = area.pxPerCell / area.cell;
  return { x: (p.x - area.x) * s, y: (p.y - area.y) * s };
}

/** A map point in cells from the picture's top left. */
export function toCells(area: ExportArea, p: Point): Point {
  return { x: (p.x - area.x) / area.cell, y: (p.y - area.y) / area.cell };
}

/** The format a picture of this size is written in: the one asked while it fits; `large`: above what VTTs take. */
export function imageFormatFor(width: number, height: number, asked: 'png' | 'webp'): { format: 'png' | 'webp'; large: boolean } {
  const side = Math.max(width, height);
  return { format: asked === 'webp' && side > WEBP_MAX_SIDE ? 'png' : asked, large: side > VTT_WARN_SIDE };
}
