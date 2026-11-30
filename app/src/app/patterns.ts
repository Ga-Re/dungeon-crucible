/**
 * The pattern tool (E-102, DC-147), as Dungeondraft's: a rectangle, circle, freeform shape or brush
 * strokes filled with a tiling texture, its rotation, colour, opacity and outline chosen before;
 * "Punkte bearbeiten" moves, adds and removes corners. Our additions: Alt cuts holes into every
 * pattern the shape touches, brush strokes melt into touching patterns that look the same, soft
 * edges. Every shape, stroke and edit is one undo step. Patterns live in the storey shown.
 */
import type { Point } from '../core/geometry';
import { areaContains, moveVertex, normalizeShape, type VertexRef } from '../core/areas';
import { addPattern, cutPatterns, insertVertex, paintPattern, patternAt, PATTERN_TILE_CELLS, removeVertex, type PatternLook } from '../core/patterns';
import type { PatternShape } from '../render/pixi/pattern-layer';
import { textureImage } from './textureImages';
import { strokeArea } from '../core/poly/shapes';
import type { Polygon } from '../core/poly/types';
import type { Pattern } from '../core/sidecar';
import { patternsOf, withPatterns } from '../core/storeys';
import { checkpoint, emit, freshId, setTool, state } from './store';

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

/** A shape drawn (rectangle, circle, freeform): a new pattern on top – or, with `cut` (Alt), holes in every pattern it touches. */
export function drawPatternPart(part: Polygon, cut: boolean): void {
  const before = shownPatterns();
  if (cut) {
    const after = cutPatterns(before, part);
    if (after.length === before.length && after.every((p, i) => p === before[i])) return;
    checkpoint('tool.patterns');
    setPatterns(after);
  } else {
    const look = lookNow();
    if (!look) return;
    checkpoint('tool.patterns');
    const id = freshId('pattern');
    setPatterns(addPattern(before, part, look, id));
    state.patternEdit = id;
  }
  emit();
}

/** A brush stroke along `path` (map px): melts into touching patterns of the same look – or, with `cut`, erases. */
export function paintPatternStroke(path: readonly Point[], cut: boolean): void {
  const part = strokeArea(path.map((p) => [p.x, p.y] as [number, number]), (state.patternOptions.brushSize * state.scene.map.grid.cellWidth) / 2);
  if (!part) return;
  if (cut) {
    drawPatternPart(part, true);
    return;
  }
  const look = lookNow();
  if (!look) return;
  checkpoint('tool.patterns');
  const id = freshId('pattern');
  const after = paintPattern(shownPatterns(), part, look, id);
  setPatterns(after);
  // The pattern painted on: the new one, or the one the stroke melted into.
  state.patternEdit = after.find((p) => p.id === id)?.id ?? after.filter((p) => p.texture === look.texture).at(-1)?.id ?? null;
  emit();
}

/** The patterns of the storey shown as the map view draws them. */
export function shownPatternShapes(): PatternShape[] {
  const tilePx = PATTERN_TILE_CELLS * state.scene.map.grid.cellWidth;
  return shownPatterns().map((pattern) => ({ pattern, image: textureImage(pattern.texture), tilePx }));
}

/* ---------- "Punkte bearbeiten" ---------- */

/** The pattern whose corners are edited, if it still exists. */
export function editedPattern(): Pattern | null {
  return shownPatterns().find((p) => p.id === state.patternEdit) ?? null;
}

/** A click in edit mode on a pattern: its corners are edited from now on. */
export function pickPatternForEdit(at: Point): boolean {
  const p = patternAt(shownPatterns(), at, areaContains);
  if (!p) return false;
  state.patternEdit = p.id;
  emit();
  return true;
}

function changeEdited(change: (shape: readonly Polygon[]) => Polygon[]): void {
  const p = editedPattern();
  if (!p) return;
  const shape = change(p.shape);
  setPatterns(shape.length ? shownPatterns().map((x) => (x.id === p.id ? { ...x, shape } : x)) : shownPatterns().filter((x) => x.id !== p.id));
  emit();
}

/** A corner drag begins: one undo step for the whole drag. */
export function beginPatternPointDrag(): void {
  checkpoint('tool.patternPoints');
}

/** A corner dragged to `to` (live while dragging; `done`: the shape is made valid again). */
export function movePatternPoint(at: VertexRef, to: Point, done: boolean): void {
  changeEdited((shape) => {
    const moved = moveVertex(shape, at, to);
    return done ? normalizeShape(moved) : moved;
  });
}

/** A click on an edge: a corner there (Dungeondraft). */
export function addPatternPoint(at: VertexRef, point: Point): void {
  checkpoint('tool.patternPoints');
  changeEdited((shape) => insertVertex(shape, at, point));
}

/** Delete over a corner: it goes; a pattern left without an outline goes too. */
export function removePatternPoint(at: VertexRef): void {
  checkpoint('tool.patternPoints');
  changeEdited((shape) => removeVertex(shape, at));
}
