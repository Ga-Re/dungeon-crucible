/**
 * The water and lava tools (E-102, E-104, E-105, DC-157), as Dungeondraft's water tool: a rectangle,
 * circle, freeform shape or brush strokes with the look set in the tool's panel – from a preset, then
 * changed freely. A shape meeting water of its kind melts into it and gives the whole its look; Alt
 * cuts out of every water it touches. Corners are edited through the selection (DC-150). Every shape
 * and stroke is one undo step. Water lives in the storey shown; it is only a look, but lava gives light.
 */
import type { Point } from '../core/geometry';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { PathLine, Water } from '../core/sidecar';
import { cutRivers, isRiver, riverOutline, riverParts, type RiverFlow, type RiverMouth } from '../core/rivers';
import { withPaths, withWaters } from '../core/storeys';
import { addWater, cutWaters, frayed, LAVA_LIGHT_FT, presetLook, presetsFor, WATER_PRESETS, watersOf, type WaterLook, type WaterPresetId } from '../core/waters';
import type { WaterShape } from '../render/pixi/water-layer';
import type { PathShape } from '../render/pixi/path-layer';
import { pathStrip } from '../core/pathLines';
import { textureImage } from './textureImages';
import { checkpoint, emit, freshId, log, recomputeVision, setTool, state, syncRiverCommand, type WaterToolOptions } from './store';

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
/** A river's width in cells (E-105). */
export const RIVER_WIDTH = { min: 0.25, max: 12 } as const;
/** How far lava's light reaches beyond it, in feet. */
export const LAVA_LIGHT = { min: 0, max: 60 } as const;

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
    motion: o.motion,
    ...(kind === 'lava' ? { kind: 'lava' as const, lightFt: o.lightFt, ...(o.crustTexture ? { crust: o.crustTexture } : {}) } : o.effect !== 'none' ? { effect: o.effect } : {}),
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
  o.motion = Math.max(0, Math.min(1, o.motion));
  o.lightFt = Math.max(LAVA_LIGHT.min, Math.min(LAVA_LIGHT.max, o.lightFt));
  o.riverWidth = Math.max(RIVER_WIDTH.min, Math.min(RIVER_WIDTH.max, o.riverWidth));
  o.riverSmooth = Math.max(0, Math.min(1, o.riverSmooth));
  if (kind === 'lava') state.lavaOptions = o;
  else state.waterOptions = o;
  syncRiverCommand();
  emit();
}

/** A preset chosen: it sets colours, depth, shore line, waves and bubbles of its tool (the shape and light stay). */
export function applyWaterPreset(id: WaterPresetId): void {
  const l = presetLook(id, 1);
  setWaterOption({
    preset: id, shallowColor: l.shallowColor, deepColor: l.deepColor, depth: l.depth, motion: l.motion,
    shore: !!l.shore, ...(l.shore ? { shoreWidth: l.shore.width, shoreColor: l.shore.color } : {}), effect: l.effect ?? 'none',
  }, l.kind ?? 'water');
}

/** A water's look as the panels show it: depth and shore line in cells, the shore line switched on or off. */
export type WaterLookInCells = Pick<WaterOptions, 'shallowColor' | 'deepColor' | 'depth' | 'shore' | 'shoreWidth' | 'shoreColor' | 'motion' | 'kind' | 'effect' | 'lightFt' | 'crustTexture'>;

/** A stored water's look in cells (one without a shore line offers its tool's for when it is switched on). */
export function lookInCells(look: WaterLook, cellPx: number): WaterLookInCells {
  const kind = look.kind ?? 'water';
  const o = optionsOf(kind);
  return {
    shallowColor: look.shallowColor, deepColor: look.deepColor, depth: look.depth / cellPx, motion: look.motion,
    shore: !!look.shore, shoreWidth: look.shore ? look.shore.width / cellPx : o.shoreWidth, shoreColor: look.shore?.color ?? o.shoreColor,
    kind, effect: look.effect ?? 'none', lightFt: kind === 'lava' ? (look.lightFt ?? LAVA_LIGHT_FT) : 0, crustTexture: look.crust ?? null,
  };
}

/** `patch` (in cells) applied to `look` (in px). */
export function lookWithPatch(look: WaterLook, patch: Partial<WaterLookInCells>, cellPx: number): WaterLook {
  const c = { ...lookInCells(look, cellPx), ...patch };
  return {
    shallowColor: c.shallowColor, deepColor: c.deepColor, depth: c.depth * cellPx, motion: c.motion,
    shore: c.shore ? { width: c.shoreWidth * cellPx, color: c.shoreColor } : null,
    // Lava has no bubbles of its own: it boils; it has its light.
    ...(c.kind === 'lava' ? { kind: 'lava' as const, lightFt: c.lightFt, ...(c.crustTexture ? { crust: c.crustTexture } : {}) } : c.effect !== 'none' ? { effect: c.effect } : {}),
  };
}

/**
 * The water of the storey shown replaced. Lava lights its surroundings: with lava before or after,
 * sight is worked out again (`final` false: while dragging); plain water changes no sight.
 */
export function setWaters(waters: readonly Water[], final = true): void {
  const lava = (ws: readonly Water[]) => ws.some((w) => w.kind === 'lava');
  const relight = lava(shownWaters()) || lava(waters);
  state.scene = { ...state.scene, mapAside: withWaters(state.scene.mapAside, waters) };
  if (relight) recomputeVision(final);
}

/**
 * The water after `change` as one undo step – computed first, so a change that changes nothing is
 * no step and geometry that cannot be computed (clipping noise) is said, not half done.
 */
function changeWaters(change: (before: readonly Water[]) => readonly Water[] | null, rivers?: (before: readonly PathLine[]) => readonly PathLine[]): void {
  const before = shownWaters();
  const pathsBefore = state.scene.mapAside?.paths ?? [];
  let after: readonly Water[];
  let paths: readonly PathLine[];
  try {
    after = change(before) ?? before;
    paths = rivers ? rivers(pathsBefore) : pathsBefore;
  } catch (e) {
    log('log.waterFailed', { error: String(e) });
    emit();
    return;
  }
  if (after === before && paths === pathsBefore) return;
  checkpoint(activeKind() === 'lava' ? 'tool.lava' : 'tool.water');
  if (paths !== pathsBefore) state.scene = { ...state.scene, mapAside: withPaths(state.scene.mapAside, paths) };
  setWaters(after);
  emit();
}

/** Water cut out takes the rivers there with it (DM 2026-12-01). */
const riversLess = (part: Polygon) => (paths: readonly PathLine[]) => cutRivers(paths, part, state.scene.map.grid.cellWidth, () => freshId('river'));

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
    changeWaters((before) => cutWaters(before, part), riversLess(part));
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
  changeWaters((before) => (cut ? cutWaters(before, part) : addWater(before, part, look, id).waters), cut ? riversLess(part) : undefined);
}

/** The area a brush stroke along `path` covers, shown as a mask while it is painted (DM 2026-12-01); null: nothing yet. */
export function waterBrushMask(path: readonly Point[]): Polygon | null {
  try {
    return strokePart(path);
  } catch {
    return null;
  }
}

let drawn: { waters: readonly Water[]; paths: readonly PathLine[]; cell: number; out: { shapes: WaterShape[]; currents: RiverFlow[] } } | null = null;

/**
 * Water and rivers (E-105) as the map view and the storey picture draw them, and the rivers'
 * currents: a lake's shore line left out where a river flows in, a river's where it meets the lake;
 * each river's colour running on into the lake. Worked out again only when water, paths or the
 * cell change.
 */
export function waterShapes(waters: readonly Water[], paths: readonly PathLine[], cell = state.scene.map.grid.cellWidth): { shapes: WaterShape[]; currents: RiverFlow[] } {
  if (drawn && drawn.waters === waters && drawn.paths === paths && drawn.cell === cell) return drawn.out;
  let rivers: { waters: Water[]; flows: RiverFlow[]; mouths: RiverMouth[] };
  try {
    rivers = riverParts(paths, waters, cell);
  } catch {
    rivers = { waters: [], flows: [], mouths: [] };
  }
  const outlines = paths.flatMap((p) => (isRiver(p) ? (riverOutline(p, cell) ?? []) : []));
  const lakes = waters.filter((w) => w.kind !== 'lava');
  // A river's shore line stops short of the lake, by a shore line's width round its edge.
  const lakeCut = { shapes: lakes.flatMap((w) => w.shape), edge: 2 * Math.max(cell * 0.2, ...lakes.map((w) => w.shore?.width ?? 0)) };
  const riverCut = { shapes: outlines, edge: 0 };
  const shapes: WaterShape[] = [
    ...waters.map((water) => ({ water, ...(water.kind !== 'lava' && outlines.length ? { shoreCut: riverCut } : {}) })),
    ...rivers.waters.map((water) => ({ water, ...(lakes.length ? { shoreCut: lakeCut } : {}) })),
    // Over the lakes: each river's colour running on into the lake it flows into.
    ...rivers.mouths.map((m) => ({
      water: { id: m.id, shape: m.shape, shallowColor: m.color, deepColor: m.color, depth: 0, shore: null, motion: 0 },
      blend: { from: m.from, to: m.to },
    })),
  ];
  const out = { shapes, currents: rivers.flows };
  drawn = { waters, paths, cell, out };
  return out;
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
