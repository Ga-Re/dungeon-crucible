/**
 * Copying and pasting the intent (E-96, Teil B §19.3): the raster in a selection as shown, every
 * support point relative to an anchor at a cell corner – its step relative to the anchor's, so a
 * hill on a higher plateau keeps its shape – and the biome weights by name, so a copy fits into
 * another map's palette. Pasting turns it in quarter turns and mirrors it exactly on the support
 * points; a feather blends what is soft (fine height, ground, densities, biomes, water) into what
 * lies there over a few cells, steps stay hard. Positions of other things go as cells relative to
 * the anchor and turn the same way. Pure.
 */
import type { Point } from '../geometry';
import { fromCellSpace, toCellSpace, type GridConfig } from '../grid';
import { difference, union } from 'polyclip-ts';
import { isInside } from '../poly/fog';
import { asGeom, fromClip } from '../poly/polygon-clip';
import type { Polygon } from '../poly/types';
import { blockKeyOf, BLOCK_CELLS, CELL_CHANNELS, cellAt, localPoint, newBlock, pointAt, POINT_CHANNELS, SUBDIVISIONS, type PointChannel, type RasterBlock } from './terrain/block';
import { cellOf, pointOf, setCells, setPoints, type TerrainState } from './terrain/state';
import type { TerrainBiome } from './terrainKeys';
import { hashNoise } from './variance';

/** How a paste is turned: mirrored left–right first (`flip`), then turned clockwise. */
export interface PasteTurn {
  readonly rotation: 0 | 90 | 180 | 270;
  readonly flip: boolean;
}

/** A point given relative to the anchor (cells, y down), turned. */
export function turnCells(p: Point, t: PasteTurn): Point {
  let { x, y } = p;
  if (t.flip) x = -x;
  for (let r = 0; r < t.rotation; r += 90) [x, y] = [-y, x];
  return { x, y };
}

/** An angle in map degrees (0 right, 90 down), turned. */
export function turnAngle(deg: number, t: PasteTurn): number {
  const a = (t.flip ? 180 - deg : deg) + t.rotation;
  return ((a % 360) + 360) % 360;
}

/**
 * A placed picture's turn and mirroring after a paste turned `t` (E-96): a mirror flips the picture
 * and turns it the other way, then the quarter turns add.
 */
export function turnPlacement(rotation: number, flip: boolean, t: PasteTurn): { rotation: number; flip: boolean } {
  const r = (t.flip ? -rotation : rotation) + t.rotation;
  return { rotation: ((r % 360) + 360) % 360, flip: t.flip ? !flip : flip };
}

/** A cell relative to the anchor (the one covering x … x + 1), turned: exactly a cell again. */
function turnCell(cx: number, cy: number, t: PasteTurn): [number, number] {
  let x = cx;
  let y = cy;
  if (t.flip) x = -x - 1;
  for (let r = 0; r < t.rotation; r += 90) [x, y] = [-y - 1, x];
  return [x, y];
}

/** A support point relative to the anchor, turned: exactly a support point again. */
function turnPoint(dx: number, dy: number, t: PasteTurn): [number, number] {
  const p = turnCells({ x: dx, y: dy }, t);
  return [p.x, p.y];
}

/** The raster of a selection, relative to its anchor. */
export interface ClipRaster {
  /** The point channels `v` holds, in order; none: all (`POINT_CHANNELS`). A prefab may bring only some (E-96). */
  readonly channels?: readonly PointChannel[];
  /** Support points: offset, the channels' values (`step` relative to the anchor's), distance to the selection's edge (cells, at most 10). */
  readonly points: readonly { readonly dx: number; readonly dy: number; readonly v: readonly number[]; readonly edge: number }[];
  /** Cells: offset, biome weights by name, distance of the cell's middle to the edge (cells). */
  readonly cells: readonly { readonly dx: number; readonly dy: number; readonly w: Readonly<Record<string, number>>; readonly edge: number }[];
}

const STEP = POINT_CHANNELS.indexOf('step');
/** Point channels blended by a feather (the others stay hard). */
const SOFT = new Set<PointChannel>(['relief', 'densityPlants', 'densityRocks']);
const GROUND = new Set<PointChannel>(['ground1Class', 'ground1Weight', 'ground2Class', 'ground2Weight']);

/** No feather is wider than this (cells): farther from the edge counts as this far. */
const MAX_FEATHER = 10;

/**
 * How far a map point lies from the edges of `shape` (cells, at most `MAX_FEATHER`): the edges in
 * cells once, each with its box, so a point looks only at edges that may be nearer.
 */
function edgeDistances(shape: readonly Polygon[], grid: GridConfig): (p: Point) => number {
  const edges: [number, number, number, number][] = [];
  for (const poly of shape) {
    for (const ring of [poly.outer, ...poly.holes]) {
      const cs = ring.map(([x, y]) => toCellSpace(grid, { x, y }));
      cs.forEach((a, i) => {
        const b = cs[(i + 1) % cs.length]!;
        edges.push([a.x, a.y, b.x, b.y]);
      });
    }
  }
  return (p) => {
    const c = toCellSpace(grid, p);
    let best = MAX_FEATHER;
    for (const [ax, ay, bx, by] of edges) {
      if (Math.min(ax, bx) - best > c.x || Math.max(ax, bx) + best < c.x || Math.min(ay, by) - best > c.y || Math.max(ay, by) + best < c.y) continue;
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + dx * t - c.x, ay + dy * t - c.y));
    }
    return best;
  };
}

/** The box of `shape` in cells. */
function cellBox(shape: readonly Polygon[], grid: GridConfig): { x0: number; y0: number; x1: number; y1: number } {
  const cs = shape.flatMap((p) => p.outer.map(([x, y]) => toCellSpace(grid, { x, y })));
  return { x0: Math.min(...cs.map((c) => c.x)), y0: Math.min(...cs.map((c) => c.y)), x1: Math.max(...cs.map((c) => c.x)), y1: Math.max(...cs.map((c) => c.y)) };
}

/**
 * The raster inside `shape` (map px) as `blocks` show it (with their layers), relative to the
 * cell corner `anchor` (cells): every support point inside, every cell whose middle is inside.
 */
export function copyRaster(blocks: ReadonlyMap<string, RasterBlock>, palette: readonly TerrainBiome[], grid: GridConfig, shape: readonly Polygon[], anchor: Point): ClipRaster {
  if (!shape.length) return { points: [], cells: [] };
  const box = cellBox(shape, grid);
  const block = (px: number, py: number) => blocks.get(blockKeyOf(px, py)) ?? newBlock();
  const ax = anchor.x * SUBDIVISIONS;
  const ay = anchor.y * SUBDIVISIONS;
  const anchorStep = pointAt(block(ax, ay), 'step', localPoint(ax, ay).x, localPoint(ax, ay).y);
  const edgeDistance = edgeDistances(shape, grid);
  const points: ClipRaster['points'][number][] = [];
  for (let py = Math.floor(box.y0 * SUBDIVISIONS); py <= Math.ceil(box.y1 * SUBDIVISIONS); py++) {
    for (let px = Math.floor(box.x0 * SUBDIVISIONS); px <= Math.ceil(box.x1 * SUBDIVISIONS); px++) {
      const at = fromCellSpace(grid, { x: px / SUBDIVISIONS, y: py / SUBDIVISIONS });
      if (!isInside(shape, [at.x, at.y])) continue;
      const b = block(px, py);
      const { x, y } = localPoint(px, py);
      const v = POINT_CHANNELS.map((ch) => pointAt(b, ch, x, y));
      v[STEP] = v[STEP]! - anchorStep;
      points.push({ dx: px - ax, dy: py - ay, v, edge: edgeDistance(at) });
    }
  }
  const cells: ClipRaster['cells'][number][] = [];
  for (let cy = Math.floor(box.y0); cy <= Math.ceil(box.y1); cy++) {
    for (let cx = Math.floor(box.x0); cx <= Math.ceil(box.x1); cx++) {
      const mid = fromCellSpace(grid, { x: cx + 0.5, y: cy + 0.5 });
      if (!isInside(shape, [mid.x, mid.y])) continue;
      const b = block(cx * SUBDIVISIONS, cy * SUBDIVISIONS);
      const lx = cx - Math.floor(cx / BLOCK_CELLS) * BLOCK_CELLS;
      const ly = cy - Math.floor(cy / BLOCK_CELLS) * BLOCK_CELLS;
      const w: Record<string, number> = {};
      CELL_CHANNELS.forEach((ch, i) => {
        const value = cellAt(b, ch, lx, ly);
        const name = palette[i];
        if (name && value) w[name] = value;
      });
      cells.push({ dx: cx - anchor.x, dy: cy - anchor.y, w, edge: edgeDistance(mid) });
    }
  }
  return { points, cells };
}

/**
 * `t` with `raster` pasted into `stack` with its anchor on the cell corner `at` (cells), turned:
 * steps relative to the step at `at` plus `stepOffset`; within `featherCells` of its edge the soft
 * channels blend into what lies there (ground by a dither, water by halves). Biomes not in the
 * palette are added while it has room (four, E-88) – unless `addBiomes` is false (a view, whose
 * palette is the map's) – `paletteFull` if one had none.
 */
export function pasteRaster(t: TerrainState, stack: string, raster: ClipRaster, at: Point, turn: PasteTurn, stepOffset: number, featherCells: number, addBiomes = true): { terrain: TerrainState; paletteFull: boolean } {
  const ax = at.x * SUBDIVISIONS;
  const ay = at.y * SUBDIVISIONS;
  const anchorStep = pointOf(t, stack, 'step', ax, ay);
  const channels = raster.channels ?? POINT_CHANNELS;
  const edits = new Map<PointChannel, [number, number, number][]>(channels.map((ch) => [ch, []]));
  for (const p of raster.points) {
    const [dx, dy] = turnPoint(p.dx, p.dy, turn);
    const x = ax + dx;
    const y = ay + dy;
    const f = featherCells > 0 ? Math.min(1, p.edge / featherCells) : 1;
    // Ground goes whole (class and weight) where a dither below the feather says so.
    const ground = f >= 1 || hashNoise(x, y, 41) < f;
    channels.forEach((ch, i) => {
      let v = p.v[i]!;
      if (ch === 'step') v = Math.max(-127, Math.min(127, anchorStep + v + stepOffset));
      else if (f < 1 && SOFT.has(ch)) v = Math.round(pointOf(t, stack, ch, x, y) * (1 - f) + v * f);
      else if (f < 1 && GROUND.has(ch) && !ground) return;
      else if (f < 0.5 && ch === 'water') return;
      edits.get(ch)!.push([x, y, v]);
    });
  }
  let out = t;
  for (const [ch, list] of edits) if (list.length) out = setPoints(out, stack, ch, list);
  // Biomes by name into the palette.
  const palette = [...out.biomePalette];
  let paletteFull = false;
  const slot = (name: string) => {
    let i = palette.indexOf(name as TerrainBiome);
    if (i < 0 && addBiomes && palette.length < CELL_CHANNELS.length) {
      palette.push(name as TerrainBiome);
      i = palette.length - 1;
    }
    if (i < 0) paletteFull = true;
    return i;
  };
  const cellEdits = new Map<number, [number, number, number][]>(CELL_CHANNELS.map((_, i) => [i, []]));
  for (const c of raster.cells) {
    const [dx, dy] = turnCell(c.dx, c.dy, turn);
    const x = at.x + dx;
    const y = at.y + dy;
    const f = featherCells > 0 ? Math.min(1, c.edge / featherCells) : 1;
    const weights = [0, 0, 0, 0];
    for (const [name, w] of Object.entries(c.w)) {
      const i = slot(name);
      if (i >= 0) weights[i] = w;
    }
    CELL_CHANNELS.forEach((ch, i) => {
      const keep = f < 1 ? cellOf(out, stack, ch, x, y) : 0;
      cellEdits.get(i)!.push([x, y, Math.round(keep * (1 - f) + weights[i]! * f)]);
    });
  }
  out = { ...out, biomePalette: palette };
  CELL_CHANNELS.forEach((ch, i) => {
    const list = cellEdits.get(i)!;
    if (list.length) out = setCells(out, stack, ch, list);
  });
  return { terrain: out, paletteFull };
}

/** A selection with `shape` (map px) taking its place, added to it or taken from it (Shift, Alt). */
export function combineSelection(current: readonly Polygon[], shape: readonly Polygon[], mode: 'replace' | 'add' | 'subtract'): Polygon[] {
  if (mode === 'replace' || !current.length) return mode === 'subtract' ? [] : [...shape];
  return fromClip(mode === 'add' ? union(asGeom(current), asGeom(shape)) : difference(asGeom(current), asGeom(shape)));
}
