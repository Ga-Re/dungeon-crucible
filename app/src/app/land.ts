/**
 * Terrain in steps (E-113): the tools "Erhebung" and "Vertiefung". A rectangle, circle, freeform shape
 * or brush stroke lies one step higher or lower than the place it was started at; the storey it lands
 * on is made when there is none. What is drawn stays on the storey shown – the storey above lies over
 * it, the storey below shows where there is no ground. Every shape and stroke is one undo step.
 */
import { openLook, type OpenLook } from '../core/openLook';
import type { Point } from '../core/geometry';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Land } from '../core/sidecar';
import { landOf, withLand } from '../core/storeys';
import { emit, setTool, state } from './store';
import { makeStep } from './storeys';

export type StepOptions = typeof state.stepOptions;

/** The brush's diameter in cells. */
export const STEP_BRUSH = { min: 0.5, max: 20 } as const;

/** The pieces of ground of the storey shown (one with ground everywhere has none). */
export function shownLand(): readonly Land[] {
  return landOf(state.scene.mapAside);
}

/** The pieces of ground of the storey shown replaced. */
export function setLand(land: readonly Land[]): void {
  state.scene = { ...state.scene, mapAside: withLand(state.scene.mapAside, land) };
}

/** Changes an option of the two tools (they share them); any change makes one of them the tool in use (E-102). */
export function setStepOption(patch: Partial<StepOptions>): void {
  if (state.tool !== 'raise' && state.tool !== 'lower') setTool('raise');
  const o = { ...state.stepOptions, ...patch };
  o.brushSize = Math.max(STEP_BRUSH.min, Math.min(STEP_BRUSH.max, o.brushSize));
  state.stepOptions = o;
  emit();
}

/** What a storey made by a step is called (the map view says it in the DM's language). */
export interface StepNames {
  readonly above: string;
  readonly below: string;
}

/** Whether the tool in use, with Alt (`other`) or without, raises. */
const raises = (other: boolean) => (state.tool === 'raise') !== other;

/** A shape drawn from `start`: raised or lowered by the tool in use – the other way round with Alt (`other`). */
export function drawStepPart(part: Polygon, start: Point, other: boolean, names: StepNames): void {
  makeStep(raises(other) ? 1 : -1, start, part, names);
}

function strokePart(path: readonly Point[]): Polygon | null {
  const r = (state.stepOptions.brushSize * state.scene.map.grid.cellWidth) / 2;
  return strokeArea(path.map((p) => [p.x, p.y] as [number, number]), r);
}

/** A brush stroke along `path` (map px): it starts where the brush was put down. */
export function paintStepStroke(path: readonly Point[], other: boolean, names: StepNames): void {
  const part = strokePart(path);
  if (part && path[0]) drawStepPart(part, path[0], other, names);
}

/** The area a brush stroke covers, shown while it is painted; null: nothing yet. */
export function stepBrushMask(path: readonly Point[]): Polygon | null {
  try {
    return strokePart(path);
  } catch {
    return null;
  }
}

/** Where the storey shown is open, as the DM's view draws it. */
export function shownOpenLook(): OpenLook {
  return openLook(state.scene.mapAside, state.scene.map.grid, state.scene.map);
}

/**
 * The strip a kind of edge starts with (DC-206): a cliff the library's first cliff strip – else a
 * natural wall, as the starter set has no cliff strips –, a wall its first wall; a slope and none: none.
 */
export function rimStart(kind: NonNullable<Land['rim']>): string | null {
  const first = (art: string, subkind?: string) => state.textures.entries.find((e) => e.art === art && (!subkind || e.subkind === subkind))?.ref ?? null;
  if (kind === 'cliff') return first('paths', 'cliffs') ?? first('walls', 'natural');
  return kind === 'wall' ? first('walls') : null;
}

let aboveDone: { storeys: unknown; storey: unknown; shapes: readonly Polygon[] } = { storeys: null, storey: null, shapes: [] };

/**
 * The outlines of the ground of the storey above the one shown, for the DM's dashed guide (E-114): while
 * the map is edited the storeys above are not drawn, only where the next one lies. None on a play scene,
 * under a storey with ground everywhere, or on the top storey.
 */
export function landAboveOutlines(): readonly Polygon[] {
  const aside = state.scene.mapAside;
  if (aboveDone.storeys === aside?.storeys && aboveDone.storey === aside?.storey) return state.layer === 'map' ? aboveDone.shapes : NO_OUTLINES;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  aboveDone = { storeys: aside?.storeys, storey: aside?.storey, shapes: aside?.storeys[at + 1]?.land?.flatMap((l) => l.shape) ?? [] };
  return state.layer === 'map' ? aboveDone.shapes : NO_OUTLINES;
}
const NO_OUTLINES: readonly Polygon[] = Object.freeze([]);
