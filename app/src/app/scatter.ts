/**
 * The scatter tool (E-102, DC-151, DM 2026-11-30): the assets chosen in its panel put down at random –
 * along a stroke (a click places one, dragging places more every spacing; Dungeondraft's scatter
 * tool) or filling a round brush to a density. Alt erases the chosen assets under the brush. A
 * stroke is one step of undo.
 */
import { sparedByTools } from '../core/scene';
import type { Point } from '../core/geometry';
import { stampSteps } from '../core/assetObjects';
import { areaSpots, inCircle, rollScatter, type ScatterOptions } from '../core/scatter';
import { checkpoint, editableAssets, emit, log, placeAsset, removePlacedAssets, setTool, state } from './store';

/** Changes how the tool scatters; changing anything makes it the tool in use. */
export function setScatterOption(patch: Partial<ScatterOptions>): void {
  state.scatterOptions = { ...state.scatterOptions, ...patch };
  if (state.tool !== 'scatter') setTool('scatter');
  else emit();
}

/** Takes an asset into what is scattered, or out of it. */
export function toggleScatterAsset(path: string): void {
  const now = state.scatterPaths;
  state.scatterPaths = now.includes(path) ? now.filter((p) => p !== path) : [...now, path];
  if (state.tool !== 'scatter') setTool('scatter');
  else emit();
}

/** The stroke being drawn: where it is, whether its step began, how many it placed or took away. */
let stroke: { last: Point; erase: boolean; begun: boolean; placed: number; erased: number } | null = null;

/** The brush's radius (map px). */
function brushRadius(): number {
  return (state.scatterOptions.sizeCells * state.scene.map.grid.cellWidth) / 2;
}

/** How far the pointer goes between two places of the stroke. */
function stepPx(): number {
  const o = state.scatterOptions;
  const cell = state.scene.map.grid.cellWidth;
  if (stroke?.erase || o.mode === 'area') return Math.max(cell / 4, brushRadius() / 2);
  if (o.spacingCells > 0) return o.spacingCells * cell;
  // By the size of what is chosen: the largest, at its largest size.
  const largest = Math.max(1, ...state.scatterPaths.map((p) => Math.max(state.assetInfo[p]?.sizeCells?.w ?? 1, state.assetInfo[p]?.sizeCells?.h ?? 1)));
  return largest * o.scale[1] * cell;
}

/**
 * How far apart objects stay in an area (DC-151): the spacing set, else their size – the largest
 * chosen at its middle size, a little less so neighbours may touch, as Dungeondraft's scatter.
 */
function areaApart(): number {
  const o = state.scatterOptions;
  const cell = state.scene.map.grid.cellWidth;
  if (o.spacingCells > 0) return o.spacingCells * cell;
  const largest = Math.max(1, ...state.scatterPaths.map((p) => Math.max(state.assetInfo[p]?.sizeCells?.w ?? 1, state.assetInfo[p]?.sizeCells?.h ?? 1)));
  return largest * ((o.scale[0] + o.scale[1]) / 2) * cell * 0.8;
}

/** The chosen assets placed here, as one step with the rest of the stroke. */
function begin(): void {
  if (!stroke || stroke.begun) return;
  checkpoint('history.scatter');
  stroke.begun = true;
}

function placeOne(p: Point): void {
  const roll = rollScatter(state.scatterPaths, state.scatterOptions, Math.random);
  if (!roll || !stroke) return;
  begin();
  if (placeAsset(roll.path, p, { rotation: roll.rotation, scale: roll.scale, flip: roll.flip, snap: false, quiet: true })) stroke.placed++;
  // A scattered thing is not selected (no frame or handle in the way of the next).
  state.selectedAssetId = null;
}

function at(p: Point): void {
  if (!stroke) return;
  const chosen = new Set(state.scatterPaths);
  if (stroke.erase) {
    // Hidden or locked in the editor (E-110): not erased.
    const gone = inCircle(editableAssets().filter((a) => chosen.has(a.assetPath) && !sparedByTools(a)), p, brushRadius());
    if (!gone.length) return;
    begin();
    stroke.erased += gone.length;
    removePlacedAssets(new Set(gone.map((a) => a.id)));
    return;
  }
  if (state.scatterOptions.mode === 'stroke') {
    placeOne(p);
    return;
  }
  const there = editableAssets().filter((a) => chosen.has(a.assetPath));
  for (const q of areaSpots(p, brushRadius(), state.scatterOptions.density, state.scene.map.grid.cellWidth, there, Math.random, areaApart())) placeOne(q);
}

/** A press with the scatter tool (Alt: erasing); false if there is nothing chosen to scatter. */
export function beginScatter(p: Point, erase: boolean): boolean {
  if (state.tool !== 'scatter' || state.scatterPaths.length === 0) return false;
  stroke = { last: p, erase, begun: false, placed: 0, erased: 0 };
  at(p);
  emit();
  return true;
}

/** The pointer moved while pressed: more every step along the way. */
export function moveScatter(p: Point): void {
  if (!stroke) return;
  for (const q of stampSteps(stroke.last, p, stepPx())) {
    stroke.last = q;
    at(q);
  }
  emit();
}

/** Let go: the stroke ends; the log says what it did. */
export function endScatter(): void {
  const s = stroke;
  stroke = null;
  if (!s) return;
  if (s.placed > 0) log('log.scattered', { n: s.placed });
  if (s.erased > 0) log('log.scatterErased', { n: s.erased });
  emit();
}
