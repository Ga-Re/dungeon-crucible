/**
 * Auto ground by the fields (E-94, Teil B §13.1): where the biome's rules say so, the Auto share of
 * a support point turns into a class – steep ground into earth, moist and shady ground into moss –
 * as much as the conditions hold. The ground drawing takes these like painted classes. Pure.
 */
import { BLOCK_CELLS, BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from '../terrain/block';
import { GROUND_CLASSES } from '../terrain/groundTool';
import type { TerrainBiome } from '../terrainKeys';
import type { BlockFields } from './fields';
import type { RuleSet } from './schema';
import { inRange } from './scatter';

export interface AutoContext {
  readonly blocks: ReadonlyMap<string, RasterBlock>;
  readonly palette: readonly (TerrainBiome | null)[];
  readonly rules: ReadonlyMap<TerrainBiome, RuleSet>;
  fieldsOf(bx: number, by: number): BlockFields;
}

/** The classes Auto turns into at support point (px, py): class number (1-based) → share of the Auto (0 … 1). */
export function autoGroundAt(ctx: AutoContext, px: number, py: number): Map<number, number> {
  const out = new Map<number, number>();
  const bx = Math.floor(px / BLOCK_POINTS);
  const by = Math.floor(py / BLOCK_POINTS);
  const cx = Math.floor(px / SUBDIVISIONS);
  const cy = Math.floor(py / SUBDIVISIONS);
  const cb = ctx.blocks.get(`${Math.floor(cx / BLOCK_CELLS)}_${Math.floor(cy / BLOCK_CELLS)}`);
  const c = (cy - Math.floor(cy / BLOCK_CELLS) * BLOCK_CELLS) * BLOCK_CELLS + (cx - Math.floor(cx / BLOCK_CELLS) * BLOCK_CELLS);
  const w = cb ? [cb.planes.biome1[c]!, cb.planes.biome2[c]!, cb.planes.biome3[c]!, cb.planes.biome4[c]!] : [255, 0, 0, 0];
  const slot = w.reduce((best, v, i) => (v > w[best]! ? i : best), 0);
  const biome = ctx.palette[slot];
  const set = biome ? ctx.rules.get(biome) : undefined;
  if (!set?.auto.length) return out;
  const f = ctx.fieldsOf(bx, by);
  const o = (py - by * BLOCK_POINTS) * BLOCK_POINTS + (px - bx * BLOCK_POINTS);
  if (!f.known[o]) return out;
  let left = 1;
  for (const a of set.auto) {
    let share = a.strength;
    for (const [name, r] of Object.entries(a.when.fields)) if (r) share *= inRange((f as unknown as Record<string, Float32Array>)[name]![o]!, r);
    share = Math.min(left, share);
    if (share <= 0) continue;
    const code = GROUND_CLASSES.indexOf(a.class) + 1;
    out.set(code, (out.get(code) ?? 0) + share);
    left -= share;
  }
  return out;
}
