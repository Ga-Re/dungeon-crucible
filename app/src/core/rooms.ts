/**
 * Rooms that walls close (DC-189): whatever the walls of a storey – drawn as lines or a building's –
 * enclose together, as areas. Found from the walls' bodies made one: every hole of that shape is a
 * place walls surround all round. Doors and windows are part of their wall here, so a door does not
 * open a room. Pure.
 */
import { growAreas, intersectAreas, subtractAreas, uniteAreas } from './poly/fast-clip';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { WallLine } from './sidecar';
import { wallBody } from './wallLines';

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
    for (const wall of walls) {
      for (const hole of wall.holes) {
        // The place inside the hole, less what stands in it (a pillar, a wall within the room).
        const inside = subtractAreas([{ outer: hole, holes: [] }], walls);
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

/** What a change of the walls means for the areas: rooms to add, and areas that were a room now cut up, to reshape. */
export interface RoomChanges {
  readonly add: Polygon[];
  readonly reshape: { readonly id: string; readonly shape: Polygon }[];
}

/**
 * The rooms there are now (`after`) against those before the change (`before`) and the areas there
 * are: a room that is new and no area yet is added. One that an area already covers for the most
 * part gets none – unless that area was the very room a new wall has just cut up: then the area
 * becomes the largest of the pieces (it keeps its name) and the other pieces are added.
 */
export function roomChanges(before: readonly Polygon[], after: readonly Polygon[], areas: readonly { readonly id: string; readonly shape: readonly Polygon[] }[]): RoomChanges {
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
  const fresh = after.filter((room) => !before.some((old) => same(room, old)));
  const gone = before.filter((old) => !after.some((room) => same(room, old)));
  const add: Polygon[] = [];
  const pieces = new Map<string, Polygon[]>();
  for (const room of fresh) {
    const owner = areas.find((a) => share(room, a.shape) >= 0.5);
    if (!owner) add.push(room);
    else if (owner.shape.length === 1 && gone.some((old) => same(owner.shape[0]!, old))) pieces.set(owner.id, [...(pieces.get(owner.id) ?? []), room]);
  }
  const reshape: { id: string; shape: Polygon }[] = [];
  for (const [id, rooms] of pieces) {
    const [largest, ...rest] = [...rooms].sort((a, b) => areaOf([b]) - areaOf([a]));
    reshape.push({ id, shape: largest! });
    add.push(...rest);
  }
  return { add, reshape };
}
