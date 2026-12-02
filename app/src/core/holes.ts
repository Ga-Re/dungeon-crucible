/**
 * Holes in a storey (DC-160, E-109): where nothing is built on it – its picture see-through –, the TV
 * shows the storey below, and figures standing there below. A storey's picture, scaled down, as a
 * mask of where it is see-through. Pure.
 */

import { union } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import type { Polygon } from './poly/types';

/** A storey picture's opacity, one byte a pixel, stretched over the map. */
export interface HoleMask {
  readonly width: number;
  readonly height: number;
  readonly alpha: Uint8Array | Uint8ClampedArray;
}

/** Below this opacity a pixel counts as a hole. */
const SEE_THROUGH = 128;

/** Whether `p` lies on one of `assets` (centred, `rotation` degrees): above, a placed asset counts as built (DC-179). */
export function onAsset(assets: readonly { x: number; y: number; width: number; height: number; rotation: number }[], p: { x: number; y: number }): boolean {
  return assets.some((a) => {
    const r = (-a.rotation * Math.PI) / 180;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const lx = dx * Math.cos(r) - dy * Math.sin(r);
    const ly = dx * Math.sin(r) + dy * Math.cos(r);
    return Math.abs(lx) <= a.width / 2 && Math.abs(ly) <= a.height / 2;
  });
}

/** Whether `p` (map px; the map `mapW` × `mapH`) lies in a hole of `mask`; off the map: no. */
export function inHole(mask: HoleMask, mapW: number, mapH: number, p: { x: number; y: number }): boolean {
  if (!(mapW > 0 && mapH > 0) || p.x < 0 || p.y < 0 || p.x >= mapW || p.y >= mapH) return false;
  const x = Math.min(mask.width - 1, Math.floor((p.x / mapW) * mask.width));
  const y = Math.min(mask.height - 1, Math.floor((p.y / mapH) * mask.height));
  return (mask.alpha[y * mask.width + x] ?? 255) < SEE_THROUGH;
}

/**
 * The holes of `mask` as areas (map px; the map `mapW` × `mapH`), worked out on a coarser grid of
 * `step` mask pixels: rows of hole cells as rectangles, rectangles of the same columns one under
 * the other joined, then all united. For what must stay inside the holes exactly enough – a light
 * from below (DC-179).
 */
export function holeAreas(mask: HoleMask, mapW: number, mapH: number, step = 2): Polygon[] {
  const cols = Math.ceil(mask.width / step);
  const rows = Math.ceil(mask.height / step);
  const sx = mapW / mask.width;
  const sy = mapH / mask.height;
  // A coarse cell is a hole when most of its pixels are.
  const hole = (cx: number, cy: number) => {
    let n = 0;
    let h = 0;
    for (let y = cy * step; y < Math.min(mask.height, (cy + 1) * step); y++) {
      for (let x = cx * step; x < Math.min(mask.width, (cx + 1) * step); x++) {
        n++;
        if ((mask.alpha[y * mask.width + x] ?? 255) < SEE_THROUGH) h++;
      }
    }
    return h * 2 > n;
  };
  // Runs per row, carried down while the next row has the same run.
  const open = new Map<string, { x0: number; x1: number; y0: number }>();
  const rects: Polygon[] = [];
  const close = (r: { x0: number; x1: number; y0: number }, y1: number) => {
    const [l, t, rr, b] = [r.x0 * step * sx, r.y0 * step * sy, Math.min(mask.width, r.x1 * step) * sx, Math.min(mask.height, y1 * step) * sy];
    rects.push({ outer: [[l, t], [rr, t], [rr, b], [l, b]], holes: [] });
  };
  for (let y = 0; y <= rows; y++) {
    const runs = new Set<string>();
    if (y < rows) {
      for (let x = 0; x < cols; ) {
        if (!hole(x, y)) {
          x++;
          continue;
        }
        let e = x;
        while (e < cols && hole(e, y)) e++;
        const key = `${x}:${e}`;
        runs.add(key);
        if (!open.has(key)) open.set(key, { x0: x, x1: e, y0: y });
        x = e;
      }
    }
    for (const [key, r] of open) {
      if (runs.has(key)) continue;
      close(r, y);
      open.delete(key);
    }
  }
  if (!rects.length) return [];
  return fromClip(union(asGeom([rects[0]!]), ...rects.slice(1).map((r) => asGeom([r]))));
}
