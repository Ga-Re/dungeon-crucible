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
