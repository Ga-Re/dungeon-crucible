/**
 * The edge of a cave (DC-155, E-108): where its mask crosses half dug, as rings and runs ending at the
 * map's border – for the edge's strip and the sight walls. Marching squares over the texel centres, the crossing placed by the
 * values on each side, then simplified. Pure.
 */
import type { Point } from './geometry';
import { paintCaveShape, type CaveMask } from './cave';
import { caveRoughReach, caveRoughSpot } from './caveNoise';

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
  /** Its strip fades out at its start and its end (DC-197: where the edge runs into something built); none: it ends hard. */
  readonly fade?: readonly [boolean, boolean];
}

/**
 * `edge` without the parts where `calm` holds (texel units; walked in steps of `step`): the runs left
 * over. Each fades out where it was cut (the mouth of a tunnel) – or, with `reach`, goes on that far
 * into the calm part and ends hard: the cave's edge strip then butts against the wall built at the
 * rock (DM 2026-12-05; the calm part reaches that far round a wall). Nothing calm on it: the edge as it is.
 */
export function withoutCalm(edge: CaveEdge, calm: (p: Point) => boolean, step = 1, reach = 0): CaveEdge[] {
  const pts = edge.closed ? [...edge.points, edge.points[0]!] : edge.points;
  // The edge walked finely, each point with whether it is calm.
  const walk: { p: Point; calm: boolean }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    if (i === 0) {
      walk.push({ p: a, calm: calm(a) });
      continue;
    }
    const from = pts[i - 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(a.x - from.x, a.y - from.y) / step));
    for (let k = 1; k <= n; k++) {
      const p = { x: from.x + ((a.x - from.x) * k) / n, y: from.y + ((a.y - from.y) * k) / n };
      walk.push({ p, calm: calm(p) });
    }
  }
  if (!walk.some((w) => w.calm)) return [edge];
  // Each run as the stretch of the walk it covers (`to` behind its last point).
  const runs: { from: number; to: number; cutStart: boolean; cutEnd: boolean }[] = [];
  let from = -1;
  walk.forEach((w, i) => {
    if (!w.calm) {
      if (from < 0) from = i;
    } else if (from >= 0) {
      runs.push({ from, to: i, cutStart: from > 0, cutEnd: true });
      from = -1;
    }
  });
  if (from >= 0) runs.push({ from, to: walk.length, cutStart: from > 0, cutEnd: false });
  // On into the calm part at each cut, along the edge, as far as `reach`.
  const on = (i: number, dir: 1 | -1): Point[] => {
    const more: Point[] = [];
    let left = reach;
    for (let j = i; j >= 0 && j < walk.length && walk[j]!.calm && left > 0; j += dir) {
      const before = walk[j - dir]?.p;
      if (before) left -= Math.hypot(walk[j]!.p.x - before.x, walk[j]!.p.y - before.y);
      more.push(walk[j]!.p);
    }
    return more;
  };
  const parts = runs.map((r) => ({
    points: [...(r.cutStart ? on(r.from - 1, -1).reverse() : []), ...walk.slice(r.from, r.to).map((w) => w.p), ...(r.cutEnd ? on(r.to, 1) : [])],
    cutStart: r.cutStart, cutEnd: r.cutEnd,
  }));
  // A ring cut open: its last run goes on into its first (they met at the ring's start).
  if (edge.closed && parts.length > 1 && !parts[0]!.cutStart && !parts.at(-1)!.cutEnd) {
    const last = parts.pop()!;
    const first = parts.shift()!;
    parts.unshift({ points: [...last.points, ...first.points.slice(1)], cutStart: last.cutStart, cutEnd: first.cutEnd });
  }
  return parts.filter((r) => r.points.length >= 2).map((r) => ({ points: r.points, closed: false, ...(reach > 0 ? {} : { fade: [r.cutStart, r.cutEnd] as const }) }));
}

/**
 * The cave's edge in texel units (texel centres at x + 0.5): rings round what is dug or left, and runs
 * that end at the map's border (the border itself is no edge) – each simplified within `tol` texels;
 * rings round less than `minArea` texels² and runs shorter than two texels (specks) are left out.
 */
export function caveEdges(m: CaveMask, tol = 0.5, minArea = 4): CaveEdge[] {
  const { width: w, data } = m;
  return fieldEdges(w, m.height, data, 4, tol, minArea);
}

/**
 * The cave's edge as closed rings only (DC-194): where the cave reaches the map's border the ring
 * runs along it – as if rock lay round the map. For working on a piece of the cave as a shape; the
 * edge's strip and the sight walls take `caveEdges`, where the border is no edge.
 */
export function closedCaveEdges(m: CaveMask, tol = 0.5, minArea = 4): CaveEdge[] {
  const { width: w, height: h, data } = m;
  // The dug values with a texel of rock all round.
  const pw = w + 2;
  const padded = new Uint8Array(pw * (h + 2));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) padded[(y + 1) * pw + x + 1] = data[(y * w + x) * 4]!;
  const clampTo = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return fieldEdges(pw, h + 2, padded, 1, tol, minArea)
    .filter((e) => e.closed)
    .map((e) => ({ closed: true, points: e.points.map((p) => ({ x: clampTo(p.x - 1, w), y: clampTo(p.y - 1, h) })) }));
}

/**
 * The cave's edge as it is drawn with a rough edge (DC-188): the shader looks every spot's mask up a
 * little off (`caveRoughSpot`), which bends the edge and, when rough enough, opens pockets and
 * leaves islands the plain mask does not have. Worked out the same way here, on a grid `fine` times
 * as fine as the mask – only near the mask's edge, the rest is as the mask –, then traced like the
 * plain edge. In texel units of the mask. `roughness` 0: the plain edge.
 */
export function roughCaveEdges(m: CaveMask, roughness: number, fine = 2, tol = 0.5, minArea = 4): CaveEdge[] {
  if (!(roughness > 0)) return caveEdges(m, tol, minArea);
  const { width: w, height: h, data } = m;
  const dug = (x: number, y: number) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4]!;
  // Texels within reach of the mask's edge: where a spot may look up another value than its own.
  const reach = Math.ceil(caveRoughReach(roughness)) + 2;
  const near = nearEdge(w, h, (x, y) => data[(y * w + x) * 4]! > LEVEL, reach);
  const fw = w * fine;
  const fh = h * fine;
  const field = new Uint8Array(fw * fh);
  const spot = new Float64Array(2);
  for (let fy = 0; fy < fh; fy++) {
    const ty = Math.min(h - 1, Math.floor(fy / fine));
    for (let fx = 0; fx < fw; fx++) {
      const tx = Math.min(w - 1, Math.floor(fx / fine));
      if (!near[ty * w + tx]) {
        field[fy * fw + fx] = data[(ty * w + tx) * 4]!;
        continue;
      }
      // As the shader: calm toward the map's border and where the mask says so (B).
      const px = (fx + 0.5) / fine;
      const py = (fy + 0.5) / fine;
      const border = Math.min(px, py, w - px, h - py);
      const local = roughness * Math.min(1, Math.max(0, border / 8)) * (1 - data[(ty * w + tx) * 4 + 2]! / 255);
      caveRoughSpot(px, py, local, spot);
      // The mask between its texel centres, as the graphics card reads it.
      const u = spot[0]! - 0.5;
      const v = spot[1]! - 0.5;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const ax = u - x0;
      const ay = v - y0;
      const top = dug(x0, y0) + (dug(x0 + 1, y0) - dug(x0, y0)) * ax;
      const bottom = dug(x0, y0 + 1) + (dug(x0 + 1, y0 + 1) - dug(x0, y0 + 1)) * ax;
      field[fy * fw + fx] = top + (bottom - top) * ay;
    }
  }
  return fieldEdges(fw, fh, field, 1, tol * fine, minArea * fine * fine).map((e) => ({ closed: e.closed, points: e.points.map((p) => ({ x: p.x / fine, y: p.y / fine })) }));
}

/**
 * The outline of shapes as it is drawn with a rough edge (DM 2026-12-04: a rise or pit looks the same on
 * every storey that shows it): the shapes (each its rings, in texels of a mask over a map `mapW` × `mapH`
 * texels) filled, looked up by the shader's noise (`caveRoughSpot`, calm toward the map's border) and
 * traced – closed rings in texels, round what is inside or left out of it. Only the shapes' own
 * surroundings are worked on. `roughness` 0 is not handled here (the shapes themselves are the outline).
 */
export function roughOutline(shapes: readonly (readonly (readonly Point[])[])[], roughness: number, mapW: number, mapH: number, fine = 2): Point[][] {
  const all = shapes.flat(2);
  if (!all.length) return [];
  const pad = Math.ceil(caveRoughReach(roughness)) + 4;
  const ox = Math.floor(Math.min(...all.map((p) => p.x))) - pad;
  const oy = Math.floor(Math.min(...all.map((p) => p.y))) - pad;
  const w = Math.ceil(Math.max(...all.map((p) => p.x))) + pad - ox;
  const h = Math.ceil(Math.max(...all.map((p) => p.y))) + pad - oy;
  const m: CaveMask = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  for (const rings of shapes) paintCaveShape(m, rings.map((ring) => ring.map((p) => ({ x: p.x - ox, y: p.y - oy }))), true);
  const data = m.data;
  const inside = (x: number, y: number) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4]!;
  const near = nearEdge(w, h, (x, y) => data[(y * w + x) * 4]! > LEVEL, Math.ceil(caveRoughReach(roughness)) + 2);
  const fw = w * fine;
  const fh = h * fine;
  const field = new Uint8Array(fw * fh);
  const spot = new Float64Array(2);
  for (let fy = 0; fy < fh; fy++) {
    const ty = Math.min(h - 1, Math.floor(fy / fine));
    for (let fx = 0; fx < fw; fx++) {
      const tx = Math.min(w - 1, Math.floor(fx / fine));
      if (!near[ty * w + tx]) {
        field[fy * fw + fx] = data[(ty * w + tx) * 4]!;
        continue;
      }
      // In the map's texels: the noise lies on the map, wherever the shape does.
      const px = (fx + 0.5) / fine + ox;
      const py = (fy + 0.5) / fine + oy;
      const border = Math.min(px, py, mapW - px, mapH - py);
      caveRoughSpot(px, py, roughness * Math.min(1, Math.max(0, border / 8)), spot);
      const u = spot[0]! - ox - 0.5;
      const v = spot[1]! - oy - 0.5;
      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const ax = u - x0;
      const ay = v - y0;
      const top = inside(x0, y0) + (inside(x0 + 1, y0) - inside(x0, y0)) * ax;
      const bottom = inside(x0, y0 + 1) + (inside(x0 + 1, y0 + 1) - inside(x0, y0 + 1)) * ax;
      field[fy * fw + fx] = top + (bottom - top) * ay;
    }
  }
  return fieldEdges(fw, fh, field, 1, 0.5 * fine, 4 * fine * fine).filter((e) => e.closed).map((e) => e.points.map((p) => ({ x: p.x / fine + ox, y: p.y / fine + oy })));
}

/** Per texel whether one of another kind (dug or not) lies within `reach` texels of it (a square round it). */
function nearEdge(w: number, h: number, isDug: (x: number, y: number) => boolean, reach: number): Uint8Array {
  // Along the rows, then down the columns: how many dug texels a window holds tells all, none or some.
  const rows = new Uint8Array(w * h);
  const count = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    count[0] = 0;
    for (let x = 0; x < w; x++) count[x + 1] = count[x]! + (isDug(x, y) ? 1 : 0);
    for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - reach);
      const b = Math.min(w, x + reach + 1);
      const n = count[b]! - count[a]!;
      rows[y * w + x] = n === 0 ? 0 : n === b - a ? 2 : 1;
    }
  }
  const out = new Uint8Array(w * h);
  const none = new Int32Array(h + 1);
  const all = new Int32Array(h + 1);
  for (let x = 0; x < w; x++) {
    none[0] = 0;
    all[0] = 0;
    for (let y = 0; y < h; y++) {
      none[y + 1] = none[y]! + (rows[y * w + x] === 0 ? 1 : 0);
      all[y + 1] = all[y]! + (rows[y * w + x] === 2 ? 1 : 0);
    }
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - reach);
      const b = Math.min(h, y + reach + 1);
      const same = none[b]! - none[a]! === b - a || all[b]! - all[a]! === b - a;
      out[y * w + x] = same ? 0 : 1;
    }
  }
  return out;
}

/** The edge of a field of values 0…255 (every `step`-th of `values`, row by row; texel centres at x + 0.5) where it crosses half, as `caveEdges` says. */
function fieldEdges(w: number, h: number, values: Uint8Array | Uint8ClampedArray, step: number, tol: number, minArea: number): CaveEdge[] {
  const v = (x: number, y: number) => values[(y * w + x) * step]!;
  // Edge points keyed by the grid edge between texel centres they lie on: horizontal or vertical.
  const key = (x: number, y: number, vertical: boolean) => (y * w + x) * 2 + (vertical ? 1 : 0);
  const point = (x: number, y: number, vertical: boolean): Point => {
    const a = v(x, y);
    const b = vertical ? v(x, y + 1) : v(x + 1, y);
    const t = a === b ? 0.5 : (LEVEL - a) / (b - a);
    return vertical ? { x: x + 0.5, y: y + 0.5 + t } : { x: x + 0.5 + t, y: y + 0.5 };
  };
  // Each crossing linked to the next, walking with the dug side on the left.
  const next = new Map<number, number>();
  const prev = new Set<number>();
  const at = new Map<number, Point>();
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
      const i = (y * w + x) * step;
      const tl = values[i]! > LEVEL ? 1 : 0;
      const tr = values[i + step]! > LEVEL ? 1 : 0;
      const br = values[i + (w + 1) * step]! > LEVEL ? 1 : 0;
      const bl = values[i + w * step]! > LEVEL ? 1 : 0;
      // All dug or none (nearly every cell): no edge crosses it.
      const corners = tl * 8 + tr * 4 + br * 2 + bl;
      if (corners === 0 || corners === 15) continue;
      const T: [number, number, boolean] = [x, y, false];
      const B: [number, number, boolean] = [x, y + 1, false];
      const L: [number, number, boolean] = [x, y, true];
      const R: [number, number, boolean] = [x + 1, y, true];
      switch (corners) {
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
  const seen = new Set<number>();
  const walk = (start: number): Point[] => {
    const pts: Point[] = [];
    let k: number | undefined = start;
    while (k !== undefined && !seen.has(k)) {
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
