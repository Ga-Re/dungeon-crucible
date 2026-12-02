/**
 * Buildings (E-102, DC-154), as Dungeondraft's building tool: an outline – a rectangle, circle or
 * freeform shape – with a floor filling it and walls along its edges, centred on them (DM 2026-11-30).
 * A shape overlapping a building or sharing an edge with it melts into it and gives it its look
 * (DM 2026-11-30, 2026-12-01); Alt cuts out of every building it overlaps. The walls are closed wall lines, one per ring of the outline, so they
 * are drawn, block sight and take openings as walls drawn as lines do. Pure; the table window uses
 * it too (`allWallLines`), so it imports only types of the file code.
 */
import { difference, intersection, union } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import type { Polygon } from './poly/types';
import type { Building, MapAside, Pattern, WallLine } from './sidecar';
import { sparedByTools } from './scene';

/** How a new building looks (the tool's options). */
export type BuildingLook = Omit<Building, 'id' | 'shape'>;

function overlaps(shape: readonly Polygon[], part: Polygon): boolean {
  return fromClip(intersection(asGeom(shape), asGeom([part]))).length > 0;
}

/** Whether `part` overlaps `shape` or shares (part of) an edge with it: their union has fewer pieces than they have. Only a corner shared leaves them apart. */
function meets(shape: readonly Polygon[], part: Polygon): boolean {
  return overlaps(shape, part) || fromClip(union(asGeom(shape), asGeom([part]))).length <= shape.length;
}

/**
 * A shape drawn: it melts with every building it meets (into the topmost), which then looks as drawn
 * – a room with another floor or wall drawn onto a building changes the whole building (DM 2026-12-01);
 * else a new building `id` on top.
 */
export function addBuilding(buildings: readonly Building[], part: Polygon, look: BuildingLook, id: string): Building[] {
  // Not into one hidden or locked in the editor (E-110): the tools leave those alone.
  const touched = buildings.filter((b) => !sparedByTools(b) && meets(b.shape, part));
  if (touched.length === 0) return [...buildings, { id, shape: [part], ...look }];
  const top = touched.at(-1)!;
  const shape = fromClip(union(asGeom([part]), ...touched.map((b) => asGeom(b.shape))));
  const gone = new Set(touched.map((b) => b.id));
  return buildings.flatMap((b) => (b === top ? [{ id: b.id, shape, ...look }] : gone.has(b.id) ? [] : [b]));
}

/** Alt: `part` cut out of every building it touches; one with nothing left goes. */
export function cutBuildings(buildings: readonly Building[], part: Polygon): Building[] {
  return buildings.flatMap((b) => {
    if (sparedByTools(b) || !overlaps(b.shape, part)) return [b];
    const shape = fromClip(difference(asGeom(b.shape), asGeom([part])));
    return shape.length ? [{ ...b, shape }] : [];
  });
}

/** The walls of a building: a closed wall line, centred, on each ring of its outline (`<id>~<n>`); none without a wall style. */
export function buildingWallLines(b: Building): WallLine[] {
  if (!b.wall) return [];
  const rings = b.shape.flatMap((poly) => [poly.outer, ...poly.holes]);
  return rings.map((ring, n) => ({
    id: `${b.id}~${String(n)}`,
    style: b.wall,
    ...(b.thickness !== undefined ? { thickness: b.thickness } : {}),
    ...(b.wallColor ? { color: b.wallColor } : {}),
    ...(b.shadow ? { shadow: true } : {}),
    ...(b.shadow && b.height ? { height: b.height } : {}),
    ...(b.rounded ? { rounded: true } : {}),
    sight: 'block' as const,
    closed: true,
    points: ring.map(([x, y]) => ({ x, y })),
  }));
}

/** The floor of a building as a pattern area (drawn under the patterns); none without a floor texture. */
export function buildingFloor(b: Building): Pattern | null {
  if (!b.floor) return null;
  return {
    id: `${b.id}~floor`, texture: b.floor, drawLayer: 0, shape: b.shape, rotation: b.floorRotation ?? 0,
    ...(b.floorColor ? { color: b.floorColor } : {}), opacity: 1, outline: false, softEdge: 0,
  };
}

const linesOf = new WeakMap<readonly Building[], WallLine[]>();

/** The walls of `buildings`, worked out once per list (the same list: the same lines, so sight and drawing keep what they had). */
export function buildingsWallLines(buildings: readonly Building[]): readonly WallLine[] {
  let out = linesOf.get(buildings);
  if (!out) {
    out = buildings.flatMap(buildingWallLines);
    linesOf.set(buildings, out);
  }
  return out;
}

const NO_BUILDINGS: readonly Building[] = Object.freeze([]);

/** The buildings of the storey shown. */
export function buildingsOf(aside: MapAside | undefined): readonly Building[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.buildings ?? NO_BUILDINGS;
}

const NO_LINES: readonly WallLine[] = Object.freeze([]);
const allLines = new WeakMap<readonly WallLine[], { buildings: readonly Building[]; out: readonly WallLine[] }>();

/**
 * Every wall line of the storey shown: those drawn, then the walls of its buildings – what is drawn,
 * blocks sight and takes openings. The same list while nothing changed.
 */
export function allWallLines(aside: MapAside | undefined): readonly WallLine[] {
  const walls = aside?.walls ?? NO_LINES;
  const buildings = buildingsOf(aside);
  if (buildings.length === 0) return walls;
  const hit = allLines.get(walls);
  if (hit?.buildings === buildings) return hit.out;
  const out = [...walls, ...buildingsWallLines(buildings)];
  allLines.set(walls, { buildings, out });
  return out;
}
