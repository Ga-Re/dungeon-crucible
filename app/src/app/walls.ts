/**
 * Walls drawn as lines (E-102, DC-148), as Dungeondraft's wall tool: the walls of the storey shown
 * and how the map view draws them. Walls that look the same are joined into one shape, so their
 * corners and junctions have no seams; the joined shapes are kept while their walls do not change.
 */
import { shownInEditor, withoutHiddenBuildings } from './editorFlags';
import { union } from 'polyclip-ts';
import { asGeom, fromClip } from '../core/poly/polygon-clip';
import { uniteAreas, withoutHoles } from '../core/poly/fast-clip';
import type { Polygon } from '../core/poly/types';
import type { WallLine } from '../core/sidecar';
import { flattenWall, lineSightWalls, shadowCast, wallBody, wallMiddle, wallThickness } from '../core/wallLines';
import { DEFAULT_SUN } from '../core/roofs';
import { openingCut, openingFrame, openingPose, sightWithOpenings } from '../core/openings';
import { subtractShape } from '../core/areas';
import type { Opening } from '../core/sidecar';
import type { OpeningPicture } from '../render/pixi/wall-layer';
import type { Wall } from '../core/scene';
import type { WallGroup } from '../render/pixi/wall-layer';
import { state } from './store';
import { allWallLines, sunShadowsOf } from '../core/storeys';
import { textureImage } from './textureImages';

/** One texture tile of a wall covers this many cells. */
export const WALL_TILE_CELLS = 1;

export function shownWallLines(): readonly WallLine[] {
  // Those drawn as lines and the walls of buildings (DC-154).
  return allWallLines(state.scene.mapAside);
}

/** The openings kept aside on the storey shown (DC-149). */
export function shownOpenings(): readonly Opening[] {
  return state.scene.mapAside?.openings ?? NO_OPENINGS;
}
const NO_OPENINGS: readonly Opening[] = Object.freeze([]);

/** The openings on a wall, by wall id. */
function openingsByWall(openings: readonly Opening[] = shownOpenings()): Map<string, Opening[]> {
  const by = new Map<string, Opening[]>();
  for (const o of openings) {
    if (o.wall === undefined) continue;
    const list = by.get(o.wall);
    if (list) list.push(o);
    else by.set(o.wall, [o]);
  }
  return by;
}

/** A wall's body less the gaps of its openings. */
function bodyWithGaps(w: WallLine, cell: number, openings: readonly Opening[]) {
  const thick = wallThickness(w, cell);
  const body = wallBody(w, thick);
  if (!openings.length) return body;
  // Kept per wall while its openings are the same: cutting the gaps takes the slow clipping.
  const key = `${cell}|${openings.map((o) => `${o.id}:${o.at}:${o.width}:${o.kind}`).join(',')}`;
  const kept = gapped.get(w);
  if (kept?.key === key) return kept.body;
  const cut = cutGaps(w, cell, thick, body, openings);
  gapped.set(w, { key, body: cut });
  return cut;
}

const gapped = new WeakMap<WallLine, { key: string; body: Polygon[] }>();

function cutGaps(w: WallLine, cell: number, thick: number, body: Polygon[], openings: readonly Opening[]): Polygon[] {
  const middle = wallMiddle(w, thick);
  return openings.reduce((shape, o) => {
    const f = openingFrame(o, middle, cell);
    return f ? subtractShape(shape, openingCut(f, thick)) : shape;
  }, body);
}

/** The openings' pictures as the map view draws them (those with a look): an open door swung open, as on the TV (DC-152). */
export function shownOpeningPictures(): OpeningPicture[] {
  const cell = state.scene.map.grid.cellWidth;
  const lines = new Map(editorWallLines().map((w) => [w.id, w]));
  const out: OpeningPicture[] = [];
  for (const o of shownInEditor(shownOpenings())) {
    // On a wall hidden in the editor: hidden with it.
    if (o.wall !== undefined && !lines.has(o.wall)) continue;
    if (!o.look) continue;
    const w = o.wall !== undefined ? lines.get(o.wall) : undefined;
    const f = openingFrame(o, w ? wallMiddle(w, wallThickness(w, cell)) : null, cell);
    if (!f) continue;
    const p = openingPose(f, o, state.scene.openingsOpen[o.id] ?? o.open ?? false);
    const image = textureImage(o.look);
    out.push({ key: `${o.id}|${o.look}|${p.x}|${p.y}|${p.angle}|${p.length}|${image ? 1 : 0}`, image, ...p });
  }
  return out;
}

/** A number per wall object: a changed wall is a new object, so a new number. */
const serial = new WeakMap<WallLine, number>();
let next = 0;
const serialOf = (w: WallLine) => {
  let n = serial.get(w);
  if (n === undefined) {
    n = ++next;
    serial.set(w, n);
  }
  return n;
};

const joined = new Map<string, Polygon[]>();

/** The walls of the storey shown as the map view draws them: joined by look, under walls first. */
export function shownWallGroups(): WallGroup[] {
  return wallGroups(editorWallLines(), openingsByWall(shownInEditor(shownOpenings())), state.scene.map.grid.cellWidth, joined);
}

/** The wall lines the Map Forge draws (E-110): not those hidden, nor those of a hidden building. */
function editorWallLines(): readonly WallLine[] {
  return withoutHiddenBuildings(shownInEditor(shownWallLines()));
}

/**
 * The walls as the storey's picture shows them (DC-152): a secret door is wall there – the TV must not
 * give it away; it shows it only once it is open. Worked out afresh (it is painted seldom).
 */
export function pictureWallGroups(lines: readonly WallLine[] = shownWallLines(), openings: readonly Opening[] = shownOpenings(), cell = state.scene.map.grid.cellWidth): WallGroup[] {
  return wallGroups(lines, openingsByWall(openings.filter((o) => o.kind !== 'secret-door')), cell, new Map());
}

/**
 * Wall bodies as one shape to draw: united – with the fast union first (it runs with every step of a
 * dragged wall point), the slow one should that fail – and cut into pieces without holes: a wall
 * that closes a room is a polygon with a hole touching its outline here and there, which the
 * triangles drawn for it got wrong (a wedge across the room).
 */
function joinedBodies(bodies: readonly Polygon[]): Polygon[] {
  if (!bodies.length) return [];
  let united: Polygon[];
  try {
    united = uniteAreas(bodies, []);
  } catch {
    united = [];
  }
  if (!united.length) united = fromClip(union(asGeom([bodies[0]!]), ...bodies.slice(1).map((b) => asGeom([b]))));
  try {
    return withoutHoles(united);
  } catch {
    return united;
  }
}

/** Walls joined by look, under walls first; `cache` keeps joined shapes while their walls do not change. */
function wallGroups(lines: readonly WallLine[], byWall: Map<string, Opening[]>, cell: number, cache: Map<string, Polygon[]>): WallGroup[] {
  const byLook = new Map<string, WallLine[]>();
  for (const w of lines) {
    if (!w.style) continue;
    // Walls of one height cast one shadow together.
    const look = `${w.order === 'under' ? 0 : 1}|${w.style}|${w.color ?? ''}|${w.shadow ? 1 : 0}|${w.shadow ? (w.height ?? '') : ''}`;
    const list = byLook.get(look);
    if (list) list.push(w);
    else byLook.set(look, [w]);
  }
  // Where a wall of a height casts its shadow: by the map's sun (DC-191).
  const map = state.scene.map;
  // Not where the sun does not reach (DC-198: a storey underground): the shadow lies evenly round the wall.
  const sun = sunShadowsOf(state.scene.mapAside);
  const cast = (height: number | undefined) => shadowCast(sun ? height : undefined, map.sun ?? DEFAULT_SUN, cell / map.grid.feetPerCell);
  const groups: WallGroup[] = [];
  const used = new Set<string>();
  for (const [look, walls] of [...byLook].sort(([a], [b]) => a.localeCompare(b))) {
    // The openings on these walls change their shape too (their gaps).
    const gapKey = walls.flatMap((w) => byWall.get(w.id) ?? []).map((o) => `${o.id}:${o.wall}:${o.at}:${o.width}`).join(',');
    const shapeKey = `${look}|${cell}|${walls.map(serialOf).join(',')}|${gapKey}`;
    let shape = cache.get(shapeKey);
    if (!shape) {
      const bodies = walls.flatMap((w) => bodyWithGaps(w, cell, byWall.get(w.id) ?? []));
      shape = joinedBodies(bodies);
      cache.set(shapeKey, shape);
    }
    used.add(shapeKey);
    const first = walls[0]!;
    const image = textureImage(first.style!);
    groups.push({
      key: `${shapeKey}|${image ? 1 : 0}|${cast(first.height).x},${cast(first.height).y}`,
      shape,
      image,
      color: first.color ?? null,
      shadow: !!first.shadow,
      shadowPx: Math.max(4, cell * 0.12),
      shadowCast: cast(first.height),
      tilePx: WALL_TILE_CELLS * cell,
    });
  }
  for (const k of cache.keys()) if (!used.has(k)) cache.delete(k);
  return groups;
}

let lineSegments: { lines: readonly WallLine[]; out: Wall[] } | null = null;
/** The drawn lines of the walls of the storey shown, as segments: their ends and sections to snap onto (worked out once per change). */
export function wallLineSegments(): Wall[] {
  const lines = shownWallLines();
  if (lineSegments?.lines !== lines) {
    lineSegments = {
      lines,
      out: lines.flatMap((w) => {
        const pts = flattenWall(w);
        return pts.slice(1).map((b, i) => ({ id: `${w.id}~${String(i)}`, kind: 'wall' as const, x1: pts[i]!.x, y1: pts[i]!.y, x2: b.x, y2: b.y }));
      }),
    };
  }
  return lineSegments.out;
}

let sightOnly: { lines: readonly WallLine[]; cell: number; out: Wall[] } | null = null;
/** Walls without a picture (sight only) as the DM sees them in the Map Forge: their sight lines. */
export function sightOnlyWallSegments(): Wall[] {
  // Hidden in the editor (E-110): not drawn while the map is edited.
  const lines = editorWallLines();
  const cell = state.scene.map.grid.cellWidth;
  if (!sightOnly || sightOnly.lines !== lines || sightOnly.cell !== cell) {
    sightOnly = { lines, cell, out: lineSightWalls(lines.filter((w) => !w.style), (w) => wallThickness(w, cell)) };
  }
  return sightOnly.out;
}

let openingSight: { lines: readonly WallLine[]; openings: readonly Opening[]; open: unknown; cell: number; out: Wall[] } | null = null;
/** The sight lines of openings without a picture (door, window, secret door), as the DM sees them in the Map Forge; one with a picture shows as it. */
export function openingSegments(): Wall[] {
  const lines = editorWallLines();
  const openings = shownInEditor(shownOpenings());
  const cell = state.scene.map.grid.cellWidth;
  const open = state.scene.openingsOpen;
  if (!openingSight || openingSight.lines !== lines || openingSight.openings !== openings || openingSight.open !== open || openingSight.cell !== cell) {
    const ids = new Set(openings.filter((o) => !o.look).map((o) => o.id));
    const all = sightWithOpenings(lines, openings, (w) => wallThickness(w, cell), cell, (o) => open[o.id] ?? o.open ?? false);
    openingSight = { lines, openings, open, cell, out: all.filter((w) => ids.has(w.id)) };
  }
  return openingSight.out;
}
