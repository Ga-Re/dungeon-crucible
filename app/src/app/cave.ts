/**
 * The cave tool (DC-155, E-108), as Dungeondraft's: dig a cave out of the rock with a brush or a shape
 * (rectangle, ellipse, polygon); Alt fills it back. The first dig gives the storey its cave look; the
 * look is changed in the panel. A stroke or a shape is one undo step, dug on a fresh copy of the mask.
 */
import { CAVE_TEXELS_PER_CELL, computeBand, copyCave, paintCave, paintCaveShape, type CaveMask } from '../core/cave';
import type { CaveLook } from '../render/pixi/cave-layer';
import type { Point } from '../core/geometry';
import type { Polygon } from '../core/poly/types';
import { caveSchema, type Cave } from '../core/sidecar';
import { caveOf, withCave } from '../core/storeys';
import { caveEntry, nextCaveRevision, touchCave } from './caveState';
import { checkpoint, emit, recomputeVision, setTool, shownTerrainKey, state } from './store';

/** The brush's diameter in cells. */
export const CAVE_SIZE = { min: 0.5, max: 30 } as const;

/** A cave's look as it starts. */
export const DEFAULT_CAVE: Cave = caveSchema.parse({});

/** The cave of the storey shown: its look; none: no cave yet. */
export function shownCave(): Cave | undefined {
  return caveOf(state.scene.mapAside);
}

export function setCaveOption(patch: Partial<typeof state.caveOptions>): void {
  const o = state.caveOptions;
  state.caveOptions = { shape: patch.shape ?? o.shape, size: Math.max(CAVE_SIZE.min, Math.min(CAVE_SIZE.max, patch.size ?? o.size)) };
  if (state.tool !== 'cave') setTool('cave');
  emit();
}

/** `[`, `]` and Shift+wheel: one step smaller or larger, finer when small. */
export function stepCaveSize(dir: 1 | -1): void {
  const s = state.caveOptions.size;
  const scaled = Math.round(s * (dir > 0 ? 1.25 : 0.8) * 2) / 2;
  setCaveOption({ size: dir > 0 ? Math.max(s + 0.5, scaled) : Math.min(s - 0.5, scaled) });
}

/** The last look change: a colour or slider dragged on the same field is one step. */
let lastLook: { key: string; at: number } | null = null;
const LOOK_STEP_MS = 800;

/** The storey's cave look changed (one step; a colour or slider dragged is one too); none yet: it gets one. */
export function setCaveLook(patch: Partial<Cave>): void {
  const key = `${shownTerrainKey()}|${Object.keys(patch).sort().join(',')}`;
  const now = Date.now();
  if (!lastLook || lastLook.key !== key || now - lastLook.at > LOOK_STEP_MS || !shownCave()) checkpoint('tool.cave');
  lastLook = { key, at: now };
  state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, caveSchema.parse({ ...(shownCave() ?? DEFAULT_CAVE), ...patch })) };
  touchCave();
  emit();
}

/** The cave removed from the storey shown: its look and everything dug (one step). */
export function removeCave(): void {
  const e = caveEntry(shownTerrainKey());
  if (!shownCave() || !e) return;
  checkpoint('tool.cave');
  state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, undefined) };
  e.mask = { width: e.mask.width, height: e.mask.height, data: new Uint8ClampedArray(e.mask.data.length).map((_, i) => (i % 4 === 3 ? 255 : 0)) };
  e.revision = nextCaveRevision();
  touchCave();
  recomputeVision();
  emit();
}

/** One step: the mask copied to dig on, the storey given its cave look if it has none. Null: no mask (not read, or unreadable). */
function beginStep(): { key: string; mask: CaveMask } | null {
  const key = shownTerrainKey();
  const e = caveEntry(key);
  if (!e || state.layer !== 'map') return null;
  checkpoint('tool.cave');
  if (!shownCave()) state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, DEFAULT_CAVE) };
  e.mask = copyCave(e.mask);
  e.revision = nextCaveRevision();
  return { key, mask: e.mask };
}

/** Map px → texels of the mask. */
const toTexels = (p: Point): Point => {
  const k = CAVE_TEXELS_PER_CELL / state.scene.map.grid.cellWidth;
  return { x: p.x * k, y: p.y * k };
};

/** A brush stroke being dug: on its own copy of one storey's mask. */
export interface CaveStroke {
  readonly key: string;
  readonly mask: CaveMask;
  readonly fill: boolean;
  ended: boolean;
}

/** A stroke begins (one undo step); `fill`: Alt fills the rock back. Null: nothing to dig on. */
export function beginCaveStroke(fill: boolean): CaveStroke | null {
  const s = beginStep();
  return s ? { ...s, fill, ended: false } : null;
}

/**
 * The brush goes from `from` to `at` (map px): dabs along the way, half a radius apart. False: the
 * stroke is over (undone, or another map or storey shown) and must not dig any more.
 */
export function digCave(stroke: CaveStroke, from: Point, at: Point): boolean {
  const e = caveEntry(stroke.key);
  if (stroke.ended || !e || e.mask !== stroke.mask || stroke.key !== shownTerrainKey()) return false;
  const a = toTexels(from);
  const b = toTexels(at);
  const radius = (state.caveOptions.size * CAVE_TEXELS_PER_CELL) / 2;
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, radius / 2)));
  let changed = false;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (paintCave(stroke.mask, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, radius }, !stroke.fill)) changed = true;
  }
  if (changed) {
    e.revision = nextCaveRevision();
    touchCave();
  }
  return true;
}

/** The stroke ends: sight follows the new edge, the rock band too. */
export function endCaveStroke(stroke: CaveStroke): void {
  stroke.ended = true;
  bandDone = null;
  touchCave();
  recomputeVision();
  emit();
}

/** A shape (rectangle, ellipse, polygon – map px) dug out or, with `fill`, filled back: one step. */
export function digCaveShape(part: Polygon, fill: boolean): void {
  const s = beginStep();
  if (!s) return;
  const rings = [part.outer, ...part.holes].map((ring) => ring.map(([x, y]) => toTexels({ x, y })));
  paintCaveShape(s.mask, rings, !fill);
  bandDone = null;
  touchCave();
  recomputeVision();
  emit();
}

/** The band was last worked out for this mask, revision and width (a stroke works it out at most every few frames). */
let bandDone: { mask: CaveMask; revision: number; cells: number; at: number } | null = null;
/** Counts the bands worked out: the mask changed in place, so it is uploaded again. */
let bands = 0;
const BAND_EVERY_MS = 120;

/** "#rrggbb" → 0–1 each. */
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** What the renderer draws of the cave of the storey shown; null: none (no cave, or its mask not read). */
export function shownCaveLook(): CaveLook | null {
  const cave = shownCave();
  const e = caveEntry(shownTerrainKey());
  if (!cave || !e) return null;
  const m = state.scene.map;
  if (cave.rock === 'band') {
    const now = Date.now();
    const stale = !bandDone || bandDone.mask !== e.mask || bandDone.revision !== e.revision || bandDone.cells !== cave.bandCells;
    // While digging, the band follows every few frames; once a stroke ends, at once.
    if (stale && (!bandDone || bandDone.mask !== e.mask || bandDone.cells !== cave.bandCells || now - bandDone.at >= BAND_EVERY_MS)) {
      computeBand(e.mask, cave.bandCells * CAVE_TEXELS_PER_CELL);
      bandDone = { mask: e.mask, revision: e.revision, cells: cave.bandCells, at: now };
      bands++;
    }
  }
  return { width: m.widthPx, height: m.heightPx, mask: e.mask, revision: `${String(e.revision)}:${String(bands)}`, rockAll: cave.rock === 'all', rock: rgb(cave.rockColor) };
}
