/**
 * Solid rock (E-48, E-92, Teil B §16.1–16.2): a support point of the rock raster is carved
 * (`solid` 1), filled (255) or untouched (0) – untouched is what the map's ground is: rock on a
 * map with rock ground (dungeons, caves; also where the map grows), open elsewhere. A carved point
 * keeps the style it was carved in (`solidStyle`: cave or built). Carving paints the points a brush
 * or a room shape covers, its border included, filling only its inner ones – so a room carved or a
 * pillar filled of whole cells is exactly as large as drawn.
 *
 * Walls: a quarter cell is room when all four of its support points are hollow, else rock. Where
 * room meets rock, the edge between the two quarter cells is a piece of wall – traced exactly on
 * the quarter-cell lines with the rock on its left (y grows downwards), so built walls run straight
 * on the grid; stitched per style, the style of the room beside it. A built wall is simplified so
 * the quarter-cell staircases of its slanted and round edges become straight (a notch stays); a cave wall is smoothed and wanders by noise, pinned at
 * its ends so it meets the built wall it runs into. Edges whose room side lies outside the map's
 * area are none (the rock just ends there); unknown points (the TV's, E-85) give none either.
 * The walls block sight both ways. Map px; pure.
 */
import { fromCellSpace, toCellSpace, type GridConfig } from '../../grid';
import type { Point } from '../../geometry';
import type { Wall } from '../../scene';
import { smoothed } from '../geom/band';
import { chaikin, stitch, type Pt } from '../geom/contours';
import { noise2 } from '../handDrawn';
import { BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from './block';
import { setPoints, type TerrainState } from './state';
import { lassoPoints } from './stepTool';
import { UNKNOWN_STEP } from './tvRaster';
import type { CliffSource } from './cliffs';

/** `solid` of a filled support point; carved is `HOLLOW`, untouched 0 (the map's ground). */
export const ROCK = 255;
export const HOLLOW = 1;
export type RockStyle = 'cave' | 'built';
/** `solidStyle` of a hollow point by its style. */
export const ROCK_STYLE: Record<RockStyle, number> = { cave: 0, built: 1 };

/** How far a cave wall wanders (cells): as far as a rock cliff's edge (Teil B §11.1). */
export const CAVE_NOISE_CELLS = 0.15;

export type RoomShape = 'rect' | 'circle' | 'polygon' | 'freehand';

/** `t` with `points` (global support points) of `stack`'s base carved in `style` or filled. */
export function applyRock(t: TerrainState, stack: string, points: readonly (readonly [number, number])[], mode: 'carve' | 'fill', style: RockStyle): TerrainState {
  if (!points.length) return t;
  if (mode === 'fill') {
    // Only the shape's inner points: rock is a quarter cell wherever one corner is rock, so with its
    // border a filled shape would come out a quarter cell larger on each side; carved shapes keep it.
    const set = new Set(points.map(([x, y]) => `${x},${y}`));
    const inner = points.filter(([x, y]) => set.has(`${x - 1},${y}`) && set.has(`${x + 1},${y}`) && set.has(`${x},${y - 1}`) && set.has(`${x},${y + 1}`));
    return inner.length ? setPoints(t, stack, 'solid', inner.map(([x, y]) => [x, y, ROCK])) : t;
  }
  const carved = setPoints(t, stack, 'solid', points.map(([x, y]) => [x, y, HOLLOW]));
  return setPoints(carved, stack, 'solidStyle', points.map(([x, y]) => [x, y, ROCK_STYLE[style]]));
}

/**
 * The support points a room covers (border included). Rectangle: two opposite corners; circle: its
 * centre and a point on its rim; polygon and freehand: their corners (fewer than three: none).
 */
export function roomPoints(shape: RoomShape, corners: readonly Point[], grid: GridConfig): [number, number][] {
  if (shape === 'rect') {
    const [a, b] = corners;
    if (!a || !b) return [];
    return lassoPoints([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], grid);
  }
  if (shape === 'circle') {
    const [c, rim] = corners;
    if (!c || !rim) return [];
    const centre = toCellSpace(grid, c);
    const edge = toCellSpace(grid, rim);
    const r = Math.hypot(edge.x - centre.x, edge.y - centre.y) * SUBDIVISIONS;
    const cx = centre.x * SUBDIVISIONS;
    const cy = centre.y * SUBDIVISIONS;
    const out: [number, number][] = [];
    const eps = 1e-6;
    for (let y = Math.ceil(cy - r - eps); y <= Math.floor(cy + r + eps); y++)
      for (let x = Math.ceil(cx - r - eps); x <= Math.floor(cx + r + eps); x++) if (Math.hypot(x - cx, y - cy) <= r + eps) out.push([x, y]);
    return out;
  }
  return lassoPoints(corners, grid);
}

export interface RockLine {
  /** Map px: the face of the wall, rock on its left. */
  readonly points: readonly Pt[];
  readonly closed: boolean;
  readonly style: RockStyle;
}

export interface RockOptions {
  readonly grid: GridConfig;
  /** The map's area (map px): beyond it there is no wall. */
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Untouched ground is rock (a map with rock ground), else open. */
  readonly rockGround: boolean;
}

/** A quarter cell's kind: room in a style, rock, or not known. */
const ROCK_CELL = 0;
const UNKNOWN_CELL = 255;
/** Room cells: 1 + style. */
const roomCell = (style: number) => 1 + style;

/** Each block's wall pieces with the blocks and the look they were read from; one per stack shown. */
export class RockCache {
  readonly byBlock = new Map<string, { readonly refs: readonly (RasterBlock | undefined)[]; readonly look: string; readonly segments: ReadonlyMap<number, readonly [Pt, Pt][]> }>();
  /** Blocks worked out so far (for tests and measuring). */
  computed = 0;
}

/** The walls of the rock of `source` (one stack as shown); a block's pieces are kept in `cache` until it or a neighbour it reads changes. */
export function rockLines(source: CliffSource, opts: RockOptions, cache = new RockCache()): RockLine[] {
  const segments = new Map<number, [Pt, Pt][]>();
  const keys = new Set<string>();
  for (const key of source.blocks.keys()) {
    keys.add(key);
    if (source.missingIsUnknown) continue;
    const [bx, by] = key.split('_').map(Number) as [number, number];
    keys.add(`${bx - 1}_${by}`).add(`${bx}_${by - 1}`).add(`${bx - 1}_${by - 1}`);
  }
  // The area in support points: a room cell whose centre lies outside has no wall.
  const a0 = toCellSpace(opts.grid, { x: opts.area.x, y: opts.area.y });
  const a1 = toCellSpace(opts.grid, { x: opts.area.x + opts.area.width, y: opts.area.y + opts.area.height });
  const inArea = (cx: number, cy: number) => {
    const x = (cx + 0.5) / SUBDIVISIONS;
    const y = (cy + 0.5) / SUBDIVISIONS;
    return x > Math.min(a0.x, a1.x) && x < Math.max(a0.x, a1.x) && y > Math.min(a0.y, a1.y) && y < Math.max(a0.y, a1.y);
  };
  const look = JSON.stringify([opts.rockGround, opts.area, opts.grid, source.missingIsUnknown]);
  for (const key of [...keys].sort()) {
    const [bx, by] = key.split('_').map(Number) as [number, number];
    // A block's cells read its right and lower neighbours' first points.
    const refs = [key, `${bx + 1}_${by}`, `${bx}_${by + 1}`, `${bx + 1}_${by + 1}`].map((k) => source.blocks.get(k));
    let kept = cache.byBlock.get(key);
    if (!kept || kept.look !== look || kept.refs.some((r, i) => r !== refs[i])) {
      const own = new Map<number, [Pt, Pt][]>();
      blockEdges(source, opts.rockGround, bx, by, inArea, own);
      kept = { refs, look, segments: own };
      cache.byBlock.set(key, kept);
      cache.computed++;
    }
    for (const [kind, list] of kept.segments) {
      let all = segments.get(kind);
      if (!all) segments.set(kind, (all = []));
      for (const seg of list) all.push([seg[0], seg[1]]);
    }
  }
  for (const key of cache.byBlock.keys()) if (!keys.has(key)) cache.byBlock.delete(key);
  const out: RockLine[] = [];
  for (const kind of [...segments.keys()].sort((p, q) => p - q)) {
    const style: RockStyle = kind - 1 === ROCK_STYLE.built ? 'built' : 'cave';
    for (const c of stitch(segments.get(kind)!)) {
      const points = style === 'built' ? straightened(c.points, c.closed) : cave(c.points, c.closed);
      out.push({ points: points.map((p) => fromCellSpace(opts.grid, { x: p.x / SUBDIVISIONS, y: p.y / SUBDIVISIONS })), closed: c.closed, style });
    }
  }
  return out;
}

/**
 * The wall pieces along the quarter cells of block (bx, by): each against its right and lower
 * neighbour, so every shared edge is looked at once. Global support points, by room kind.
 */
function blockEdges(source: CliffSource, rockGround: boolean, bx: number, by: number, inArea: (cx: number, cy: number) => boolean, out: Map<number, [Pt, Pt][]>): void {
  const n = BLOCK_POINTS + 1;
  const ox = bx * BLOCK_POINTS;
  const oy = by * BLOCK_POINTS;
  // The cells of this block and one more row and column from the neighbours.
  const cells = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) cells[y * n + x] = cellKind(source, rockGround, ox + x, oy + y);
  const add = (kind: number, a: Pt, b: Pt) => {
    let list = out.get(kind);
    if (!list) out.set(kind, (list = []));
    list.push([a, b]);
  };
  for (let y = 0; y < BLOCK_POINTS; y++)
    for (let x = 0; x < BLOCK_POINTS; x++) {
      const here = cells[y * n + x]!;
      const gx = ox + x;
      const gy = oy + y;
      // Against the right neighbour: the edge x + 1, from y to y + 1.
      const right = cells[y * n + x + 1]!;
      if (isRoom(here) && right === ROCK_CELL && inArea(gx, gy)) add(here, { x: gx + 1, y: gy }, { x: gx + 1, y: gy + 1 });
      else if (here === ROCK_CELL && isRoom(right) && inArea(gx + 1, gy)) add(right, { x: gx + 1, y: gy + 1 }, { x: gx + 1, y: gy });
      // Against the lower neighbour: the edge y + 1, from x to x + 1.
      const below = cells[(y + 1) * n + x]!;
      if (isRoom(here) && below === ROCK_CELL && inArea(gx, gy)) add(here, { x: gx + 1, y: gy + 1 }, { x: gx, y: gy + 1 });
      else if (here === ROCK_CELL && isRoom(below) && inArea(gx, gy + 1)) add(below, { x: gx, y: gy + 1 }, { x: gx + 1, y: gy + 1 });
    }
}

const isRoom = (k: number) => k !== ROCK_CELL && k !== UNKNOWN_CELL;

/** The kind of the quarter cell with top left support point (px, py). */
function cellKind(source: CliffSource, rockGround: boolean, px: number, py: number): number {
  let built = 0;
  for (let k = 0; k < 4; k++) {
    const p = point(source, px + (k & 1), py + (k >> 1));
    if (p === null) return UNKNOWN_CELL;
    if (p.solid === ROCK || (p.solid === 0 && rockGround)) return ROCK_CELL;
    if (p.style === ROCK_STYLE.built) built++;
  }
  // A room cell takes the style most of its corners have; even: built (its walls run straight).
  return roomCell(built >= 2 ? ROCK_STYLE.built : ROCK_STYLE.cave);
}

/** A support point's rock and style; null where it is not known. */
function point(source: CliffSource, px: number, py: number): { solid: number; style: number } | null {
  const bx = Math.floor(px / BLOCK_POINTS);
  const by = Math.floor(py / BLOCK_POINTS);
  const b: RasterBlock | undefined = source.blocks.get(`${bx}_${by}`);
  if (!b) return source.missingIsUnknown ? null : { solid: 0, style: ROCK_STYLE.cave };
  const i = (py - by * BLOCK_POINTS) * BLOCK_POINTS + (px - bx * BLOCK_POINTS);
  if (b.planes.step[i] === UNKNOWN_STEP) return null;
  return { solid: b.planes.solid[i]!, style: b.planes.solidStyle[i]! };
}

/** A cave wall: smoothed off the grid and wandering by noise read where it lies; open ends stay put. */
function cave(points: readonly Pt[], closed: boolean): Pt[] {
  // The quarter-cell staircase evened out over about half a cell (its ends stay), then rounded.
  const fine = resampled(points, closed, 0.5);
  const even = smoothed(closed ? [...fine, fine[0]!] : fine, closed, SUBDIVISIONS * 0.5);
  const smooth = chaikin(closed ? even.slice(0, -1) : even, closed, 1);
  const amount = CAVE_NOISE_CELLS * SUBDIVISIONS;
  return smooth.map((p, i) => {
    const prev = smooth[closed ? (i - 1 + smooth.length) % smooth.length : Math.max(0, i - 1)]!;
    const next = smooth[closed ? (i + 1) % smooth.length : Math.min(smooth.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    // Open lines end where a built wall goes on: the noise fades out over a cell towards them.
    const fromEnd = closed ? Infinity : Math.min(distanceAlong(smooth, i, 0), distanceAlong(smooth, i, smooth.length - 1));
    const fade = Math.min(1, fromEnd / SUBDIVISIONS);
    const n = noise2(p.x / (SUBDIVISIONS * 1.2), p.y / (SUBDIVISIONS * 1.2), 23) * amount * fade;
    return { x: p.x + (dy / len) * n, y: p.y - (dx / len) * n };
  });
}

/** A staircase: at least this many segments in a row, each shorter than a cell. */
const STAIRCASE = 4;

/**
 * A built wall: straight runs as one segment, and every staircase (a slanted or round edge drawn on
 * the quarter-cell grid) as the straight line it stands for. Points are support points; a notch
 * of three short segments or a corner between long ones stays as drawn.
 */
function straightened(points: readonly Pt[], closed: boolean): Pt[] {
  let pts = dropStraight([...points], closed);
  const short = (i: number) => {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    return Math.hypot(b.x - a.x, b.y - a.y) < SUBDIVISIONS;
  };
  const segs = closed ? pts.length : pts.length - 1;
  if (closed) {
    // Cut the ring at a long segment, so no staircase is split; all short: one staircase round.
    const long = Array.from({ length: segs }, (_, i) => i).find((i) => !short(i));
    if (long === undefined) return simplify(pts, true, 1.5);
    pts = [...pts.slice(long + 1), ...pts.slice(0, long + 1)];
  }
  const line = closed ? [...pts, pts[0]!] : pts;
  const out: Pt[] = [line[0]!];
  let i = 0;
  while (i < line.length - 1) {
    let j = i;
    while (j < line.length - 1 && Math.hypot(line[j + 1]!.x - line[j]!.x, line[j + 1]!.y - line[j]!.y) < SUBDIVISIONS) j++;
    if (j - i >= STAIRCASE) {
      out.push(...simplify(line.slice(i, j + 1), false, 1.5).slice(1));
      i = j;
    } else {
      out.push(line[i + 1]!);
      i++;
    }
  }
  if (closed) out.pop();
  return dropStraight(out, closed);
}

/** `points` with a point at least every `spacing` (support points) along each segment. */
function resampled(points: readonly Pt[], closed: boolean, spacing: number): Pt[] {
  const out: Pt[] = [];
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / spacing));
    for (let j = 0; j < k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k });
  }
  if (!closed) out.push(points[points.length - 1]!);
  return out;
}

/** The length along `pts` between points i and j. */
function distanceAlong(pts: readonly Pt[], i: number, j: number): number {
  let d = 0;
  for (let k = Math.min(i, j); k < Math.max(i, j); k++) d += Math.hypot(pts[k + 1]!.x - pts[k]!.x, pts[k + 1]!.y - pts[k]!.y);
  return d;
}

/** Douglas–Peucker within `tolerance` (support points); a ring is cut at its first point and stays closed. */
function simplify(points: readonly Pt[], closed: boolean, tolerance: number): Pt[] {
  const line = closed ? [...points, points[0]!] : [...points];
  if (line.length < 3) return [...points];
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const pa = line[a]!;
    const pb = line[b]!;
    const len = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const p = line[i]!;
      const d = len < 1e-9 ? Math.hypot(p.x - pa.x, p.y - pa.y) : Math.abs((pb.x - pa.x) * (pa.y - p.y) - (pa.x - p.x) * (pb.y - pa.y)) / len;
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out = line.filter((_, i) => keep[i]);
  if (closed) out.pop();
  return dropStraight(out, closed);
}

/** Without points in the middle of a straight run (a ring's first point may be one). */
function dropStraight(points: Pt[], closed: boolean): Pt[] {
  const out = points.filter((p, i) => {
    if (!closed && (i === 0 || i === points.length - 1)) return true;
    const a = points[(i - 1 + points.length) % points.length]!;
    const b = points[(i + 1) % points.length]!;
    return Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 1e-9;
  });
  return out.length >= 2 ? out : points;
}

/** Quarter cells a rock field reads beyond its block on each side, and its side. */
export const FIELD_BORDER = 1;
export const FIELD_SIDE = BLOCK_POINTS + 2 * FIELD_BORDER;
/**
 * On a storey untouched is nothing (E-92): it closes the rooms carved into it like rock, but shows
 * as rock only this many quarter cells round them – behind their walls; the storey's footprint
 * reaches as far.
 */
export const VOID_RIM = 2;

/**
 * What the rock of block (bx, by) is drawn from: per quarter cell (with a border of one from the
 * neighbours, so blocks meet without a seam) 255 where rock – unknown counting as untouched
 * ground (the TV's, under fog anyway) – and 0 elsewhere. `rockVoid` (a storey): untouched counts
 * only within `VOID_RIM` of a room.
 */
export function rockField(source: CliffSource, rockGround: boolean, bx: number, by: number, rockVoid = false): Uint8Array {
  const out = new Uint8Array(FIELD_SIDE * FIELD_SIDE);
  const ox = bx * BLOCK_POINTS - FIELD_BORDER;
  const oy = by * BLOCK_POINTS - FIELD_BORDER;
  if (rockVoid) {
    // The rooms around, as far as the rim reaches beyond the field.
    const r = VOID_RIM;
    const side = FIELD_SIDE + 2 * r;
    const room = new Uint8Array(side * side);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) room[y * side + x] = isRoom(cellKind(source, true, ox - r + x, oy - r + y)) ? 1 : 0;
    const nearRoom = (x: number, y: number) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (room[(y + r + dy) * side + (x + r + dx)]) return true;
      return false;
    };
    for (let y = 0; y < FIELD_SIDE; y++)
      for (let x = 0; x < FIELD_SIDE; x++) {
        if (room[(y + r) * side + (x + r)]) continue;
        const filled = cellKind(source, false, ox + x, oy + y) === ROCK_CELL;
        const known = cellKind(source, true, ox + x, oy + y) !== UNKNOWN_CELL;
        out[y * FIELD_SIDE + x] = filled || (known && nearRoom(x, y)) ? 255 : 0;
      }
    return out;
  }
  for (let y = 0; y < FIELD_SIDE; y++)
    for (let x = 0; x < FIELD_SIDE; x++) {
      const k = cellKind(source, rockGround, ox + x, oy + y);
      out[y * FIELD_SIDE + x] = k === ROCK_CELL || (k === UNKNOWN_CELL && rockGround) ? 255 : 0;
    }
  return out;
}

/** Walls of sight along the rock's faces: they block both ways. */
export function rockWalls(lines: readonly RockLine[], grid: GridConfig): Wall[] {
  const walls: Wall[] = [];
  lines.forEach((line, n) => {
    const pts = line.style === 'built' ? [...line.points] : simplify(line.points.map((p) => ({ x: p.x, y: p.y })), line.closed, grid.cellWidth / 20);
    const ring = line.closed ? [...pts, pts[0]!] : pts;
    for (let i = 0; i + 1 < ring.length; i++) walls.push({ id: `rock:${n}:${i}`, kind: 'wall', x1: ring[i]!.x, y1: ring[i]!.y, x2: ring[i + 1]!.x, y2: ring[i + 1]!.y });
  });
  return walls;
}

/** Whether the quarter cell under map point `p` is rock (or not known: nothing passes there). */
export function rockAt(source: CliffSource, rockGround: boolean, grid: GridConfig, p: Point): boolean {
  const c = toCellSpace(grid, p);
  const k = cellKind(source, rockGround, Math.floor(c.x * SUBDIVISIONS), Math.floor(c.y * SUBDIVISIONS));
  return !isRoom(k);
}

/** The quarter cell (cx, cy): room in a style ('cave' | 'built'), or none (rock, not known). */
export function roomCellStyle(source: CliffSource, rockGround: boolean, cx: number, cy: number): RockStyle | null {
  const k = cellKind(source, rockGround, cx, cy);
  return isRoom(k) ? (k - 1 === ROCK_STYLE.built ? 'built' : 'cave') : null;
}
