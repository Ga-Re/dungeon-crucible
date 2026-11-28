/**
 * Openings (E-92, Teil B §16.5, O-A2): doors, double doors, secret doors, portcullises, windows,
 * arrow slits, archways and breaches. One in a wall line sits on the line nearest its point, as
 * wide as it is, along it; one without a line sits across a passage in the rock – from rock to
 * rock the shortest way (straight or diagonal), so a door closes a corridor (DM 2026-11-28).
 *
 * What they let through, by kind and state (open, found: scene state, A.4): a door blocks sight
 * closed; a secret door is wall until found, then a door; a window lets sight through; an arrow slit
 * only from right in front (a cell); portcullis, archway and breach block no sight (movement is
 * recorded, not enforced). They cut their width out of their line – a secret door not found leaves
 * it whole to the eye (its wall of sight still blocks). The TV gets only those inside what the
 * players explored, never a secret door not found, and no ids. Map px; pure.
 */
import { fromCellSpace, type GridConfig } from '../grid';
import type { Point } from '../geometry';
import type { Polygon } from '../poly/types';
import { isInside } from '../poly/fog';
import type { Wall } from '../scene';
import type { Opening, WallLine } from './intent';
import type { CliffSource } from './terrain/cliffs';
import { rockAt } from './terrain/rock';
import type { TvWallLine } from './wallLines';

type Kind = Opening['kind'];
type Material = NonNullable<Opening['material']>;

/** Per kind: its usual width in cells, and its material unless one is chosen. */
export const OPENING_LOOKS: Record<Kind, { readonly width: number; readonly material: Material }> = {
  door: { width: 1, material: 'wood' },
  'double-door': { width: 2, material: 'wood' },
  portcullis: { width: 2, material: 'iron' },
  window: { width: 1, material: 'wood' },
  'arrow-slit': { width: 0.25, material: 'stone' },
  archway: { width: 1.5, material: 'stone' },
  breach: { width: 1.5, material: 'stone' },
};

/** Kinds a secret can hide (the schema's rule). */
const DOORS: readonly Kind[] = ['door', 'double-door'];

/** How near (cells) one has to stand to see through an arrow slit. */
const SLIT_REACH = 1;
/** How far (cells) a passage is searched for its rock on either side. */
const PASSAGE_REACH = 4;

/** An opening where it sits, with its state. */
export interface PlacedOpening {
  readonly id: string;
  readonly kind: Kind;
  /** Its two ends (map px): along its wall line, or rock to rock across its passage. */
  readonly a: Point;
  readonly b: Point;
  readonly secret: boolean;
  readonly found: boolean;
  readonly open: boolean;
  readonly hinge: 'start' | 'end';
  readonly opensTo: 'left' | 'right';
  readonly material: Material;
  /** The wall line it sits in; none: across a passage in the rock. */
  readonly wall?: string;
}

/** The rock the openings without a line sit in. */
export interface OpeningRock {
  readonly source: CliffSource;
  readonly rockGround: boolean;
}

/**
 * The openings of `storey` (none: the map itself) where they sit, with their state from `state`
 * (`<id>` open, `<id>:found` found; scene state). One that has nowhere to sit is left out.
 */
export function placeOpenings(openings: readonly Opening[], lines: readonly WallLine[], rock: OpeningRock, grid: GridConfig, storey: string | undefined, state: Readonly<Record<string, boolean>>): PlacedOpening[] {
  const out: PlacedOpening[] = [];
  for (const o of openings) {
    if ((o.storey ?? undefined) !== storey) continue;
    const ends = o.wall ? onLine(o, lines.find((l) => l.id === o.wall)) : acrossPassage(rock, grid, { x: o.x, y: o.y });
    if (!ends) continue;
    const secret = o.secret && DOORS.includes(o.kind);
    out.push({
      id: o.id,
      kind: o.kind,
      ...ends,
      secret,
      found: secret && !!state[`${o.id}:found`],
      open: !!state[o.id],
      hinge: o.hinge ?? 'start',
      opensTo: o.opensTo ?? 'left',
      material: o.material ?? OPENING_LOOKS[o.kind].material,
      ...(o.wall ? { wall: o.wall } : {}),
    });
  }
  return out;
}

/** On `line` nearest the opening's point: its width along the segment there. */
function onLine(o: Opening, line: WallLine | undefined): { a: Point; b: Point } | null {
  if (!line) return null;
  const pts = line.closed ? [...line.points, line.points[0]!] : line.points;
  let best: { p: Point; u: Point; d: number } | null = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-9) continue;
    const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const t = Math.max(0, Math.min(len, (o.x - a.x) * u.x + (o.y - a.y) * u.y));
    const p = { x: a.x + u.x * t, y: a.y + u.y * t };
    const d = Math.hypot(p.x - o.x, p.y - o.y);
    if (!best || d < best.d) best = { p, u, d };
  }
  if (!best) return null;
  const h = o.width / 2;
  return { a: { x: best.p.x - best.u.x * h, y: best.p.y - best.u.y * h }, b: { x: best.p.x + best.u.x * h, y: best.p.y + best.u.y * h } };
}

/** Across the passage at `p`: from rock to rock the shortest of four ways (straight, diagonal); none: not in a passage. */
export function acrossPassage(rock: OpeningRock, grid: GridConfig, p: Point): { a: Point; b: Point } | null {
  const isRock = (q: Point) => rockAt(rock.source, rock.rockGround, grid, q);
  if (isRock(p)) return null;
  const cell = grid.cellWidth;
  // Where the rock begins from `p` along `u`, within reach: stepped, then halved down to a pixel.
  const hit = (u: Point): number | null => {
    const step = cell / 16;
    let free = 0;
    for (let t = step; t <= PASSAGE_REACH * cell; t += step) {
      if (!isRock({ x: p.x + u.x * t, y: p.y + u.y * t })) {
        free = t;
        continue;
      }
      let lo = free;
      let hi = t;
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2;
        if (isRock({ x: p.x + u.x * mid, y: p.y + u.y * mid })) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    return null;
  };
  let best: { a: Point; b: Point; span: number } | null = null;
  for (const deg of [90, 0, 45, 135]) {
    const r = (deg * Math.PI) / 180;
    // Grid directions: the map's grid may be turned.
    const o = fromCellSpace(grid, { x: 0, y: 0 });
    const e = fromCellSpace(grid, { x: Math.cos(r), y: Math.sin(r) });
    const len = Math.hypot(e.x - o.x, e.y - o.y) || 1;
    const u = { x: (e.x - o.x) / len, y: (e.y - o.y) / len };
    const plus = hit(u);
    const minus = hit({ x: -u.x, y: -u.y });
    if (plus === null || minus === null) continue;
    const span = plus + minus;
    if (!best || span < best.span - 1e-6) best = { a: { x: p.x - u.x * minus, y: p.y - u.y * minus }, b: { x: p.x + u.x * plus, y: p.y + u.y * plus }, span };
  }
  return best ? { a: best.a, b: best.b } : null;
}

/** The walls of sight of placed openings (O-A2): by kind and state; those that let sight through freely have none. */
export function openingWalls(placed: readonly PlacedOpening[], grid: GridConfig): Wall[] {
  const out: Wall[] = [];
  for (const o of placed) {
    const seg = { id: o.id, x1: o.a.x, y1: o.a.y, x2: o.b.x, y2: o.b.y };
    if (DOORS.includes(o.kind)) {
      if (o.secret && !o.found) out.push({ ...seg, kind: 'wall' });
      else out.push({ ...seg, kind: o.secret ? 'secret-door' : 'door', open: o.open });
    } else if (o.kind === 'window') out.push({ ...seg, kind: 'window' });
    else if (o.kind === 'arrow-slit') out.push({ ...seg, kind: 'slit', reach: SLIT_REACH * grid.cellWidth });
  }
  return out;
}

/**
 * `lines` (a closed one round) with the openings in them cut out. `all`: every opening (for
 * sight: a secret door's wall stands in its gap); else not a secret door not found (to the eye
 * it is wall).
 */
export function cutWallLines(lines: readonly WallLine[], placed: readonly PlacedOpening[], all = false): (TvWallLine & { id: string })[] {
  const out: (TvWallLine & { id: string })[] = [];
  for (const line of lines) {
    const pts = line.closed ? [...line.points, line.points[0]!] : [...line.points];
    // Distance along the line of every point, and the stretches the openings take out of it.
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
    const along = (q: Point) => {
      let best = { d: Infinity, s: 0 };
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const len = at[i + 1]! - at[i]!;
        if (len < 1e-9) continue;
        const t = Math.max(0, Math.min(len, ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / len));
        const d = Math.hypot(a.x + ((b.x - a.x) * t) / len - q.x, a.y + ((b.y - a.y) * t) / len - q.y);
        if (d < best.d) best = { d, s: at[i]! + t };
      }
      return best.s;
    };
    const gaps = placed
      .filter((o) => o.wall === line.id && (all || !(o.secret && !o.found)))
      .map((o) => [along(o.a), along(o.b)].sort((p, q) => p - q) as [number, number])
      .sort((p, q) => p[0] - q[0]);
    const look = { style: line.style, thickness: line.thickness, fortified: !!line.fortified };
    // The stretches between the gaps.
    let from = 0;
    const keep: [number, number][] = [];
    for (const [g0, g1] of gaps) {
      if (g0 > from) keep.push([from, g0]);
      from = Math.max(from, g1);
    }
    if (from < at[at.length - 1]!) keep.push([from, at[at.length - 1]!]);
    for (const [s0, s1] of keep) {
      if (s1 - s0 < 1e-6) continue;
      const point = (s: number): Point => {
        let i = 0;
        while (i < at.length - 2 && at[i + 1]! < s) i++;
        const len = at[i + 1]! - at[i]! || 1;
        const t = (s - at[i]!) / len;
        return { x: pts[i]!.x + (pts[i + 1]!.x - pts[i]!.x) * t, y: pts[i]!.y + (pts[i + 1]!.y - pts[i]!.y) * t };
      };
      const piece = [point(s0), ...pts.filter((_, i) => at[i]! > s0 + 1e-6 && at[i]! < s1 - 1e-6), point(s1)];
      out.push({ id: line.id, points: piece, ...look });
    }
  }
  return out;
}

/** An opening as the TV gets it: where it sits, its kind, look and state – no id. */
export type TvOpening = Pick<PlacedOpening, 'kind' | 'a' | 'b' | 'open' | 'hinge' | 'opensTo' | 'material'>;

/** The openings the TV may know (E-85): inside `open`, outside `locked`, never a secret door not found. */
export function tvOpenings(placed: readonly PlacedOpening[], open: readonly Polygon[], locked: readonly Polygon[]): TvOpening[] {
  return placed
    .filter((o) => !(o.secret && !o.found))
    .filter((o) => {
      const mid: [number, number] = [(o.a.x + o.b.x) / 2, (o.a.y + o.b.y) / 2];
      return isInside(open, mid) && !isInside(locked, mid);
    })
    .map((o) => ({ kind: o.kind, a: { ...o.a }, b: { ...o.b }, open: o.open, hinge: o.hinge, opensTo: o.opensTo, material: o.material }));
}

