/**
 * Walls drawn as lines (E-102, DC-148), as Dungeondraft's wall tool: the walls of the storey shown
 * and how the map view draws them. Walls that look the same are joined into one shape, so their
 * corners and junctions have no seams; the joined shapes are kept while their walls do not change.
 */
import { union } from 'polyclip-ts';
import { asGeom, fromClip } from '../core/poly/polygon-clip';
import type { Polygon } from '../core/poly/types';
import type { WallLine } from '../core/sidecar';
import { flattenWall, lineSightWalls, wallBody, wallThickness } from '../core/wallLines';
import type { Wall } from '../core/scene';
import type { WallGroup } from '../render/pixi/wall-layer';
import { state } from './store';
import { textureImage } from './textureImages';

/** One texture tile of a wall covers this many cells. */
export const WALL_TILE_CELLS = 1;

export function shownWallLines(): readonly WallLine[] {
  return state.scene.mapAside?.walls ?? NO_WALLS;
}
const NO_WALLS: readonly WallLine[] = Object.freeze([]);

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
  const cell = state.scene.map.grid.cellWidth;
  const byLook = new Map<string, WallLine[]>();
  for (const w of shownWallLines()) {
    if (!w.style) continue;
    const look = `${w.order === 'under' ? 0 : 1}|${w.style}|${w.color ?? ''}|${w.shadow ? 1 : 0}`;
    const list = byLook.get(look);
    if (list) list.push(w);
    else byLook.set(look, [w]);
  }
  const groups: WallGroup[] = [];
  const used = new Set<string>();
  for (const [look, walls] of [...byLook].sort(([a], [b]) => a.localeCompare(b))) {
    const shapeKey = `${look}|${cell}|${walls.map(serialOf).join(',')}`;
    let shape = joined.get(shapeKey);
    if (!shape) {
      const bodies = walls.flatMap((w) => wallBody(w, wallThickness(w, cell)));
      shape = bodies.length ? fromClip(union(asGeom([bodies[0]!]), ...bodies.slice(1).map((b) => asGeom([b])))) : [];
      joined.set(shapeKey, shape);
    }
    used.add(shapeKey);
    const first = walls[0]!;
    const image = textureImage(first.style!);
    groups.push({
      key: `${shapeKey}|${image ? 1 : 0}`,
      shape,
      image,
      color: first.color ?? null,
      shadow: !!first.shadow,
      shadowPx: Math.max(4, cell * 0.12),
      tilePx: WALL_TILE_CELLS * cell,
    });
  }
  for (const k of joined.keys()) if (!used.has(k)) joined.delete(k);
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
  const lines = shownWallLines();
  const cell = state.scene.map.grid.cellWidth;
  if (!sightOnly || sightOnly.lines !== lines || sightOnly.cell !== cell) {
    sightOnly = { lines, cell, out: lineSightWalls(lines.filter((w) => !w.style), (w) => wallThickness(w, cell)) };
  }
  return sightOnly.out;
}
