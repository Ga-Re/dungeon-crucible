/**
 * The pictures the rules scatter (E-94): generated with Higgsfield, shipped with the app
 * (`render/build/textures/scatter-<id>.webp`), picked by tags (E-69). `cells`: an object's width
 * on the map at scale 1. They can be placed by hand too, as built-in assets (`builtin:object/<id>`,
 * DM 2026-11-29): then a trunk or boulder blocks sight with `sight` cells (at scale 1) round its
 * foot, as a scattered one does. Pure.
 */
import type { ScatterAsset } from './scatter';

/** A placement of a built-in object: `builtin:object/<id>` instead of a library path. */
export const BUILTIN_OBJECT = 'builtin:object/';

/** The built-in object a placement's path names; none: it names a library file. */
export function builtinObjectOf(assetPath: string): (ScatterAsset & { readonly sight?: number }) | null {
  return assetPath.startsWith(BUILTIN_OBJECT) ? (SCATTER_ASSETS.find((a) => a.id === assetPath.slice(BUILTIN_OBJECT.length)) ?? null) : null;
}

export const SCATTER_ASSETS: readonly (ScatterAsset & { readonly sight?: number })[] = [
  { id: 'tree-a', tags: ['tree', 'leafy'], cells: 3.2, canopy: true, sight: 0.2 },
  { id: 'tree-b', tags: ['tree', 'leafy'], cells: 3, canopy: true, sight: 0.2 },
  { id: 'tree-c', tags: ['tree', 'leafy'], cells: 2.4, canopy: true, sight: 0.15 },
  { id: 'dead-a', tags: ['tree', 'dead'], cells: 2.6, canopy: true, sight: 0.15 },
  { id: 'dead-b', tags: ['tree', 'dead'], cells: 2.4, canopy: true, sight: 0.15 },
  { id: 'bush-green', tags: ['bush', 'green'], cells: 1.2 },
  { id: 'bush-berry', tags: ['bush', 'green'], cells: 1.1 },
  { id: 'bush-blossom', tags: ['bush', 'green'], cells: 1 },
  { id: 'bush-yellow', tags: ['bush', 'yellow'], cells: 1.2 },
  { id: 'boulder-a', tags: ['boulder'], cells: 1.1, sight: 0.4 },
  { id: 'boulder-b', tags: ['boulder'], cells: 1, sight: 0.35 },
  { id: 'rock-moss', tags: ['boulder'], cells: 0.8 },
  { id: 'log', tags: ['log'], cells: 2 },
  { id: 'stump', tags: ['stump'], cells: 0.7 },
  { id: 'fern', tags: ['fern', 'ground'], cells: 0.8 },
  { id: 'grass-a', tags: ['grass'], cells: 0.45 },
  { id: 'grass-b', tags: ['grass'], cells: 0.4 },
  { id: 'pebbles', tags: ['pebbles'], cells: 0.35 },
  { id: 'flowers-red', tags: ['flowers'], cells: 0.45 },
  { id: 'flowers-yellow', tags: ['flowers'], cells: 0.45 },
  { id: 'mushrooms', tags: ['mushrooms'], cells: 0.35 },
  { id: 'twigs', tags: ['twigs'], cells: 0.6 },
  // Package b: hanging over cliffs (pictures cut to their box, top at the edge), shore plants, decals.
  { id: 'ivy', tags: ['hanging', 'ivy'], cells: 1.3 },
  { id: 'fern-hanging', tags: ['hanging', 'fern'], cells: 1.1 },
  { id: 'roots', tags: ['hanging', 'roots'], cells: 1.1 },
  { id: 'reeds', tags: ['reeds'], cells: 0.7 },
  { id: 'cattails', tags: ['reeds', 'cattails'], cells: 0.8 },
  { id: 'decal-moss', tags: ['decal', 'moss'], cells: 1.8 },
  { id: 'decal-leaves', tags: ['decal', 'leaves'], cells: 1.8 },
  { id: 'decal-puddle', tags: ['decal', 'puddle'], cells: 1.2 },
  // A cave mouth (E-94): on cliffs at entrances to undergrounds, and placeable by hand.
  { id: 'cave-mouth', tags: ['cave-mouth'], cells: 2 },
  { id: 'cave-mouth-earth', tags: ['cave-mouth', 'earth'], cells: 1.6 },
  // Placed by hand only (no rule asks for their tags), for the shipped prefabs (E-96).
  { id: 'campfire', tags: ['campfire'], cells: 1.2 },
  { id: 'well', tags: ['well'], cells: 2 },
  { id: 'woodpile', tags: ['woodpile'], cells: 1.6 },
  { id: 'standing-stone', tags: ['standing-stone'], cells: 1, sight: 0.4 },
  { id: 'bedroll', tags: ['bedroll'], cells: 1.4 },
];

/**
 * Objects that belong together, as variants of one (DM 2026-11-29): placed as the first, V or
 * "Variante" goes through the others – as with the library's objects (E-31). The rest stand alone.
 */
export const OBJECT_GROUPS: Readonly<Record<string, readonly string[]>> = {
  'leafy-tree': ['tree-a', 'tree-b', 'tree-c'],
  'dead-tree': ['dead-a', 'dead-b'],
  bush: ['bush-green', 'bush-berry', 'bush-blossom', 'bush-yellow'],
  boulder: ['boulder-a', 'boulder-b', 'rock-moss'],
  grass: ['grass-a', 'grass-b'],
  flowers: ['flowers-red', 'flowers-yellow'],
  reeds: ['reeds', 'cattails'],
  hanging: ['ivy', 'fern-hanging', 'roots'],
  'cave-mouth': ['cave-mouth', 'cave-mouth-earth'],
  'ground-patch': ['decal-moss', 'decal-leaves', 'decal-puddle'],
};

/** The group built-in object `id` belongs to; none: it stands alone. */
export function objectGroupOf(id: string): string | null {
  return Object.entries(OBJECT_GROUPS).find(([, ids]) => ids.includes(id))?.[0] ?? null;
}
