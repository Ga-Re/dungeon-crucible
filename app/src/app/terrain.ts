/**
 * The ground brush (E-102, DC-146), as Dungeondraft's terrain brush: slots with a texture each, a
 * brush that builds the chosen slot up while held, biome sets, "Fill", more slots. Slots and
 * blending live in the map file (the storey's `ground`), the weights in the map's data folder
 * (`terrainFiles.ts`); both are written when the campaign is saved.
 */
import { groundOf, withGround, type GroundPaint } from '../core/storeys';
import {
  biomeOfSlots, copyTerrain, fillTerrain, paintTerrain, TERRAIN_BIOMES, TERRAIN_SLOTS, TERRAIN_TILE_CELLS, usesUpperSlots,
  type TerrainBiome, type TerrainWeights,
} from '../core/terrain';
import { textureRef } from '../core/packs';
import type { TerrainImage, TerrainLook } from '../render/pixi/terrain-layer';
import { checkpoint, emit, markDirty, shownTerrainKey, state } from './store';
import { STARTER_PACK, textureUrl } from './textureLibrary';
import { nextTerrainRevision, terrainEntry, touchTerrain, type TerrainEntry } from './terrainState';

/* ---------- slots ---------- */

export const starterTerrainRef = (name: string) => textureRef(STARTER_PACK, `terrain/${name}.webp`);
const nameOfRef = (ref: string) => ref.slice(ref.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');

/** The ground of the storey shown; a map not painted yet offers Dungeondraft's start: four slots of the temperate biome. */
export function shownGround(): GroundPaint {
  const g = groundOf(state.scene.mapAside);
  return g.slots.length ? g : { slots: TERRAIN_BIOMES.temperate.slice(0, TERRAIN_SLOTS.start).map(starterTerrainRef), blend: g.blend };
}

function setGround(paint: GroundPaint, label: Parameters<typeof checkpoint>[0] = 'tool.ground'): void {
  checkpoint(label);
  state.scene = { ...state.scene, mapAside: withGround(state.scene.mapAside, paint) };
  touchTerrain();
  emit();
}

/** A slot gets another texture; where it is painted the map changes with it (as in Dungeondraft). */
export function setGroundSlot(slot: number, ref: string): void {
  const g = shownGround();
  if (slot < 0 || slot >= g.slots.length || g.slots[slot] === ref) return;
  setGround({ ...g, slots: g.slots.map((s, k) => (k === slot ? ref : s)) });
}

/** A biome set fills the first four slots (Dungeondraft); slots 5–8 stay. */
export function applyGroundBiome(biome: TerrainBiome): void {
  const g = shownGround();
  const first = TERRAIN_BIOMES[biome].slice(0, TERRAIN_SLOTS.start).map(starterTerrainRef);
  setGround({ ...g, slots: [...first, ...g.slots.slice(TERRAIN_SLOTS.start)] });
}

/** Four slots more, up to eight, with the biome's other textures. */
export function addGroundSlots(): void {
  const g = shownGround();
  if (g.slots.length >= TERRAIN_SLOTS.max) return;
  const biome = TERRAIN_BIOMES[biomeOfSlots(g.slots, nameOfRef)];
  const more = biome.slice(g.slots.length, TERRAIN_SLOTS.max).map(starterTerrainRef);
  setGround({ ...g, slots: [...g.slots, ...more].slice(0, TERRAIN_SLOTS.max) });
}

export function setGroundBlend(blend: GroundPaint['blend']): void {
  const g = shownGround();
  if (g.blend !== blend) setGround({ ...g, blend });
}

export function setGroundOption(patch: Partial<AppGroundOptions>): void {
  const o = state.groundOptions;
  state.groundOptions = {
    slot: Math.max(0, Math.min(TERRAIN_SLOTS.max - 1, patch.slot ?? o.slot)),
    size: Math.max(GROUND_SIZE.min, Math.min(GROUND_SIZE.max, patch.size ?? o.size)),
    intensity: Math.max(0.05, Math.min(1, patch.intensity ?? o.intensity)),
  };
  emit();
}
type AppGroundOptions = typeof state.groundOptions;

/** The brush's diameter in cells. */
export const GROUND_SIZE = { min: 0.5, max: 30 } as const;

/** `[` and `]` and Shift+wheel: one step smaller or larger, finer when small. */
export function stepGroundSize(dir: 1 | -1): void {
  const s = state.groundOptions.size;
  // In half cells, at least one half cell per step.
  const scaled = Math.round(s * (dir > 0 ? 1.25 : 0.8) * 2) / 2;
  setGroundOption({ size: dir > 0 ? Math.max(s + 0.5, scaled) : Math.min(s - 0.5, scaled) });
}

/* ---------- the weights ---------- */

/** Whether the map shown has a picture (Alt erases only there: a built map has nothing below). */
const hasPicture = () => !!state.scene.map.imageUrl;

/** The ground of a map with weights, or none yet loaded / unreadable. */
function shownEntry(): TerrainEntry | undefined {
  return terrainEntry(shownTerrainKey());
}

/** "Fill": the whole storey in the slot (Dungeondraft's button under the slots). */
export function fillGround(slot: number): void {
  const e = shownEntry();
  if (!e) return;
  commitSlots('tool.groundFill');
  e.weights = fillTerrain(e.weights, slot);
  e.revision = nextTerrainRevision();
  touchTerrain();
  emit();
}

/** A map not painted yet keeps the slots it is painted with in its file; the step is undoable. */
function commitSlots(label: Parameters<typeof checkpoint>[0]): void {
  if (!groundOf(state.scene.mapAside).slots.length) {
    setGround(shownGround(), label);
    return;
  }
  checkpoint(label);
}

/** A stroke being painted: on its own copy of the weights of one storey. */
export interface GroundStroke {
  readonly key: string;
  readonly weights: TerrainWeights;
  readonly erase: boolean;
  /** Ended strokes never paint again (their weights may be shown again by undo). */
  ended: boolean;
}

/** A stroke begins: one undo step, painted on a copy (the step keeps the weights before it). Null: nothing to paint. */
export function beginGroundStroke(erase: boolean): GroundStroke | null {
  const key = shownTerrainKey();
  const e = terrainEntry(key);
  if (!e || state.layer !== 'map' || (erase && !hasPicture())) return null;
  commitSlots('tool.ground');
  const upper = !erase && state.groundOptions.slot >= TERRAIN_SLOTS.start;
  e.weights = copyTerrain(e.weights, !upper && !usesUpperSlots(e.weights));
  e.revision = nextTerrainRevision();
  emit();
  return { key, weights: e.weights, erase, ended: false };
}

/**
 * The brush rests or moves at `at` (map px) for `seconds`: dabs from `from` to `at`, each adding
 * as much as the time held (intensity: up to full in about half a second at the centre). False:
 * the stroke is over – undone, or another map or storey shown – and must not paint any more (its
 * weights may belong to an undo step now).
 */
export function paintGround(stroke: GroundStroke, from: { x: number; y: number }, at: { x: number; y: number }, seconds: number): boolean {
  const e = terrainEntry(stroke.key);
  if (stroke.ended || !e || e.weights !== stroke.weights || stroke.key !== shownTerrainKey()) return false;
  const m = state.scene.map;
  const sx = e.weights.width / Math.max(1, m.widthPx);
  const sy = e.weights.height / Math.max(1, m.heightPx);
  const radius = (state.groundOptions.size * m.grid.cellWidth * sx) / 2;
  const amount = Math.min(1, state.groundOptions.intensity * 4 * seconds);
  const steps = Math.max(1, Math.ceil(Math.hypot((at.x - from.x) * sx, (at.y - from.y) * sy) / Math.max(0.5, radius * 0.3)));
  const slot = stroke.erase ? null : Math.min(state.groundOptions.slot, shownGround().slots.length - 1);
  let changed = false;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = (from.x + (at.x - from.x) * t) * sx;
    const y = (from.y + (at.y - from.y) * t) * sy;
    changed = paintTerrain(e.weights, slot, { x, y, radius, amount }) || changed;
  }
  if (changed) {
    e.revision = nextTerrainRevision();
    touchTerrain();
  }
  return true;
}

/**
 * The stroke ends: the campaign has changes to save – also when a save ran while it was held
 * (it wrote the weights as they were then).
 */
export function endGroundStroke(stroke: GroundStroke): void {
  stroke.ended = true;
  markDirty();
  emit();
}

/** Whether the weights of the storey shown are there to paint on (read, not unreadable). */
export function shownTerrainReady(): boolean {
  return !!shownEntry();
}

/* ---------- drawing ---------- */

const images = new Map<string, HTMLImageElement | 'loading' | 'failed'>();

/** A slot's picture once loaded (loaded on first ask; the map view draws again then). */
function imageOf(ref: string): TerrainImage | null {
  const have = images.get(ref);
  if (have instanceof HTMLImageElement) return have;
  if (have) return null;
  const entry = state.textures.entries.find((x) => x.ref === ref);
  const url = entry ? textureUrl(entry) : null;
  if (!url) return null;
  images.set(ref, 'loading');
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    images.set(ref, img);
    touchTerrain();
  };
  img.onerror = () => images.set(ref, 'failed');
  img.src = url;
  return null;
}

/** What the map view draws of the ground shown, or nothing. */
export function shownTerrainLook(): TerrainLook | null {
  const e = shownEntry();
  if (!e) return null;
  const m = state.scene.map;
  const g = shownGround();
  return {
    width: m.widthPx,
    height: m.heightPx,
    weights: e.weights,
    revision: e.revision,
    textures: g.slots.map(imageOf),
    blend: g.blend,
    tilePx: TERRAIN_TILE_CELLS * m.grid.cellWidth,
  };
}
