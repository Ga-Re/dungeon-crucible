/**
 * Water (E-47, E-93, Teil B §12.1): painted as intent into the water plane (0–255, a soft edge); a
 * support point holds water from `WATER_ON` up. Bodies are the 4-connected parts of water on one
 * step. A body stands when most of it lies below its lowest rim – the spill point: its level is
 * that height, its depth the level over the ground (a lake, a pond). Else it flows (a brook down a
 * slope): its surface follows the ground, drawn `FLOW_DEPTH_FT` deep. A field per block holds what
 * the shader needs: water, depth, distance to the shore and the kind. Heights in ft: step · step
 * height + fine height. Unknown points (the TV's) hold no water. Pure.
 */
import { BLOCK_POINTS, type RasterBlock } from './block';
import type { CliffSource } from './cliffs';
import { RELIEF_PER_FT } from './heightTool';
import { FIELD_BORDER, FIELD_SIDE } from './rock';
import { pointOf, setPoints, type TerrainState } from './state';
import { UNKNOWN_STEP } from './tvRaster';

/** From this value up a support point holds water. */
export const WATER_ON = 128;
/** How deep flowing water is drawn (ft). */
export const FLOW_DEPTH_FT = 1.5;
/** How far (quarter cells) the field measures the distance to the shore. */
export const SHORE_REACH = 8;
/** How much of a body may lie above its spill point and still stand (ft). */
const STAND_TOLERANCE_FT = 1;
/** How many points a body keeps to be told by. */
const SAMPLES = 256;

/** `t` with water painted at `touched` ([x, y, strength 0–1]): never less than there was; `erase` takes it away by the strength. */
export function paintWater(t: TerrainState, stack: string, touched: readonly (readonly [number, number, number])[], erase: boolean): TerrainState {
  const edits: [number, number, number][] = [];
  for (const [x, y, w] of touched) {
    const old = pointOf(t, stack, 'water', x, y);
    const next = erase ? Math.round(old * (1 - Math.min(1, w))) : Math.max(old, Math.round(255 * Math.min(1, w)));
    if (next !== old) edits.push([x, y, next]);
  }
  return edits.length ? setPoints(t, stack, 'water', edits) : t;
}

export interface WaterBody {
  /** Its place in the list (it changes as bodies come and go; samples find them again). */
  readonly index: number;
  /** Standing: the level (ft); flowing: none. */
  readonly levelFt: number | null;
  readonly flowing: boolean;
  /** Support points spread over it, to tell it by (at most `SAMPLES`). */
  readonly samples: readonly (readonly [number, number])[];
}

export interface FoundWater {
  readonly bodies: readonly WaterBody[];
  /** The body at support point (px, py); none: no water there. */
  at(px: number, py: number): WaterBody | null;
}

/** Reads a support point's water and height across blocks; null where unknown. */
function reader(source: CliffSource, stepFt: number) {
  const point = (px: number, py: number): { water: number; step: number; h: number } | null => {
    const bx = Math.floor(px / BLOCK_POINTS);
    const by = Math.floor(py / BLOCK_POINTS);
    const b: RasterBlock | undefined = source.blocks.get(`${bx}_${by}`);
    if (!b) return source.missingIsUnknown ? null : { water: 0, step: 0, h: 0 };
    const i = (py - by * BLOCK_POINTS) * BLOCK_POINTS + (px - bx * BLOCK_POINTS);
    const step = b.planes.step[i]!;
    if (step === UNKNOWN_STEP) return null;
    return { water: b.planes.water[i]!, step, h: step * stepFt + b.planes.relief[i]! / RELIEF_PER_FT };
  };
  return point;
}

/** The water bodies of `source`: per step, standing at their spill point or flowing. */
export function findWater(source: CliffSource, stepFt: number): FoundWater {
  const keys = [...source.blocks.keys()].map((k) => k.split('_').map(Number) as [number, number]);
  if (!keys.length) return { bodies: [], at: () => null };
  const bx0 = Math.min(...keys.map(([x]) => x));
  const by0 = Math.min(...keys.map(([, y]) => y));
  const x0 = bx0 * BLOCK_POINTS;
  const y0 = by0 * BLOCK_POINTS;
  const w = (Math.max(...keys.map(([x]) => x)) - bx0 + 1) * BLOCK_POINTS + 1;
  const h = (Math.max(...keys.map(([, y]) => y)) - by0 + 1) * BLOCK_POINTS + 1;
  const read = reader(source, stepFt);
  const water = new Uint8Array(w * h);
  const step = new Int8Array(w * h);
  const height = new Float32Array(w * h).fill(Number.NaN);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = read(x0 + x, y0 + y);
      if (!p) continue;
      const i = y * w + x;
      water[i] = p.water >= WATER_ON ? 1 : 0;
      step[i] = p.step;
      height[i] = p.h;
    }
  const part = new Int32Array(w * h).fill(-1);
  const bodies: WaterBody[] = [];
  const near = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
  for (let start = 0; start < w * h; start++) {
    if (!water[start] || part[start] !== -1) continue;
    const id = bodies.length;
    const members: number[] = [];
    const queue = [start];
    part[start] = id;
    let spill = Infinity;
    while (queue.length) {
      const i = queue.pop()!;
      members.push(i);
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of near) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (water[j] && step[j] === step[start]) {
          if (part[j] === -1) {
            part[j] = id;
            queue.push(j);
          }
        } else if (!Number.isNaN(height[j]!)) spill = Math.min(spill, height[j]!);
      }
    }
    const top = Math.max(...members.map((i) => height[i]!));
    // No rim known (water to the edge of what is known): it stands at its highest point.
    const level = Number.isFinite(spill) ? spill : top;
    const below = members.filter((i) => height[i]! <= level + STAND_TOLERANCE_FT).length;
    const flowing = below * 2 < members.length;
    const every = Math.max(1, Math.ceil(members.length / SAMPLES));
    const samples = members.filter((_, n) => n % every === 0).map((i) => [x0 + (i % w), y0 + Math.floor(i / w)] as const);
    bodies.push({ index: id, levelFt: flowing ? null : level, flowing, samples });
  }
  return {
    bodies,
    at(px, py) {
      const x = px - x0;
      const y = py - y0;
      if (x < 0 || y < 0 || x >= w || y >= h) return null;
      const id = part[y * w + x]!;
      return id >= 0 ? bodies[id]! : null;
    },
  };
}

/** What the field needs to know of the body at a point: its level (none: flowing). */
export type WaterAt = (px: number, py: number) => Pick<WaterBody, 'levelFt' | 'flowing'> | null;

/**
 * What the water of block (bx, by) is drawn from: RGBA per support point (with a border of one from
 * the neighbours) – R the water (0–255), G the depth (1/16 ft, at most 255), B the distance to the
 * shore (quarter cells · 31, at most `SHORE_REACH` · 31), A 1 where it flows. `bodyAt` gives the
 * body at a point (its level).
 */
export function waterField(source: CliffSource, stepFt: number, bx: number, by: number, bodyAt: WaterAt): Uint8Array {
  const out = new Uint8Array(FIELD_SIDE * FIELD_SIDE * 4);
  const read = reader(source, stepFt);
  const r = SHORE_REACH;
  const side = FIELD_SIDE + 2 * r;
  const ox = bx * BLOCK_POINTS - FIELD_BORDER - r;
  const oy = by * BLOCK_POINTS - FIELD_BORDER - r;
  // Water or not, as far as the shore is measured; dry points are distance 0.
  const dist = new Float32Array(side * side);
  const values = new Uint8Array(side * side);
  const heights = new Float32Array(side * side);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const p = read(ox + x, oy + y);
      const i = y * side + x;
      values[i] = p?.water ?? 0;
      heights[i] = p?.h ?? 0;
      dist[i] = (p?.water ?? 0) >= WATER_ON ? r : 0;
    }
  // Distance to the shore: two passes of a chamfer (1, √2), capped at the reach.
  const D = Math.SQRT2;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = y * side + x;
      if (!dist[i]) continue;
      let d = dist[i]!;
      if (x > 0) d = Math.min(d, dist[i - 1]! + 1);
      if (y > 0) d = Math.min(d, dist[i - side]! + 1);
      if (x > 0 && y > 0) d = Math.min(d, dist[i - side - 1]! + D);
      if (x + 1 < side && y > 0) d = Math.min(d, dist[i - side + 1]! + D);
      dist[i] = d;
    }
  for (let y = side - 1; y >= 0; y--)
    for (let x = side - 1; x >= 0; x--) {
      const i = y * side + x;
      if (!dist[i]) continue;
      let d = dist[i]!;
      if (x + 1 < side) d = Math.min(d, dist[i + 1]! + 1);
      if (y + 1 < side) d = Math.min(d, dist[i + side]! + 1);
      if (x + 1 < side && y + 1 < side) d = Math.min(d, dist[i + side + 1]! + D);
      if (x > 0 && y + 1 < side) d = Math.min(d, dist[i + side - 1]! + D);
      dist[i] = d;
    }
  for (let y = 0; y < FIELD_SIDE; y++)
    for (let x = 0; x < FIELD_SIDE; x++) {
      const i = (y + r) * side + (x + r);
      const value = values[i]!;
      if (!value) continue;
      const o = (y * FIELD_SIDE + x) * 4;
      out[o] = value;
      const body = bodyAt(ox + x + r, oy + y + r);
      const depth = !body ? 0 : body.flowing || body.levelFt === null ? FLOW_DEPTH_FT : Math.max(0, body.levelFt - heights[i]!);
      out[o + 1] = Math.min(255, Math.round(depth * 16));
      out[o + 2] = Math.min(r * 31, Math.round(dist[i]! * 31));
      out[o + 3] = body?.flowing ? 1 : 0;
    }
  return out;
}
