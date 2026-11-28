/**
 * Rooms (E-92, Teil B §16.3): the hollows of a stack's rock within the map's area, split where
 * barriers run – wall lines, closed doors, secret doors not found (given as segments). Per quarter
 * cell: room (by the rock, `roomCellStyle`) unless a barrier crosses it; rooms are the 4-connected
 * parts. Each with its outline (map px polygons with holes, traced on the quarter-cell lines), its
 * area in cells, its style (most of its cells) and a point inside to label it. A room is found
 * again by any point in it – so a name or floor anchored at a point stays with its room as it
 * grows (A.4). Pure.
 */
import { fromCellSpace, toCellSpace, type GridConfig } from '../grid';
import type { Point, Segment } from '../geometry';
import type { Polygon, Ring } from '../poly/types';
import { stitch, type Pt } from './geom/contours';
import { SUBDIVISIONS } from './terrain/block';
import type { CliffSource } from './terrain/cliffs';
import { roomCellStyle, VOID_RIM, type RockStyle } from './terrain/rock';
import { isInside } from '../poly/fog';

export interface RoomInput {
  readonly source: CliffSource;
  readonly rockGround: boolean;
  readonly grid: GridConfig;
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Segments rooms do not reach across (map px). */
  readonly barriers: readonly Segment[];
}

export interface Room {
  /** Its place in the list (it changes as rooms come and go; anchors find rooms by point). */
  readonly index: number;
  readonly areaCells: number;
  readonly style: RockStyle;
  readonly outline: Polygon[];
  /** A point well inside it (map px). */
  readonly label: Point;
}

export interface FoundRooms {
  readonly rooms: readonly Room[];
  /** The room at map point `p`; none: rock, a barrier or outside the area. */
  at(p: Point): Room | null;
}

export function findRooms(input: RoomInput): FoundRooms {
  const { grid } = input;
  const corners = [
    toCellSpace(grid, { x: input.area.x, y: input.area.y }),
    toCellSpace(grid, { x: input.area.x + input.area.width, y: input.area.y + input.area.height }),
  ];
  const x0 = Math.floor(Math.min(corners[0]!.x, corners[1]!.x) * SUBDIVISIONS);
  const y0 = Math.floor(Math.min(corners[0]!.y, corners[1]!.y) * SUBDIVISIONS);
  const w = Math.ceil(Math.max(corners[0]!.x, corners[1]!.x) * SUBDIVISIONS) - x0;
  const h = Math.ceil(Math.max(corners[0]!.y, corners[1]!.y) * SUBDIVISIONS) - y0;
  if (w <= 0 || h <= 0) return { rooms: [], at: () => null };
  // 0: no room, 1: cave, 2: built.
  const kind = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = roomCellStyle(input.source, input.rockGround, x0 + x, y0 + y);
      kind[y * w + x] = s === null ? 0 : s === 'built' ? 2 : 1;
    }
  // Barriers: every quarter cell a barrier passes through is no room (a diagonal one still closes: rooms join only side by side).
  for (const b of input.barriers) {
    const a = toCellSpace(grid, { x: b.x1, y: b.y1 });
    const e = toCellSpace(grid, { x: b.x2, y: b.y2 });
    const steps = Math.max(1, Math.ceil(Math.hypot(e.x - a.x, e.y - a.y) * SUBDIVISIONS * 4));
    for (let i = 0; i <= steps; i++) {
      const cx = Math.floor((a.x + ((e.x - a.x) * i) / steps) * SUBDIVISIONS) - x0;
      const cy = Math.floor((a.y + ((e.y - a.y) * i) / steps) * SUBDIVISIONS) - y0;
      if (cx >= 0 && cy >= 0 && cx < w && cy < h) kind[cy * w + cx] = 0;
    }
  }
  // The parts, side by side.
  const part = new Int32Array(w * h).fill(-1);
  const members: number[][] = [];
  for (let start = 0; start < w * h; start++) {
    if (!kind[start] || part[start] !== -1) continue;
    const id = members.length;
    const list: number[] = [];
    const queue = [start];
    part[start] = id;
    while (queue.length) {
      const i = queue.pop()!;
      list.push(i);
      const x = i % w;
      const y = (i - x) / w;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (kind[j] && part[j] === -1) {
          part[j] = id;
          queue.push(j);
        }
      }
    }
    members.push(list);
  }
  const toMap = (x: number, y: number): Point => fromCellSpace(grid, { x: (x0 + x) / SUBDIVISIONS, y: (y0 + y) / SUBDIVISIONS });
  const rooms: Room[] = members.map((list, index) => {
    const built = list.filter((i) => kind[i] === 2).length;
    // The label: the member nearest the middle of its cells.
    const mx = list.reduce((s, i) => s + (i % w), 0) / list.length;
    const my = list.reduce((s, i) => s + Math.floor(i / w), 0) / list.length;
    let best = list[0]!;
    for (const i of list) if (Math.hypot((i % w) - mx, Math.floor(i / w) - my) < Math.hypot((best % w) - mx, Math.floor(best / w) - my)) best = i;
    return {
      index,
      areaCells: list.length / (SUBDIVISIONS * SUBDIVISIONS),
      style: built * 2 >= list.length ? 'built' : 'cave',
      outline: outlineOf(part, w, h, index, toMap),
      label: toMap((best % w) + 0.5, Math.floor(best / w) + 0.5),
    };
  });
  return {
    rooms,
    at(p) {
      const c = toCellSpace(grid, p);
      const x = Math.floor(c.x * SUBDIVISIONS) - x0;
      const y = Math.floor(c.y * SUBDIVISIONS) - y0;
      if (x < 0 || y < 0 || x >= w || y >= h) return null;
      const id = part[y * w + x]!;
      return id >= 0 ? rooms[id]! : null;
    },
  };
}

/**
 * What the hollows of a storey cover (E-92): on a storey untouched is nothing, so its carved rooms
 * with the rock behind their walls (`VOID_RIM`) belong to its footprint – besides the one drawn.
 * `known` (the TV's: what the players explored): only the room inside it counts, so the outline
 * shows no more of a room than was explored.
 */
export function hollowFootprint(input: Omit<RoomInput, 'rockGround' | 'barriers'>, known?: readonly Polygon[]): Polygon[] {
  const { grid } = input;
  const r = VOID_RIM;
  const corners = [
    toCellSpace(grid, { x: input.area.x, y: input.area.y }),
    toCellSpace(grid, { x: input.area.x + input.area.width, y: input.area.y + input.area.height }),
  ];
  const x0 = Math.floor(Math.min(corners[0]!.x, corners[1]!.x) * SUBDIVISIONS) - r;
  const y0 = Math.floor(Math.min(corners[0]!.y, corners[1]!.y) * SUBDIVISIONS) - r;
  const w = Math.ceil(Math.max(corners[0]!.x, corners[1]!.x) * SUBDIVISIONS) - x0 + r;
  const h = Math.ceil(Math.max(corners[0]!.y, corners[1]!.y) * SUBDIVISIONS) - y0 + r;
  if (w <= 2 * r || h <= 2 * r) return [];
  const part = new Int32Array(w * h).fill(-1);
  let any = false;
  // Rooms only inside the area; their rim may reach beyond it.
  for (let y = r; y < h - r; y++)
    for (let x = r; x < w - r; x++) {
      if (roomCellStyle(input.source, true, x0 + x, y0 + y) === null) continue;
      if (known) {
        const c = fromCellSpace(grid, { x: (x0 + x + 0.5) / SUBDIVISIONS, y: (y0 + y + 0.5) / SUBDIVISIONS });
        if (!isInside(known, [c.x, c.y])) continue;
      }
      any = true;
      for (let dy = -r; dy <= r; dy++) part.fill(0, (y + dy) * w + x - r, (y + dy) * w + x + r + 1);
    }
  if (!any) return [];
  const toMap = (x: number, y: number): Point => fromCellSpace(grid, { x: (x0 + x) / SUBDIVISIONS, y: (y0 + y) / SUBDIVISIONS });
  return outlineOf(part, w, h, 0, toMap);
}

/** The outline of part `id`: its edges against the rest, joined into rings; outer rings with the holes inside them. */
function outlineOf(part: Int32Array, w: number, h: number, id: number, toMap: (x: number, y: number) => Point): Polygon[] {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && part[y * w + x] === id;
  // Edges with the room on their right (y grows downwards): outer rings run one way, holes the other.
  const segments: [Pt, Pt][] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) segments.push([{ x, y }, { x: x + 1, y }]);
      if (!inside(x + 1, y)) segments.push([{ x: x + 1, y }, { x: x + 1, y: y + 1 }]);
      if (!inside(x, y + 1)) segments.push([{ x: x + 1, y: y + 1 }, { x, y: y + 1 }]);
      if (!inside(x - 1, y)) segments.push([{ x, y: y + 1 }, { x, y }]);
    }
  const rings = stitch(segments).map((c) => straight(c.points));
  // Signed area (y down): clockwise on screen is positive – the outer rings, as traced.
  const area = (r: Pt[]) => r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * p.y, 0) / 2;
  const outers = rings.filter((r) => area(r) > 0);
  const holes = rings.filter((r) => area(r) < 0);
  const ring = (r: Pt[]): Ring => r.map((p) => {
    const q = toMap(p.x, p.y);
    return [q.x, q.y] as [number, number];
  });
  return outers.map((o) => ({
    outer: ring(o),
    holes: holes.filter((hl) => inRing(o, hl[0]!)).map(ring),
  }));
}

/** Without the points in the middle of straight runs. */
function straight(points: readonly Pt[]): Pt[] {
  return points.filter((p, i) => {
    const a = points[(i - 1 + points.length) % points.length]!;
    const b = points[(i + 1) % points.length]!;
    return (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x) !== 0;
  });
}

function inRing(ring: readonly Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
