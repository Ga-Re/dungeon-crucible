/**
 * The pattern tool (E-102, DC-147), as Dungeondraft's: a rectangle, circle, freeform shape or brush
 * strokes filled with a tiling texture, its rotation, colour, opacity and outline chosen before.
 * Corners are edited through the selection (DC-150, `shapeSelection.ts`). Our additions: Alt cuts holes into every
 * pattern the shape touches, brush strokes melt into touching patterns that look the same, soft
 * edges. Every shape and stroke is one undo step. Patterns live in the storey shown.
 */
import type { Point } from '../core/geometry';
import { shownInEditor } from './editorFlags';
import { addPattern, cutPatterns, paintPattern, PATTERN_TILE_CELLS, type PatternLook } from '../core/patterns';
import type { PatternShape, PatternStroke } from '../render/pixi/pattern-layer';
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
  state.patternOptions = o;
  emit();
}

const unchanged = (a: readonly Pattern[], b: readonly Pattern[]) => a.length === b.length && a.every((p, i) => p === b[i] || JSON.stringify(p) === JSON.stringify(b[i]));

/**
 * The patterns after `change` as one undo step – computed first, so a change that changes nothing
 * is no step and geometry that cannot be computed (clipping noise) is said, not half done.
 */
function changePatterns(change: (before: readonly Pattern[]) => { patterns: readonly Pattern[] } | null): void {
  const before = shownPatterns();
  let result: { patterns: readonly Pattern[] } | null;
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
  changePatterns((before) => ({ patterns: addPattern(before, part, look, id) }));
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
    return { patterns: paintPattern(before, part, look, id).patterns };
  });
}

/** Patterns as the map view draws them. */
export function shapesOfPatterns(patterns: readonly Pattern[], cell = state.scene.map.grid.cellWidth): PatternShape[] {
  const tilePx = PATTERN_TILE_CELLS * cell;
  return patterns.map((pattern) => ({ pattern, image: textureImage(pattern.texture), tilePx }));
}

/** The patterns of the storey shown as the map view draws them. */
export function shownPatternShapes(): PatternShape[] {
  // Hidden in the editor (E-110): not drawn while the map is edited.
  return shapesOfPatterns(shownInEditor(shownPatterns()));
}

/** The brush's diameter in map pixels. */
export function patternBrushPx(): number {
  return state.patternOptions.brushSize * state.scene.map.grid.cellWidth;
}

/**
 * How a brush stroke shows while it is painted (DC-168): a band of the texture chosen, as wide as
 * the brush – no area is worked out before the stroke ends. Null: no texture to paint with.
 */
export function patternStrokeLook(): Omit<PatternStroke, 'points'> | null {
  const look = lookNow();
  if (!look) return null;
  return { widthPx: patternBrushPx(), image: textureImage(look.texture), tilePx: PATTERN_TILE_CELLS * state.scene.map.grid.cellWidth, rotation: look.rotation, color: look.color, opacity: look.opacity };
}
