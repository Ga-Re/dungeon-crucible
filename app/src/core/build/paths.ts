/**
 * Paths (E-63, E-95, Teil B §14): a freehand stroke becomes a cubic Bézier spline – simplified
 * (Douglas–Peucker), its handles from Catmull-Rom (a sixth of the neighbours' distance either way).
 * Drawn by sampling the spline into a line with a width and the distance along it per point. Where
 * three or more arms meet – a path's end on another path, several ends together, two paths
 * crossing – a plaza lies. For the TV the sampled lines are cut to what it may know. Map px. Pure.
 */
import type { Point } from '../geometry';
import { simplify } from '../poly/shapes';
import type { Polygon } from '../poly/types';
import type { MapPath, PathKind } from './intent';

type Node = MapPath['nodes'][number];

/** How far a kind's trampled hem reaches beyond the path, either side (share of its width); boards have none. */
export const PATH_HEM: Readonly<Record<PathKind, number>> = { trail: 0.35, track: 0.3, cobblestone: 0.15, flagstone: 0.3, boardwalk: 0 };

/** The nodes of a path along `stroke` (map px): simplified within `tolerance`, smooth through them. */
export function fitPath(stroke: readonly Point[], tolerance: number): Node[] {
  const kept = simplify(stroke.map((p) => [p.x, p.y] as [number, number]), tolerance).map(([x, y]) => ({ x, y }));
  if (kept.length < 2) return kept.map((p) => ({ ...p, inX: 0, inY: 0, outX: 0, outY: 0 }));
  return kept.map((p, i) => {
    if (i === 0 || i === kept.length - 1) return { ...p, inX: 0, inY: 0, outX: 0, outY: 0 };
    const a = kept[i - 1]!;
    const b = kept[i + 1]!;
    // Catmull-Rom: the tangent along the neighbours, a sixth of their distance either way.
    const tx = (b.x - a.x) / 6;
    const ty = (b.y - a.y) / 6;
    return { ...p, inX: -tx, inY: -ty, outX: tx, outY: ty };
  });
}

/** A point of a sampled path: where, how wide there, and how far along the whole path (map px). */
export interface PathPoint {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly d: number;
}

/**
 * `path` sampled about every `step` px: its line with the width at each point (a node's own, else
 * the path's, blended between) and the distance along it; straight runs of even width thinned to
 * their ends (within a twentieth of `step`).
 */
export function samplePath(path: Pick<MapPath, 'nodes' | 'width'>, step: number): PathPoint[] {
  const out: PathPoint[] = [];
  const n = path.nodes;
  let d = 0;
  for (let i = 0; i + 1 < n.length; i++) {
    const a = n[i]!;
    const b = n[i + 1]!;
    const c1 = { x: a.x + a.outX, y: a.y + a.outY };
    const c2 = { x: b.x + b.inX, y: b.y + b.inY };
    const wa = a.w ?? path.width;
    const wb = b.w ?? path.width;
    const len = Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(b.x - c2.x, b.y - c2.y);
    const k = Math.max(1, Math.ceil(len / step));
    for (let j = i === 0 ? 0 : 1; j <= k; j++) {
      const t = j / k;
      const u = 1 - t;
      const x = u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x;
      const y = u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y;
      const last = out[out.length - 1];
      if (last) d += Math.hypot(x - last.x, y - last.y);
      out.push({ x, y, w: wa + (wb - wa) * t, d });
    }
  }
  return thin(out, step / 20);
}

/** Whether the points between `pts[i]` and `pts[j]` lie on the line between them, their widths blended along it, within `tol`. */
function straight(pts: readonly PathPoint[], i: number, j: number, tol: number): boolean {
  const a = pts[i]!;
  const b = pts[j]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 1e-9) return false;
  for (let k = i + 1; k < j; k++) {
    const p = pts[k]!;
    const off = Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len;
    const t = (p.d - a.d) / (b.d - a.d || 1);
    if (off > tol || Math.abs(a.w + (b.w - a.w) * t - p.w) > tol) return false;
  }
  return true;
}

/** `pts` without the points in the middle of straight runs: fewer to draw and to send to the TV. */
function thin(pts: PathPoint[], tol: number): PathPoint[] {
  if (pts.length < 3) return pts;
  const out = [pts[0]!];
  let from = 0;
  for (let j = 2; j < pts.length; j++) {
    if (straight(pts, from, j, tol)) continue;
    from = j - 1;
    out.push(pts[from]!);
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

/** How far `p` lies from the sampled line `pts`, and the width there. */
export function nearestOnPath(pts: readonly PathPoint[], p: Point): { dist: number; w: number } {
  let best = { dist: Infinity, w: pts[0]?.w ?? 0 };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const dist = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
    if (dist < best.dist) best = { dist, w: a.w + (b.w - a.w) * t };
  }
  return best;
}

/** Where segments of `a` and `b` cross (inside both). */
function pathCrossings(a: readonly PathPoint[], b: readonly PathPoint[]): Point[] {
  const box = (pts: readonly PathPoint[]) => pts.reduce((r, p) => ({ x0: Math.min(r.x0, p.x), y0: Math.min(r.y0, p.y), x1: Math.max(r.x1, p.x), y1: Math.max(r.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const ba = box(a);
  const bb = box(b);
  if (ba.x1 < bb.x0 || bb.x1 < ba.x0 || ba.y1 < bb.y0 || bb.y1 < ba.y0) return [];
  const out: Point[] = [];
  for (let i = 0; i + 1 < a.length; i++) {
    const p = a[i]!;
    const q = a[i + 1]!;
    if (Math.max(p.x, q.x) < bb.x0 || Math.min(p.x, q.x) > bb.x1 || Math.max(p.y, q.y) < bb.y0 || Math.min(p.y, q.y) > bb.y1) continue;
    for (let j = 0; j + 1 < b.length; j++) {
      const r = b[j]!;
      const s = b[j + 1]!;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const ex = s.x - r.x;
      const ey = s.y - r.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((r.x - p.x) * ey - (r.y - p.y) * ex) / den;
      const u = ((r.x - p.x) * dy - (r.y - p.y) * dx) / den;
      if (t > 0 && t < 1 && u > 0 && u < 1) out.push({ x: p.x + dx * t, y: p.y + dy * t });
    }
  }
  return out;
}

/**
 * Plazas (Teil B §14.3): where three or more arms meet within `tol` px – a path's end counts one
 * arm, a path running through two – with a radius from the widest path there.
 */
export function pathPlazas(paths: readonly { readonly points: readonly PathPoint[] }[], tol: number): { x: number; y: number; r: number }[] {
  const lines = paths.filter((p) => p.points.length >= 2).map((p) => p.points);
  const candidates: Point[] = lines.flatMap((pts) => [pts[0]!, pts[pts.length - 1]!]);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) candidates.push(...pathCrossings(lines[i]!, lines[j]!));
  const out: { x: number; y: number; r: number }[] = [];
  for (const c of candidates) {
    if (out.some((o) => Math.hypot(o.x - c.x, o.y - c.y) <= tol)) continue;
    let arms = 0;
    let wide = 0;
    for (const pts of lines) {
      const first = pts[0]!;
      const last = pts[pts.length - 1]!;
      const ends = (Math.hypot(first.x - c.x, first.y - c.y) <= tol ? 1 : 0) + (Math.hypot(last.x - c.x, last.y - c.y) <= tol ? 1 : 0);
      const near = nearestOnPath(pts, c);
      if (ends) arms += ends;
      else if (near.dist <= tol) arms += 2;
      else continue;
      wide = Math.max(wide, near.w);
    }
    if (arms >= 3) out.push({ x: c.x, y: c.y, r: wide * 0.9 });
  }
  return out;
}

type Edge = readonly [number, number, number, number];

/**
 * The edges of `rings` in horizontal bands, so a point test or a short segment looks at the few
 * edges near it only: the same answers as testing every edge.
 */
class EdgeIndex {
  private readonly bands = new Map<number, Edge[]>();
  constructor(rings: readonly (readonly (readonly [number, number])[])[], private readonly size: number) {
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const [x0, y0] = ring[i]!;
        const [x1, y1] = ring[(i + 1) % ring.length]!;
        for (let k = Math.floor(Math.min(y0, y1) / size); k <= Math.floor(Math.max(y0, y1) / size); k++) {
          const band = this.bands.get(k);
          if (band) band.push([x0, y0, x1, y1]);
          else this.bands.set(k, [[x0, y0, x1, y1]]);
        }
      }
    }
  }

  /** The edges that may meet the box. */
  near(x0: number, y0: number, x1: number, y1: number): Edge[] {
    const seen = new Set<Edge>();
    for (let k = Math.floor(y0 / this.size); k <= Math.floor(y1 / this.size); k++) {
      for (const e of this.bands.get(k) ?? []) if (Math.max(e[0], e[2]) >= x0 && Math.min(e[0], e[2]) <= x1) seen.add(e);
    }
    return [...seen];
  }

  /** Whether (x, y) lies inside by the even-odd rule over all rings (a ray to the right). */
  inside(x: number, y: number): boolean {
    let inside = false;
    for (const [xi, yi, xj, yj] of this.bands.get(Math.floor(y / this.size)) ?? []) {
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
}

/** One index per polygon: its holes count by the even-odd rule. */
const indexOf = (polygons: readonly Polygon[], size: number) => polygons.map((p) => new EdgeIndex([p.outer, ...p.holes], size));

/**
 * The pieces of the sampled lines inside `open` and outside `locked` (the TV's, E-95): each
 * segment cut where it crosses an edge of either, width and distance blended at the cut.
 */
export function clipPaths<T extends { readonly points: readonly PathPoint[] }>(paths: readonly T[], open: readonly Polygon[], locked: readonly Polygon[]): (Omit<T, 'points'> & { points: PathPoint[] })[] {
  if (!open.length) return [];
  const all = [...open, ...locked];
  const ys = all.flatMap((p) => p.outer.map(([, y]) => y));
  const size = Math.max(32, (Math.max(...ys) - Math.min(...ys)) / 256);
  const o = indexOf(open, size);
  const l = indexOf(locked, size);
  const edges = new EdgeIndex(all.flatMap((p) => [p.outer, ...p.holes]), size);
  const shown = (p: Point) => o.some((e) => e.inside(p.x, p.y)) && !l.some((e) => e.inside(p.x, p.y));
  const out: (Omit<T, 'points'> & { points: PathPoint[] })[] = [];
  for (const path of paths) {
    const { points: pts, ...look } = path;
    let piece: PathPoint[] = [];
    const flush = () => {
      if (piece.length >= 2) out.push({ ...look, points: piece });
      piece = [];
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const cuts = [0, 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      for (const [px, py, qx, qy] of edges.near(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y))) {
        const ex = qx - px;
        const ey = qy - py;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((px - a.x) * ey - (py - a.y) * ex) / den;
        const u = ((px - a.x) * dy - (py - a.y) * dx) / den;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
      cuts.sort((p, q) => p - q);
      const at = (t: number): PathPoint => ({ x: a.x + dx * t, y: a.y + dy * t, w: a.w + (b.w - a.w) * t, d: a.d + (b.d - a.d) * t });
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [t0, t1] = [cuts[k]!, cuts[k + 1]!];
        if (t1 - t0 < 1e-9) continue;
        if (!shown(at((t0 + t1) / 2))) {
          flush();
          continue;
        }
        const p0 = at(t0);
        const last = piece[piece.length - 1];
        if (!last || Math.hypot(last.x - p0.x, last.y - p0.y) > 1e-6) {
          flush();
          piece.push(p0);
        }
        piece.push(at(t1));
      }
    }
    flush();
  }
  return out;
}
