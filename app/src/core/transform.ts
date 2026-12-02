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

export function applyAffine(m: Affine, p: Point): Point {
  return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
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
  const out = ring.map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] as [number, number]);
  // Mirrored, a ring would run the other way round: put back so outlines and holes keep theirs.
  return mirrored ? out.reverse() : out;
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
    return { ...p, bend };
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
