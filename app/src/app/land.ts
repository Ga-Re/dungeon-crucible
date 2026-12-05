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
import { risesOf, withRises } from '../core/storeys';
import { emit, setTool, state } from './store';
import { makeStep, previewStep } from './storeys';

export type StepOptions = typeof state.stepOptions;

/** The brush's diameter in cells. */
export const STEP_BRUSH = { min: 0.5, max: 20 } as const;

/** The rises standing on the storey shown and its pits – worked on here, where they were drawn (DM 2026-12-04; `risesOf`). */
export function shownLand(): readonly Land[] {
  return risesOf(state.scene.mapAside, state.scene.map);
}

/** The rises standing on the storey shown and its pits replaced. */
export function setLand(land: readonly Land[]): void {
  const aside = withRises(state.scene.mapAside, land, state.scene.map);
  if (aside) state.scene = { ...state.scene, mapAside: aside };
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

/** The step last shown while drawn: what it was made from, when, and what it cost. */
let draft: { key: string; at: number; cost: number } | null = null;
/** A draft follows the pointer as often as it can be afforded: again once this many times its cost have passed. */
const DRAFT_REST = 3;

/**
 * The rise or pit being drawn, shown as it will look (DM 2026-12-04; no mask): `part` from `start`,
 * the other way round with Alt (`other`). Null: nothing is drawn – the map as it is. Worked out anew
 * only when the shape changed, and no more often than it can be afforded.
 */
export function drawStepDraft(part: Polygon | null, start: Point | null, other: boolean, names: StepNames): void {
  if (!part || !start) {
    if (draft) previewStep(1, { x: 0, y: 0 }, null, names);
    draft = null;
    return;
  }
  const key = `${String(raises(other))}|${String(start.x)},${String(start.y)}|${String(part.outer.length)}|${String(part.outer.at(-1))}|${String(part.outer[Math.floor(part.outer.length / 2)])}`;
  if (draft && (draft.key === key || performance.now() - draft.at < draft.cost * DRAFT_REST)) return;
  const began = performance.now();
  previewStep(raises(other) ? 1 : -1, start, part, names);
  draft = { key, at: performance.now(), cost: performance.now() - began };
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
