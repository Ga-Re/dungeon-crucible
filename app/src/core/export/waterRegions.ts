/**
 * Regions of water for an export (E-98, E-93, Teil B §12.5): where it is deep – standing water 5 ft
 * or more (one swims) – and where it rushes – flowing water fast enough to sweep one along. The app
 * does not stop movement in water; a VTT can, by these regions. Outlines in map px round the support
 * points; specks smaller than a cell are left out. Pure.
 */
import { fromCellSpace, type GridConfig } from '../grid';
import { BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from '../build/terrain/block';
import { FLOW_DEPTH_FT, reader, WATER_ON, type FoundWater } from '../build/terrain/water';
import { maskOutlines, type Outline } from './outline';

/** Standing water this deep or deeper (ft) is deep: one swims. */
export const DEEP_FT = 5;
/** Flowing water this fast or faster (0–1, as the flow gives it) rushes. */
export const RUSHING_SPEED = 0.6;

export interface WaterPoint {
  readonly depthFt: number;
  readonly flowing: boolean;
  /** 0–1. */
  readonly speed: number;
}

export interface WaterRegion {
  readonly kind: 'deep' | 'rushing';
  readonly outlines: Outline[];
}

/**
 * The regions in support points `x0…x0+width`, `y0…y0+height` (`subdivisions` a cell); `at` gives
 * the water at a support point, none where dry.
 */
export function waterRegions(points: { readonly x0: number; readonly y0: number; readonly width: number; readonly height: number; at(px: number, py: number): WaterPoint | null }, subdivisions: number, grid: GridConfig): WaterRegion[] {
  const kinds: { kind: WaterRegion['kind']; is: (w: WaterPoint) => boolean }[] = [
    { kind: 'deep', is: (w) => !w.flowing && w.depthFt >= DEEP_FT },
    { kind: 'rushing', is: (w) => w.flowing && w.speed >= RUSHING_SPEED },
  ];
  const out: WaterRegion[] = [];
  for (const { kind, is } of kinds) {
    const mask = { width: points.width, height: points.height, at: (x: number, y: number) => { const w = points.at(points.x0 + x, points.y0 + y); return !!w && is(w); } };
    const outlines = maskOutlines(mask, 0.6, subdivisions * subdivisions).map((o) => ({
      hole: o.hole,
      points: o.points.map((p) => fromCellSpace(grid, { x: (points.x0 + p.x) / subdivisions, y: (points.y0 + p.y) / subdivisions })),
    }));
    if (outlines.length) out.push({ kind, outlines });
  }
  return out;
}

/** The regions of the water `found` in `blocks` (terrain steps of `stepFt`). */
export function blockWaterRegions(blocks: ReadonlyMap<string, RasterBlock>, stepFt: number, found: FoundWater, grid: GridConfig): WaterRegion[] {
  if (!blocks.size || !found.bodies.length) return [];
  const read = reader({ blocks, missingIsUnknown: false }, stepFt);
  const keys = [...blocks.keys()].map((k) => k.split('_').map(Number) as [number, number]);
  const bx0 = Math.min(...keys.map((k) => k[0]));
  const by0 = Math.min(...keys.map((k) => k[1]));
  const bx1 = Math.max(...keys.map((k) => k[0])) + 1;
  const by1 = Math.max(...keys.map((k) => k[1])) + 1;
  const at = (px: number, py: number): WaterPoint | null => {
    const p = read(px, py);
    const body = p && p.water >= WATER_ON ? found.at(px, py) : null;
    if (!p || !body) return null;
    const depthFt = body.flowing || body.levelFt === null ? FLOW_DEPTH_FT : Math.max(0, body.levelFt - p.h);
    return { depthFt, flowing: body.flowing, speed: found.flow(px, py)?.[2] ?? 0 };
  };
  return waterRegions({ x0: bx0 * BLOCK_POINTS, y0: by0 * BLOCK_POINTS, width: (bx1 - bx0) * BLOCK_POINTS, height: (by1 - by0) * BLOCK_POINTS, at }, SUBDIVISIONS, grid);
}
