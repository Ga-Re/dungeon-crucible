/**
 * A storey's cave (DC-155, E-108), as Dungeondraft's cave tool: a painted mask, 8 texels a cell like
 * the painted ground, saying where the rock is dug out. The look (rock, floor, edge) is the storey's
 * `cave`; what is drawn – rock, its band round the cave, edge and sight walls – comes from the mask.
 * Pure: the mask is an RGBA buffer, the dug share in R (0 rock … 255 dug), how far the rock band
 * reaches in G (computed, see `computeBand`), A full.
 */
import { TERRAIN_TEXELS_PER_CELL } from './terrain';
import type { Point } from './geometry';

/** Texels of the mask per grid cell (as the painted ground's). */
export const CAVE_TEXELS_PER_CELL = TERRAIN_TEXELS_PER_CELL;

export interface CaveMask {
  readonly width: number;
  readonly height: number;
  /** RGBA, 0…255: R dug, G rock band, B unused, A 255. */
  readonly data: Uint8ClampedArray;
}

/** The mask file of storey `storey` in its map's folder. */
export function caveFileName(storey: string): string {
  return `${storey}.cave.png`;
}

/** A mask with nothing dug: all rock. */
export function emptyCave(width: number, height: number): CaveMask {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}

/** A copy (for undo: a stroke paints on a fresh copy). */
export function copyCave(m: CaveMask): CaveMask {
  return { width: m.width, height: m.height, data: new Uint8ClampedArray(m.data) };
}

/** How much is dug at texel (x, y), 0…255. */
export function dugAt(m: CaveMask, x: number, y: number): number {
  return m.data[(y * m.width + x) * 4]!;
}

/** Whether anything is dug. */
export function anyDug(m: CaveMask): boolean {
  for (let i = 0; i < m.data.length; i += 4) if (m.data[i]! > 0) return true;
  return false;
}

/** Sets texel `i`'s dug share toward `cover` (0…1): digging only adds, filling only takes away. */
function apply(m: CaveMask, i: number, cover: number, dig: boolean): boolean {
  const j = i * 4;
  const v = m.data[j]!;
  const next = dig ? Math.max(v, Math.round(cover * 255)) : Math.min(v, Math.round((1 - cover) * 255));
  if (next === v) return false;
  m.data[j] = next;
  return true;
}

/**
 * One dab of the brush, in place: a disc of `radius` texels at (x, y) dug out (or, `dig` false, filled
 * back with rock), its rim one texel soft. Returns whether anything changed.
 */
export function paintCave(m: CaveMask, dab: { x: number; y: number; radius: number }, dig: boolean): boolean {
  const r = Math.max(0.5, dab.radius);
  const x0 = Math.max(0, Math.floor(dab.x - r - 1));
  const x1 = Math.min(m.width - 1, Math.ceil(dab.x + r + 1));
  const y0 = Math.max(0, Math.floor(dab.y - r - 1));
  const y1 = Math.min(m.height - 1, Math.ceil(dab.y + r + 1));
  let changed = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const cover = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x + 0.5 - dab.x, y + 0.5 - dab.y)));
      if (cover > 0 && apply(m, y * m.width + x, cover, dig)) changed = true;
    }
  }
  return changed;
}

/** Whether texel centre `p` lies inside `rings` (even-odd: a ring inside another is a hole). */
function inside(rings: readonly (readonly Point[])[], p: Point): boolean {
  let odd = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!;
      const b = ring[j]!;
      if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
    }
  }
  return odd;
}

/**
 * A shape (rectangle, ellipse, polygon – its rings in texels) dug out or, `dig` false, filled back, in
 * place; its edge sampled four times a texel, so it is soft by one texel. Returns whether anything changed.
 */
export function paintCaveShape(m: CaveMask, rings: readonly (readonly Point[])[], dig: boolean): boolean {
  const all = rings.flat();
  if (!all.length) return false;
  const x0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p.x))));
  const x1 = Math.min(m.width - 1, Math.ceil(Math.max(...all.map((p) => p.x))));
  const y0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p.y))));
  const y1 = Math.min(m.height - 1, Math.ceil(Math.max(...all.map((p) => p.y))));
  let changed = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let n = 0;
      for (const [sx, sy] of SUBSAMPLES) if (inside(rings, { x: x + sx, y: y + sy })) n++;
      if (n && apply(m, y * m.width + x, n / SUBSAMPLES.length, dig)) changed = true;
    }
  }
  return changed;
}

const SUBSAMPLES: readonly [number, number][] = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];

/**
 * The rock band round the cave (`rock: band`), into G in place: full within `bandTexels` of a dug
 * texel (half dug or more), fading out over two texels beyond – a chamfer distance, two passes.
 */
export function computeBand(m: CaveMask, bandTexels: number): void {
  const { width: w, height: h, data } = m;
  const far = 1e9;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = data[i * 4]! >= 128 ? 0 : far;
  const D = 1;
  const DD = Math.SQRT2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let d = dist[i]!;
      if (x > 0) d = Math.min(d, dist[i - 1]! + D);
      if (y > 0) {
        d = Math.min(d, dist[i - w]! + D);
        if (x > 0) d = Math.min(d, dist[i - w - 1]! + DD);
        if (x < w - 1) d = Math.min(d, dist[i - w + 1]! + DD);
      }
      dist[i] = d;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      let d = dist[i]!;
      if (x < w - 1) d = Math.min(d, dist[i + 1]! + D);
      if (y < h - 1) {
        d = Math.min(d, dist[i + w]! + D);
        if (x < w - 1) d = Math.min(d, dist[i + w + 1]! + DD);
        if (x > 0) d = Math.min(d, dist[i + w - 1]! + DD);
      }
      dist[i] = d;
    }
  }
  for (let i = 0; i < w * h; i++) data[i * 4 + 1] = Math.round(255 * Math.max(0, Math.min(1, (bandTexels + 2 - dist[i]!) / 2)));
}

/** The mask as written (R dug, the band left out, so a file never holds what is computed). */
export function caveFileData(m: CaveMask): Uint8ClampedArray {
  const out = new Uint8ClampedArray(m.data.length);
  for (let i = 0; i < out.length; i += 4) {
    const v = m.data[i]!;
    out[i] = v;
    out[i + 1] = v;
    out[i + 2] = v;
    out[i + 3] = 255;
  }
  return out;
}

/** A mask from a file's pixels (`width` × `height`, RGBA): its R channel, the band to be computed. */
export function caveFromFile(width: number, height: number, rgba: Uint8ClampedArray | Uint8Array): CaveMask {
  const m = emptyCave(width, height);
  for (let i = 0; i < width * height; i++) m.data[i * 4] = rgba[i * 4]!;
  return m;
}
