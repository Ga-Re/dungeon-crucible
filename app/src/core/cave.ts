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

/**
 * A shape (rectangle, ellipse, polygon – its rings in texels; a ring inside another is a hole) dug out
 * or, `dig` false, filled back, in place; its edge sampled four times a texel (two rows, two columns),
 * so it is soft by one texel – row by row, where each sample row crosses the rings. Returns whether
 * anything changed.
 */
export function paintCaveShape(m: CaveMask, rings: readonly (readonly Point[])[], dig: boolean): boolean {
  const all = rings.flat();
  if (!all.length) return false;
  const y0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p.y))));
  const y1 = Math.min(m.height - 1, Math.ceil(Math.max(...all.map((p) => p.y))));
  const count = new Uint8Array(m.width);
  let changed = false;
  for (let y = y0; y <= y1; y++) {
    count.fill(0);
    let lo = m.width;
    let hi = -1;
    for (const sy of [y + 0.25, y + 0.75]) {
      // Where this sample row crosses the rings, in order: inside between each pair (even-odd).
      const xs: number[] = [];
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const a = ring[i]!;
          const b = ring[j]!;
          if (a.y > sy !== b.y > sy) xs.push(a.x + ((sy - a.y) * (b.x - a.x)) / (b.y - a.y));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        // The sample columns x + 0.25 and x + 0.75 that lie inside [xs[k], xs[k+1]).
        for (const off of [0.25, 0.75]) {
          const from = Math.max(0, Math.ceil(xs[k]! - off));
          const to = Math.min(m.width - 1, Math.ceil(xs[k + 1]! - off) - 1);
          for (let x = from; x <= to; x++) count[x]!++;
          if (from <= to) {
            lo = Math.min(lo, from);
            hi = Math.max(hi, to);
          }
        }
      }
    }
    for (let x = lo; x <= hi; x++) if (count[x]! && apply(m, y * m.width + x, count[x]! / 4, dig)) changed = true;
  }
  return changed;
}

/**
 * Where no rock is, into A in place (255: none, 0: rock): dug, or – with rock only in a band
 * (`all` false) – beyond the band (G, worked out before). What falls on the ground but not on the
 * rock is cut by it: the shadows of walls (DC-197).
 */
export function markOpen(m: CaveMask, all: boolean): void {
  const d = m.data;
  for (let i = 0; i < d.length; i += 4) {
    const cover = all ? 255 : d[i + 1]!;
    d[i + 3] = 255 - Math.round(((255 - d[i]!) * cover) / 255);
  }
}

/** Sets channel `channel` to 255 inside `rings` (texels; a ring inside another is a hole), in place. */
function fillRings(m: CaveMask, rings: readonly (readonly Point[])[], channel: number): void {
  const all = rings.flat();
  if (!all.length) return;
  const y0 = Math.max(0, Math.floor(Math.min(...all.map((p) => p.y))));
  const y1 = Math.min(m.height - 1, Math.ceil(Math.max(...all.map((p) => p.y))));
  for (let y = y0; y <= y1; y++) {
    const sy = y + 0.5;
    const xs: number[] = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!;
        const b = ring[j]!;
        if (a.y > sy !== b.y > sy) xs.push(a.x + ((sy - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k]! - 0.5));
      const to = Math.min(m.width - 1, Math.ceil(xs[k + 1]! - 0.5) - 1);
      for (let x = from; x <= to; x++) m.data[(y * m.width + x) * 4 + channel] = 255;
    }
  }
}

/**
 * Marks the inside of `rings` (texels; a ring inside another is a hole) as calm, into B in place:
 * there the cave's edge is drawn straight, not rough (DC-195: round buildings and rooms, whose walls
 * the rock meets).
 */
export function markCalm(m: CaveMask, rings: readonly (readonly Point[])[]): void {
  fillRings(m, rings, 2);
}

/**
 * Rock only inside `shapes` (`rock: under`, DC-205; each shape its rings in texels), into G in place –
 * and nothing counts as dug outside them (R taken away there): beyond the rock there is no cave, so a
 * tunnel dug out of it ends open at its edge.
 */
export function markCover(m: CaveMask, shapes: readonly (readonly (readonly Point[])[])[]): void {
  const d = m.data;
  for (let i = 1; i < d.length; i += 4) d[i] = 0;
  for (const rings of shapes) fillRings(m, rings, 1);
  for (let i = 0; i < d.length; i += 4) if (d[i]! > d[i + 1]!) d[i] = d[i + 1]!;
}

/** Whether rock ends within a texel of (x, y) (texels) – by G, not by digging: the rock's own edge (`rock: under`). */
export function coverEnds(m: CaveMask, x: number, y: number): boolean {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (tx < 0 || ty < 0 || tx >= m.width || ty >= m.height) continue;
      if (m.data[(ty * m.width + tx) * 4 + 1]! < 128) return true;
    }
  }
  return false;
}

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
