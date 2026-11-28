/**
 * The environment fields the rules read (E-94, Teil B §13.2), per support point of a block: slope,
 * curvature, sun, moisture and the distances to cliff tops and feet, water and solid rock. Worked
 * out from the block's raster with a halo of its neighbours (`heightField.ts`), so the DM and the
 * TV, given the same blocks, get the same fields; distances reach at most `REACH` cells – beyond
 * that a field says "far". The TV's unknown points are marked; a rule asking for a field there
 * gives nothing. Paths and trampling come with DC-132, snow and seasons with DC-134. Pure.
 */
import { BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from '../terrain/block';
import { blockHeights, HEIGHT_HALO, HEIGHT_SIDE } from '../terrain/heightField';
import { UNKNOWN_STEP } from '../terrain/tvRaster';
import { WATER_ON } from '../terrain/water';
import { SLOPE_RAMP } from '../terrain/cliffs';

/** How far (cells) distances are measured; beyond, a field holds this. */
export const REACH = 6;

/** The fields of one block, BLOCK_POINTS² each, row by row. */
export interface BlockFields {
  /** Rise over run of the fine height (cliffs are not slope). */
  readonly slope: Float32Array;
  /** Laplacian of the height (ft per cell²): negative in hollows, positive on crowns. */
  readonly curvature: Float32Array;
  /** How much sun a point gets over the day (0 … 1; level ground 0.6), from its turn to the sun's path (hillshade). */
  readonly sun: Float32Array;
  /** 0 dry … 1 wet: near water, in hollows, and the biome's own. */
  readonly moisture: Float32Array;
  /** Distances in cells (at most `REACH`). */
  readonly distCliffTop: Float32Array;
  readonly distCliffFoot: Float32Array;
  readonly distWater: Float32Array;
  readonly distRock: Float32Array;
  /** 1 where the point and the points next to it are known (the TV's unknown ground is 0). */
  readonly known: Uint8Array;
}

export interface FieldOptions {
  readonly stepFt: number;
  readonly feetPerCell: number;
  /** The biome's own moisture (0 … 1). */
  readonly baseMoisture?: number;
  /** Untouched ground is rock (E-92). */
  readonly rockGround?: boolean;
}

/** The fields of block (bx, by). */
export function blockFields(bx: number, by: number, blocks: ReadonlyMap<string, RasterBlock>, o: FieldOptions): BlockFields {
  const { stepFt, feetPerCell } = o;
  const baseMoisture = o.baseMoisture ?? 0.3;
  const { heights, steps } = blockHeights(bx, by, blocks, stepFt);
  const S = HEIGHT_SIDE;
  const H = HEIGHT_HALO;
  const n = BLOCK_POINTS * BLOCK_POINTS;
  const ftPerPoint = feetPerCell / SUBDIVISIONS;
  // Per point of the halo: known, water, rock, slope mask – read straight from the blocks.
  const known = new Uint8Array(S * S);
  const wet = new Uint8Array(S * S);
  const rock = new Uint8Array(S * S);
  const ramp = new Uint8Array(S * S);
  const x0 = bx * BLOCK_POINTS - H;
  const y0 = by * BLOCK_POINTS - H;
  for (let y = 0; y < S; y++) {
    const gy = y0 + y;
    const ry = Math.floor(gy / BLOCK_POINTS);
    for (let x = 0; x < S; x++) {
      const gx = x0 + x;
      const rx = Math.floor(gx / BLOCK_POINTS);
      const b = blocks.get(`${rx}_${ry}`);
      const i = y * S + x;
      if (!b) {
        // A missing block is level open ground (or rock, where untouched ground is rock).
        known[i] = 1;
        rock[i] = o.rockGround ? 1 : 0;
        continue;
      }
      const j = (gy - ry * BLOCK_POINTS) * BLOCK_POINTS + (gx - rx * BLOCK_POINTS);
      if (b.planes.step[j] === UNKNOWN_STEP) continue;
      known[i] = 1;
      wet[i] = b.planes.water[j]! >= WATER_ON ? 1 : 0;
      const solid = b.planes.solid[j]!;
      rock[i] = solid === 255 || (o.rockGround && solid === 0) ? 1 : 0;
      ramp[i] = b.planes.slope[j]! >= SLOPE_RAMP ? 1 : 0;
    }
  }
  const at = (x: number, y: number) => (y + H) * S + (x + H);
  // Cliff tops and feet: a step changes to a neighbour (not where it runs out as a ramp).
  const top = new Uint8Array(S * S);
  const foot = new Uint8Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (!known[i] || ramp[i]) continue;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < S ? i + 1 : -1, y > 0 ? i - S : -1, y + 1 < S ? i + S : -1]) {
        if (j < 0 || !known[j] || ramp[j]) continue;
        if (steps[i]! > steps[j]!) top[i] = 1;
        else if (steps[i]! < steps[j]!) foot[i] = 1;
      }
    }
  const dist = (mask: Uint8Array) => distance(mask, S, REACH * SUBDIVISIONS);
  const dTop = dist(top);
  const dFoot = dist(foot);
  const dWater = dist(wet);
  const dRock = dist(rock);
  const out = {
    slope: new Float32Array(n),
    curvature: new Float32Array(n),
    sun: new Float32Array(n),
    moisture: new Float32Array(n),
    distCliffTop: new Float32Array(n),
    distCliffFoot: new Float32Array(n),
    distWater: new Float32Array(n),
    distRock: new Float32Array(n),
    known: new Uint8Array(n),
  };
  // The sun's path over the day: from the east over the south (down the map) to the west, 45° high.
  const suns = [-Math.PI / 4, 0, Math.PI / 4].map((a) => ({ x: Math.sin(a) * Math.SQRT1_2, y: Math.cos(a) * Math.SQRT1_2, z: Math.SQRT1_2 }));
  for (let y = 0; y < BLOCK_POINTS; y++)
    for (let x = 0; x < BLOCK_POINTS; x++) {
      const o = y * BLOCK_POINTS + x;
      const i = at(x, y);
      const h = (k: number) => heights[k]!;
      // Across a cliff the step is not a slope: the neighbour on another step counts as level with this point.
      const same = (k: number) => (steps[k] === steps[i] || ramp[k] || ramp[i] ? h(k) : h(i));
      const gx = (same(i + 1) - same(i - 1)) / (2 * ftPerPoint);
      const gy = (same(i + S) - same(i - S)) / (2 * ftPerPoint);
      out.slope[o] = Math.hypot(gx, gy);
      // Laplacian over a cell (two points either way), per cell².
      const r = 2;
      const lap = (same(i + r) + same(i - r) + same(i + r * S) + same(i - r * S) - 4 * h(i)) / ((r * ftPerPoint) ** 2);
      out.curvature[o] = lap * feetPerCell;
      const len = Math.hypot(gx, gy, 1);
      let sun = 0;
      for (const s of suns) sun += Math.max(0, (-gx * s.x - gy * s.y + s.z) / len);
      // Level ground 0.6; turned to the sun's path up to 1, away from it down to 0.
      out.sun[o] = Math.min(1, (0.6 * sun) / (suns.length * Math.SQRT1_2));
      out.distCliffTop[o] = dTop[i]! / SUBDIVISIONS;
      out.distCliffFoot[o] = dFoot[i]! / SUBDIVISIONS;
      out.distWater[o] = dWater[i]! / SUBDIVISIONS;
      out.distRock[o] = dRock[i]! / SUBDIVISIONS;
      const near = Math.exp(-out.distWater[o]! / 2);
      const hollow = Math.max(0, Math.min(1, -out.curvature[o]! * 0.5));
      out.moisture[o] = Math.min(1, baseMoisture * 0.6 + near * 0.6 + hollow * 0.3);
      let k = 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!known[i + dy * S + dx]) k = 0;
      out.known[o] = k;
    }
  return out;
}

/** Chamfer distance (support points) from every point to the nearest set one in `mask`, at most `cap`. */
function distance(mask: Uint8Array, side: number, cap: number): Float32Array {
  const d = new Float32Array(side * side);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : cap;
  const D = Math.SQRT2;
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      const i = y * side + x;
      let v = d[i]!;
      if (x > 0) v = Math.min(v, d[i - 1]! + 1);
      if (y > 0) v = Math.min(v, d[i - side]! + 1);
      if (x > 0 && y > 0) v = Math.min(v, d[i - side - 1]! + D);
      if (x + 1 < side && y > 0) v = Math.min(v, d[i - side + 1]! + D);
      d[i] = v;
    }
  for (let y = side - 1; y >= 0; y--)
    for (let x = side - 1; x >= 0; x--) {
      const i = y * side + x;
      let v = d[i]!;
      if (x + 1 < side) v = Math.min(v, d[i + 1]! + 1);
      if (y + 1 < side) v = Math.min(v, d[i + side]! + 1);
      if (x + 1 < side && y + 1 < side) v = Math.min(v, d[i + side + 1]! + D);
      if (x > 0 && y + 1 < side) v = Math.min(v, d[i + side - 1]! + D);
      d[i] = v;
    }
  return d;
}
