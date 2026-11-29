/**
 * Wall lines (E-48, E-64, E-92, Teil B §16.1, §17.2): thin walls inside hollows and line structures
 * outdoors, drawn as polylines on the quarter-cell grid – from the last point at 0, 45 or 90 degrees,
 * any angle with Alt. Each style says how thick it is drawn and what it blocks: walls, palisades and
 * hedges block sight; fences and dry stone walls only movement, which is recorded, not enforced
 * (E-92). A castle wall (`fortified`) gets towers at its corners and ends and along long runs every
 * six cells. Map px; pure.
 */
import { fromCellSpace, toCellSpace, type GridConfig } from '../grid';
import type { Point, Segment } from '../geometry';
import type { Wall } from '../scene';
import type { Polygon } from '../poly/types';
import { isInside } from '../poly/fog';
import { SUBDIVISIONS } from './terrain/block';
import type { WallLine } from './intent';

type Style = WallLine['style'];

export interface WallLineLook {
  /** Width drawn, in cells. */
  readonly thickness: number;
  /** How high it stands (ft): its cast shadow. */
  readonly heightFt: number;
  /** Blocks sight (both ways). */
  readonly sight: boolean;
  /** Blocks movement (recorded for export and as a hint; the app moves tokens freely, E-92). */
  readonly move: boolean;
}

export const WALL_LINE_LOOKS: Record<Style, WallLineLook> = {
  stone: { thickness: 0.25, heightFt: 10, sight: true, move: true },
  brick: { thickness: 0.2, heightFt: 10, sight: true, move: true },
  wood: { thickness: 0.15, heightFt: 8, sight: true, move: true },
  palisade: { thickness: 0.35, heightFt: 10, sight: true, move: true },
  fence: { thickness: 0.12, heightFt: 4, sight: false, move: true },
  drystone: { thickness: 0.35, heightFt: 3, sight: false, move: true },
  hedge: { thickness: 0.6, heightFt: 6, sight: true, move: true },
};

/** How high a castle wall and its towers stand (ft). */
export const FORTIFIED_HEIGHT_FT = 25;
export const TOWER_HEIGHT_FT = 35;

/** A castle wall's width (cells): the wall walk between its battlements. */
export const FORTIFIED_THICKNESS = 1;
/** At most this many cells between a castle wall's towers. */
const TOWER_EVERY = 6;
/** From this turn on (radians) a castle wall's bend is a corner with a tower. */
const CORNER_TURN = Math.PI / 6;

/** A point on the quarter-cell grid; from `prev` at 0, 45 or 90 degrees unless `free`. */
export function snapWallPoint(prev: Point | null, p: Point, grid: GridConfig, free: boolean): Point {
  const q = toCellSpace(grid, p);
  const toGrid = (x: number, y: number) => fromCellSpace(grid, { x: Math.round(x * SUBDIVISIONS) / SUBDIVISIONS, y: Math.round(y * SUBDIVISIONS) / SUBDIVISIONS });
  if (!prev || free) return toGrid(q.x, q.y);
  const a = toCellSpace(grid, prev);
  const dx = q.x - a.x;
  const dy = q.y - a.y;
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const ux = Math.round(Math.cos(angle));
  const uy = Math.round(Math.sin(angle));
  // Along that direction, a whole number of quarter cells on each axis.
  const steps = Math.round(((dx * ux + dy * uy) / (ux * ux + uy * uy)) * SUBDIVISIONS) / SUBDIVISIONS;
  return toGrid(a.x + ux * steps, a.y + uy * steps);
}

/** Where a castle wall's towers stand (map px): its corners, its ends, and evenly along runs longer than six cells. */
export function towerPoints(line: WallLine, grid: GridConfig): Point[] {
  if (!line.fortified) return [];
  const pts = line.points;
  const n = pts.length;
  const corner = (i: number) => {
    if (!line.closed && (i === 0 || i === n - 1)) return true;
    const a = pts[(i - 1 + n) % n]!;
    const b = pts[i]!;
    const c = pts[(i + 1) % n]!;
    const turn = Math.abs(Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)));
    return turn >= CORNER_TURN;
  };
  const corners = Array.from({ length: n }, (_, i) => i).filter(corner);
  const out = corners.map((i) => pts[i]!);
  // Between two neighbouring corners, as many evenly spaced towers as keep them six cells apart at most.
  const runs = line.closed ? corners.length : corners.length - 1;
  for (let k = 0; k < runs; k++) {
    const from = corners[k]!;
    const to = corners[(k + 1) % corners.length]!;
    const path: Point[] = [];
    for (let i = from; ; i = (i + 1) % n) {
      path.push(pts[i]!);
      if (i === to && path.length > 1) break;
    }
    const lengths = path.slice(1).map((p, i) => Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y));
    const total = lengths.reduce((s, l) => s + l, 0);
    const parts = Math.ceil(total / (TOWER_EVERY * grid.cellWidth) - 1e-9);
    for (let j = 1; j < parts; j++) {
      let d = (total * j) / parts;
      let s = 0;
      while (d > lengths[s]! && s < lengths.length - 1) d -= lengths[s++]!;
      const a = path[s]!;
      const b = path[s + 1]!;
      const t = d / lengths[s]!;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

/** A wall line as the TV gets it: a piece of one inside what the players explored, with its look only. */
export interface TvWallLine {
  readonly points: Point[];
  readonly style: Style;
  readonly thickness: number;
  readonly fortified: boolean;
}

/**
 * The pieces of `lines` the TV may know (E-85, A.4): inside `open` (explored: revealed, remembered,
 * in sight) and outside `locked` (undiscovered secret areas). Each segment is cut where it crosses
 * an edge of either; a piece keeps its line's look, not its id. A closed line comes back as an open
 * one round (its first point again at its end).
 */
export function clipWallLines(lines: readonly (Pick<WallLine, 'points' | 'style' | 'thickness'> & { closed?: boolean; fortified?: boolean })[], open: readonly Polygon[], locked: readonly Polygon[]): TvWallLine[] {
  if (!open.length) return [];
  const rings = [...open, ...locked].flatMap((p) => [p.outer, ...p.holes]);
  const shown = (p: Point) => isInside(open, [p.x, p.y]) && !isInside(locked, [p.x, p.y]);
  const out: TvWallLine[] = [];
  for (const line of lines) {
    const look = { style: line.style, thickness: line.thickness, fortified: !!line.fortified };
    const pts = line.closed ? [...line.points, line.points[0]!] : line.points;
    let piece: Point[] = [];
    const flush = () => {
      if (piece.length >= 2) out.push({ points: piece, ...look });
      piece = [];
    };
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const cuts = [0, 1, ...rings.flatMap((r) => crossings(a, b, r))].sort((p, q) => p - q);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const [t0, t1] = [cuts[k]!, cuts[k + 1]!];
        if (t1 - t0 < 1e-9) continue;
        const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        if (!shown(at((t0 + t1) / 2))) {
          flush();
          continue;
        }
        const p0 = at(t0);
        const last = piece[piece.length - 1];
        if (!last || Math.hypot(last.x - p0.x, last.y - p0.y) > 1e-6) {
          flush();
          piece.push(p0);
        }
        piece.push(at(t1));
      }
    }
    flush();
  }
  return out.map((l) => ({ ...l, points: mergeStraight(l.points) }));
}

/** Where segment a–b crosses the edges of `ring` (parameters along it, strictly inside). */
function crossings(a: Point, b: Point, ring: readonly (readonly [number, number])[]): number[] {
  const out: number[] = [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (let i = 0; i < ring.length; i++) {
    const [px, py] = ring[i]!;
    const [qx, qy] = ring[(i + 1) % ring.length]!;
    const ex = qx - px;
    const ey = qy - py;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((px - a.x) * ey - (py - a.y) * ex) / den;
    const u = ((px - a.x) * dy - (py - a.y) * dx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) out.push(t);
  }
  return out;
}

/** Without points in the middle of a straight run (cuts that turned out not to be needed). */
function mergeStraight(points: readonly Point[]): Point[] {
  return points.filter((p, i) => {
    if (i === 0 || i === points.length - 1) return true;
    const a = points[i - 1]!;
    const b = points[i + 1]!;
    return Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 1e-6;
  });
}

/** What the DM sees of `lines` on `storey` (none: the map itself): every line whole (a closed one round) and the castle walls' towers. */
export function shownWallLines(lines: readonly WallLine[], storey: string | undefined, grid: GridConfig): { lines: TvWallLine[]; towers: Point[] } {
  const on = lines.filter((l) => (l.storey ?? undefined) === storey);
  return {
    lines: on.map((l) => ({ points: l.closed ? [...l.points, l.points[0]!] : [...l.points], style: l.style, thickness: l.thickness, fortified: !!l.fortified })),
    towers: on.flatMap((l) => towerPoints(l, grid)),
  };
}

/** What the TV gets of `lines` on `storey` (E-85, A.4): the pieces inside `open` and outside `locked`, the towers there; none: null. */
export function tvWallLines(lines: readonly WallLine[], storey: string | undefined, grid: GridConfig, open: readonly Polygon[], locked: readonly Polygon[]): { lines: TvWallLine[]; towers: Point[] } | null {
  const on = lines.filter((l) => (l.storey ?? undefined) === storey);
  const pieces = clipWallLines(on, open, locked);
  const towers = on.flatMap((l) => towerPoints(l, grid)).filter((p) => isInside(open, [p.x, p.y]) && !isInside(locked, [p.x, p.y]));
  return pieces.length || towers.length ? { lines: pieces, towers } : null;
}

/**
 * A fence as its picture (`line-fence`) shows it, measured there: the picture repeats every
 * thickness × 12.8 along the line; its five posts stand at these shares of that length, its two rails
 * run at these offsets across it (shares of the thickness, + to the right of the line) and heights.
 */
const FENCE_STRIP = 1024 / 80;
const FENCE_POSTS = [0.069, 0.273, 0.471, 0.675, 0.87];
const FENCE_RAILS = [
  { across: -0.2, ft: 3.2 },
  { across: 0.11, ft: 2 },
];

/** A fence's shadows: a short one swept from each post, and each rail moved away from the sun as a thin line (light falls through between). */
function fenceShadows(line: TvWallLine, cell: number, dir: Point, reach: (ft: number) => number): Point[][] {
  const w = line.thickness * cell;
  const strip = w * FENCE_STRIP;
  const post = w * 0.4;
  const out: Point[][] = [];
  const rail = Math.max(1, w * 0.17) / 2;
  let along = 0;
  for (let i = 0; i + 1 < line.points.length; i++) {
    const p = line.points[i]!;
    const q = line.points[i + 1]!;
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (l < 1e-6) continue;
    const t = { x: (q.x - p.x) / l, y: (q.y - p.y) / l };
    const n = { x: -t.y, y: t.x };
    for (const r of FENCE_RAILS) {
      const off = r.across * w;
      const d = reach(r.ft);
      const shift = (c: Point, s: number) => ({ x: c.x + n.x * (off + s) + dir.x * d, y: c.y + n.y * (off + s) + dir.y * d });
      out.push([shift(p, -rail), shift(q, -rail), shift(q, rail), shift(p, rail)]);
    }
    // The posts on this segment: where the picture puts them along the line.
    const first = Math.ceil(along / strip) - 1;
    for (let k = first; (k * strip) < along + l; k++)
      for (const f of FENCE_POSTS) {
        const s = (k + f) * strip - along;
        if (s < 0 || s > l) continue;
        const c = { x: p.x + t.x * s, y: p.y + t.y * s };
        const foot = [-1, 1].flatMap((a) => [-1, 1].map((b) => ({ x: c.x + (t.x * a + n.x * b) * (post / 2), y: c.y + (t.y * a + n.y * b) * (post / 2) })));
        const len = reach(WALL_LINE_LOOKS.fence.heightFt);
        out.push(hull([...foot, ...foot.map((v) => ({ x: v.x + dir.x * len, y: v.y + dir.y * len }))]));
      }
    along += l;
  }
  return out;
}

/** A convex hull (Andrew's monotone chain), counter-clockwise in map coordinates. */
function hull(points: readonly Point[]): Point[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (const p of [...pts].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * The cast shadows of wall lines and towers (map px polygons): each segment's footprint (as wide as
 * the line is thick) swept away from the sun by its height / tan(sun elevation) – the sun the
 * terrain's shading uses – each tower's circle the same. `lightAngle`: where the light falls
 * towards (degrees); `pxPerFt`: map px per ft.
 */
export function wallLineShadows(input: { lines: readonly TvWallLine[]; towers: readonly Point[] }, cell: number, pxPerFt: number, lightAngle: number, sunElevation: number, towerRadius: number): Point[][] {
  const a = (lightAngle * Math.PI) / 180;
  const dir = { x: Math.cos(a), y: Math.sin(a) };
  const reach = (ft: number) => (ft * pxPerFt) / Math.tan(sunElevation);
  const out: Point[][] = [];
  for (const line of input.lines) {
    if (line.style === 'fence' && !line.fortified) {
      out.push(...fenceShadows(line, cell, dir, reach));
      continue;
    }
    const half = ((line.fortified ? FORTIFIED_THICKNESS : line.thickness) * cell) / 2;
    const len = reach(line.fortified ? FORTIFIED_HEIGHT_FT : WALL_LINE_LOOKS[line.style].heightFt);
    for (let i = 0; i + 1 < line.points.length; i++) {
      const p = line.points[i]!;
      const q = line.points[i + 1]!;
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < 1e-6) continue;
      const n = { x: (-(q.y - p.y) / l) * half, y: ((q.x - p.x) / l) * half };
      const foot = [p, q].flatMap((c) => [{ x: c.x + n.x, y: c.y + n.y }, { x: c.x - n.x, y: c.y - n.y }]);
      out.push(hull([...foot, ...foot.map((c) => ({ x: c.x + dir.x * len, y: c.y + dir.y * len }))]));
    }
  }
  const towerLen = reach(TOWER_HEIGHT_FT);
  for (const t of input.towers) {
    const ring = Array.from({ length: 16 }, (_, k) => ({ x: t.x + Math.cos((k / 16) * Math.PI * 2) * towerRadius, y: t.y + Math.sin((k / 16) * Math.PI * 2) * towerRadius }));
    out.push(hull([...ring, ...ring.map((c) => ({ x: c.x + dir.x * towerLen, y: c.y + dir.y * towerLen }))]));
  }
  return out;
}

/**
 * What of line pieces (`cutWallLines`, every opening cut out) blocks movement but not sight: fences
 * and dry-stone walls – the app does not block movement, an export does (E-98).
 */
export function wallPieceBarriers(pieces: readonly TvWallLine[]): Segment[] {
  const out: Segment[] = [];
  for (const piece of pieces) {
    const look = WALL_LINE_LOOKS[piece.style];
    if (look.sight || piece.fortified || !look.move) continue;
    for (let i = 0; i + 1 < piece.points.length; i++) out.push({ x1: piece.points[i]!.x, y1: piece.points[i]!.y, x2: piece.points[i + 1]!.x, y2: piece.points[i + 1]!.y });
  }
  return out;
}

/** The walls of sight of line pieces (`cutWallLines`, every opening cut out) whose style blocks sight. */
export function wallPieceWalls(pieces: readonly (TvWallLine & { id: string })[]): Wall[] {
  const walls: Wall[] = [];
  const count = new Map<string, number>();
  for (const piece of pieces) {
    if (!WALL_LINE_LOOKS[piece.style].sight && !piece.fortified) continue;
    for (let i = 0; i + 1 < piece.points.length; i++) {
      const n = count.get(piece.id) ?? 0;
      count.set(piece.id, n + 1);
      walls.push({ id: `${piece.id}:${n}`, kind: 'wall', x1: piece.points[i]!.x, y1: piece.points[i]!.y, x2: piece.points[i + 1]!.x, y2: piece.points[i + 1]!.y });
    }
  }
  return walls;
}
