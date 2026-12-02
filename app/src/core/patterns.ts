/**
 * Pattern areas (E-102, DC-147), as Dungeondraft's pattern tool: shapes filled with a tiling
 * texture – a rectangle, a circle, a freeform shape whose lines Shift bends, or painted with a
 * brush. Our additions (E-102): a shape drawn with Alt cuts holes into every pattern it touches,
 * brush strokes melt into touching patterns that look the same, and edges can be soft. No layers
 * yet (DM 2026-11-30): patterns draw in the order they were made. Pure.
 */
import { sparedByTools } from './scene';
import { difference, intersection, union } from 'polyclip-ts';
import type { Point } from './geometry';
import { asGeom, fromClip } from './poly/polygon-clip';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { Pattern } from './sidecar';
import { normalizeShape, type VertexRef } from './areas';

/** How a pattern looks: everything but its shape and id. */
export type PatternLook = Pick<Pattern, 'texture' | 'rotation' | 'color' | 'opacity' | 'outline' | 'softEdge'>;

/** One texture tile of a pattern covers this many cells (the starter set's 512 px floors over 2 cells). */
export const PATTERN_TILE_CELLS = 2;

/** The layer every pattern is drawn on until there are layers (DM 2026-11-30). */
export const PATTERN_LAYER = 100;

const sameLook = (p: Pattern, look: PatternLook) =>
  p.texture === look.texture && p.rotation === look.rotation && (p.color ?? null) === (look.color ?? null) && p.opacity === look.opacity && p.outline === look.outline && p.softEdge === look.softEdge;

function patternOf(id: string, shape: Polygon[], look: PatternLook): Pattern {
  return { id, texture: look.texture, drawLayer: PATTERN_LAYER, shape, rotation: look.rotation, ...(look.color ? { color: look.color } : {}), opacity: look.opacity, outline: look.outline, softEdge: look.softEdge };
}

/** A new pattern of `part` on top of the others. */
export function addPattern(patterns: readonly Pattern[], part: Polygon, look: PatternLook, id: string): Pattern[] {
  return [...patterns, patternOf(id, [part], look)];
}

function overlaps(shape: readonly Polygon[], part: Polygon): boolean {
  return fromClip(intersection(asGeom(shape), asGeom([part]))).length > 0;
}

/**
 * A brush stroke: it melts with every pattern of the same look it touches into one (where the
 * topmost of them was) – not with one hidden or locked in the editor; touching none, it is a new
 * pattern `id` on top. Also says which pattern
 * the stroke is now part of.
 */
export function paintPattern(patterns: readonly Pattern[], part: Polygon, look: PatternLook, id: string): { patterns: Pattern[]; id: string } {
  // Not into one hidden or locked in the editor (E-110): the stroke would vanish into it or change it.
  const touched = patterns.filter((p) => !sparedByTools(p) && sameLook(p, look) && overlaps(p.shape, part));
  if (touched.length === 0) return { patterns: addPattern(patterns, part, look, id), id };
  const top = touched.at(-1)!;
  const shape = fromClip(union(asGeom([part]), ...touched.map((p) => asGeom(p.shape))));
  const gone = new Set(touched.map((p) => p.id));
  return { patterns: patterns.flatMap((p) => (p === top ? [{ ...p, shape }] : gone.has(p.id) ? [] : [p])), id: top.id };
}

/** Holes (Alt): `part` cut out of every pattern it touches; a pattern with nothing left goes. */
export function cutPatterns(patterns: readonly Pattern[], part: Polygon): Pattern[] {
  return patterns.flatMap((p) => {
    // Hidden or locked in the editor (E-110): left as it is.
    if (sparedByTools(p) || !overlaps(p.shape, part)) return [p];
    const shape = fromClip(difference(asGeom(p.shape), asGeom([part])));
    return shape.length ? [{ ...p, shape }] : [];
  });
}

/** The topmost pattern under `p`, or null. */
export function patternAt(patterns: readonly Pattern[], p: Point, contains: (shape: readonly Polygon[], p: Point) => boolean): Pattern | null {
  for (let i = patterns.length - 1; i >= 0; i--) if (contains(patterns[i]!.shape, p)) return patterns[i]!;
  return null;
}

/* ---------- freeform: lines Shift bends ---------- */

/** A point of a freeform shape; `bend` bows the line from the point before to it (map pixels, + to the left). */
export interface FreePoint {
  readonly x: number;
  readonly y: number;
  readonly bend?: number;
}

/** Points along a bent line from `a` to `b` (without `a`); straight: just `b`. */
function bentLine(a: Point, b: FreePoint): Point[] {
  if (!b.bend) return [b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // The quadratic curve whose middle lies `bend` off the straight line.
  const c = { x: (a.x + b.x) / 2 + (dy / len) * b.bend * 2, y: (a.y + b.y) / 2 - (dx / len) * b.bend * 2 };
  const steps = Math.max(4, Math.min(32, Math.ceil(Math.abs(b.bend) / 4) + 4));
  const out: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

/** The bend that makes the line from `a` to `b` pass through `through` (Shift: the line follows the mouse). */
export function bendThrough(a: Point, b: Point, through: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return 0;
  // Signed distance of `through` from the line, to the left (of the direction a → b) positive.
  return ((through.x - a.x) * dy - (through.y - a.y) * dx) / len;
}

/** The outline of a freeform shape, point by point (closed back to the first point by a straight line). */
export function freeformOutline(points: readonly FreePoint[]): Point[] {
  if (points.length === 0) return [];
  const out: Point[] = [points[0]!];
  for (let i = 1; i < points.length; i++) out.push(...bentLine(points[i - 1]!, points[i]!));
  return out;
}

/** A freeform shape as a pattern part; null with fewer than three points. */
export function freeformPart(points: readonly FreePoint[]): Polygon | null {
  if (points.length < 3) return null;
  const ring = freeformOutline(points).map((p) => [p.x, p.y] as [number, number]);
  const shape = normalizeShape([{ outer: ring, holes: [] }]);
  // A shape crossing itself falls into parts: the largest one is the shape.
  const size = (p: Polygon) => Math.abs(ringArea(p.outer));
  return shape.length === 0 ? null : shape.reduce((a, b) => (size(a) >= size(b) ? a : b));
}

/* ---------- editing points (Dungeondraft's "Edit Points") ---------- */

/** The edge of a shape within `tolerance` of `p` and where on it: a point there adds a corner. */
export function edgeAt(shape: readonly Polygon[], p: Point, tolerance: number): { at: VertexRef; point: Point } | null {
  let best: { at: VertexRef; point: Point } | null = null;
  let bestD = tolerance;
  shape.forEach((polygon, part) =>
    [polygon.outer, ...polygon.holes].forEach((r, ring) =>
      r.forEach(([x1, y1], index) => {
        const [x2, y2] = r[(index + 1) % r.length]!;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / len2));
        const q = { x: x1 + t * dx, y: y1 + t * dy };
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d <= bestD) {
          bestD = d;
          // The new corner comes after `index`.
          best = { at: { part, ring, index: index + 1 }, point: q };
        }
      }),
    ),
  );
  return best;
}

function mapRings(shape: readonly Polygon[], at: VertexRef, f: (ring: [number, number][]) => [number, number][]): Polygon[] {
  return shape.map((polygon, part) => {
    const rings = [polygon.outer, ...polygon.holes].map((r, ring) => {
      const copy = r.map(([x, y]) => [x, y] as [number, number]);
      return part === at.part && ring === at.ring ? f(copy) : copy;
    });
    return { outer: rings[0]!, holes: rings.slice(1) };
  });
}

/** `shape` with a corner at `point` inserted at `at` (see `edgeAt`). */
export function insertVertex(shape: readonly Polygon[], at: VertexRef, point: Point): Polygon[] {
  return mapRings(shape, at, (r) => [...r.slice(0, at.index), [point.x, point.y], ...r.slice(at.index)]);
}

/**
 * `shape` without the corner `at`. A ring left with fewer than three corners goes: a hole closes, an
 * outer ring takes its part with it (none left: an empty shape – the pattern goes).
 */
export function removeVertex(shape: readonly Polygon[], at: VertexRef): Polygon[] {
  const out = mapRings(shape, at, (r) => r.filter((_, i) => i !== at.index));
  return out.flatMap((polygon) => (polygon.outer.length < 3 ? [] : [{ outer: polygon.outer, holes: polygon.holes.filter((h) => h.length >= 3) }]));
}
