/**
 * Moving, turning and scaling what is chosen in the Map Forge (DC-150): an affine map applied to each
 * kind of element – the points of its outline or line, the place, turn and size of an asset. Angles in
 * degrees, clockwise on the screen (y down), as assets and textures turn. Pure.
 */
import type { Point } from './geometry';
import type { Polygon, Ring } from './poly/types';

/** x' = a·x + c·y + e, y' = b·x + d·y + f. */
export interface Affine {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
}

export const IDENTITY: Affine = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

/** A millionth of a pixel: what composed maps leave over (699.9999999999995) does not go into the map file. */
const tidy = (v: number) => Math.round(v * 1e6) / 1e6;

export function applyAffine(m: Affine, p: Point): Point {
  return { x: tidy(m.a * p.x + m.c * p.y + m.e), y: tidy(m.b * p.x + m.d * p.y + m.f) };
}

/** `first`, then `second`. */
export function followedBy(first: Affine, second: Affine): Affine {
  return {
    a: second.a * first.a + second.c * first.b,
    b: second.b * first.a + second.d * first.b,
    c: second.a * first.c + second.c * first.d,
    d: second.b * first.c + second.d * first.d,
    e: second.a * first.e + second.c * first.f + second.e,
    f: second.b * first.e + second.d * first.f + second.f,
  };
}

export function moveBy(dx: number, dy: number): Affine {
  return { a: 1, b: 0, c: 0, d: 1, e: dx, f: dy };
}

/** Turned `deg` degrees about `c`. */
export function rotateAbout(c: Point, deg: number): Affine {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { a: cos, b: sin, c: -sin, d: cos, e: c.x - cos * c.x + sin * c.y, f: c.y - sin * c.x - cos * c.y };
}

/** Scaled by `sx`, `sy` from `c` (which stays where it is). */
export function scaleAbout(c: Point, sx: number, sy: number): Affine {
  return { a: sx, b: 0, c: 0, d: sy, e: c.x - sx * c.x, f: c.y - sy * c.y };
}

const det = (m: Affine) => m.a * m.d - m.b * m.c;

/** How much lengths grow on the whole (for what has one size: an asset). */
export function sizeFactor(m: Affine): number {
  return Math.sqrt(Math.abs(det(m)));
}

/** How far it turns things (for what has one turn: an asset, a texture). Mirrored: the turn after the mirror. */
export function turnOf(m: Affine): number {
  const deg = det(m) < 0 ? (Math.atan2(-m.b, -m.a) * 180) / Math.PI : (Math.atan2(m.b, m.a) * 180) / Math.PI;
  return deg;
}

/** An angle in [0, 360). */
export function normalAngle(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function ringOf(ring: Ring, m: Affine, mirrored: boolean): [number, number][] {
  const out = ring.map(([x, y]) => [tidy(m.a * x + m.c * y + m.e), tidy(m.b * x + m.d * y + m.f)] as [number, number]);
  // Mirrored, a ring would run the other way round: put back so outlines and holes keep theirs – from
  // the same first point (a building's walls measure their openings from it).
  return mirrored && out.length ? [out[0]!, ...out.slice(1).reverse()] : out;
}

/** Whether `m` mirrors. */
export function mirrors(m: Affine): boolean {
  return det(m) < 0;
}

/** Where a direction of `deg` degrees points once mapped (a texture's or a ridge's turn), in [0, 360). */
export function mappedAngle(m: Affine, deg: number): number {
  const r = (deg * Math.PI) / 180;
  return normalAngle(tidy((Math.atan2(m.b * Math.cos(r) + m.d * Math.sin(r), m.a * Math.cos(r) + m.c * Math.sin(r)) * 180) / Math.PI));
}

/**
 * Where a place `at` px along the line `before` lies on `after` (the same line mapped): on the same section
 * at the same share of it – exact for an affine map, also an uneven one. Lines of another number of points
 * (bends sampled anew): at the same share of the whole.
 */
export function atSameShare(before: readonly Point[], after: readonly Point[], at: number): number {
  const lengths = (l: readonly Point[]) => l.slice(1).map((q, i) => Math.hypot(q.x - l[i]!.x, q.y - l[i]!.y));
  const was = lengths(before);
  const now = lengths(after);
  const total = (ls: number[]) => ls.reduce((a, b) => a + b, 0);
  if (was.length !== now.length) return total(was) > 0 ? (at * total(now)) / total(was) : at;
  let rest = at;
  let done = 0;
  for (let i = 0; i < was.length; i++) {
    if (rest <= was[i]! || i === was.length - 1) return tidy(done + (was[i]! > 0 ? (Math.min(rest, was[i]!) / was[i]!) * now[i]! : 0));
    rest -= was[i]!;
    done += now[i]!;
  }
  return at;
}

/** The affine map that `f` is, from where it takes three points. */
export function affineOf(f: (p: Point) => Point): Affine {
  const o = f({ x: 0, y: 0 });
  const x = f({ x: 1, y: 0 });
  const y = f({ x: 0, y: 1 });
  return { a: x.x - o.x, b: x.y - o.y, c: y.x - o.x, d: y.y - o.y, e: o.x, f: o.y };
}

/** A line's points the other way round, each bend kept on its section (and to the other side, as the line now runs back). */
export function reversedLine<T extends Point & { bend?: number }>(points: readonly T[], closed = false): T[] {
  const n = points.length;
  const plain = (p: T): T => {
    const { bend: _b, ...rest } = p;
    return rest as T;
  };
  return points.map((_, j) => {
    const q = points[n - 1 - j]!;
    // The section from q onwards was the section into q before.
    const before = n - 2 - j >= 0 ? points[n - 2 - j] : closed ? points[n - 1] : undefined;
    const bend = j === n - 1 && !closed ? undefined : before?.bend;
    return bend ? { ...plain(q), bend: -bend } : plain(q);
  });
}

/** An outline (with its holes) mapped. */
export function transformShape(shape: readonly Polygon[], m: Affine): Polygon[] {
  const mirrored = det(m) < 0;
  return shape.map((p) => ({ outer: ringOf(p.outer, m, mirrored), holes: p.holes.map((h) => ringOf(h, m, mirrored)) }));
}

/**
 * A line's points mapped. A bend (map px, + to the left) is the distance of its curve's middle from the
 * straight section; an affine map takes that middle to the new curve's middle, so the new bend is its
 * distance from the new section.
 */
export function transformLinePoints<T extends Point & { bend?: number }>(points: readonly T[], m: Affine): T[] {
  const moved = points.map((p) => ({ ...p, ...applyAffine(m, p) }));
  return moved.map((p, i) => {
    const a = points[i]!;
    if (!a.bend) return p;
    const b = points[(i + 1) % points.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // The curve's middle: halfway, `bend` to the left (as `wallLines` draws it).
    const apex = applyAffine(m, { x: (a.x + b.x) / 2 + (dy / len) * a.bend, y: (a.y + b.y) / 2 - (dx / len) * a.bend });
    const q = moved[(i + 1) % moved.length]!;
    const ndx = q.x - p.x;
    const ndy = q.y - p.y;
    const nlen = Math.hypot(ndx, ndy) || 1;
    const bend = ((apex.x - (p.x + q.x) / 2) * ndy - (apex.y - (p.y + q.y) / 2) * ndx) / nlen;
    return { ...p, bend: tidy(bend) };
  });
}

/** An asset's place, turn and size (and whether it is mirrored) mapped. */
export function transformPlacement<T extends Point & { rotation: number; scale: number; flip?: boolean }>(p: T, m: Affine): T {
  const at = applyAffine(m, p);
  const mirrored = det(m) < 0;
  const out = { ...p, ...at, rotation: normalAngle(mirrored ? turnOf(m) - p.rotation : p.rotation + turnOf(m)), scale: p.scale * sizeFactor(m) };
  if (mirrored) {
    if (p.flip) delete out.flip;
    else out.flip = true;
  }
  return out;
}

/** The least a handle scales down to: a copy never turns through its anchor. */
const MIN_SCALE = 0.05;

/**
 * A corner handle at `corner` dragged to `p`: scaled from the opposite corner `anchor` – evenly by the
 * drag's share along the diagonal, or (`free`) across and down each on its own.
 */
export function cornerScale(anchor: Point, corner: Point, p: Point, free: boolean): Affine {
  const dx = corner.x - anchor.x;
  const dy = corner.y - anchor.y;
  if (free) {
    const sx = Math.abs(dx) > 1e-9 ? Math.max(MIN_SCALE, (p.x - anchor.x) / dx) : 1;
    const sy = Math.abs(dy) > 1e-9 ? Math.max(MIN_SCALE, (p.y - anchor.y) / dy) : 1;
    return scaleAbout(anchor, sx, sy);
  }
  const len2 = dx * dx + dy * dy;
  const s = len2 > 1e-9 ? Math.max(MIN_SCALE, ((p.x - anchor.x) * dx + (p.y - anchor.y) * dy) / len2) : 1;
  return scaleAbout(anchor, s, s);
}

/** The turning handle dragged from `from` to `to`: turned about `c` by the angle between – in 15° steps, or (`free`) as dragged. */
export function turnFromDrag(c: Point, from: Point, to: Point, free: boolean): Affine {
  const deg = ((Math.atan2(to.y - c.y, to.x - c.x) - Math.atan2(from.y - c.y, from.x - c.x)) * 180) / Math.PI;
  return rotateAbout(c, free ? deg : Math.round(deg / 15) * 15);
}

/** A building mapped: its outline, and its floor's texture turned along (set once the map turns it). */
export function transformBuilding<T extends { shape: Polygon[]; floorRotation?: number }>(b: T, m: Affine): T {
  const turns = mappedAngle(m, 0) !== 0;
  return { ...b, shape: transformShape(b.shape, m), ...(b.floorRotation !== undefined || turns ? { floorRotation: mappedAngle(m, b.floorRotation ?? 0) } : {}) };
}
