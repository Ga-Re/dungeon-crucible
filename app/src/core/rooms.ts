/**
 * Rooms that walls close (DC-189): whatever the walls of a storey – drawn as lines or a building's –
 * enclose together, as areas. Found from the walls' bodies made one: every hole of that shape is a
 * place walls surround all round. Doors and windows are part of their wall here, so a door does not
 * open a room. Pure.
 */
import { growAreas, intersectAreas, subtractAreas, uniteAreas } from './poly/fast-clip';
import { isInside } from './poly/fog';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { WallLine } from './sidecar';
import { wallBody } from './wallLines';

const boxOf = (ring: readonly (readonly [number, number])[]) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of ring) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
};

const areaOf = (ps: readonly Polygon[]) => ps.reduce((n, p) => n + ringArea(p.outer) - p.holes.reduce((m, h) => m + ringArea(h), 0), 0);

/**
 * The areas the walls enclose, each reaching half the thinnest wall into the walls round it (so an
 * area revealed shows up to the walls' middle, and neighbours meet). Places smaller than `minArea`
 * (map px²) are none – the gap between two walls drawn close. A failure of the clipping library: none.
 */
export function enclosedAreas(lines: readonly WallLine[], thickness: (line: WallLine) => number, minArea: number): Polygon[] {
  try {
    const bodies = lines.flatMap((l) => wallBody(l, thickness(l)));
    if (!bodies.length) return [];
    const walls = uniteAreas(bodies, []);
    const grow = Math.min(...lines.map(thickness)) / 2;
    const out: Polygon[] = [];
    const boxes = walls.map((w) => boxOf(w.outer));
    for (const wall of walls) {
      for (const hole of wall.holes) {
        // The place inside the hole, less what stands in it (a pillar, a wall within the room) –
        // only walls whose box lies in the hole's can stand in it; mostly there are none.
        const box = boxOf(hole);
        const within = walls.filter((w, i) => w !== wall && boxes[i]!.x0 >= box.x0 && boxes[i]!.x1 <= box.x1 && boxes[i]!.y0 >= box.y0 && boxes[i]!.y1 <= box.y1);
        const inside = within.length ? subtractAreas([{ outer: hole, holes: [] }], within) : [{ outer: hole, holes: [] }];
        // Piece by piece: what stands in a room has a place of its own inside it (a ring of walls
        // round a pillar), too small to be a room and not to be grown into the room round it.
        for (const piece of inside) {
          if (areaOf([piece]) < minArea) continue;
          for (const room of grow > 0 ? growAreas([piece], grow) : [piece]) if (areaOf([room]) >= minArea) out.push(room);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** An area as far as rooms go. */
interface AreaLike {
  readonly id: string;
  readonly shape: readonly Polygon[];
  readonly room?: { readonly x: number; readonly y: number; readonly off?: boolean } | undefined;
}

/** A point well inside `room` (map px): its anchor. The middle of the widest stretch across it, half way down. */
export function insidePoint(room: Polygon): { x: number; y: number } {
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [, y] of room.outer) {
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  let best = { x: room.outer[0]?.[0] ?? 0, y: room.outer[0]?.[1] ?? 0, width: -1 };
  // A few heights: half way first, so a plain room is anchored in its middle.
  for (const share of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const y = y0 + (y1 - y0) * share;
    const xs: number[] = [];
    for (const ring of [room.outer, ...room.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]!;
        const [bx, by] = ring[(i + 1) % ring.length]!;
        if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const width = xs[i + 1]! - xs[i]!;
      if (width > best.width) best = { x: (xs[i]! + xs[i + 1]!) / 2, y, width };
    }
    if (best.width > 0 && share === 0.5) break;
  }
  return { x: best.x, y: best.y };
}

/**
 * The shape of every room among `areas` as the walls have it now: of the places they close (`rooms`,
 * from `enclosedAreas`) the one round its anchor; none there, or the room switched off: empty. Two
 * anchors in one place (the wall between two rooms gone): the first area has it, the other is empty
 * until a wall parts them again. Only rooms are in the result, by id.
 */
export function roomShapes(rooms: readonly Polygon[], areas: readonly AreaLike[]): Map<string, Polygon[]> {
  const out = new Map<string, Polygon[]>();
  const taken = new Set<Polygon>();
  for (const area of areas) {
    if (!area.room) continue;
    const at: [number, number] = [area.room.x, area.room.y];
    const room = area.room.off ? undefined : rooms.find((r) => !taken.has(r) && isInside([r], at));
    if (room) taken.add(room);
    out.set(area.id, room ? [room] : []);
  }
  return out;
}

/**
 * Of the places the walls close now (`after`), those to make rooms of: not closed before the change
 * (`before`), no room's anchor in them, and not already covered for the most part by an area drawn
 * by hand. (A room cut in two by a new wall: the piece with its anchor stays that room, the other
 * is new.)
 */
export function newRooms(before: readonly Polygon[], after: readonly Polygon[], areas: readonly AreaLike[]): Polygon[] {
  const share = (room: Polygon, of: readonly Polygon[]) => {
    try {
      return areaOf(intersectAreas([room], of)) / Math.max(1, areaOf([room]));
    } catch {
      // Not to be told: no room is made twice.
      return 1;
    }
  };
  const same = (a: Polygon, b: Polygon) => {
    const sa = areaOf([a]);
    const sb = areaOf([b]);
    return Math.abs(sa - sb) <= 0.02 * Math.max(sa, sb) && share(a, [b]) >= 0.98;
  };
  return after.filter(
    (room) =>
      !before.some((old) => same(room, old)) &&
      !areas.some((a) => (a.room ? isInside([room], [a.room.x, a.room.y]) : a.shape.length > 0 && share(room, a.shape) >= 0.5)),
  );
}
