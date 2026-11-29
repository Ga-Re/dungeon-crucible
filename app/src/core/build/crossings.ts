/**
 * Crossings ("Übergänge", E-63, E-95, Teil B §14.4, §15): where a path crosses a cliff or water,
 * the editor proposes one – stairs, a ramp or a ladder at a cliff, a ford, a bridge or a jetty at
 * water – and the DM takes it with a click; crossings by hand too. A crossing keeps intent (its
 * kind, auto or fixed, its ends, width and the path it was made from) and is fitted to the terrain
 * again on every derivation: one made from a path follows that path. Drawn as a straight band
 * from `a` to `b`. Stairs and ramps open a cliff's one-way sight on their width; ladders do not.
 * Map px. Pure.
 */
import type { Point } from '../geometry';
import type { Wall } from '../scene';
import type { Crossing, CrossingKind, PathKind } from './intent';
import type { PathPoint } from './paths';

/** What lies at a map point: its terrace (cliff steps) and its water (depth in ft, current 0–1); null: unknown. */
export type CrossingProbe = (p: Point) => { readonly step: number; readonly water: { readonly depthFt: number; readonly speed: number } | null } | null;

export interface CrossingOptions {
  readonly cell: number;
  /** How wide the face of a cliff dropping `steps` is drawn on its lower side (cells). */
  readonly bandCells: (steps: number) => number;
}

/** A crossing fitted to the terrain: its kind, its ends (lower → upper, bank → bank, bank → water), width and look. */
export interface CrossingFit {
  readonly kind: CrossingKind;
  readonly a: Point;
  readonly b: Point;
  readonly width: number;
  /** Its picture: `stone` or `earth` stairs, `wood` or `stone` bridges, a ramp the path's kind. */
  readonly style?: string;
}

/** Water no deeper (ft) and slower than this is forded (Teil B §14.4). */
const FORD_DEPTH_FT = 1.5;
const FORD_SPEED = 0.6;
/** Water wider than this (cells) is bridged however shallow: a brook is forded, a river not. */
const FORD_SPAN_CELLS = 4;
/** Shorter than this (px) a crossing is nothing: it opens no sight and is hit by no click. */
const MIN_LENGTH = 1;
/** Cliff edges nearer than this (cells) along a path are one flight. */
const FLIGHT_CELLS = 0.6;
/** How far a crossing reaches onto the ground at its ends (cells). */
const LAND_CELLS = 0.3;
/** Narrower than this (cells): a ladder. */
const LADDER_CELLS = 0.5;
/** A crossing made from a path follows it while it stays this near (cells, Teil B §15.5). */
const FOLLOW_CELLS = 2;

/** The look a kind takes by the path it is on (none: chosen for the kind). */
function styleOf(kind: CrossingKind, path: PathKind | null): string | undefined {
  if (kind === 'stairs') return path === 'trail' ? 'earth' : 'stone';
  if (kind === 'bridge') return path === 'cobblestone' || path === 'flagstone' ? 'stone' : 'wood';
  if (kind === 'ramp') return path ?? 'track';
  return undefined;
}

const along = (p: Point, u: Point, d: number): Point => ({ x: p.x + u.x * d, y: p.y + u.y * d });
const unit = (a: Point, b: Point): Point => {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
};

/** `points` every `step` px along the line. */
function resample(points: readonly Point[], step: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

/**
 * Where `line` (a sampled path: its kind, width and points) crosses a cliff or water, the crossing
 * proposed there: at a cliff stairs (a ramp on a track of one step; a ladder on a narrow path), from
 * below its face to just over its edge; at water a ford where it is shallow and calm, else a
 * bridge, from bank to bank; a jetty where the path ends in the water.
 */
export function proposeCrossings(line: { readonly kind: PathKind | null; readonly width: number; readonly points: readonly Point[] }, probe: CrossingProbe, o: CrossingOptions): CrossingFit[] {
  const pts = resample(line.points, o.cell * 0.1);
  const at = pts.map((p) => probe(p));
  const out: CrossingFit[] = [];
  const width = Math.max(line.width, o.cell * 0.25);
  let i = 1;
  // A path that starts in the water: a jetty from where it reaches land out to its start.
  let k = 0;
  while (k < pts.length && at[k]?.water) k++;
  if (k > 0 && k < pts.length && at[k]) {
    const u = unit(pts[0]!, pts[k]!);
    out.push({ kind: 'jetty', a: along(pts[k]!, u, o.cell * LAND_CELLS), b: pts[0]!, width });
    i = k + 1;
  }
  while (i < pts.length) {
    const prev = at[i - 1];
    const cur = at[i];
    if (!prev || !cur) {
      i++;
      continue;
    }
    if (!prev.water && cur.water) {
      // Into the water: on to the other bank (or the path's end).
      const bank = pts[i - 1]!;
      let depth = 0;
      let speed = 0;
      let j = i;
      while (j < pts.length && at[j]?.water) {
        depth = Math.max(depth, at[j]!.water!.depthFt);
        speed = Math.max(speed, at[j]!.water!.speed);
        j++;
      }
      if (j >= pts.length || !at[j]) {
        const end = pts[j - 1]!;
        const u = unit(bank, end);
        out.push({ kind: 'jetty', a: along(bank, u, -o.cell * LAND_CELLS), b: end, width });
        break;
      }
      const other = pts[j]!;
      const u = unit(bank, other);
      const span = Math.hypot(other.x - bank.x, other.y - bank.y);
      const kind: CrossingKind = depth <= FORD_DEPTH_FT && speed < FORD_SPEED && span <= o.cell * FORD_SPAN_CELLS ? 'ford' : 'bridge';
      out.push({ kind, a: along(bank, u, -o.cell * LAND_CELLS), b: along(other, u, o.cell * LAND_CELLS), width, ...(styleOf(kind, line.kind) ? { style: styleOf(kind, line.kind) } : {}) });
      i = j + 1;
      continue;
    }
    if (!prev.water && !cur.water && prev.step !== cur.step) {
      // A cliff: this edge and those just after it are one flight.
      const edges = [{ at: { x: (pts[i - 1]!.x + pts[i]!.x) / 2, y: (pts[i - 1]!.y + pts[i]!.y) / 2 }, from: prev.step, to: cur.step }];
      let j = i + 1;
      let last = i;
      while (j < pts.length && Math.hypot(pts[j]!.x - pts[last]!.x, pts[j]!.y - pts[last]!.y) <= o.cell * FLIGHT_CELLS) {
        const p = at[j - 1];
        const q = at[j];
        if (q?.water || !p || !q) break;
        if (p.step !== q.step) {
          edges.push({ at: { x: (pts[j - 1]!.x + pts[j]!.x) / 2, y: (pts[j - 1]!.y + pts[j]!.y) / 2 }, from: p.step, to: q.step });
          last = j;
        }
        j++;
      }
      const drop = Math.abs(edges[edges.length - 1]!.to - edges[0]!.from);
      if (drop > 0) {
        const up = edges[edges.length - 1]!.to > edges[0]!.from;
        const low = up ? edges[0]!.at : edges[edges.length - 1]!.at;
        const high = up ? edges[edges.length - 1]!.at : edges[0]!.at;
        const u = up ? unit(edges[0]!.at, pts[last]!) : unit(pts[last]!, edges[0]!.at);
        // A flight's edges in one place: the direction along the path there.
        const dir = Math.hypot(high.x - low.x, high.y - low.y) > 1e-6 ? unit(low, high) : u;
        const kind: CrossingKind = width < o.cell * LADDER_CELLS ? 'ladder' : line.kind === 'track' && drop === 1 ? 'ramp' : 'stairs';
        const style = styleOf(kind, line.kind);
        out.push({ kind, a: along(low, dir, -(o.bandCells(drop) + 0.25) * o.cell), b: along(high, dir, o.cell * 0.35), width, ...(style ? { style } : {}) });
      }
      i = last + 1;
      continue;
    }
    i++;
  }
  return out;
}

/** What scattered things keep off of a crossing drawn (E-95): its band, without a hem. */
export function crossingKeepOff(c: { readonly points: readonly PathPoint[] }): { kind: PathKind; points: readonly PathPoint[] } {
  return { kind: 'boardwalk', points: c.points };
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * A crossing fitted anew: one made from a path takes the proposal on that path nearest where it
 * was (its kind kept if fixed) while there is one within two cells; else it stays where it was
 * drawn, its kind chosen from what it spans if auto (a bridge over water, stairs else).
 */
export function fitCrossing(c: Pick<Crossing, 'kind' | 'a' | 'b' | 'width' | 'style'>, path: { readonly kind: PathKind; readonly width: number; readonly points: readonly Point[] } | null, probe: CrossingProbe, o: CrossingOptions): CrossingFit {
  const here = mid(c.a, c.b);
  if (path) {
    const best = proposeCrossings(path, probe, o)
      .map((p) => ({ p, d: Math.hypot(mid(p.a, p.b).x - here.x, mid(p.a, p.b).y - here.y) }))
      .filter((x) => x.d <= o.cell * FOLLOW_CELLS)
      .sort((x, y) => x.d - y.d)[0]?.p;
    if (best) {
      const kind = c.kind === 'auto' ? best.kind : c.kind;
      const style = c.style ?? (kind === best.kind ? best.style : styleOf(kind, path.kind));
      return { kind, a: best.a, b: best.b, width: c.width, ...(style ? { style } : {}) };
    }
  }
  let kind: CrossingKind;
  if (c.kind !== 'auto') kind = c.kind;
  else {
    const found = proposeCrossings({ kind: null, width: c.width, points: [c.a, c.b] }, probe, o)[0];
    kind = found?.kind ?? (probe(here)?.water ? 'bridge' : 'stairs');
    if (kind === 'jetty' && probe(c.a)?.water && probe(c.b)?.water) kind = 'bridge';
  }
  const style = c.style ?? styleOf(kind, path?.kind ?? null);
  return { kind, a: c.a, b: c.b, width: c.width, ...(style ? { style } : {}) };
}

/** How long a crossing is (px). */
export const crossingLength = (f: Pick<CrossingFit, 'a' | 'b'>): number => Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y);

/** Whether `p` lies on the band a crossing covers, `grow` px wider on each side; never on one shorter than a pixel. */
export function onCrossing(f: Pick<CrossingFit, 'a' | 'b' | 'width'>, p: Point, grow = 0): boolean {
  if (crossingLength(f) < MIN_LENGTH) return false;
  const quad = crossingQuad(f, grow);
  let sign = 0;
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % quad.length]!;
    const c = Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    if (!c) continue;
    if (sign && c !== sign) return false;
    sign = c;
  }
  return true;
}

/** The corners of the band a crossing covers, `grow` px wider on each side. */
export function crossingQuad(f: Pick<CrossingFit, 'a' | 'b' | 'width'>, grow = 0): Point[] {
  const u = unit(f.a, f.b);
  const h = f.width / 2 + grow;
  const n = { x: -u.y * h, y: u.x * h };
  return [
    { x: f.a.x + n.x, y: f.a.y + n.y },
    { x: f.b.x + n.x, y: f.b.y + n.y },
    { x: f.b.x - n.x, y: f.b.y - n.y },
    { x: f.a.x - n.x, y: f.a.y - n.y },
  ];
}

/** The parameter range (0–1) of segment p–q inside the convex `quad` (Cyrus–Beck); null: outside. */
function inside(p: Point, q: Point, quad: readonly Point[]): [number, number] | null {
  let t0 = 0;
  let t1 = 1;
  // Which way the corners turn, so "inside" is the same side of every edge.
  const turn = Math.sign((quad[1]!.x - quad[0]!.x) * (quad[2]!.y - quad[1]!.y) - (quad[1]!.y - quad[0]!.y) * (quad[2]!.x - quad[1]!.x)) || 1;
  for (let i = 0; i < quad.length; i++) {
    const e0 = quad[i]!;
    const e1 = quad[(i + 1) % quad.length]!;
    // Inward normal of the edge.
    const nx = -(e1.y - e0.y) * turn;
    const ny = (e1.x - e0.x) * turn;
    const num = nx * (p.x - e0.x) + ny * (p.y - e0.y);
    const den = nx * (q.x - p.x) + ny * (q.y - p.y);
    if (Math.abs(den) < 1e-12) {
      if (num < 0) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

/**
 * The walls with the one-way walls of cliffs taken away where stairs or a ramp cross them, on
 * their width (E-95): sight runs up and down them freely there. Ladders, bridges and the rest
 * leave every wall. The same list if nothing is cut.
 */
export function openCliffs(walls: readonly Wall[], fits: readonly CrossingFit[]): readonly Wall[] {
  const quads = fits.filter((f) => (f.kind === 'stairs' || f.kind === 'ramp') && crossingLength(f) >= MIN_LENGTH).map((f) => crossingQuad(f));
  if (!quads.length) return walls;
  let cut = false;
  const out: Wall[] = [];
  for (const w of walls) {
    if (w.kind !== 'cliff') {
      out.push(w);
      continue;
    }
    const p = { x: w.x1, y: w.y1 };
    const q = { x: w.x2, y: w.y2 };
    const gone = quads.map((quad) => inside(p, q, quad)).filter((r): r is [number, number] => !!r).sort((a, b) => a[0] - b[0]);
    if (!gone.length) {
      out.push(w);
      continue;
    }
    cut = true;
    let from = 0;
    let n = 0;
    const piece = (t0: number, t1: number) => {
      if (t1 - t0 < 1e-6) return;
      out.push({ ...w, id: `${w.id}~${n++}`, x1: p.x + (q.x - p.x) * t0, y1: p.y + (q.y - p.y) * t0, x2: p.x + (q.x - p.x) * t1, y2: p.y + (q.y - p.y) * t1 });
    };
    for (const [t0, t1] of gone) {
      piece(from, t0);
      from = Math.max(from, t1);
    }
    piece(from, 1);
  }
  return cut ? out : walls;
}
