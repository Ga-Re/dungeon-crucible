/**
 * Water (E-47, E-93, Teil B §12.1): painted as intent into the water plane (0–255, a soft edge); a
 * support point holds water from `WATER_ON` up. Bodies are the 4-connected parts of water on one
 * step. A body stands when most of it lies below its lowest rim – the spill point: its level is
 * that height, its depth the level over the ground (a lake, a pond). Else it flows (a brook down a
 * slope): its surface follows the ground, drawn `FLOW_DEPTH_FT` deep. A field per block holds what
 * the shader needs: water, depth, distance to the shore and the kind. Heights in ft: step · step
 * height + fine height. Unknown points (the TV's) hold no water.
 *
 * The flow (package b): downhill along the body's smoothed slope, faster the steeper; where the
 * ground is flat, the DM's arrows (`flowHints`) steer it, and water on flat ground (no deeper than
 * `STAND_TOLERANCE_FT`) with an arrow in it flows – a lake keeps its level.
 *
 * Set by hand (package d): a body's kind and level, told by a point in it. A level set makes it
 * stand there. Unset, a body is clear – frozen when it stands where it is cold (the biome Winter);
 * brooks stay open.
 * Where water lies at a cliff's top it falls: a waterfall along that run of the cliff line. Pure.
 */
import { fromCellSpace, toCellSpace, type GridConfig } from '../../grid';
import { biomeWeightsAtPx } from './groundSample';
import type { Pt } from '../geom/contours';
import { BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from './block';
import { WATER_KINDS, type WaterKind } from '../terrainKeys';
import type { CliffLine, CliffSource } from './cliffs';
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
/** How far (support points) the slope is evened out for the flow. */
const FLOW_SMOOTH = 3;
/** The slope (ft per support point) at which water runs fastest. */
const FAST_SLOPE = 0.75;
/** Below this slope (ft per support point) arrows steer the flow fully, above `STEEP` not at all. */
const FLAT = 0.04;
const STEEP = 0.2;
/** How fast water steered by arrows runs on flat ground (0–1). */
const ARROW_SPEED = 0.4;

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
  readonly kind: WaterKind;
  /** Support points spread over it, to tell it by (at most `SAMPLES`). */
  readonly samples: readonly (readonly [number, number])[];
}

export interface FoundWater {
  readonly bodies: readonly WaterBody[];
  /** The body at support point (px, py); none: no water there. */
  at(px: number, py: number): WaterBody | null;
  /** The support points of body `index`. */
  points(index: number): [number, number][];
  /** Which way and how fast the water at support point (px, py) runs: a unit direction (support point space) and 0–1; none: no water there. */
  flow(px: number, py: number): readonly [number, number, number] | null;
}

/** An arrow for the flow in support points: where, and which way (radians, support point space; 0: +x). */
export interface FlowArrow {
  readonly px: number;
  readonly py: number;
  readonly angle: number;
}

/** A hint (map px, degrees in map coordinates) as an arrow in support points. */
export function flowArrow(grid: GridConfig, hint: { readonly x: number; readonly y: number; readonly angle: number }): FlowArrow {
  const c = toCellSpace(grid, hint);
  return { px: Math.round(c.x * SUBDIVISIONS), py: Math.round(c.y * SUBDIVISIONS), angle: ((hint.angle - grid.rotationDeg) * Math.PI) / 180 };
}

/** Distances (chamfer 1, √2, two passes) from every non-zero point of `dist` (its start value the cap) to the nearest zero, in place. */
function chamfer(dist: Float32Array, side: number): void {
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
}

/**
 * How far each support point of block (bx, by) (with a border of one) lies from water, for the
 * shore's hem: 0 in water, quarter cells · 31 on dry ground, 255 beyond `SHORE_REACH`.
 */
export function shoreField(source: CliffSource, stepFt: number, bx: number, by: number): Uint8Array {
  const read = reader(source, stepFt);
  const r = SHORE_REACH;
  const side = FIELD_SIDE + 2 * r;
  const ox = bx * BLOCK_POINTS - FIELD_BORDER - r;
  const oy = by * BLOCK_POINTS - FIELD_BORDER - r;
  const dist = new Float32Array(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) dist[y * side + x] = (read(ox + x, oy + y)?.water ?? 0) >= WATER_ON ? 0 : r + 1;
  chamfer(dist, side);
  const out = new Uint8Array(FIELD_SIDE * FIELD_SIDE);
  for (let y = 0; y < FIELD_SIDE; y++)
    for (let x = 0; x < FIELD_SIDE; x++) {
      const d = dist[(y + r) * side + (x + r)]!;
      out[y * FIELD_SIDE + x] = d > r ? 255 : Math.round(d * 31);
    }
  return out;
}

/** Reads a support point's water and height (ft) across blocks; null where unknown. */
export function reader(source: CliffSource, stepFt: number) {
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

/** A body's kind or level set by hand (E-93), told by a support point in it. */
export interface WaterSetting {
  readonly px: number;
  readonly py: number;
  readonly kind?: WaterKind;
  readonly levelFt?: number;
}

/** What else decides the bodies: the settings by hand, and where it is cold enough for standing water to freeze. */
export interface WaterRules {
  readonly settings?: readonly WaterSetting[];
  readonly cold?: (px: number, py: number) => boolean;
}

/**
 * The water bodies of `source`: per step, standing at their spill point or flowing; `arrows` steer
 * the flow on flat ground; `rules` the kinds and levels.
 */
export function findWater(source: CliffSource, stepFt: number, arrows: readonly FlowArrow[] = [], rules: WaterRules = {}): FoundWater {
  const keys = [...source.blocks.keys()].map((k) => k.split('_').map(Number) as [number, number]);
  if (!keys.length) return { bodies: [], at: () => null, points: () => [], flow: () => null };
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
  /** Per body: whether it stands no deeper than the tolerance – water on flat ground, not a lake. */
  const shallow: boolean[] = [];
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
    bodies.push({ index: id, levelFt: flowing ? null : level, flowing, kind: 'clear', samples });
    shallow.push(level - Math.min(...members.map((i) => height[i]!)) <= STAND_TOLERANCE_FT);
  }
  // The arrows by the body they lie in; water on flat ground with one flows, a lake keeps its level.
  const arrowsOf = new Map<number, FlowArrow[]>();
  for (const a of arrows) {
    const x = a.px - x0;
    const y = a.py - y0;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const id = part[y * w + x]!;
    if (id < 0) continue;
    arrowsOf.set(id, [...(arrowsOf.get(id) ?? []), a]);
    const b = bodies[id]!;
    if (!b.flowing && shallow[id]) bodies[id] = { ...b, levelFt: null, flowing: true };
  }
  // Set by hand: a level makes a body stand there; then the kinds – unset, standing water freezes where it is cold.
  const set = new Map<number, WaterSetting>();
  for (const st of rules.settings ?? []) {
    const x = st.px - x0;
    const y = st.py - y0;
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    const id = part[y * w + x]!;
    if (id >= 0 && !set.has(id)) set.set(id, st);
  }
  bodies.forEach((b, id) => {
    const st = set.get(id);
    const standing = st?.levelFt !== undefined ? { levelFt: st.levelFt, flowing: false } : { levelFt: b.levelFt, flowing: b.flowing };
    const [sx, sy] = b.samples[0]!;
    const kind = st?.kind ?? (!standing.flowing && rules.cold?.(sx, sy) ? 'frozen' : 'clear');
    bodies[id] = { ...b, ...standing, kind };
  });
  // Worked out only when asked for: finding the bodies alone needs no flow.
  let flow: Float32Array | null = null;
  return {
    bodies,
    at(px, py) {
      const x = px - x0;
      const y = py - y0;
      if (x < 0 || y < 0 || x >= w || y >= h) return null;
      const id = part[y * w + x]!;
      return id >= 0 ? bodies[id]! : null;
    },
    points(index) {
      const out: [number, number][] = [];
      for (let i = 0; i < part.length; i++) if (part[i] === index) out.push([x0 + (i % w), y0 + Math.floor(i / w)]);
      return out;
    },
    flow(px, py) {
      const x = px - x0;
      const y = py - y0;
      if (x < 0 || y < 0 || x >= w || y >= h || part[y * w + x]! < 0) return null;
      flow ??= flowOf(part, height, w, h, x0, y0, arrowsOf);
      const i = (y * w + x) * 3;
      return [flow[i]!, flow[i + 1]!, flow[i + 2]!];
    },
  };
}

/**
 * The flow at every water point (x, y, speed per point): down the body's slope, evened out over
 * `FLOW_SMOOTH` points, as fast as it is steep; where the ground is flat, the arrows of its body
 * blended by their nearness.
 */
function flowOf(part: Int32Array, height: Float32Array, w: number, h: number, x0: number, y0: number, arrowsOf: ReadonlyMap<number, readonly FlowArrow[]>): Float32Array {
  const n = w * h;
  // The slope within each body: its neighbours in the same body, one-sided at its shore.
  const gx = new Float32Array(n);
  const gy = new Float32Array(n);
  const mask = new Float32Array(n);
  const slopeAlong = (i: number, j: number, k: number, id: number) => {
    const a = j >= 0 && part[j] === id;
    const b = k >= 0 && part[k] === id;
    if (a && b) return (height[k]! - height[j]!) / 2;
    if (b) return height[k]! - height[i]!;
    if (a) return height[i]! - height[j]!;
    return 0;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const id = part[i]!;
      if (id < 0) continue;
      mask[i] = 1;
      gx[i] = slopeAlong(i, x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, id);
      gy[i] = slopeAlong(i, y > 0 ? i - w : -1, y + 1 < h ? i + w : -1, id);
    }
  const sx = blur(gx, w, h, FLOW_SMOOTH);
  const sy = blur(gy, w, h, FLOW_SMOOTH);
  const sm = blur(mask, w, h, FLOW_SMOOTH);
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const id = part[i]!;
    if (id < 0) continue;
    const m = sm[i]! || 1;
    // Downhill.
    let dx = -sx[i]! / m;
    let dy = -sy[i]! / m;
    const slope = Math.hypot(dx, dy);
    let speed = Math.min(1, slope / FAST_SLOPE);
    if (slope > 0) {
      dx /= slope;
      dy /= slope;
    }
    const arrows = arrowsOf.get(id);
    if (arrows) {
      const x = x0 + (i % w);
      const y = y0 + Math.floor(i / w);
      let ax = 0;
      let ay = 0;
      for (const a of arrows) {
        const near = 1 / ((a.px - x) ** 2 + (a.py - y) ** 2 + 16);
        ax += Math.cos(a.angle) * near;
        ay += Math.sin(a.angle) * near;
      }
      const len = Math.hypot(ax, ay) || 1;
      const t = smooth(FLAT, STEEP, slope);
      dx = (ax / len) * (1 - t) + dx * t;
      dy = (ay / len) * (1 - t) + dy * t;
      const d = Math.hypot(dx, dy) || 1;
      dx /= d;
      dy /= d;
      speed = Math.max(speed, ARROW_SPEED * (1 - t));
    }
    out[i * 3] = dx;
    out[i * 3 + 1] = dy;
    out[i * 3 + 2] = speed;
  }
  return out;
}

/** `v` summed over a square of ±`r` around each point (two passes). */
function blur(v: Float32Array, w: number, h: number, r: number): Float32Array {
  const a = new Float32Array(v.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) sum += v[y * w + x + r]!;
      if (x - r - 1 >= 0) sum -= v[y * w + x - r - 1]!;
      if (x >= 0) a[y * w + x] = sum;
    }
  }
  const b = new Float32Array(v.length);
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) sum += a[(y + r) * w + x]!;
      if (y - r - 1 >= 0) sum -= a[(y - r - 1) * w + x]!;
      if (y >= 0) b[y * w + x] = sum;
    }
  }
  return b;
}

function smooth(e0: number, e1: number, v: number): number {
  const x = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return x * x * (3 - 2 * x);
}

/** What the field needs to know of the body at a point: its level (none: flowing) and kind. */
export type WaterAt = (px: number, py: number) => Pick<WaterBody, 'levelFt' | 'flowing' | 'kind'> | null;

/**
 * What the water of block (bx, by) is drawn from: RGBA per support point (with a border of one from
 * the neighbours) – R the water (0–255), G the depth (1/16 ft, at most 255), B the distance to the
 * shore (quarter cells · 31, at most `SHORE_REACH` · 31), A 1 where it flows plus 2 · its kind's
 * place in `WATER_KINDS`. `bodyAt` gives the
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
  chamfer(dist, side);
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
      out[o + 3] = (body?.flowing ? 1 : 0) + 2 * WATER_KINDS.indexOf(body?.kind ?? 'clear');
    }
  return out;
}

/** The flow a block is drawn with, as `FoundWater.flow` gives it: RGBA per support point (border of one) – R, G the direction (128 ± 127), B the speed (0–255); none where dry: 128, 128, 0. */
export function flowField(found: Pick<FoundWater, 'flow'>, bx: number, by: number): Uint8Array {
  const out = new Uint8Array(FIELD_SIDE * FIELD_SIDE * 4);
  const ox = bx * BLOCK_POINTS - FIELD_BORDER;
  const oy = by * BLOCK_POINTS - FIELD_BORDER;
  for (let y = 0; y < FIELD_SIDE; y++)
    for (let x = 0; x < FIELD_SIDE; x++) {
      const o = (y * FIELD_SIDE + x) * 4;
      const f = found.flow(ox + x, oy + y);
      out[o] = Math.round(128 + (f?.[0] ?? 0) * 127);
      out[o + 1] = Math.round(128 + (f?.[1] ?? 0) * 127);
      out[o + 2] = Math.round((f?.[2] ?? 0) * 255);
    }
  return out;
}

/** Where standing water freezes on its own (E-93): where the biome Winter holds at least half. */
export function winterAt(blocks: ReadonlyMap<string, RasterBlock>, grid: GridConfig, palette: readonly (string | null)[], season?: string): ((px: number, py: number) => boolean) | undefined {
  // The season Winter (E-97) freezes standing water everywhere, whatever the biome.
  if (season === 'winter') return () => true;
  const slots = palette.flatMap((b, k) => (b === 'winter' ? [k] : []));
  if (!slots.length) return undefined;
  return (px, py) => {
    const w = biomeWeightsAtPx(blocks, grid, fromCellSpace(grid, { x: px / SUBDIVISIONS, y: py / SUBDIVISIONS }));
    return slots.reduce((sum, k) => sum + (w[k] ?? 0), 0) >= 0.5;
  };
}

/** Whether water lies at the support point nearest to `p` (map px). */
export function waterAtPx(source: CliffSource, grid: GridConfig, p: Pt): boolean {
  const c = toCellSpace(grid, p);
  const px = Math.round(c.x * SUBDIVISIONS);
  const py = Math.round(c.y * SUBDIVISIONS);
  const bx = Math.floor(px / BLOCK_POINTS);
  const by = Math.floor(py / BLOCK_POINTS);
  const b = source.blocks.get(`${bx}_${by}`);
  if (!b) return false;
  const i = (py - by * BLOCK_POINTS) * BLOCK_POINTS + (px - bx * BLOCK_POINTS);
  return b.planes.step[i] !== UNKNOWN_STEP && b.planes.water[i]! >= WATER_ON;
}

/** A run of a cliff line water falls over: its points (map px, top edge, higher ground on the left), the steps it drops, the line it is on. */
export interface Waterfall {
  readonly points: readonly Pt[];
  readonly drop: number;
  /** Its place in the lines given. */
  readonly line: number;
  /** How far (map px) the run reaches beyond the water at its start and its end: the wet rock beside it. */
  readonly margin: readonly [number, number];
}

/** How far into a cliff's upper side (cells) water is looked for. */
const FALL_REACH = 0.35;

/**
 * Where water lies at a cliff's top it falls (Teil B §12.3): the runs of the lines with water a
 * little into their upper side (`holds`: water that can fall – not ice), a point longer at either
 * end so the fall covers the water's width, and `margin` (map px) further for the wet rock beside it.
 */
export function waterfalls(lines: readonly CliffLine[], source: CliffSource, grid: GridConfig, margin = 0, holds: (p: Pt) => boolean = (p) => waterAtPx(source, grid, p)): Waterfall[] {
  const reach = grid.cellWidth * FALL_REACH;
  const out: Waterfall[] = [];
  const wetAt = (pts: readonly Pt[], i: number, closed: boolean) => {
    const k = pts.length;
    const a = pts[closed ? (i - 1 + k) % k : Math.max(0, i - 1)]!;
    const b = pts[closed ? (i + 1) % k : Math.min(k - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return holds({ x: pts[i]!.x + ((b.y - a.y) / len) * reach, y: pts[i]!.y - ((b.x - a.x) / len) * reach });
  };
  lines.forEach((line, n) => {
    let pts = line.points;
    if (pts.length < 2) return;
    let wet = pts.map((_, i) => wetAt(pts, i, line.closed));
    if (line.closed) {
      // Round a closed line from a dry point, so water over its seam falls as one; all wet: one fall round it.
      const dry = wet.indexOf(false);
      if (dry > 0) {
        pts = [...pts.slice(dry), ...pts.slice(0, dry)];
        wet = [...wet.slice(dry), ...wet.slice(0, dry)];
      }
      pts = [...pts, pts[0]!];
      wet = [...wet, wet[0]!];
    }
    const step = (i: number) => Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
    for (let i = 0; i < pts.length; i++) {
      if (!wet[i]) continue;
      let j = i;
      while (j + 1 < pts.length && wet[j + 1]) j++;
      let from = Math.max(0, i - 1);
      let to = Math.min(pts.length - 1, j + 1);
      let before = 0;
      while (from > 0 && before < margin) before += step(--from);
      let after = 0;
      while (to < pts.length - 1 && after < margin) after += step(to++);
      if (to > from) out.push({ points: pts.slice(from, to + 1), drop: line.drop, line: n, margin: [before, after] });
      i = j;
    }
  });
  return out;
}
