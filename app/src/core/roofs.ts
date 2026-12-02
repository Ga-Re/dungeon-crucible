/**
 * Roofs (DC-160, E-109): over a building (its outline) or an outline of their own, reaching over the
 * walls by their overhang. What a roof covers, how it is drawn (its edges for the shader, the ridge of
 * a gable roof, the middle of a cone) and whether it is closed on the TV – gone while a player
 * character stands under it, unless the DM opened or closed it by hand. Pure; the table window uses
 * it too, so it imports only types of the file code.
 */
import type { Polygon, Ring } from './poly/types';
import type { Building, Roof } from './sidecar';
import { simplify } from './poly/shapes';

/** Where the light comes from when the map names none: the north-west, as maps are usually lit. */
export const DEFAULT_SUN = 315;
/** The most edges (outline and holes) a roof part is drawn with; more are simplified away. */
export const MAX_ROOF_EDGES = 64;
/** An overhang's corner reaches at most this many times the overhang out (sharp corners). */
const MITER_LIMIT = 3;

/** The outline a roof stands on: its building's (none: the building is gone) or its own. */
export function roofFootprint(roof: Pick<Roof, 'building' | 'shape'>, buildings: readonly Building[]): readonly Polygon[] {
  if (roof.building) return buildings.find((b) => b.id === roof.building)?.shape ?? [];
  return roof.shape ?? [];
}

/** Twice the signed area of `ring` (shoelace): positive turning one way, negative the other. */
function twiceSigned(ring: readonly (readonly [number, number])[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return s;
}

/** `ring` without repeated points, the last not repeating the first. */
function tidyRing(ring: readonly (readonly [number, number])[]): [number, number][] {
  const out: [number, number][] = [];
  for (const [x, y] of ring) {
    const last = out.at(-1);
    if (!last || Math.hypot(last[0] - x, last[1] - y) > 1e-6) out.push([x, y]);
  }
  while (out.length > 1 && Math.hypot(out[0]![0] - out.at(-1)![0], out[0]![1] - out.at(-1)![1]) <= 1e-6) out.pop();
  return out;
}

/**
 * `ring` moved `d` px outward (negative: inward), each corner mitred – capped at `MITER_LIMIT` times
 * `d`, so a sharp corner does not reach far out.
 */
export function grownRing(ring: readonly (readonly [number, number])[], d: number): Ring {
  const pts = tidyRing(ring);
  if (pts.length < 3 || d === 0) return pts;
  const turn = Math.sign(twiceSigned(pts)) || 1;
  const n = pts.length;
  const normal = (a: readonly [number, number], b: readonly [number, number]): [number, number] => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [(turn * dy) / len, (-turn * dx) / len];
  };
  return pts.map((p, i) => {
    const n1 = normal(pts[(i - 1 + n) % n]!, p);
    const n2 = normal(p, pts[(i + 1) % n]!);
    let mx = n1[0] + n2[0];
    let my = n1[1] + n2[1];
    const ml = Math.hypot(mx, my);
    // A corner turning back on itself: out along the first edge's normal.
    if (ml < 1e-9) return [p[0] + n1[0] * d, p[1] + n1[1] * d];
    mx /= ml;
    my /= ml;
    const cos = mx * n1[0] + my * n1[1];
    const reach = Math.min(MITER_LIMIT, 1 / Math.max(cos, 1e-6)) * d;
    return [p[0] + mx * reach, p[1] + my * reach];
  });
}

/** Whether every edge of `moved` (`ring` grown or shrunk point by point) still points the way it did. */
function keepsDirections(ring: readonly (readonly [number, number])[], moved: readonly (readonly [number, number])[]): boolean {
  if (ring.length !== moved.length) return false;
  return ring.every((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const c = moved[i]!;
    const e = moved[(i + 1) % moved.length]!;
    return (b[0] - a[0]) * (e[0] - c[0]) + (b[1] - a[1]) * (e[1] - c[1]) > 0;
  });
}

/** What a roof covers: its footprint grown by its overhang (holes – a courtyard – shrink by it). */
export function roofOutline(roof: Pick<Roof, 'building' | 'shape' | 'overhang'>, buildings: readonly Building[]): Polygon[] {
  const d = Math.max(0, roof.overhang);
  return roofFootprint(roof, buildings).flatMap((p) => {
    const outer = grownRing(p.outer, d);
    if (outer.length < 3) return [];
    // A courtyard the overhang closes turns inside out – its edges point back: gone.
    const holes = p.holes.flatMap((h) => {
      const shrunk = grownRing(h, -d);
      return shrunk.length >= 3 && Math.abs(twiceSigned(shrunk)) > 1 && keepsDirections(tidyRing(h), shrunk) ? [shrunk] : [];
    });
    return [{ outer, holes }];
  });
}

/**
 * The edges a roof part is drawn with – `x1, y1, x2, y2` each, its outline then its holes – at most
 * `MAX_ROOF_EDGES`: a ring with more points is simplified until they fit.
 */
export function roofEdges(part: Polygon, max = MAX_ROOF_EDGES): number[] {
  const rings = [part.outer, ...part.holes].map(tidyRing).filter((r) => r.length >= 3);
  const count = (rs: readonly (readonly unknown[])[]) => rs.reduce((n, r) => n + r.length, 0);
  let kept = rings;
  for (let tol = 0.5; count(kept) > max && tol < 1e6; tol *= 2) {
    // Closed rings simplified as lines from the first point round to it again.
    kept = rings.map((r) => simplify([...r, r[0]!], tol).slice(0, -1)).filter((r) => r.length >= 3);
  }
  const out: number[] = [];
  for (const r of kept) {
    for (let i = 0; i < r.length; i++) {
      if (out.length / 4 >= max) return out;
      const a = r[i]!;
      const b = r[(i + 1) % r.length]!;
      out.push(a[0], a[1], b[0], b[1]);
    }
  }
  return out;
}

/** Roofs on buildings that are gone (merged into another, deleted) go with them. */
export function withoutOrphanRoofs(roofs: readonly Roof[], buildings: readonly Building[]): readonly Roof[] {
  const there = new Set(buildings.map((b) => b.id));
  const kept = roofs.filter((r) => !r.building || there.has(r.building));
  return kept.length === roofs.length ? roofs : kept;
}

/** The ridge a new gable roof gets: along the longer side of what it covers (degrees: 0 left–right, 90 top–bottom). */
export function autoRidge(shape: readonly Polygon[]): number {
  const xs = shape.flatMap((p) => p.outer.map(([x]) => x));
  const ys = shape.flatMap((p) => p.outer.map(([, y]) => y));
  if (!xs.length) return 0;
  return Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys) ? 0 : 90;
}

export interface RoofFrame {
  /** Unit vector along the ridge (gable). */
  readonly along: readonly [number, number];
  /** On the ridge (gable), the apex (cone). */
  readonly center: readonly [number, number];
  /** From the ridge to the farthest eave (gable), from the apex (cone). */
  readonly reach: number;
}

/**
 * The ridge of a gable roof part, `ridge` degrees: through the middle of the part across it; a cone's
 * apex is the middle of its outline.
 */
export function roofFrame(part: Polygon, ridge: number, form: Roof['form']): RoofFrame {
  const pts = part.outer;
  const a = (ridge * Math.PI) / 180;
  const along: [number, number] = [Math.cos(a), Math.sin(a)];
  if (form === 'cone') {
    const xs = pts.map(([x]) => x);
    const ys = pts.map(([, y]) => y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    return { along, center: [cx, cy], reach: Math.max(1, ...pts.map(([x, y]) => Math.hypot(x - cx, y - cy))) };
  }
  // Across the ridge: from its lowest to its highest point; the ridge halfway.
  const across: [number, number] = [-along[1], along[0]];
  const s = pts.map(([x, y]) => x * across[0] + y * across[1]);
  const t = pts.map(([x, y]) => x * along[0] + y * along[1]);
  const sMid = (Math.min(...s) + Math.max(...s)) / 2;
  const tMid = (Math.min(...t) + Math.max(...t)) / 2;
  return {
    along,
    center: [along[0] * tMid + across[0] * sMid, along[1] * tMid + across[1] * sMid],
    reach: Math.max(1, (Math.max(...s) - Math.min(...s)) / 2),
  };
}

function inRing(x: number, y: number, ring: readonly (readonly [number, number])[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** Whether `p` lies in `shape` (in an outline, not in one of its holes). */
export function inShape(shape: readonly Polygon[], p: { x: number; y: number }): boolean {
  return shape.some((part) => inRing(p.x, p.y, part.outer) && !part.holes.some((h) => inRing(p.x, p.y, h)));
}

/**
 * Whether a roof is closed on the TV: as the DM set it by hand in the scene (`manual`); else closed
 * unless a player character (`pcs`) stands under it – on its footprint, not under the overhang.
 */
export function roofClosed(footprint: readonly Polygon[], pcs: readonly { x: number; y: number }[], manual: boolean | undefined): boolean {
  if (manual !== undefined) return !manual;
  return !pcs.some((p) => inShape(footprint, p));
}
