/**
 * The noise that makes a cave's edge rough (DC-155, DC-188): where the renderer's shader draws a
 * spot, it looks the mask up a little off – by this noise. The same numbers here and in the shader
 * (a table of values on a grid, blended smoothly in between), so the edge worked out from the mask
 * – for the edge's strip – runs where the rough edge is drawn, pockets and islands included.
 * Everything in texels of the mask.
 */

/** The table's side; a power of two (the shader wraps with a bit mask). */
export const CAVE_NOISE_SIZE = 64;

let table: Uint8Array | null = null;

/** The table: `CAVE_NOISE_SIZE`² values 0…255 that look random and are the same on every device and run. */
export function caveNoiseTable(): Uint8Array {
  if (table) return table;
  const out = new Uint8Array(CAVE_NOISE_SIZE * CAVE_NOISE_SIZE);
  // mulberry32, a fixed seed.
  let s = 0x5eed_cafe;
  for (let i = 0; i < out.length; i++) {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = ((t ^ (t >>> 14)) >>> 0) & 255;
  }
  return (table = out);
}

const MASK = CAVE_NOISE_SIZE - 1;

/** Smooth value noise 0…1 at `x`, `y` (as the shader's `noise`). */
function noise(t: Uint8Array, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ix & MASK;
  const x1 = (ix + 1) & MASK;
  const row0 = (iy & MASK) * CAVE_NOISE_SIZE;
  const row1 = ((iy + 1) & MASK) * CAVE_NOISE_SIZE;
  const a = t[row0 + x0]! + (t[row0 + x1]! - t[row0 + x0]!) * ux;
  const b = t[row1 + x0]! + (t[row1 + x1]! - t[row1 + x0]!) * ux;
  return (a + (b - a) * uy) / 255;
}

/** How far a rough edge reaches at most, in texels, at `roughness` 0…1. */
export function caveRoughReach(roughness: number): number {
  return 8 * roughness * 0.75;
}

/**
 * Where the spot at `x`, `y` looks the mask up: itself moved by noise of two sizes, up to
 * `caveRoughReach`. Written to `out` (x, y). The shader's `sp`, in texels.
 */
export function caveRoughSpot(x: number, y: number, roughness: number, out: Float64Array): void {
  const t = caveNoiseTable();
  const qx = x / 6;
  const qy = y / 6;
  const nx = noise(t, qx, qy) - 0.5 + (noise(t, qx * 3 + 5.1, qy * 3 + 5.1) - 0.5) * 0.5;
  const ny = noise(t, qx + 17.3, qy + 17.3) - 0.5 + (noise(t, qx * 3 + 9.7, qy * 3 + 9.7) - 0.5) * 0.5;
  out[0] = x + nx * roughness * 8;
  out[1] = y + ny * roughness * 8;
}
