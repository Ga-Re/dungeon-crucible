/**
 * The pattern tool (E-102, DC-147), as Dungeondraft's: a rectangle, circle, freeform shape or brush
 * strokes filled with a tiling texture, its rotation, colour, opacity and outline chosen before;
 * "Punkte bearbeiten" moves, adds and removes corners. Our additions: Alt cuts holes into every
 * pattern the shape touches, brush strokes melt into touching patterns that look the same, soft
 * edges. Every shape, stroke and edit is one undo step. Patterns live in the storey shown.
 */
import type { Point } from '../core/geometry';
import { areaContains, moveVertex, normalizeShape, vertexAt, type VertexRef } from '../core/areas';
import { addPattern, cutPatterns, insertVertex, paintPattern, patternAt, PATTERN_TILE_CELLS, removeVertex, type PatternLook } from '../core/patterns';
import type { PatternShape } from '../render/pixi/pattern-layer';
import { textureImage } from './textureImages';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Pattern } from '../core/sidecar';
import { patternsOf, withPatterns } from '../core/storeys';
import { checkpoint, emit, freshId, log, setTool, state } from './store';

export type PatternOptions = typeof state.patternOptions;

/** The brush's diameter in cells. */
export const PATTERN_BRUSH = { min: 0.5, max: 20 } as const;

export function shownPatterns(): readonly Pattern[] {
  return patternsOf(state.scene.mapAside);
}

/** The texture the next pattern gets: the one chosen, else the first pattern texture of the library. */
export function patternTexture(): string | null {
  return state.patternOptions.texture ?? state.textures.entries.find((e) => e.art === 'patterns')?.ref ?? null;
}

function lookNow(): PatternLook | null {
  const texture = patternTexture();
  if (!texture) return null;
  const o = state.patternOptions;
  return { texture, rotation: o.rotation, ...(o.color ? { color: o.color } : {}), opacity: o.opacity, outline: o.outline, softEdge: o.softEdge };
}

function setPatterns(patterns: readonly Pattern[]): void {
  state.scene = { ...state.scene, mapAside: withPatterns(state.scene.mapAside, patterns) };
}

/** Changes an option; any change makes the pattern tool the one in use (E-102). */
export function setPatternOption(patch: Partial<PatternOptions>): void {
  if (state.tool !== 'patterns') setTool('patterns');
  const o = { ...state.patternOptions, ...patch };
  o.brushSize = Math.max(PATTERN_BRUSH.min, Math.min(PATTERN_BRUSH.max, o.brushSize));
  o.opacity = Math.max(0.05, Math.min(1, o.opacity));
  o.softEdge = Math.max(0, o.softEdge);
  o.rotation = ((o.rotation % 360) + 360) % 360;
  // A new shape chosen: drawing again (Dungeondraft: the shape buttons leave "Edit Points").
  if (patch.shape !== undefined && patch.editPoints === undefined) o.editPoints = false;
  state.patternOptions = o;
  emit();
}

const unchanged = (a: readonly Pattern[], b: readonly Pattern[]) => a.length === b.length && a.every((p, i) => p === b[i] || JSON.stringify(p) === JSON.stringify(b[i]));

/**
 * The patterns after `change` as one undo step – computed first, so a change that changes nothing
 * is no step and geometry that cannot be computed (clipping noise) is said, not half done.
 */
function changePatterns(change: (before: readonly Pattern[]) => { patterns: readonly Pattern[]; edit?: string } | null): void {
  const before = shownPatterns();
  let result: { patterns: readonly Pattern[]; edit?: string } | null;
  try {
    result = change(before);
  } catch (e) {
    log('log.patternFailed', { error: String(e) });
    emit();
    return;
  }
  if (!result || unchanged(before, result.patterns)) return;
  checkpoint('tool.patterns');
  setPatterns(result.patterns);
  if (result.edit) state.patternEdit = result.edit;
  emit();
}

/** A shape drawn (rectangle, circle, freeform): a new pattern on top – or, with `cut` (Alt), holes in every pattern it touches. */
export function drawPatternPart(part: Polygon, cut: boolean): void {
  if (cut) {
    changePatterns((before) => ({ patterns: cutPatterns(before, part) }));
    return;
  }
  const look = lookNow();
  if (!look) return;
  const id = freshId('pattern');
  changePatterns((before) => ({ patterns: addPattern(before, part, look, id), edit: id }));
}

/** A brush stroke along `path` (map px): melts into touching patterns of the same look – or, with `cut`, erases. */
export function paintPatternStroke(path: readonly Point[], cut: boolean): void {
  const radius = (state.patternOptions.brushSize * state.scene.map.grid.cellWidth) / 2;
  const look = cut ? null : lookNow();
  if (!cut && !look) return;
  const id = freshId('pattern');
  changePatterns((before) => {
    const part = strokeArea(path.map((p) => [p.x, p.y] as [number, number]), radius);
    if (!part) return null;
    if (!look) return { patterns: cutPatterns(before, part) };
    // The pattern painted on: the new one, or the one the stroke melted into.
    const painted = paintPattern(before, part, look, id);
    return { patterns: painted.patterns, edit: painted.id };
  });
}

/** Patterns as the map view draws them. */
export function shapesOfPatterns(patterns: readonly Pattern[]): PatternShape[] {
  const tilePx = PATTERN_TILE_CELLS * state.scene.map.grid.cellWidth;
  return patterns.map((pattern) => ({ pattern, image: textureImage(pattern.texture), tilePx }));
}

/** The patterns of the storey shown as the map view draws them. */
export function shownPatternShapes(): PatternShape[] {
  return shapesOfPatterns(shownPatterns());
}

/* ---------- "Punkte bearbeiten" ---------- */

/** The pattern whose corners are edited, if it still exists. */
export function editedPattern(): Pattern | null {
  return shownPatterns().find((p) => p.id === state.patternEdit) ?? null;
}

/** A click in edit mode: on a pattern, its corners are edited from now on (no corner chosen); elsewhere, none is. */
export function pickPatternForEdit(at: Point): boolean {
  const p = patternAt(shownPatterns(), at, areaContains);
  state.patternPoint = null;
  state.patternEdit = p?.id ?? null;
  emit();
  return !!p;
}

/** A corner of the edited pattern clicked: Delete removes just that corner. */
export function selectPatternPoint(at: VertexRef | null): void {
  state.patternPoint = at;
  emit();
}

/** Delete with no corner chosen: the whole pattern goes (DM 2026-11-30). */
export function deleteEditedPattern(): void {
  const p = editedPattern();
  if (!p) return;
  checkpoint('tool.patterns');
  setPatterns(shownPatterns().filter((x) => x.id !== p.id));
  state.patternEdit = null;
  state.patternPoint = null;
  emit();
}

/** What a brush stroke along `path` would make, to show while it is painted (not kept); null: nothing yet. */
export function previewPatternStroke(path: readonly Point[], cut: boolean): readonly Pattern[] | null {
  const look = cut ? null : lookNow();
  if (!cut && !look) return null;
  try {
    const part = strokeArea(path.map((p) => [p.x, p.y] as [number, number]), (state.patternOptions.brushSize * state.scene.map.grid.cellWidth) / 2);
    if (!part) return null;
    return look ? paintPattern(shownPatterns(), part, look, '__stroke').patterns : cutPatterns(shownPatterns(), part);
  } catch {
    return null;
  }
}

function changeEdited(change: (shape: readonly Polygon[]) => Polygon[]): void {
  const p = editedPattern();
  if (!p) return;
  const shape = change(p.shape);
  setPatterns(shape.length ? shownPatterns().map((x) => (x.id === p.id ? { ...x, shape } : x)) : shownPatterns().filter((x) => x.id !== p.id));
  emit();
}

/** A corner drag really moves (its first move): one undo step for the whole drag. */
export function beginPatternPointDrag(): void {
  checkpoint('tool.patternPoints');
}

/** A corner dragged to `to` (live while dragging; `done`: the shape is made valid again – also when a drag is broken off). */
export function movePatternPoint(at: VertexRef, to: Point, done: boolean): void {
  changeEdited((shape) => {
    const moved = moveVertex(shape, at, to);
    return done ? normalizeShape(moved) : moved;
  });
  // Made valid, the shape's corners may be counted anew: the chosen one is found by where it is.
  if (done) {
    const p = editedPattern();
    state.patternPoint = p ? vertexAt(p.shape, to, 0.5) : null;
    emit();
  }
}

/** A click on an edge: a corner there (Dungeondraft), chosen – and dragged on by the same press. */
export function addPatternPoint(at: VertexRef, point: Point): VertexRef {
  checkpoint('tool.patternPoints');
  changeEdited((shape) => insertVertex(shape, at, point));
  state.patternPoint = at;
  emit();
  return at;
}

/** Delete over a corner: it goes; a pattern left without an outline goes too. */
export function removePatternPoint(at: VertexRef): void {
  checkpoint('tool.patternPoints');
  // Without the corner an edge may cross another: made valid again.
  changeEdited((shape) => normalizeShape(removeVertex(shape, at)));
  state.patternPoint = null;
  emit();
}
