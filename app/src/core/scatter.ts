/**
 * Scattering (E-102, DC-151, DM 2026-11-30): several chosen assets put down at random – turned, sized
 * and mirrored within the ranges – either along a stroke (Dungeondraft's scatter tool) or filling a
 * round brush to a density. Pure; randomness comes in.
 */
import type { Point } from './geometry';

export interface ScatterOptions {
  /** Along the stroke (a click places one), or filling the brush. */
  readonly mode: 'stroke' | 'area';
  /** The brush's width in cells (area mode, and the eraser). */
  readonly sizeCells: number;
  /** Objects per cell in the brush (area mode). */
  readonly density: number;
  /** Cells between two along a stroke; 0: by the size of what is placed. */
  readonly spacingCells: number;
  /** The turn, from–to (degrees). */
  readonly rotation: readonly [number, number];
  /** The size, from–to (1: as the asset is). */
  readonly scale: readonly [number, number];
  /** Mirrored half of the time. */
  readonly randomFlip: boolean;
}

export const SCATTER_DEFAULTS: ScatterOptions = {
  mode: 'area', sizeCells: 4, density: 0.5, spacingCells: 0, rotation: [-180, 180], scale: [0.8, 1.2], randomFlip: true,
};

/** One object to place: which of `paths`, turned, sized and mirrored at random; null with nothing chosen. */
export function rollScatter(paths: readonly string[], o: ScatterOptions, random: () => number): { path: string; rotation: number; scale: number; flip: boolean } | null {
  if (paths.length === 0) return null;
  const path = paths[Math.min(paths.length - 1, Math.floor(random() * paths.length))]!;
  const between = ([a, b]: readonly [number, number], r: number) => a + (b - a) * r;
  const rotation = Math.round(between(o.rotation, random()));
  const scale = Math.round(between(o.scale, random()) * 100) / 100;
  const flip = o.randomFlip && random() < 0.5;
  return { path, rotation, scale, flip };
}

/** Tries per spot before the brush counts as full (a crowded place fills no further). */
const TRIES = 30;

/**
 * Where new objects go in a brush at `center` of radius `radius` (map px) to reach `density` per cell:
 * what already stands there counts; every spot keeps apart from the others – about 0.7 of the spacing
 * the density gives, at least `minApart` px (the objects' size, DC-151: big trees do not pile up) – so
 * painting over a place again adds nothing.
 */
export function areaSpots(center: Point, radius: number, density: number, cellPx: number, existing: readonly Point[], random: () => number, minApart = 0): Point[] {
  if (density <= 0 || radius <= 0) return [];
  const target = Math.round((density * Math.PI * radius * radius) / (cellPx * cellPx));
  const near = existing.filter((p) => Math.hypot(p.x - center.x, p.y - center.y) <= radius + cellPx);
  const inside = near.filter((p) => Math.hypot(p.x - center.x, p.y - center.y) <= radius).length;
  const apart = Math.max((0.7 * cellPx) / Math.sqrt(density), minApart);
  const out: Point[] = [];
  const taken = [...near];
  for (let n = inside; n < target; n++) {
    let placed = false;
    for (let t = 0; t < TRIES && !placed; t++) {
      // Even over the circle's area (the square root keeps the middle from crowding).
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * radius;
      const p = { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r };
      if (taken.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= apart)) {
        out.push(p);
        taken.push(p);
        placed = true;
      }
    }
    if (!placed) break;
  }
  return out;
}

/** The things of `list` whose spot lies within `radius` of `center`. */
export function inCircle<T extends Point>(list: readonly T[], center: Point, radius: number): T[] {
  return list.filter((p) => Math.hypot(p.x - center.x, p.y - center.y) <= radius);
}
