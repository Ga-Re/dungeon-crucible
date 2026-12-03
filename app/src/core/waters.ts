/**
 * Water (E-102, E-104, DC-157), as Dungeondraft's water tool: outlines drawn as patterns are – a
 * rectangle, circle, freeform shape or brush strokes – each with its own look: shallow at its shore,
 * deep `depth` px in, a shore line along its edge; still for now (DM 2026-12-01). A shape meeting water
 * (overlapping it or sharing an edge) melts into it and gives the whole its look, as buildings do;
 * Alt cuts out of every water it touches. Only a look: it blocks nothing. Pure; the table window may
 * import it (no file code, only types).
 */
import { sparedByTools } from './scene';
import { difference, intersection, union } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import { uniteAreas } from './poly/fast-clip';
import { simplify } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { MapAside, Water } from './sidecar';
import type { TerrainBiome } from './terrain';

/** How new water looks (the tool's options). */
export type WaterLook = Omit<Water, 'id' | 'shape'>;

export function overlaps(shape: readonly Polygon[], part: Polygon): boolean {
  return fromClip(intersection(asGeom(shape), asGeom([part]))).length > 0;
}

/** Whether `part` overlaps `shape` or shares (part of) an edge with it; only a corner shared leaves them apart. */
export function meets(shape: readonly Polygon[], part: Polygon): boolean {
  return overlaps(shape, part) || fromClip(union(asGeom(shape), asGeom([part]))).length <= shape.length;
}

/**
 * A shape or brush stroke drawn: it melts with every water it meets into the topmost, which then
 * looks as drawn; else it is new water `id` on top. Also says which water it is now part of.
 */
/**
 * `shape` with its rings thinned to points `tolerance` px apart from the line through them: frayed
 * strokes melted together would otherwise pile up points, and every drawing of the water pays for them.
 */
export function simplifyShape(shape: readonly Polygon[], tolerance = 1): Polygon[] {
  const ring = (r: readonly (readonly [number, number])[]) => simplify([...r, r[0]!].map(([x, y]) => [x, y] as [number, number]), tolerance).slice(0, -1) as [number, number][];
  return shape.flatMap((p) => {
    const outer = ring(p.outer);
    return outer.length >= 3 ? [{ outer, holes: p.holes.map(ring).filter((h) => h.length >= 3) }] : [];
  });
}

export function addWater(waters: readonly Water[], part: Polygon, look: WaterLook, id: string): { waters: Water[]; id: string } {
  // Only the same kind melts (E-105): lava drawn against a lake stays lava, the lake water.
  // Not into one hidden or locked in the editor (E-110).
  const touched = waters.filter((w) => !sparedByTools(w) && (w.kind ?? 'water') === (look.kind ?? 'water') && meets(w.shape, part));
  if (touched.length === 0) return { waters: [...waters, { id, shape: simplifyShape([part]), ...look }], id };
  const top = touched.at(-1)!;
  const shape = simplifyShape(fromClip(union(asGeom([part]), ...touched.map((w) => asGeom(w.shape)))));
  const gone = new Set(touched.map((w) => w.id));
  return { waters: waters.flatMap((w) => (w === top ? [{ id: w.id, shape, ...look }] : gone.has(w.id) ? [] : [w])), id: top.id };
}

/** Alt: `part` cut out of every water it touches; water with nothing left goes. Nothing touched: the same list. */
export function cutWaters(waters: readonly Water[], part: Polygon): readonly Water[] {
  if (!waters.some((w) => !sparedByTools(w) && overlaps(w.shape, part))) return waters;
  return waters.flatMap((w) => {
    if (sparedByTools(w) || !overlaps(w.shape, part)) return [w];
    const shape = simplifyShape(fromClip(difference(asGeom(w.shape), asGeom([part]))));
    return shape.length ? [{ ...w, shape }] : [];
  });
}

const NO_WATERS: readonly Water[] = Object.freeze([]);

/** The water of the storey shown. */
export function watersOf(aside: MapAside | undefined): readonly Water[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.waters ?? NO_WATERS;
}

/** A preset in cells: colours, depth and shore line (width 0: none). */
interface WaterPreset {
  shallowColor: string;
  deepColor: string;
  depthCells: number;
  shoreColor: string;
  shoreCells: number;
  kind?: Water['kind'];
}

/** The presets of the water panel (E-104): each sets the look, which stays free to change. */
export const WATER_PRESETS = {
  clear: { shallowColor: '#6fc7c9', deepColor: '#1f6f8f', depthCells: 2, shoreColor: '#e6f2ee', shoreCells: 0.08 },
  river: { shallowColor: '#5e9fa6', deepColor: '#2b5e73', depthCells: 1.5, shoreColor: '#dbe7e0', shoreCells: 0.08 },
  lake: { shallowColor: '#5f9e9a', deepColor: '#1d4f66', depthCells: 3, shoreColor: '#d7e3da', shoreCells: 0.08 },
  sea: { shallowColor: '#4fb3c4', deepColor: '#0f3f63', depthCells: 4, shoreColor: '#f2f6f2', shoreCells: 0.12 },
  swamp: { shallowColor: '#6b7a4a', deepColor: '#2f3a24', depthCells: 1.5, shoreColor: '#8c9466', shoreCells: 0.06 },
  murky: { shallowColor: '#6b6a52', deepColor: '#33362c', depthCells: 2, shoreColor: '#9a9880', shoreCells: 0.06 },
  // A dark crust for its shore line.
  lava: { shallowColor: '#ffb347', deepColor: '#c2361b', depthCells: 1, shoreColor: '#2b1a12', shoreCells: 0.18, kind: 'lava' },
  magma: { shallowColor: '#e0662a', deepColor: '#5a1408', depthCells: 1.5, shoreColor: '#1a0f0a', shoreCells: 0.25, kind: 'lava' },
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
    ...(p.kind ? { kind: p.kind } : {}),
  };
}

const BIOME_PRESET: Record<TerrainBiome, WaterPresetId> = { temperate: 'lake', desert: 'clear', swamp: 'swamp', winter: 'clear', dungeon: 'murky' };

/** The presets in the panel's order: the one fitting the map's biome first (none: a lake). */
export function presetsFor(biome: string | undefined): WaterPresetId[] {
  const first = (biome && biome in BIOME_PRESET ? BIOME_PRESET[biome as TerrainBiome] : 'lake');
  return [first, ...PRESET_IDS.filter((id) => id !== first)];
}

/** Smooth value noise at (x, y), 0 … 1, the same for the same place. */
function noise2(x: number, y: number): number {
  const hash = (i: number, j: number) => {
    const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return a + (b - a) * v;
}

/** A ring with a point every `step` px at most. */
function denser(ring: readonly (readonly [number, number])[], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i]!;
    const [bx, by] = ring[(i + 1) % ring.length]!;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/**
 * A shape with a frayed edge (DM 2026-12-01, as Dungeondraft's water): its outline, a point every
 * `step` px, each moved by up to `amount` px – by a field of noise over the map, so the same place
 * frays the same way: the mask shown while drawing is the water made, and two shapes sharing an edge
 * still meet along it. The largest piece if it falls apart.
 */
export function frayed(part: Polygon, amount: number, step: number): Polygon {
  const offset = (x: number, y: number, seed: number) =>
    ((noise2(x / (amount * 3) + seed, y / (amount * 3)) - 0.5) * 1.4 + (noise2(x / amount, y / amount + seed) - 0.5) * 0.6) * amount;
  const fray = (ring: readonly (readonly [number, number])[]): [number, number][] =>
    denser(ring, step).map(([x, y]) => [x + offset(x, y, 0), y + offset(x, y, 17.3)]);
  const rough: Polygon = { outer: fray(part.outer), holes: part.holes.map(fray) };
  // Tidied where the frayed outline crosses itself. With the fast union first (clipper2): a brush's
  // preview is frayed again with every frame the stroke grows. Should it fail or leave nothing, the
  // slow one as before.
  let pieces: Polygon[] = [];
  try {
    pieces = uniteAreas([rough], []);
  } catch {
    pieces = [];
  }
  if (!pieces.length) pieces = fromClip(union(asGeom([rough])));
  const size = (p: Polygon) => Math.abs(p.outer.reduce((n, [x, y], i) => {
    const [x2, y2] = p.outer[(i + 1) % p.outer.length]!;
    return n + x * y2 - x2 * y;
  }, 0));
  return pieces.reduce<Polygon | undefined>((best, p) => (!best || size(p) > size(best) ? p : best), undefined) ?? part;
}
