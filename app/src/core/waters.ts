/**
 * Water (E-102, E-104, DC-157), as Dungeondraft's water tool: outlines drawn as patterns are – a
 * rectangle, circle, freeform shape or brush strokes – each with its own look: shallow at its shore,
 * deep `depth` px in, a shore line along its edge and waves of some strength. A shape meeting water
 * (overlapping it or sharing an edge) melts into it and gives the whole its look, as buildings do;
 * Alt cuts out of every water it touches. Only a look: it blocks nothing. Pure; the table window may
 * import it (no file code, only types).
 */
import { difference, intersection, union } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import { strokeArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { MapAside, Water } from './sidecar';
import type { TerrainBiome } from './terrain';

/** How new water looks (the tool's options). */
export type WaterLook = Omit<Water, 'id' | 'shape'>;

function overlaps(shape: readonly Polygon[], part: Polygon): boolean {
  return fromClip(intersection(asGeom(shape), asGeom([part]))).length > 0;
}

/** Whether `part` overlaps `shape` or shares (part of) an edge with it; only a corner shared leaves them apart. */
function meets(shape: readonly Polygon[], part: Polygon): boolean {
  return overlaps(shape, part) || fromClip(union(asGeom(shape), asGeom([part]))).length <= shape.length;
}

/**
 * A shape or brush stroke drawn: it melts with every water it meets into the topmost, which then
 * looks as drawn; else it is new water `id` on top. Also says which water it is now part of.
 */
export function addWater(waters: readonly Water[], part: Polygon, look: WaterLook, id: string): { waters: Water[]; id: string } {
  // Only the same kind melts (E-105): lava drawn against a lake stays lava, the lake water.
  const touched = waters.filter((w) => (w.kind ?? 'water') === (look.kind ?? 'water') && meets(w.shape, part));
  if (touched.length === 0) return { waters: [...waters, { id, shape: [part], ...look }], id };
  const top = touched.at(-1)!;
  const shape = fromClip(union(asGeom([part]), ...touched.map((w) => asGeom(w.shape))));
  const gone = new Set(touched.map((w) => w.id));
  return { waters: waters.flatMap((w) => (w === top ? [{ id: w.id, shape, ...look }] : gone.has(w.id) ? [] : [w])), id: top.id };
}

/** Alt: `part` cut out of every water it touches; water with nothing left goes. Nothing touched: the same list. */
export function cutWaters(waters: readonly Water[], part: Polygon): readonly Water[] {
  if (!waters.some((w) => overlaps(w.shape, part))) return waters;
  return waters.flatMap((w) => {
    if (!overlaps(w.shape, part)) return [w];
    const shape = fromClip(difference(asGeom(w.shape), asGeom([part])));
    return shape.length ? [{ ...w, shape }] : [];
  });
}

const NO_WATERS: readonly Water[] = Object.freeze([]);

/** The water of the storey shown. */
export function watersOf(aside: MapAside | undefined): readonly Water[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.waters ?? NO_WATERS;
}

/** A preset in cells: colours, depth, shore line (width 0: none) and waves. */
interface WaterPreset {
  shallowColor: string;
  deepColor: string;
  depthCells: number;
  shoreColor: string;
  shoreCells: number;
  motion: number;
  kind?: Water['kind'];
  effect?: Water['effect'];
}

/** The presets of the water panel (E-104): each sets the look, which stays free to change. */
export const WATER_PRESETS = {
  clear: { shallowColor: '#6fc7c9', deepColor: '#1f6f8f', depthCells: 2, shoreColor: '#e6f2ee', shoreCells: 0.08, motion: 0.3 },
  river: { shallowColor: '#5e9fa6', deepColor: '#2b5e73', depthCells: 1.5, shoreColor: '#dbe7e0', shoreCells: 0.08, motion: 0.8 },
  lake: { shallowColor: '#5f9e9a', deepColor: '#1d4f66', depthCells: 3, shoreColor: '#d7e3da', shoreCells: 0.08, motion: 0.35 },
  sea: { shallowColor: '#4fb3c4', deepColor: '#0f3f63', depthCells: 4, shoreColor: '#f2f6f2', shoreCells: 0.12, motion: 0.7 },
  swamp: { shallowColor: '#6b7a4a', deepColor: '#2f3a24', depthCells: 1.5, shoreColor: '#8c9466', shoreCells: 0.06, motion: 0.15, effect: 'bubbles' },
  murky: { shallowColor: '#6b6a52', deepColor: '#33362c', depthCells: 2, shoreColor: '#9a9880', shoreCells: 0.06, motion: 0.25 },
  // A dark crust for its shore line.
  lava: { shallowColor: '#ffb347', deepColor: '#c2361b', depthCells: 1, shoreColor: '#2b1a12', shoreCells: 0.18, motion: 0.4, kind: 'lava' },
} as const satisfies Record<string, WaterPreset>;
export type WaterPresetId = keyof typeof WATER_PRESETS;
const PRESET_IDS = Object.keys(WATER_PRESETS) as WaterPresetId[];

/** The look of preset `id` on a map with cells `cellPx` wide. */
export function presetLook(id: WaterPresetId, cellPx: number): WaterLook {
  const p: WaterPreset = WATER_PRESETS[id];
  return {
    shallowColor: p.shallowColor,
    deepColor: p.deepColor,
    depth: p.depthCells * cellPx,
    shore: p.shoreCells > 0 ? { width: p.shoreCells * cellPx, color: p.shoreColor } : null,
    motion: p.motion,
    ...(p.kind ? { kind: p.kind } : {}),
    ...(p.effect ? { effect: p.effect } : {}),
  };
}

const BIOME_PRESET: Record<TerrainBiome, WaterPresetId> = { temperate: 'lake', desert: 'clear', swamp: 'swamp', winter: 'clear', dungeon: 'murky' };

/** The presets in the panel's order: the one fitting the map's biome first (none: a lake). */
export function presetsFor(biome: string | undefined): WaterPresetId[] {
  const first = (biome && biome in BIOME_PRESET ? BIOME_PRESET[biome as TerrainBiome] : 'lake');
  return [first, ...PRESET_IDS.filter((id) => id !== first)];
}

/** Whether water moves at all: waves or bubbles. */
export const isMoving = (w: Pick<Water, 'motion' | 'effect' | 'kind'>): boolean => w.motion > 0 || !!w.effect || w.kind === 'lava';

/** How water moves besides its waves, as the view draws it: a swamp's bubbles, or lava boiling. */
export function motionEffect(w: Pick<Water, 'effect' | 'kind'>): 'bubbles' | 'boil' | undefined {
  return w.kind === 'lava' ? 'boil' : w.effect;
}

/**
 * Where the TV puts waves and bubbles (E-104): each moving water less what lies above it on the map
 * (`covers`: paths, walls), without ids. Still water and water covered entirely send nothing.
 */
export function visibleWater(waters: readonly Water[], covers: readonly Polygon[]): { shape: Polygon[]; motion: number; effect?: 'bubbles' | 'boil' }[] {
  const moving = waters.filter(isMoving);
  if (moving.length === 0) return [];
  const over = covers.length ? asGeom(covers) : null;
  return moving.flatMap((w) => {
    const shape = over ? fromClip(difference(asGeom(w.shape), over)) : [...w.shape];
    const effect = motionEffect(w);
    return shape.length ? [{ shape, motion: w.motion, ...(effect ? { effect } : {}) }] : [];
  });
}

/**
 * `shape` shrunk by `by` px from every edge (holes grow): where the deep colour begins to show, half
 * way to `depth`. Nothing left: an empty list.
 */
export function erodedShape(shape: readonly Polygon[], by: number): Polygon[] {
  if (!(by > 0)) return [...shape];
  const bands = shape.flatMap((p) => [p.outer, ...p.holes]).flatMap((ring) => strokeArea([...ring, ring[0]!], by) ?? []);
  return bands.length ? fromClip(difference(asGeom(shape), asGeom(bands))) : [...shape];
}
