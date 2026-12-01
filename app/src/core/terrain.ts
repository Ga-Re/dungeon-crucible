/**
 * The painted ground of a storey (E-102, DC-146), as Dungeondraft's terrain brush: up to eight
 * texture slots, each with a weight per texel. Painting a slot builds it up the longer the brush
 * rests and takes the others back – textures replace each other, they never stack. Where the
 * weights add up to less than full, the map's picture shows (a picture map; Alt erases there).
 * Pure: the weights live in two RGBA buffers, slot k in channel k % 4 of buffer ⌊k / 4⌋.
 */
import { STARTER_PACK, textureRef } from './packs';

/** Texels of the weights per grid cell. */
export const TERRAIN_TEXELS_PER_CELL = 8;
/** Slots a map starts with, and at most (Dungeondraft: four, expandable to eight). */
export const TERRAIN_SLOTS = { start: 4, max: 8 } as const;

export interface TerrainWeights {
  readonly width: number;
  readonly height: number;
  /** Slots 1–4 and 5–8, RGBA, 0…255 each. */
  readonly a: Uint8ClampedArray;
  readonly b: Uint8ClampedArray;
}

/** The weights' size for a map of `widthPx` × `heightPx` with cells of `cellPx`. */
export function terrainSize(widthPx: number, heightPx: number, cellPx: number): { width: number; height: number } {
  const per = TERRAIN_TEXELS_PER_CELL / cellPx;
  return { width: Math.max(1, Math.ceil(widthPx * per)), height: Math.max(1, Math.ceil(heightPx * per)) };
}

/** Empty weights (the picture shows everywhere), or filled with `slot` (a map built without a picture). */
export function emptyTerrain(width: number, height: number, fillSlot: number | null = null): TerrainWeights {
  const t = { width, height, a: new Uint8ClampedArray(width * height * 4), b: new Uint8ClampedArray(width * height * 4) };
  return fillSlot === null ? t : fillTerrain(t, fillSlot);
}

/** Every texel all `slot` (Dungeondraft's "Fill"). */
export function fillTerrain(t: TerrainWeights, slot: number): TerrainWeights {
  const a = new Uint8ClampedArray(t.a.length);
  const b = new Uint8ClampedArray(t.b.length);
  const buf = slot < 4 ? a : b;
  for (let i = slot % 4; i < buf.length; i += 4) buf[i] = 255;
  return { ...t, a, b };
}

/** The weight of `slot` at texel `i` (0…255). */
export function weightAt(t: TerrainWeights, slot: number, i: number): number {
  return (slot < 4 ? t.a : t.b)[i * 4 + (slot % 4)]!;
}

export interface BrushDab {
  /** Centre in texels. */
  readonly x: number;
  readonly y: number;
  /** Radius in texels. */
  readonly radius: number;
  /** How much one dab adds at the centre, 0…1 (Dungeondraft's intensity × time). */
  readonly amount: number;
}

/** The part of a dab that does not shrink with what is left (in weight units, per full share). */
const TAIL = 32;

/**
 * One dab of the brush, in place: within the radius, with a soft falloff, `slot` grows toward full
 * and every other slot shrinks by the same share – or, with `slot` null (Alt on a picture map),
 * every slot shrinks and the picture shows again. Returns whether anything changed.
 */
export function paintTerrain(t: TerrainWeights, slot: number | null, dab: BrushDab): boolean {
  const r = Math.max(0.5, dab.radius);
  const x0 = Math.max(0, Math.floor(dab.x - r));
  const x1 = Math.min(t.width - 1, Math.ceil(dab.x + r));
  const y0 = Math.max(0, Math.floor(dab.y - r));
  const y1 = Math.min(t.height - 1, Math.ceil(dab.y + r));
  let changed = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - dab.x, y + 0.5 - dab.y) / r;
      if (d >= 1) continue;
      // Smooth falloff: full in the middle, nothing at the rim.
      const f = 1 - d * d * (3 - 2 * d);
      const share = Math.min(1, dab.amount * f);
      if (share <= 0) continue;
      const i = (y * t.width + x) * 4;
      for (let k = 0; k < 8; k++) {
        const buf = k < 4 ? t.a : t.b;
        const j = i + (k % 4);
        const w = buf[j]!;
        // A share of what is left, and a little more: held, a slot gets to full (and the others to
        // nothing) in time instead of creeping toward it ever more slowly.
        const next = k === slot ? w + (255 - w) * share + TAIL * share : w * (1 - share) - TAIL * share;
        const rounded = Math.max(0, Math.min(255, k === slot ? Math.ceil(next) : Math.floor(next)));
        if (rounded !== w) {
          buf[j] = rounded;
          changed = true;
        }
      }
    }
  }
  return changed;
}

/**
 * A copy (for undo). With `shareUpper` slots 5–8 stay shared: right when none of them is painted and
 * none will be (painting slots 1–4 or erasing never writes a weight that is 0).
 */
export function copyTerrain(t: TerrainWeights, shareUpper = false): TerrainWeights {
  return { width: t.width, height: t.height, a: new Uint8ClampedArray(t.a), b: shareUpper ? t.b : new Uint8ClampedArray(t.b) };
}

/** Whether a slot is painted anywhere (a slot in use: replacing its texture changes the map). */
export function slotInUse(t: TerrainWeights, slot: number): boolean {
  const buf = slot < 4 ? t.a : t.b;
  for (let i = slot % 4; i < buf.length; i += 4) if (buf[i]! > 0) return true;
  return false;
}

/** A texture tile covers this many cells (the starter set's 512 px over 4 cells of 140 px). */
export const TERRAIN_TILE_CELLS = 4;

/**
 * Dungeondraft's biomes: a set sets the first four slots; slots 5–8, once added, take the set's
 * other textures. Names of the starter set's terrain textures (see `starterTerrainRef`).
 */
export const TERRAIN_BIOMES = {
  temperate: ['temperate-grass', 'temperate-ground', 'temperate-earth', 'temperate-rock', 'temperate-moss', 'temperate-gravel', 'temperate-leaves', 'temperate-tallgrass'],
  desert: ['desert-ground', 'desert-earth', 'desert-gravel', 'desert-rock', 'desert-grass', 'desert-tallgrass', 'desert-paving', 'sand'],
  swamp: ['swamp-grass', 'swamp-ground', 'swamp-moss', 'swamp-earth', 'swamp-leaves', 'swamp-gravel', 'swamp-rock', 'swamp-tallgrass'],
  winter: ['winter-snow', 'winter-ground', 'winter-gravel', 'winter-rock', 'winter-earth', 'winter-grass', 'winter-leaves', 'winter-moss'],
  dungeon: ['dungeon-ground', 'dungeon-earth', 'dungeon-gravel', 'dungeon-rock', 'dungeon-moss', 'dungeon-paving', 'ash', 'sand'],
} as const;
export type TerrainBiome = keyof typeof TERRAIN_BIOMES;
export const TERRAIN_BIOME_IDS = Object.keys(TERRAIN_BIOMES) as TerrainBiome[];

/** The biome folder of the starter set's ground textures without a biome in their name (DC-173). */
const LONE: Readonly<Record<string, string>> = { grass: 'temperate', sand: 'desert', snow: 'winter', swamp: 'swamp', ash: 'dungeon' };

/** A texture of the starter set's ground (`textures/terrain/<biome>/<name>.webp` of the pack "Grundset", DC-173). */
export const starterTerrainRef = (name: string) => textureRef(STARTER_PACK, `textures/terrain/${name.includes('-') ? name.split('-')[0] : (LONE[name] ?? 'temperate')}/${name}.webp`);

/** The first `count` slots of a biome set. */
export function biomeSlots(biome: TerrainBiome, count: number = TERRAIN_SLOTS.start): string[] {
  return TERRAIN_BIOMES[biome].slice(0, count).map(starterTerrainRef);
}

/** The biome whose textures fill slots (by the first slot's name; none known: temperate). */
export function biomeOfSlots(slots: readonly string[], nameOf: (ref: string) => string): TerrainBiome {
  const first = slots[0] ? nameOf(slots[0]) : '';
  return TERRAIN_BIOME_IDS.find((b) => (TERRAIN_BIOMES[b] as readonly string[]).includes(first)) ?? 'temperate';
}

/** The files of a storey's weights in the map's data folder: slots 1–4 and 5–8. */
export function weightsFileNames(storey: string): { a: string; b: string } {
  return { a: `${storey}.weights.png`, b: `${storey}.weights2.png` };
}

/** Whether any of slots 5–8 is painted (only then is their file written). */
export function usesUpperSlots(t: TerrainWeights): boolean {
  return [4, 5, 6, 7].some((k) => slotInUse(t, k));
}
