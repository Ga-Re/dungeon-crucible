/**
 * The walls an export carries (E-98, Teil B §23.3): the walls sight uses, mapped to what each blocks
 * – movement, sight, light – with doors in their state and secret doors as secret. A cliff blocks
 * movement, and sight one way only (from below, as in the app: its upper side lies left of its
 * drawing direction on the map, whose y points down); light passes it. Walls of sight only (trunks,
 * boulders) do not block movement; portcullises block movement only. Pieces of one kind that meet
 * are joined into chains and straightened within a tolerance, so a VTT gets few long walls. Map px;
 * pure.
 */
import type { Point, Segment } from '../geometry';
import type { Wall } from '../scene';

export type Passage = 'block' | 'limited' | 'none';

export interface ExportWall {
  readonly a: Point;
  readonly b: Point;
  readonly move: boolean;
  readonly sight: Passage;
  readonly light: Passage;
  /** Sight is blocked only for who stands right of a → b (map y down): a cliff seen from below. */
  readonly oneWay: boolean;
  readonly door: 'none' | 'door' | 'secret';
  /** Doors: open. */
  readonly open: boolean;
}

/** More walls than this make a VTT slow: the export warns. */
export const WALL_WARN_COUNT = 2000;

export interface ExportWallOptions {
  /** How far (map px) a straightened chain may stray from its pieces. */
  readonly tolerance: number;
  /** The storey exported; none: the map itself. */
  readonly storey?: string;
  /** Walls (by id) that block sight only: trunks and boulders. */
  readonly sightOnly?: ReadonlySet<string>;
  /** Segments that block movement only: portcullises. */
  readonly moveOnly?: readonly Segment[];
}

type Props = Omit<ExportWall, 'a' | 'b'>;

function propsOf(w: Wall, sightOnly: boolean): Props {
  const base = { oneWay: false, door: 'none' as const, open: false };
  switch (w.kind) {
    case 'window':
      return { ...base, move: true, sight: 'none', light: 'none' };
    case 'slit':
      return { ...base, move: true, sight: 'limited', light: 'limited' };
    case 'door':
    case 'secret-door':
      return { ...base, move: true, sight: 'block', light: 'block', door: w.kind === 'door' ? 'door' : 'secret', open: !!w.open };
    case 'cliff':
      return { ...base, move: true, sight: 'block', light: 'none', oneWay: true };
    default:
      return { ...base, move: !sightOnly, sight: 'block', light: 'block' };
  }
}

interface Piece {
  readonly index: number;
  readonly a: Point;
  readonly b: Point;
  readonly props: Props;
}

const keyOf = (p: Point) => `${Math.round(p.x * 100)}_${Math.round(p.y * 100)}`;

export function exportWalls(walls: readonly Wall[], opts: ExportWallOptions): { walls: ExportWall[]; tooMany: boolean } {
  const pieces: Piece[] = [];
  walls.forEach((w, index) => {
    if ((w.storey ?? undefined) !== opts.storey || (w.x1 === w.x2 && w.y1 === w.y2)) return;
    pieces.push({ index, a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 }, props: propsOf(w, !!opts.sightOnly?.has(w.id)) });
  });
  const groups = new Map<string, Piece[]>();
  for (const p of pieces) {
    const k = JSON.stringify(p.props);
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  const chains: { index: number; points: Point[]; props: Props }[] = [];
  for (const group of groups.values()) {
    const props = group[0]!.props;
    // Each door stands alone; a one-way chain only runs on in its drawing direction.
    if (props.door !== 'none') for (const p of group) chains.push({ index: p.index, points: [p.a, p.b], props });
    else for (const c of joinChains(group, props.oneWay)) chains.push({ ...c, props });
  }
  chains.sort((x, y) => x.index - y.index);
  const out: ExportWall[] = [];
  for (const c of chains) {
    const pts = simplify(c.points, opts.tolerance);
    for (let i = 0; i + 1 < pts.length; i++) out.push({ a: pts[i]!, b: pts[i + 1]!, ...c.props });
  }
  for (const s of opts.moveOnly ?? []) out.push({ a: { x: s.x1, y: s.y1 }, b: { x: s.x2, y: s.y2 }, move: true, sight: 'none', light: 'none', oneWay: false, door: 'none', open: false });
  return { walls: out, tooMany: out.length > WALL_WARN_COUNT };
}

/**
 * The pieces joined where exactly two meet (more meeting at a point: a junction, where chains end).
 * `directed`: a piece only continues one that ends where it starts.
 */
function joinChains(pieces: readonly Piece[], directed: boolean): { index: number; points: Point[] }[] {
  const ends = new Map<string, { piece: number; start: boolean }[]>();
  pieces.forEach((p, i) => {
    for (const [pt, start] of [[p.a, true], [p.b, false]] as const) {
      const k = keyOf(pt);
      ends.set(k, [...(ends.get(k) ?? []), { piece: i, start }]);
    }
  });
  const used = new Set<number>();
  /**
   * The piece running on from `i`'s end (`atEnd`) or start, if exactly two meet there: its index, its
   * far point and whether that is its end. `forward`: walking in drawing direction (a directed chain
   * needs the next to start here; walking back, to end here).
   */
  const next = (i: number, atEnd: boolean, forward: boolean): { piece: number; far: Point; atEnd: boolean } | null => {
    const p = pieces[i]!;
    const here = ends.get(keyOf(atEnd ? p.b : p.a))!;
    if (here.length !== 2) return null;
    const other = here.find((e) => e.piece !== i);
    if (!other || used.has(other.piece)) return null;
    if (directed && other.start !== forward) return null;
    const q = pieces[other.piece]!;
    return { piece: other.piece, far: other.start ? q.b : q.a, atEnd: other.start };
  };
  const out: { index: number; points: Point[] }[] = [];
  for (let i = 0; i < pieces.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    const p = pieces[i]!;
    const points = [p.a, p.b];
    let index = p.index;
    for (const forward of [true, false]) {
      for (let cur = i, atEnd = forward; ; ) {
        const n = next(cur, atEnd, forward);
        if (!n) break;
        used.add(n.piece);
        if (forward) points.push(n.far);
        else points.unshift(n.far);
        index = Math.min(index, pieces[n.piece]!.index);
        cur = n.piece;
        atEnd = n.atEnd;
      }
    }
    out.push({ index, points });
  }
  return out;
}

/** Douglas–Peucker: the polyline with the points left out that lie within `tolerance` of the line kept. */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let far = -1;
    let dist = tolerance;
    for (let i = s + 1; i < e; i++) {
      const d = offLine(points[i]!, points[s]!, points[e]!);
      if (d > dist) {
        dist = d;
        far = i;
      }
    }
    if (far < 0) continue;
    keep[far] = 1;
    stack.push([s, far], [far, e]);
  }
  return points.filter((_, i) => keep[i]);
}

/** How far `p` lies from segment a–b. */
function offLine(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
}
