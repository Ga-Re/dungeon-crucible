/**
 * The ceiling tool (DC-200): a rectangle, circle, freeform shape or brush strokes lay a ceiling over
 * the storey shown – there the storey above is seen (its plateau over this cave), until a player
 * character stands under it, as with a roof. A shape meeting a ceiling melts into it; Alt takes
 * away. Every shape and stroke is one undo step.
 */
import { addCeiling, cutCeilings } from '../core/ceilings';
import type { Point } from '../core/geometry';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Roof } from '../core/sidecar';
import { setRoofs, shownRoofs } from './roofs';
import { checkpoint, emit, freshId, log, setTool, state } from './store';

export type CeilingOptions = typeof state.ceilingOptions;

/** The brush's diameter in cells. */
export const CEILING_BRUSH = { min: 0.5, max: 20 } as const;

/** Changes an option of the tool; any change makes it the tool in use (E-102). */
export function setCeilingOption(patch: Partial<CeilingOptions>): void {
  if (state.tool !== 'ceilings') setTool('ceilings');
  const o = { ...state.ceilingOptions, ...patch };
  o.brushSize = Math.max(CEILING_BRUSH.min, Math.min(CEILING_BRUSH.max, o.brushSize));
  state.ceilingOptions = o;
  emit();
}

/** A shape drawn: a ceiling – melted into those it meets – or, with `cut` (Alt), taken away from them. */
export function drawCeilingPart(part: Polygon, cut: boolean): void {
  const before = shownRoofs();
  let after: readonly Roof[];
  try {
    after = cut ? cutCeilings(before, part) : addCeiling(before, part, freshId('roof'));
  } catch (e) {
    log('log.ceilingFailed', { error: String(e) });
    emit();
    return;
  }
  if (after === before) return;
  checkpoint('tool.ceilings');
  setRoofs(after);
  emit();
}

function strokePart(path: readonly Point[]): Polygon | null {
  const r = (state.ceilingOptions.brushSize * state.scene.map.grid.cellWidth) / 2;
  return strokeArea(path.map((p) => [p.x, p.y] as [number, number]), r);
}

/** A brush stroke along `path` (map px). */
export function paintCeilingStroke(path: readonly Point[], cut: boolean): void {
  const part = strokePart(path);
  if (part) drawCeilingPart(part, cut);
}

/** The area a brush stroke covers, shown while it is painted; null: nothing yet. */
export function ceilingBrushMask(path: readonly Point[]): Polygon | null {
  try {
    return strokePart(path);
  } catch {
    return null;
  }
}
