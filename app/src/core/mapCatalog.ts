/**
 * The map catalog of the Map Forge (E-32, DC-117, E-100, E-106): filtering the library's maps by
 * text, category (their folder), type, subtype, biome, tags, landscape and whether a scene of the open campaign uses them; the
 * counts for the Browser and the filter bar. Pure.
 */
import type { MapType } from './scene';

/** The map types (E-32: the Browser's kinds of maps). */
export const MAP_TYPES: readonly MapType[] = ['dungeon', 'building', 'region', 'world', 'arena'];

/**
 * The built-in biomes of a map (E-100), as keys (shown translated); a map may name its own instead
 * (the DM's text, shown as typed).
 */
export const MAP_BIOMES = ['forest', 'jungle', 'plains', 'hills', 'mountains', 'desert', 'swamp', 'coast', 'sea', 'arctic', 'cave', 'underdark', 'city', 'ruins', 'planes'] as const;

export interface CatalogMap {
  resource: string;
  name: string;
  tags: readonly string[];
  /** Landscape (the map's biome text). */
  region: string;
  mapType: MapType;
  /** Free text within its type (E-100: a region's name, a dungeon's kind); '' none. */
  subtype: string;
  /** A key of `MAP_BIOMES` or the DM's own text (E-100); '' none. */
  mapBiome: string;
  /** Used by a scene of the open campaign. */
  used: boolean;
  /** Its folders below `library/maps/` (E-106), `/`-separated; '' at the top. */
  category: string;
}

export interface MapFilter {
  query?: string;
  /** The maps of this category and the ones below it. */
  category?: string;
  types?: readonly MapType[];
  subtype?: string;
  biome?: string;
  /** Every one of them. */
  tags?: readonly string[];
  region?: string;
  used?: 'used' | 'unused';
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The maps matching every filter; the text looks at name, tags, landscape, type (also its
 * `typeLabel`), subtype, biome (also its `biomeLabel`) and file.
 */
export function filterMaps<T extends CatalogMap>(maps: readonly T[], f: MapFilter, typeLabel: (t: MapType) => string = (t) => t, biomeLabel: (b: string) => string = (b) => b): T[] {
  const words = (f.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  return maps.filter((m) => {
    if (f.types && f.types.length > 0 && !f.types.includes(m.mapType)) return false;
    if (f.subtype && !same(m.subtype, f.subtype)) return false;
    if (f.biome && !same(m.mapBiome, f.biome)) return false;
    if (f.tags && !f.tags.every((tag) => m.tags.some((x) => same(x, tag)))) return false;
    if (f.region && !same(m.region, f.region)) return false;
    if (f.used === 'used' && !m.used) return false;
    if (f.used === 'unused' && m.used) return false;
    if (f.category && m.category !== f.category && !m.category.startsWith(`${f.category}/`)) return false;
    const biome = m.mapBiome ? [m.mapBiome, biomeLabel(m.mapBiome)] : [];
    const hay = [m.name, m.mapType, typeLabel(m.mapType), m.subtype, ...biome, m.region, ...m.tags, m.category, m.resource].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** Distinct values with how many maps have them, sorted by value. */
export function countsOf(values: readonly string[]): { value: string; n: number }[] {
  const seen = new Map<string, { value: string; n: number }>();
  for (const v of values) {
    if (!v) continue;
    const k = v.toLowerCase();
    const e = seen.get(k);
    if (e) e.n++;
    else seen.set(k, { value: v, n: 1 });
  }
  return [...seen.values()].sort((a, b) => a.value.localeCompare(b.value));
}

/** The subtypes of maps of `types` (all maps when none is chosen), with their counts. */
export function subtypesOf(maps: readonly CatalogMap[], types: readonly MapType[]): { value: string; n: number }[] {
  return countsOf(maps.filter((m) => !types.length || types.includes(m.mapType)).map((m) => m.subtype));
}
