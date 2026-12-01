/**
 * The water tool (E-102, E-104, DC-157), as Dungeondraft's: a rectangle, circle, freeform shape or
 * brush strokes of water with the look set in the panel – from a preset, then changed freely. A
 * shape meeting water melts into it and gives the whole its look; Alt cuts out of every water it
 * touches. Corners are edited through the selection (DC-150). Every shape and stroke is one undo
 * step. Water lives in the storey shown; it is only a look.
 */
import type { Point } from '../core/geometry';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Water } from '../core/sidecar';
import { withWaters } from '../core/storeys';
import { addWater, cutWaters, erodedShape, presetLook, presetsFor, watersOf, type WaterLook, type WaterPresetId } from '../core/waters';
import type { WaterShape } from '../render/pixi/water-layer';
import { checkpoint, emit, freshId, log, setTool, state } from './store';

export type WaterOptions = typeof state.waterOptions;

/** The brush's diameter in cells. */
export const WATER_BRUSH = { min: 0.5, max: 20 } as const;
/** Depth (shallow to deep) and shore line in cells. */
export const WATER_DEPTH = { min: 0, max: 10 } as const;
export const WATER_SHORE = { min: 0.02, max: 0.5 } as const;

export function shownWaters(): readonly Water[] {
  return watersOf(state.scene.mapAside);
}

/** The look of the next water, in map px. */
export function waterLookNow(): WaterLook {
  const o = state.waterOptions;
  const cell = state.scene.map.grid.cellWidth;
  return {
    shallowColor: o.shallowColor,
    deepColor: o.deepColor,
    depth: o.depth * cell,
    shore: o.shore ? { width: o.shoreWidth * cell, color: o.shoreColor } : null,
    motion: o.motion,
    ...(o.kind === 'lava' ? { kind: 'lava' as const } : o.effect !== 'none' ? { effect: o.effect } : {}),
  };
}

/** The presets in the panel's order: the one fitting the map's biome first. */
export function waterPresets(): WaterPresetId[] {
  return presetsFor(state.scene.map.mapBiome);
}

/** Changes an option; any change makes the water tool the one in use (E-102). */
export function setWaterOption(patch: Partial<WaterOptions>): void {
  if (state.tool !== 'water') setTool('water');
  const o = { ...state.waterOptions, ...patch };
  o.brushSize = Math.max(WATER_BRUSH.min, Math.min(WATER_BRUSH.max, o.brushSize));
  o.depth = Math.max(WATER_DEPTH.min, Math.min(WATER_DEPTH.max, o.depth));
  o.shoreWidth = Math.max(WATER_SHORE.min, Math.min(WATER_SHORE.max, o.shoreWidth));
  o.motion = Math.max(0, Math.min(1, o.motion));
  state.waterOptions = o;
  emit();
}

/** A preset chosen: it sets colours, depth, shore line and waves (the shape stays). */
export function applyWaterPreset(id: WaterPresetId): void {
  const l = presetLook(id, 1);
  setWaterOption({
    preset: id, shallowColor: l.shallowColor, deepColor: l.deepColor, depth: l.depth, motion: l.motion,
    shore: !!l.shore, ...(l.shore ? { shoreWidth: l.shore.width, shoreColor: l.shore.color } : {}), kind: l.kind ?? 'water', effect: l.effect ?? 'none',
  });
}

/** A water's look as the panels show it: depth and shore line in cells, the shore line switched on or off. */
export type WaterLookInCells = Pick<WaterOptions, 'shallowColor' | 'deepColor' | 'depth' | 'shore' | 'shoreWidth' | 'shoreColor' | 'motion' | 'kind' | 'effect'>;

/** A stored water's look in cells (a water without a shore line offers the tool's for when it is switched on). */
export function lookInCells(look: WaterLook, cellPx: number): WaterLookInCells {
  const o = state.waterOptions;
  return {
    shallowColor: look.shallowColor, deepColor: look.deepColor, depth: look.depth / cellPx, motion: look.motion,
    shore: !!look.shore, shoreWidth: look.shore ? look.shore.width / cellPx : o.shoreWidth, shoreColor: look.shore?.color ?? o.shoreColor,
    kind: look.kind ?? 'water', effect: look.effect ?? 'none',
  };
}

/** `patch` (in cells) applied to `look` (in px). */
export function lookWithPatch(look: WaterLook, patch: Partial<WaterLookInCells>, cellPx: number): WaterLook {
  const c = { ...lookInCells(look, cellPx), ...patch };
  return {
    shallowColor: c.shallowColor, deepColor: c.deepColor, depth: c.depth * cellPx, motion: c.motion,
    shore: c.shore ? { width: c.shoreWidth * cellPx, color: c.shoreColor } : null,
    // Lava has no bubbles of its own: it boils.
    ...(c.kind === 'lava' ? { kind: 'lava' as const } : c.effect !== 'none' ? { effect: c.effect } : {}),
  };
}

export function setWaters(waters: readonly Water[]): void {
  state.scene = { ...state.scene, mapAside: withWaters(state.scene.mapAside, waters) };
}

/**
 * The water after `change` as one undo step – computed first, so a change that changes nothing is
 * no step and geometry that cannot be computed (clipping noise) is said, not half done.
 */
function changeWaters(change: (before: readonly Water[]) => readonly Water[] | null): void {
  const before = shownWaters();
  let after: readonly Water[] | null;
  try {
    after = change(before);
  } catch (e) {
    log('log.waterFailed', { error: String(e) });
    emit();
    return;
  }
  if (!after || after === before) return;
  checkpoint('tool.water');
  setWaters(after);
  emit();
}

/** A shape drawn (rectangle, circle, freeform): water – melted into what it meets – or, with `cut` (Alt), cut out of every water it touches. */
export function drawWaterPart(part: Polygon, cut: boolean): void {
  if (cut) {
    changeWaters((before) => cutWaters(before, part));
    return;
  }
  const look = waterLookNow();
  const id = freshId('water');
  changeWaters((before) => addWater(before, part, look, id).waters);
}

function strokePart(path: readonly Point[]): Polygon | null {
  return strokeArea(path.map((p) => [p.x, p.y] as [number, number]), (state.waterOptions.brushSize * state.scene.map.grid.cellWidth) / 2);
}

/** A brush stroke along `path` (map px): water melted into what it meets – or, with `cut`, erased. */
export function paintWaterStroke(path: readonly Point[], cut: boolean): void {
  const look = waterLookNow();
  const id = freshId('water');
  changeWaters((before) => {
    const part = strokePart(path);
    if (!part) return null;
    return cut ? cutWaters(before, part) : addWater(before, part, look, id).waters;
  });
}

/** What a brush stroke along `path` would make, to show while it is painted (not kept); null: nothing yet. */
export function previewWaterStroke(path: readonly Point[], cut: boolean): readonly Water[] | null {
  try {
    const part = strokePart(path);
    if (!part) return null;
    return cut ? cutWaters(shownWaters(), part) : addWater(shownWaters(), part, waterLookNow(), '__stroke').waters;
  } catch {
    return null;
  }
}

const cores = new WeakMap<Water, Polygon[]>();

/** Water as the map view and the storey picture draw it: with the core where the deep colour starts, worked out once per water. */
export function shapesOfWaters(waters: readonly Water[]): WaterShape[] {
  return waters.map((water) => {
    let deepCore = cores.get(water);
    if (!deepCore) {
      try {
        deepCore = erodedShape(water.shape, water.depth / 2);
      } catch {
        // Clipping noise: the deep colour then starts at the shore.
        deepCore = [...water.shape];
      }
      cores.set(water, deepCore);
    }
    return { water, deepCore };
  });
}
