/**
 * Textures of water (E-93): ice, foam (on the shore, in the flow, as spray at a waterfall's foot)
 * and the wet hem of each terrain biome's shore, shipped in `./textures`, made seamless. Loaded
 * once; shared by the DM window and the TV.
 */
import type { Texture } from 'pixi.js';
import { TERRAIN_BIOMES, type TerrainBiome } from '../../core/build/terrainKeys';
import { seamless } from './terrainTextures';

export interface WaterTextures {
  readonly ice: Texture;
  readonly foam: Texture;
  /** The shore's wet hem by biome. */
  readonly hem: ReadonlyMap<TerrainBiome, Texture>;
}

const files = import.meta.glob(['./textures/water-ice.webp', './textures/water-foam.webp', './textures/shore-hem-*.webp'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let loading: Promise<WaterTextures> | null = null;

/** The water's textures, loaded once. */
export function waterTextures(): Promise<WaterTextures> {
  if (!loading) {
    loading = (async () => {
      const [ice, foam, ...hems] = await Promise.all([
        seamless(files['./textures/water-ice.webp'], 512),
        seamless(files['./textures/water-foam.webp'], 512),
        ...TERRAIN_BIOMES.map((b) => seamless(files[`./textures/shore-hem-${b}.webp`], 512)),
      ]);
      return { ice, foam, hem: new Map(TERRAIN_BIOMES.map((b, i) => [b, hems[i]!])) };
    })();
    // A failed load is tried again next time.
    loading.catch(() => (loading = null));
  }
  return loading;
}
