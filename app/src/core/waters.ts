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
import { isInside } from './poly/fog';
import { simplify } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { LightSource } from './scene';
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
  const touched = waters.filter((w) => (w.kind ?? 'water') === (look.kind ?? 'water') && meets(w.shape, part));
  if (touched.length === 0) return { waters: [...waters, { id, shape: simplifyShape([part]), ...look }], id };
  const top = touched.at(-1)!;
  const shape = simplifyShape(fromClip(union(asGeom([part]), ...touched.map((w) => asGeom(w.shape)))));
  const gone = new Set(touched.map((w) => w.id));
  return { waters: waters.flatMap((w) => (w === top ? [{ id: w.id, shape, ...look }] : gone.has(w.id) ? [] : [w])), id: top.id };
}

/** Alt: `part` cut out of every water it touches; water with nothing left goes. Nothing touched: the same list. */
export function cutWaters(waters: readonly Water[], part: Polygon): readonly Water[] {
  if (!waters.some((w) => overlaps(w.shape, part))) return waters;
  return waters.flatMap((w) => {
    if (!overlaps(w.shape, part)) return [w];
    const shape = simplifyShape(fromClip(difference(asGeom(w.shape), asGeom([part]))));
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
  magma: { shallowColor: '#e0662a', deepColor: '#5a1408', depthCells: 1.5, shoreColor: '#1a0f0a', shoreCells: 0.25, motion: 0.2, kind: 'lava' },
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


/** How far lava's dim light reaches beyond it when not set (E-105), in feet. */
export const LAVA_LIGHT_FT = 10;
const LAVA_GLOW = '#ff7a2a';

/**
 * The light of lava (E-105): it lights its surroundings as light sources do – stopped by walls,
 * counting for what the characters see. Lights along its edge, about every 1.4 cells, reach its
 * `lightFt` beyond it (bright for half of that); lights inside, as far apart, a cell and a half each
 * (overlapping), so the lava itself shows in the dark. Water gives none.
 */
export function lavaLights(waters: readonly Water[], grid: { cellWidth: number; feetPerCell: number }): LightSource[] {
  const step = grid.cellWidth * 1.4;
  const out: LightSource[] = [];
  for (const w of waters) {
    if (w.kind !== 'lava') continue;
    const reach = w.lightFt ?? LAVA_LIGHT_FT;
    const edgeFt = Math.max(reach, grid.feetPerCell);
    // Their glows add up: those along the edge glow weakly, those inside not at all (the lava shines itself).
    const add = (x: number, y: number, dimFt: number, brightFt: number, glow: number) =>
      // The glow flickers (DM 2026-12-01).
      out.push({ id: `lava~${w.id}~${String(out.length)}`, x, y, brightFt, dimFt, color: LAVA_GLOW, on: true, glow, flicker: 0.45 });
    for (const ring of w.shape.flatMap((p) => [p.outer, ...p.holes])) {
      let left = 0;
      for (let i = 0; i < ring.length; i++) {
        const [ax, ay] = ring[i]!;
        const [bx, by] = ring[(i + 1) % ring.length]!;
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = left; d < len; d += step) add(ax + ((bx - ax) * d) / len, ay + ((by - ay) * d) / len, edgeFt, edgeFt / 2, 0.25);
        left = ((left - len) % step + step) % step;
      }
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of w.shape) for (const [x, y] of p.outer) {
      minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    for (let y = minY + step / 2; y < maxY; y += step) {
      for (let x = minX + step / 2; x < maxX; x += step) {
        // A cell and a half each, so they overlap: no darkness shows between them.
        if (isInside(w.shape, [x, y])) add(x, y, grid.feetPerCell * 1.5, grid.feetPerCell / 2, 0);
      }
    }
  }
  return out;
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
  const pieces = fromClip(union(asGeom([{ outer: fray(part.outer), holes: part.holes.map(fray) }])));
  const size = (p: Polygon) => Math.abs(p.outer.reduce((n, [x, y], i) => {
    const [x2, y2] = p.outer[(i + 1) % p.outer.length]!;
    return n + x * y2 - x2 * y;
  }, 0));
  return pieces.reduce<Polygon | undefined>((best, p) => (!best || size(p) > size(best) ? p : best), undefined) ?? part;
}
