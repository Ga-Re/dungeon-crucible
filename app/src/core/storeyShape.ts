/**
 * Storeys (DC-020, E-40): the area a storey covers and the storeys beneath it. A storey covers
 * the area drawn for it by hand and the rooms carved into it (E-92, `hollowFootprint`); outside
 * it, the storey below shows (blurred). The map itself covers everything, so nothing beneath it
 * shows. Pure.
 */
import { union, type Geom } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import type { Polygon } from './poly/types';
import type { MapStorey } from './sidecar';
import type { Underground } from './build/intent';

/** The area `storey` covers (map px): its hand-drawn footprint and `hollows` (its carved rooms), joined. */
export function storeyFootprint(storey: MapStorey, hollows: readonly Polygon[] = []): Polygon[] {
  const parts: Polygon[] = [...storey.footprint, ...hollows];
  if (!parts.length) return [];
  try {
    return fromClip(union(asGeom([parts[0]]) as Geom, ...parts.slice(1).map((p) => asGeom([p]) as Geom)) as [number, number][][][]);
  } catch {
    // The clipper failed: the parts as they are – a covered area too large, never too small.
    return parts;
  }
}

/**
 * The storeys whose picture shows beneath storey `current` ("" the map itself), nearest first –
 * those lower down, down to the map itself for a storey above it. The map and cellars show nothing
 * beneath.
 */
export function storeysBelow(storeys: readonly MapStorey[], current: string): string[] {
  const cur = storeys.find((s) => s.id === current);
  if (!cur || cur.level <= 0) return [];
  return [...storeys.filter((s) => s.level < cur.level && s.level > 0).sort((a, b) => b.level - a.level).map((s) => s.id), ''];
}

/** How long the TV fades into and out of an underground unless it says otherwise (O-A3). */
export const UNDERGROUND_FADE_S = 0.8;

/**
 * The underground storey `current` is (E-62, A.8): a cellar right below the map (level −1) marked
 * as one; none: an ordinary storey or cellar. Deeper levels are maps of their own.
 */
export function undergroundOf(storeys: readonly MapStorey[], undergrounds: readonly Underground[], current: string): Underground | null {
  const cur = storeys.find((s) => s.id === current);
  if (!cur || cur.level !== -1) return null;
  return undergrounds.find((u) => u.storey === current) ?? null;
}

/**
 * What shows beneath storey `current`: the storeys below it (E-40), or – for an underground – the
 * map itself around it, seen through: darkened, not blurred (A.8).
 */
export function storeysShown(storeys: readonly MapStorey[], undergrounds: readonly Underground[], current: string): { ids: string[]; through: boolean } {
  if (undergroundOf(storeys, undergrounds, current)) return { ids: [''], through: true };
  return { ids: storeysBelow(storeys, current), through: false };
}
