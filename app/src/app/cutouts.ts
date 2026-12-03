/**
 * The cutout tool (DC-199): a rectangle, circle, freeform shape or brush strokes open the storey
 * shown – the storey below shows there. A shape meeting a cutout melts into it; Alt closes again
 * what it covers. Every shape and stroke is one undo step.
 */
import { addCutout, closeCutouts } from '../core/cutouts';
import { cutoutLook, type CutoutLook } from '../core/cutoutLook';
import type { Point } from '../core/geometry';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Cutout } from '../core/sidecar';
import { cutoutsOf, withCutouts } from '../core/storeys';
import { shownInEditor } from './editorFlags';
import { checkpoint, emit, freshId, log, setTool, state } from './store';

export type CutoutOptions = typeof state.cutoutOptions;

/** The brush's diameter in cells. */
export const CUTOUT_BRUSH = { min: 0.5, max: 20 } as const;

export function shownCutouts(): readonly Cutout[] {
  return cutoutsOf(state.scene.mapAside);
}

/** The cutouts of the storey shown replaced. */
export function setCutouts(cutouts: readonly Cutout[]): void {
  state.scene = { ...state.scene, mapAside: withCutouts(state.scene.mapAside, cutouts) };
}

/** Changes an option of the tool; any change makes it the tool in use (E-102). */
export function setCutoutOption(patch: Partial<CutoutOptions>): void {
  if (state.tool !== 'cutouts') setTool('cutouts');
  const o = { ...state.cutoutOptions, ...patch };
  o.brushSize = Math.max(CUTOUT_BRUSH.min, Math.min(CUTOUT_BRUSH.max, o.brushSize));
  state.cutoutOptions = o;
  emit();
}

/** The cutouts after `change` as one undo step; a change that changes nothing is none, a failure is said. */
function changeCutouts(change: (before: readonly Cutout[]) => readonly Cutout[]): void {
  const before = shownCutouts();
  let after: readonly Cutout[];
  try {
    after = change(before);
  } catch (e) {
    log('log.cutoutFailed', { error: String(e) });
    emit();
    return;
  }
  if (after === before) return;
  checkpoint('tool.cutouts');
  setCutouts(after);
  emit();
}

/** A shape drawn: open – melted into the cutouts it meets – or, with `close` (Alt), closed again. */
export function drawCutoutPart(part: Polygon, close: boolean): void {
  const id = freshId('cutout');
  changeCutouts((before) => (close ? closeCutouts(before, part) : addCutout(before, part, id)));
}

function strokePart(path: readonly Point[]): Polygon | null {
  const r = (state.cutoutOptions.brushSize * state.scene.map.grid.cellWidth) / 2;
  return strokeArea(path.map((p) => [p.x, p.y] as [number, number]), r);
}

/** A brush stroke along `path` (map px). */
export function paintCutoutStroke(path: readonly Point[], close: boolean): void {
  const part = strokePart(path);
  if (part) drawCutoutPart(part, close);
}

/** The area a brush stroke covers, shown while it is painted; null: nothing yet. */
export function cutoutBrushMask(path: readonly Point[]): Polygon | null {
  try {
    return strokePart(path);
  } catch {
    return null;
  }
}

/** The cutouts of the storey shown as the DM's view draws them (those hidden in the editor: closed). */
export function shownCutoutLook(): CutoutLook {
  return cutoutLook(shownInEditor(shownCutouts()), state.scene.mapAside, state.scene.map.grid);
}
