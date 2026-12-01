/**
 * Paths (E-102, DC-156), as Dungeondraft's path tool: a strip of a path texture (Dungeondraft's
 * format – along the path, across its width) laid along a line of points, its corners rounded by
 * the smoothing, each end cut off, faded out or narrowing to nothing. A cliff is a path that blocks
 * sight from below; a path that blocks light acts as a wall (E-102). Pure.
 */
import type { Point } from './geometry';
import type { Wall } from './scene';
import type { PathLine } from './sidecar';
import { flattenWall } from './wallLines';

type End = NonNullable<PathLine['start']>;

/** A path's width in map px; none set: a cell. */
export function pathWidth(line: Pick<PathLine, 'width'>, cellPx: number): number {
  return line.width ?? cellPx;
}

/** Points along a corner's curve, from `from` round `corner` to `to` (both ends included). */
function curve(from: Point, corner: Point, to: Point): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    out.push({ x: u * u * from.x + 2 * u * t * corner.x + t * t * to.x, y: u * u * from.y + 2 * u * t * corner.y + t * t * to.y });
  }
  return out;
}
const CURVE_STEPS = 8;

/** The line without a point that lies on the one before it (a repeated point has no direction). */
function distinct(line: readonly Point[]): Point[] {
  return line.filter((p, i) => i === 0 || Math.hypot(p.x - line[i - 1]!.x, p.y - line[i - 1]!.y) > 1e-6).map((p) => ({ x: p.x, y: p.y }));
}

/**
 * The line with its corners rounded by `smooth` (0: as it is, 1: each corner cut back along both its
 * sections by half the shorter one, a curve between); its ends stay where they are. A closed line
 * (its last point its first) is a loop: the corner where it closes is rounded too.
 *
 * A sharp corner bends wider (DM 2026-12-01): cut back so far that the curve, at its tightest, is
 * `smooth` × half of `width` round – else a strip that wide folds over on the inside. It never cuts
 * back further than its sections allow: half a section between two corners, all of one to an end.
 */
export function smoothLine(line: readonly Point[], smooth: number, closed = false, width = 0): Point[] {
  const all = distinct(line);
  const loop = closed && all.length > 3;
  const pts = loop ? all.slice(0, -1) : all;
  if (smooth <= 0 || pts.length < 3) return all;
  const n = pts.length;
  // How far a corner may cut back along the section to point `j` of length `len`.
  const room = (len: number, j: number) => (!loop && (j === 0 || j === n - 1) ? len : len / 2);
  const corner = (i: number): Point[] => {
    const p = pts[i]!;
    const a = pts[(i - 1 + n) % n]!;
    const b = pts[(i + 1) % n]!;
    const la = Math.hypot(a.x - p.x, a.y - p.y);
    const lb = Math.hypot(b.x - p.x, b.y - p.y);
    // Half the angle between the two sections (π/2: straight on).
    const half = Math.acos(Math.max(-1, Math.min(1, ((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / (la * lb)))) / 2;
    // The curve (a quadratic one) cut back by c is c·sin²(half)/cos(half) round at its tightest.
    const wide = half > 1e-6 ? (smooth * (width / 2) * Math.cos(half)) / Math.sin(half) ** 2 : Infinity;
    const cut = Math.min(Math.max(smooth * 0.5 * Math.min(la, lb), wide), room(la, (i - 1 + n) % n), room(lb, (i + 1) % n));
    if (cut <= 0) return [{ x: p.x, y: p.y }];
    const from = { x: p.x + ((a.x - p.x) * cut) / la, y: p.y + ((a.y - p.y) * cut) / la };
    const to = { x: p.x + ((b.x - p.x) * cut) / lb, y: p.y + ((b.y - p.y) * cut) / lb };
    return curve(from, p, to);
  };
  // Two corners cut back to the same middle of a section meet there: the point once.
  if (loop) {
    const ring = distinct(pts.flatMap((_, i) => corner(i)));
    return [...ring, { ...ring[0]! }];
  }
  return distinct([{ ...pts[0]! }, ...pts.slice(1, -1).flatMap((_, i) => corner(i + 1)), { ...pts[n - 1]! }]);
}

/** The middle of a path as drawn: its bends flattened, its corners smoothed (`cellPx`: a cell, for its width). */
export function pathMiddle(line: Pick<PathLine, 'points' | 'smooth' | 'closed' | 'width'>, cellPx: number): Point[] {
  return smoothLine(flattenWall({ points: line.points, closed: line.closed }), line.smooth ?? 0, !!line.closed, pathWidth(line, cellPx));
}

/** A mesh along a path: two vertices per point of its middle (left edge, right edge). */
export interface PathStrip {
  readonly positions: number[];
  /** u along the path in tiles, v across it: 0 on the left edge, 1 on the right. */
  readonly uvs: number[];
  /** 0–1 per vertex: a faded end. */
  readonly alphas: number[];
  readonly indices: number[];
}

/** The middle with points every `step` px at most (so a faded or narrowing end runs smoothly). */
function finer(line: readonly Point[], step: number): Point[] {
  const out: Point[] = [{ ...line[0]! }];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

/**
 * The strip of a path along `middle`, `width` px wide, its texture repeating every `tileLength` px;
 * `start` and `end` say how its ends look (a transition takes up to one and a half widths, at most a
 * third of the path). A closed path (`middle` back at its first point) has no ends: it joins without
 * a seam, its texture a whole number of tiles round.
 */
export function pathStrip(middle: readonly Point[], width: number, tileLength: number, startEnd: End, endEnd: End, closed = false): PathStrip {
  const loop = closed && middle.length > 3;
  const start = loop ? 'hard' : startEnd;
  const end = loop ? 'hard' : endEnd;
  const line = start === 'hard' && end === 'hard' ? middle : finer(middle, Math.max(2, width / 4));
  const n = line.length;
  const s: number[] = [0];
  for (let i = 1; i < n; i++) s.push(s[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
  const total = s[n - 1] ?? 0;
  // Round a loop the tiles meet where it closes.
  const tile = loop && tileLength > 0 ? total / Math.max(1, Math.round(total / tileLength)) : tileLength;
  const span = Math.min(width * 1.5, total / 3);
  const ramp = (kind: End, d: number) => (kind === 'hard' || span <= 0 ? 1 : Math.max(0, Math.min(1, d / span)));
  // The left normal of a section (map coordinates, y down: left of the direction of travel).
  const normal = (a: Point, b: Point) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    // A section of no length has no direction: it does not count.
    return len === 0 ? null : { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  };
  const positions: number[] = [];
  const uvs: number[] = [];
  const alphas: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = line[i]!;
    // A loop's first and last point are one: each takes the section on the other side as well.
    const before = i > 0 ? normal(line[i - 1]!, p) : loop ? normal(line[n - 2]!, p) : null;
    const after = i < n - 1 ? normal(p, line[i + 1]!) : loop ? normal(p, line[1]!) : null;
    const a = before ?? after ?? { x: 0, y: -1 };
    const b = after ?? before ?? { x: 0, y: -1 };
    const m = { x: a.x + b.x, y: a.y + b.y };
    const ml = Math.hypot(m.x, m.y) || 1;
    const dir = { x: m.x / ml, y: m.y / ml };
    // A mitre, kept from reaching far out at a sharp turn (at most twice the half width).
    const reach = 1 / Math.max(0.5, dir.x * a.x + dir.y * a.y);
    const narrow = Math.min(start === 'grow' ? ramp(start, s[i]!) : 1, end === 'grow' ? ramp(end, total - s[i]!) : 1);
    const half = (width / 2) * reach * narrow;
    positions.push(p.x + dir.x * half, p.y + dir.y * half, p.x - dir.x * half, p.y - dir.y * half);
    const u = tile > 0 ? s[i]! / tile : 0;
    uvs.push(u, 0, u, 1);
    const alpha = Math.min(start === 'fade' ? ramp(start, s[i]!) : 1, end === 'fade' ? ramp(end, total - s[i]!) : 1);
    alphas.push(alpha, alpha);
    if (i < n - 1) indices.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  }
  return { positions, uvs, alphas, indices };
}

/**
 * The sight walls of paths: a cliff blocks from below along its middle (its higher side on the left
 * of the line drawn); a path that blocks light acts as a wall; other paths do nothing.
 */
export function pathSightWalls(lines: readonly PathLine[], cellPx: number): Wall[] {
  const out: Wall[] = [];
  for (const line of lines) {
    const kind = line.kind === 'cliff' ? 'cliff' : line.blockLight ? 'wall' : null;
    if (!kind) continue;
    const mid = pathMiddle(line, cellPx);
    for (let i = 1; i < mid.length; i++) {
      const a = mid[i - 1]!;
      const b = mid[i]!;
      if (a.x === b.x && a.y === b.y) continue;
      out.push({ id: `${line.id}~${String(i)}`, kind, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }
  return out;
}
