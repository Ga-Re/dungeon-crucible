/**
 * The edge of a cave (DC-155, E-108): where its mask crosses half dug, as rings and runs ending at the
 * map's border – for the edge's strip and the sight walls. Marching squares over the texel centres, the crossing placed by the
 * values on each side, then simplified. Pure.
 */
import type { Point } from './geometry';
import type { CaveMask } from './cave';

const LEVEL = 127.5;

/** Points of a ring further than `tol` from the line between its neighbours are kept (Douglas–Peucker, per open run). */
function simplify(pts: readonly Point[], tol: number): Point[] {
  if (pts.length < 4) return [...pts];
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const p = pts[a]!;
    const q = pts[b]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    let far = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i]!.x - p.x) * dy - (pts[i]!.y - p.y) * dx) / len;
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (far > tol && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** A ring's area (texels²), sign by its turn. */
export function ringArea(ring: readonly Point[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j]!.x + ring[i]!.x) * (ring[j]!.y - ring[i]!.y);
  return a / 2;
}

/** A piece of the cave's edge: a closed ring, or a run that ends at the map's border. */
export interface CaveEdge {
  readonly points: Point[];
  readonly closed: boolean;
}

/**
 * The cave's edge in texel units (texel centres at x + 0.5): rings round what is dug or left, and runs
 * that end at the map's border (the border itself is no edge) – each simplified within `tol` texels;
 * rings round less than `minArea` texels² and runs shorter than two texels (specks) are left out.
 */
export function caveEdges(m: CaveMask, tol = 0.5, minArea = 4): CaveEdge[] {
  const { width: w, height: h } = m;
  const v = (x: number, y: number) => m.data[(y * w + x) * 4]!;
  // Edge points keyed by the grid edge between texel centres they lie on: horizontal or vertical.
  const key = (x: number, y: number, vertical: boolean) => `${x},${y},${vertical ? 1 : 0}`;
  const point = (x: number, y: number, vertical: boolean): Point => {
    const a = v(x, y);
    const b = vertical ? v(x, y + 1) : v(x + 1, y);
    const t = a === b ? 0.5 : (LEVEL - a) / (b - a);
    return vertical ? { x: x + 0.5, y: y + 0.5 + t } : { x: x + 0.5 + t, y: y + 0.5 };
  };
  // Each crossing linked to the next, walking with the dug side on the left.
  const next = new Map<string, string>();
  const prev = new Set<string>();
  const at = new Map<string, Point>();
  const link = (from: [number, number, boolean], to: [number, number, boolean]) => {
    const kf = key(...from);
    const kt = key(...to);
    next.set(kf, kt);
    prev.add(kt);
    if (!at.has(kf)) at.set(kf, point(...from));
    if (!at.has(kt)) at.set(kt, point(...to));
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = v(x, y) > LEVEL ? 1 : 0;
      const tr = v(x + 1, y) > LEVEL ? 1 : 0;
      const br = v(x + 1, y + 1) > LEVEL ? 1 : 0;
      const bl = v(x, y + 1) > LEVEL ? 1 : 0;
      const T: [number, number, boolean] = [x, y, false];
      const B: [number, number, boolean] = [x, y + 1, false];
      const L: [number, number, boolean] = [x, y, true];
      const R: [number, number, boolean] = [x + 1, y, true];
      switch (tl * 8 + tr * 4 + br * 2 + bl) {
        case 1: link(L, B); break;
        case 2: link(B, R); break;
        case 3: link(L, R); break;
        case 4: link(R, T); break;
        case 5: link(L, T); link(R, B); break;
        case 6: link(B, T); break;
        case 7: link(L, T); break;
        case 8: link(T, L); break;
        case 9: link(T, B); break;
        case 10: link(T, R); link(B, L); break;
        case 11: link(T, R); break;
        case 12: link(R, L); break;
        case 13: link(R, B); break;
        case 14: link(B, L); break;
        default: break;
      }
    }
  }
  const out: CaveEdge[] = [];
  const seen = new Set<string>();
  const walk = (start: string): Point[] => {
    const pts: Point[] = [];
    let k: string | undefined = start;
    while (k && !seen.has(k)) {
      seen.add(k);
      pts.push(at.get(k)!);
      k = next.get(k);
    }
    return pts;
  };
  // Runs first: from where the edge comes in at the border to where it leaves it.
  for (const start of next.keys()) {
    if (prev.has(start) || seen.has(start)) continue;
    const run = walk(start);
    let length = 0;
    for (let i = 1; i < run.length; i++) length += Math.hypot(run[i]!.x - run[i - 1]!.x, run[i]!.y - run[i - 1]!.y);
    if (length >= 2) out.push({ points: simplify(run, tol), closed: false });
  }
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const ring = walk(start);
    if (ring.length < 3 || Math.abs(ringArea(ring)) < minArea) continue;
    // Simplified as two open runs: from its start to the point farthest from it, and on back to the start.
    let far = 0;
    for (let i = 1; i < ring.length; i++) if (Math.hypot(ring[i]!.x - ring[0]!.x, ring[i]!.y - ring[0]!.y) > Math.hypot(ring[far]!.x - ring[0]!.x, ring[far]!.y - ring[0]!.y)) far = i;
    const s = [...simplify(ring.slice(0, far + 1), tol), ...simplify([...ring.slice(far), ring[0]!], tol).slice(1, -1)];
    if (s.length >= 3) out.push({ points: s, closed: true });
  }
  return out;
}
