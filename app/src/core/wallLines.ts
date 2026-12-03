/**
 * Walls as lines (E-102, DC-148), as Dungeondraft's wall tool: a line of points whose sections a
 * point's `bend` bows, closed when it ends where it began. A wall has a body – `thickness` wide, to
 * the left of, on or to the right of the line (`align`, DM 2026-11-30), with sharp or rounded
 * corners – and a sight line in the middle of that body. Every wall blocks sight unless switched
 * off (E-102). Pure.
 */
import type { Point } from './geometry';
import { normalizeShape, subtractShape } from './areas';
import { ringArea, strokeArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { Wall } from './scene';
import type { WallLine } from './sidecar';

type LinePoint = WallLine['points'][number];

/** Points along a section from `a` bowed by `a.bend` (map px, + to the left) to `b`, without `a`. */
function section(a: LinePoint, b: Point): Point[] {
  if (!a.bend) return [{ x: b.x, y: b.y }];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // The quadratic curve whose middle lies `bend` to the left of the straight section.
  const c = { x: (a.x + b.x) / 2 + (dy / len) * a.bend * 2, y: (a.y + b.y) / 2 - (dx / len) * a.bend * 2 };
  const steps = Math.max(4, Math.min(48, Math.ceil(Math.abs(a.bend) / 3) + 6));
  const out: Point[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

/** The line as drawn, its bends flattened; a closed wall ends where it began. */
export function flattenWall(line: Pick<WallLine, 'points' | 'closed'>): Point[] {
  const pts = line.points;
  if (pts.length === 0) return [];
  const out: Point[] = [{ x: pts[0]!.x, y: pts[0]!.y }];
  for (let i = 1; i < pts.length; i++) out.push(...section(pts[i - 1]!, pts[i]!));
  if (line.closed && pts.length > 2) out.push(...section(pts.at(-1)!, pts[0]!));
  return out;
}

/** A wall's thickness in map px; none set: a quarter cell (Dungeondraft's walls). */
export function wallThickness(line: Pick<WallLine, 'thickness'>, cellPx: number): number {
  return line.thickness ?? cellPx / 4;
}

/** How far the body's middle lies left of the line drawn (map px): left +½, right −½ of the thickness. */
export function alignOffset(align: WallLine['align'], thickness: number): number {
  return align === 'left' ? thickness / 2 : align === 'right' ? -thickness / 2 : 0;
}

/** A polyline moved `d` to its left (mitred corners, bevelled where too sharp; a closed one stays closed). */
export function offsetLine(line: readonly Point[], d: number, closed: boolean): Point[] {
  if (d === 0 || line.length < 2) return line.map((p) => ({ x: p.x, y: p.y }));
  const n = line.length;
  // The left normal of a section (map coordinates, y down: left of the direction of travel).
  const normal = (a: Point, b: Point) => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  };
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    // A closed line ends where it began: its first and last corner join the last and first section.
    const prev = i > 0 ? normal(line[i - 1]!, line[i]!) : closed ? normal(line[n - 2]!, line[n - 1]!) : null;
    const next = i < n - 1 ? normal(line[i]!, line[i + 1]!) : closed ? normal(line[0]!, line[1]!) : null;
    const a = prev ?? next!;
    const b = next ?? prev!;
    const m = { x: a.x + b.x, y: a.y + b.y };
    const ml = Math.hypot(m.x, m.y);
    const p = line[i]!;
    if (ml < 1e-6) {
      // Turning right back: no mitre, just aside.
      out.push({ x: p.x + a.x * d, y: p.y + a.y * d });
      continue;
    }
    const dir = { x: m.x / ml, y: m.y / ml };
    const cos = dir.x * a.x + dir.y * a.y;
    if (cos >= 1 / MITRE_LIMIT) {
      const reach = d / cos;
      out.push({ x: p.x + dir.x * reach, y: p.y + dir.y * reach });
    } else {
      // Too sharp for a mitre (it would reach far out): bevelled – both sections' edges end at the corner.
      out.push({ x: p.x + a.x * d, y: p.y + a.y * d }, { x: p.x + b.x * d, y: p.y + b.y * d });
    }
  }
  return out;
}

/** A mitre reaches at most this many times the offset out; sharper corners are bevelled. */
const MITRE_LIMIT = 4;

/** The sight line: the middle of the wall's body. */
export function wallMiddle(line: WallLine, thicknessPx: number): Point[] {
  return offsetLine(flattenWall(line), alignOffset(line.align, thicknessPx), !!line.closed);
}

/** The wall's body: `thicknessPx` wide along the line, as its `align` and corners (`rounded`) say. */
export function wallBody(line: WallLine, thicknessPx: number): Polygon[] {
  // Kept per wall (a changed wall is another object): one dragged point works out one wall's body,
  // not every wall's – a closed wall's takes clipping.
  const kept = bodies.get(line);
  if (kept && kept.thickness === thicknessPx) return kept.body;
  const body = workOutBody(line, thicknessPx);
  bodies.set(line, { thickness: thicknessPx, body });
  return body;
}

const bodies = new WeakMap<WallLine, { thickness: number; body: Polygon[] }>();

function workOutBody(line: WallLine, thicknessPx: number): Polygon[] {
  const flat = flattenWall(line);
  if (flat.length < 2) return [];
  const mid = alignOffset(line.align, thicknessPx);
  if (line.rounded) {
    const middle = offsetLine(flat, mid, !!line.closed);
    const part = strokeArea(middle.map((p) => [p.x, p.y] as [number, number]), thicknessPx / 2);
    return part ? [part] : [];
  }
  const left = offsetLine(flat, mid + thicknessPx / 2, !!line.closed);
  const right = offsetLine(flat, mid - thicknessPx / 2, !!line.closed);
  const ring = (pts: readonly Point[]) => pts.map((p) => [p.x, p.y] as [number, number]);
  if (line.closed) {
    // A loop: the larger edge ring less the smaller one (which side is inside depends on the direction drawn).
    const a = normalizeShape([{ outer: ring(left.slice(0, -1)), holes: [] }]);
    const b = normalizeShape([{ outer: ring(right.slice(0, -1)), holes: [] }]);
    const area = (ps: readonly Polygon[]) => ps.reduce((n, p) => n + Math.abs(ringArea(p.outer)), 0);
    const [big, small] = area(a) >= area(b) ? [a, b] : [b, a];
    return small.reduce<Polygon[]>((acc, p) => subtractShape(acc, p), big);
  }
  return normalizeShape([{ outer: [...ring(left), ...ring([...right].reverse())], holes: [] }]);
}

/** The sight walls of wall lines that block sight: one segment per section of their middle. */
export function lineSightWalls(lines: readonly WallLine[], thicknessPx: (line: WallLine) => number): Wall[] {
  const out: Wall[] = [];
  for (const line of lines) {
    if (line.sight === 'none') continue;
    const mid = wallMiddle(line, thicknessPx(line));
    for (let i = 1; i < mid.length; i++) {
      const a = mid[i - 1]!;
      const b = mid[i]!;
      if (a.x === b.x && a.y === b.y) continue;
      out.push({ id: `${line.id}~${String(i)}`, kind: 'wall', x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }
  return out;
}

/* ---------- editing walls through the selection (DC-150) ---------- */

function nearestOnSegment(a: Point, b: Point, p: Point): { q: Point; d: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { q, d: Math.hypot(q.x - p.x, q.y - p.y) };
}

/** A line of points as walls and paths have (DC-156: paths are edited as walls are). */
type Line = Pick<WallLine, 'points' | 'closed'>;

/** The point of the line within `tol` of `p` (the nearest), or null. */
export function wallPointAt(line: Line, p: Point, tol: number): number | null {
  let best: number | null = null;
  let bestD = tol;
  line.points.forEach((q, i) => {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** The section of the line within `tol` of `p` (section i runs from point i to the next), and where on it. */
export function wallSectionAt(line: Line, p: Point, tol: number): { index: number; point: Point } | null {
  const pts = line.points;
  const n = line.closed && pts.length > 2 ? pts.length : pts.length - 1;
  let best: { index: number; point: Point } | null = null;
  let bestD = tol;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const along = [{ x: a.x, y: a.y }, ...section(a, pts[(i + 1) % pts.length]!)];
    for (let k = 1; k < along.length; k++) {
      const { q, d } = nearestOnSegment(along[k - 1]!, along[k]!, p);
      if (d <= bestD) {
        bestD = d;
        best = { index: i, point: q };
      }
    }
  }
  return best;
}

/** The topmost wall whose body or line is within `tol` of `p`, or null. */
export function wallLineAt(lines: readonly WallLine[], p: Point, tol: number, thicknessPx: (line: WallLine) => number): WallLine | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const w = lines[i]!;
    const mid = wallMiddle(w, thicknessPx(w));
    const reach = Math.max(tol, thicknessPx(w) / 2);
    for (let k = 1; k < mid.length; k++) if (nearestOnSegment(mid[k - 1]!, mid[k]!, p).d <= reach) return w;
  }
  return null;
}

/** The wall with point `i` at `to`. */
export function moveWallPoint<T extends Line>(line: T, i: number, to: Point): T {
  return { ...line, points: line.points.map((q, k) => (k === i ? { ...q, x: to.x, y: to.y } : q)) };
}

/**
 * An open line whose end `i` was let go within `tol` of its other end (DM 2026-12-02, as Dungeondraft):
 * closed – the end dropped, the line runs back to its first point. Null: not closed so (too few points,
 * already closed, not an end, too far).
 */
export function closedByEnd<T extends Line & { closed?: boolean }>(line: T, i: number, tol: number): T | null {
  const n = line.points.length;
  if (line.closed || n < 4 || (i !== 0 && i !== n - 1)) return null;
  const other = line.points[i === 0 ? n - 1 : 0]!;
  const moved = line.points[i]!;
  if (Math.hypot(moved.x - other.x, moved.y - other.y) > tol) return null;
  if (i === n - 1) return { ...line, closed: true, points: line.points.slice(0, -1) };
  // The first one dropped: its section (its bend) now runs from the last point round to the second.
  const rest = line.points.slice(1);
  const bend = line.points[0]!.bend;
  const { bend: _own, ...lastPoint } = rest[rest.length - 1]!;
  const last = { ...lastPoint, ...(bend !== undefined ? { bend } : {}) };
  return { ...line, closed: true, points: [...rest.slice(0, -1), last] };
}

/**
 * The wall with a point at `point` in section `index`. A bent section is split in two bent halves:
 * half of a curve bows about a quarter as far, so the wall keeps its look.
 */
export function insertWallPoint<T extends Line>(line: T, index: number, point: Point): T {
  const bend = line.points[index]?.bend;
  const half = bend ? { bend: bend / 4 } : {};
  const pts = line.points.map((q, k) => (k === index ? { x: q.x, y: q.y, ...half } : q));
  return { ...line, points: [...pts.slice(0, index + 1), { x: point.x, y: point.y, ...half }, ...pts.slice(index + 1)] };
}

/** The wall without point `i`; null when too few are left (a closed wall needs three, an open one two). */
export function removeWallPoint<T extends Line>(line: T, i: number): T | null {
  const pts = line.points.filter((_, k) => k !== i);
  // The section ending at the removed point is gone: the one before it runs straight to the next.
  const before = (i - 1 + line.points.length) % line.points.length;
  const fixed = pts.map((q) => (q === line.points[before] ? { x: q.x, y: q.y } : q));
  if (line.closed && fixed.length >= 3) return { ...line, points: fixed };
  if (fixed.length < 2) return null;
  const { closed: _closed, ...open } = line;
  return { ...open, points: fixed } as T;
}

/** The wall moved by (dx, dy). */
export function moveWall<T extends Line>(line: T, dx: number, dy: number): T {
  return { ...line, points: line.points.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) };
}

/** A shadow reaches this share of the wall's height (the sun stands high: about 73°). */
const SHADOW_PER_HEIGHT = 0.3;

/**
 * Where a wall's shadow falls (DC-191), in map px: away from the sun (`sunDeg` clockwise from north,
 * where the light comes from; north is up on the map), as far as the wall is high. No height: none
 * (the shadow lies evenly round the wall).
 */
export function shadowCast(heightFt: number | undefined, sunDeg: number, pxPerFoot: number): { x: number; y: number } {
  if (!heightFt || !(heightFt > 0)) return { x: 0, y: 0 };
  const a = (sunDeg * Math.PI) / 180;
  const reach = heightFt * SHADOW_PER_HEIGHT * pxPerFoot;
  // The sun's direction on the map is (sin a, −cos a); the shadow goes the other way.
  return { x: -Math.sin(a) * reach, y: Math.cos(a) * reach };
}
