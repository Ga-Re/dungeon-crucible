/**
 * The water and lava tools (E-102, E-104, E-105, DC-157), as Dungeondraft's water tool: a rectangle,
 * circle, freeform shape or brush strokes with the look set in the tool's panel – from a preset, then
 * changed freely. A shape meeting water of its kind melts into it and gives the whole its look; Alt
 * cuts out of every water it touches. Corners are edited through the selection (DC-150). Every shape
 * and stroke is one undo step. Water lives in the storey shown; it is only a look, still for now
 * (DM 2026-12-01: no waves, bubbles, rivers or light).
 */
import type { Point } from '../core/geometry';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Water } from '../core/sidecar';
import { withWaters } from '../core/storeys';
import { addWater, cutWaters, frayed, presetLook, presetsFor, WATER_PRESETS, watersOf, type WaterLook, type WaterPresetId } from '../core/waters';
import type { WaterShape } from '../render/pixi/water-layer';
import type { PathShape } from '../render/pixi/path-layer';
import { pathStrip } from '../core/pathLines';
import { textureImage } from './textureImages';
import { checkpoint, emit, freshId, log, setTool, state, type WaterToolOptions } from './store';

export type WaterOptions = WaterToolOptions;
export type WaterKind = WaterOptions['kind'];

/** What the tool in use draws: lava with the lava tool (E-105), else water. */
export const activeKind = (): WaterKind => (state.tool === 'lava' ? 'lava' : 'water');
const optionsOf = (kind: WaterKind): WaterOptions => (kind === 'lava' ? state.lavaOptions : state.waterOptions);

/** The brush's diameter in cells. */
export const WATER_BRUSH = { min: 0.5, max: 20 } as const;
/** Depth (shallow to deep) and shore line in cells. */
export const WATER_DEPTH = { min: 0, max: 10 } as const;
export const WATER_SHORE = { min: 0.02, max: 1 } as const;

export function shownWaters(): readonly Water[] {
  return watersOf(state.scene.mapAside);
}

/** The look of the next water or lava, in map px. */
export function waterLookNow(kind: WaterKind = activeKind()): WaterLook {
  const o = optionsOf(kind);
  const cell = state.scene.map.grid.cellWidth;
  return {
    shallowColor: o.shallowColor,
    deepColor: o.deepColor,
    depth: o.depth * cell,
    shore: o.shore ? { width: o.shoreWidth * cell, color: o.shoreColor } : null,
    ...(kind === 'lava' ? { kind: 'lava' as const, ...(o.crustTexture ? { crust: o.crustTexture } : {}) } : {}),
  };
}

/** The presets of a tool's panel: lava's for lava; for water the one fitting the map's biome first. */
export function waterPresets(kind: WaterKind = activeKind()): WaterPresetId[] {
  return presetsFor(state.scene.map.mapBiome).filter((id) => ((WATER_PRESETS[id] as { kind?: string }).kind ?? 'water') === kind);
}

/** Changes an option of the water or lava tool; any change makes that tool the one in use (E-102). */
export function setWaterOption(patch: Partial<WaterOptions>, kind: WaterKind = activeKind()): void {
  const tool = kind === 'lava' ? 'lava' : 'water';
  if (state.tool !== tool) setTool(tool);
  const o = { ...optionsOf(kind), ...patch, kind };
  o.brushSize = Math.max(WATER_BRUSH.min, Math.min(WATER_BRUSH.max, o.brushSize));
  o.depth = Math.max(WATER_DEPTH.min, Math.min(WATER_DEPTH.max, o.depth));
  o.shoreWidth = Math.max(WATER_SHORE.min, Math.min(WATER_SHORE.max, o.shoreWidth));
  if (kind === 'lava') state.lavaOptions = o;
  else state.waterOptions = o;
  emit();
}

/** A preset chosen: it sets colours, depth and shore line of its tool (the shape stays). */
export function applyWaterPreset(id: WaterPresetId): void {
  const l = presetLook(id, 1);
  setWaterOption({
    preset: id, shallowColor: l.shallowColor, deepColor: l.deepColor, depth: l.depth,
    shore: !!l.shore, ...(l.shore ? { shoreWidth: l.shore.width, shoreColor: l.shore.color } : {}),
  }, l.kind ?? 'water');
}

/** A water's look as the panels show it: depth and shore line in cells, the shore line switched on or off. */
export type WaterLookInCells = Pick<WaterOptions, 'shallowColor' | 'deepColor' | 'depth' | 'shore' | 'shoreWidth' | 'shoreColor' | 'kind' | 'crustTexture'>;

/** A stored water's look in cells (one without a shore line offers its tool's for when it is switched on). */
export function lookInCells(look: WaterLook, cellPx: number): WaterLookInCells {
  const kind = look.kind ?? 'water';
  const o = optionsOf(kind);
  return {
    shallowColor: look.shallowColor, deepColor: look.deepColor, depth: look.depth / cellPx,
    shore: !!look.shore, shoreWidth: look.shore ? look.shore.width / cellPx : o.shoreWidth, shoreColor: look.shore?.color ?? o.shoreColor,
    kind, crustTexture: look.crust ?? null,
  };
}

/** `patch` (in cells) applied to `look` (in px). */
export function lookWithPatch(look: WaterLook, patch: Partial<WaterLookInCells>, cellPx: number): WaterLook {
  const c = { ...lookInCells(look, cellPx), ...patch };
  return {
    shallowColor: c.shallowColor, deepColor: c.deepColor, depth: c.depth * cellPx,
    shore: c.shore ? { width: c.shoreWidth * cellPx, color: c.shoreColor } : null,
    ...(c.kind === 'lava' ? { kind: 'lava' as const, ...(c.crustTexture ? { crust: c.crustTexture } : {}) } : {}),
  };
}

/** The water of the storey shown replaced: only a look, so sight stays as it is. */
export function setWaters(waters: readonly Water[]): void {
  state.scene = { ...state.scene, mapAside: withWaters(state.scene.mapAside, waters) };
}

/**
 * The water after `change` as one undo step – computed first, so a change that changes nothing is
 * no step and geometry that cannot be computed (clipping noise) is said, not half done.
 */
function changeWaters(change: (before: readonly Water[]) => readonly Water[] | null): void {
  const before = shownWaters();
  let after: readonly Water[];
  try {
    after = change(before) ?? before;
  } catch (e) {
    log('log.waterFailed', { error: String(e) });
    emit();
    return;
  }
  if (after === before) return;
  checkpoint(activeKind() === 'lava' ? 'tool.lava' : 'tool.water');
  setWaters(after);
  emit();
}

/** A drawn shape's edge frayed as a brush stroke's (DM 2026-12-01): its mask and the water made are the same. */
export function frayShape(part: Polygon): Polygon {
  const cell = state.scene.map.grid.cellWidth;
  try {
    return frayed(part, cell * 0.25, Math.max(3, cell / 10));
  } catch {
    return part;
  }
}

/** A shape drawn (rectangle, circle, freeform), its edge frayed: water – melted into what it meets – or, with `cut` (Alt), cut out of every water it touches. */
export function drawWaterPart(drawnPart: Polygon, cut: boolean): void {
  const part = frayShape(drawnPart);
  if (cut) {
    changeWaters((before) => cutWaters(before, part));
    return;
  }
  const look = waterLookNow();
  const id = freshId('water');
  changeWaters((before) => addWater(before, part, look, id).waters);
}

/** A brush stroke's area, its edge frayed as Dungeondraft's (DM 2026-12-01). */
function strokePart(path: readonly Point[]): Polygon | null {
  const cell = state.scene.map.grid.cellWidth;
  const r = (optionsOf(activeKind()).brushSize * cell) / 2;
  const part = strokeArea(path.map((p) => [p.x, p.y] as [number, number]), r);
  return part ? frayed(part, Math.min(r * 0.3, cell * 0.35), Math.max(3, r / 10)) : null;
}

/** A brush stroke along `path` (map px): water melted into what it meets – or, with `cut`, erased. */
export function paintWaterStroke(path: readonly Point[], cut: boolean): void {
  const look = waterLookNow();
  const id = freshId('water');
  const part = strokePart(path);
  if (!part) return;
  changeWaters((before) => (cut ? cutWaters(before, part) : addWater(before, part, look, id).waters));
}

/** The area a brush stroke along `path` covers, shown as a mask while it is painted (DM 2026-12-01); null: nothing yet. */
export function waterBrushMask(path: readonly Point[]): Polygon | null {
  try {
    return strokePart(path);
  } catch {
    return null;
  }
}

/** Water and lava as the map view and the storey picture draw them. */
export function waterShapes(waters: readonly Water[]): WaterShape[] {
  return waters.map((water) => ({ water }));
}

const crustStrips = new WeakMap<Water, { cell: number; image: unknown; shapes: PathShape[] }>();

/**
 * Lava's crust drawn with a path texture (DM 2026-12-01): a strip of it along every edge, as wide
 * as the crust, closed round – drawn with the paths (over the lava, under walls). Lava without one
 * has its crust as a colour (the shore line).
 */
export function crustShapes(waters: readonly Water[], cell = state.scene.map.grid.cellWidth): PathShape[] {
  return waters.flatMap((w) => {
    if (w.kind !== 'lava' || !w.crust || !w.shore) return [];
    const image = textureImage(w.crust);
    const hit = crustStrips.get(w);
    if (hit && hit.cell === cell && hit.image === image) return hit.shapes;
    const width = w.shore.width;
    const tile = image ? width * (image.width / Math.max(1, image.height)) : width;
    const shapes = w.shape.flatMap((p) => [p.outer, ...p.holes]).map((ring, i) => {
      const middle = [...ring, ring[0]!].map(([x, y]) => ({ x, y }));
      return { key: `${w.id}~crust~${String(i)}|${cell}|${tile}|${w.crust}`, strip: pathStrip(middle, width, tile, 'hard', 'hard', true), image };
    });
    crustStrips.set(w, { cell, image, shapes });
    return shapes;
  });
}
