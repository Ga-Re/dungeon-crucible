/**
 * Scattering by rules (E-50, E-94, Teil B §4, §13.3–13.4): each rule lays a grid over the world;
 * per grid cell a hash of the map's seed, the rule and the cell's place jitters a candidate and
 * decides whether it stands – as likely as the rule's density times how well its conditions hold
 * there. So the same intent gives the same picture, and an edit changes only its surroundings.
 * Layers go in order (large, medium, small): a candidate keeps clear of the earlier layers'
 * candidates (as their own conditions allow them, without their clearing – so a block needs only
 * its neighbours). Each object has a stable key `scatter:<rule>:<i>_<j>:<n>` (E-51). Grid space
 * (cells) inside, map px out. Pure.
 */
import { fromCellSpace, type GridConfig } from '../../grid';
import { BLOCK_CELLS, BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from '../terrain/block';
import { GROUND_CLASSES } from '../terrain/groundTool';
import { WATER_ON } from '../terrain/water';
import { hashNoise } from '../variance';
import { isInside } from '../../poly/fog';
import type { Polygon } from '../../poly/types';
import type { TerrainBiome } from '../terrainKeys';
import type { BlockFields } from './fields';
import { SCATTER_LAYERS, type Range, type Rule, type RuleSet, type ScatterGroup } from './schema';

/** How far (cells) from a cliff's foot nothing stands: its band lies there (up to 40 ft drops). */
const BAND_CLEAR = 1.6;
/** How far (cells) from a cliff's top edge nothing stands. */
const EDGE_CLEAR = 0.3;

/** A picture a rule can pick (E-69: by tags). */
export interface ScatterAsset {
  readonly id: string;
  readonly tags: readonly string[];
  /** Its width on the map at scale 1 (cells). */
  readonly cells: number;
  /** A crown: drawn over the figures, see-through over one (E-94). */
  readonly canopy?: boolean;
}

/** An object placed by a rule. */
export interface Placed {
  readonly key: string;
  readonly rule: string;
  readonly group: ScatterGroup;
  readonly layer: (typeof SCATTER_LAYERS)[number];
  readonly asset: string;
  /** Map px. */
  readonly x: number;
  readonly y: number;
  /** Width on the map (map px). */
  readonly size: number;
  /** Degrees. */
  readonly rotation: number;
  readonly canopy: boolean;
  /** Radius (map px) of the circle at its foot that blocks sight; none: it does not. */
  readonly sight?: number;
  /** Hanging over a cliff's face (E-94): it hangs from (x, y) `length` px down, `rotation` the way down. */
  readonly hang?: { readonly length: number };
}

export interface ScatterContext {
  readonly blocks: ReadonlyMap<string, RasterBlock>;
  readonly grid: GridConfig;
  /** The map's biomes by palette place; the rules of each. */
  readonly palette: readonly (TerrainBiome | null)[];
  readonly rules: ReadonlyMap<TerrainBiome, RuleSet>;
  readonly assets: readonly ScatterAsset[];
  /** The fields of block (bx, by) (kept by the caller). */
  fieldsOf(bx: number, by: number): BlockFields;
  /** The map's seed. */
  readonly seed: number;
  /** Where nothing stands (cells, grid space): round wall lines and towers – segments with a radius. */
  readonly keepOff?: readonly KeepOff[];
  /** The density brush's areas (E-94): inside, a group's (or a rule's) density times `factor`. Map px. */
  readonly regions?: readonly DensityRegion[];
  /** How the objects' keys begin (E-94): `scatter` on the map itself, `scatter~<storey>` on a storey, so overrides stay on theirs. */
  readonly keyPrefix?: string;
  /** Areas rolled anew (E-94): inside, the scattering takes their seed; the last one painted wins. Map px. */
  readonly reseeds?: readonly { readonly shape: readonly Polygon[]; readonly seed: number }[];
  /** The season (E-97): what grows thins or thickens by it (`SEASON_DENSITY`); none: summer. */
  readonly season?: string;
}

/**
 * How the season changes a rule's density (E-97, Teil B §20.5), by the rule's name after its biome
 * (`temperate.flowers` → `flowers`): more flowers in spring, leaf litter and mushrooms in autumn,
 * little green and no flowers in winter. Stones, twigs and roots stay. Thinning only lowers a
 * threshold: what still stands stands where it stood.
 */
const SEASON_DENSITY: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  spring: { flowers: 1.8, 'grass-tuft': 1.1, mushrooms: 0.6, 'leaf-litter': 0.4 },
  autumn: { flowers: 0.3, mushrooms: 1.8, 'leaf-litter': 2.5, fern: 0.7, 'grass-tuft': 0.8 },
  winter: { flowers: 0, mushrooms: 0, 'grass-tuft': 0.2, fern: 0.2, 'fern-hanging': 0.3, reeds: 0.5, ivy: 0.6, 'moss-patch': 0.5, 'leaf-litter': 0.3, puddle: 0 },
};

/** The season's factor for `rule` (1: unchanged). */
export function seasonDensity(season: string | undefined, ruleId: string): number {
  if (!season) return 1;
  return SEASON_DENSITY[season]?.[ruleId.slice(ruleId.indexOf('.') + 1)] ?? 1;
}

export interface DensityRegion {
  readonly shape: readonly Polygon[];
  readonly group?: string;
  readonly rule?: string;
  readonly factor: number;
}

/** How much denser `rule` is at map point `p` by the brush's areas there. */
export function densityAt(regions: readonly DensityRegion[] | undefined, rule: Pick<Rule, 'id' | 'group'>, p: { x: number; y: number }): number {
  let f = 1;
  for (const r of regions ?? []) {
    if (r.rule ? r.rule !== rule.id : r.group !== 'all' && r.group !== rule.group) continue;
    if (isInside(r.shape, [p.x, p.y])) f *= r.factor;
  }
  return f;
}

/** The seed at map point `p`: the map's, or that of the last area rolled anew there. */
export function seedAt(base: number, reseeds: ScatterContext['reseeds'], p: { x: number; y: number }): number {
  let seed = base;
  for (const r of reseeds ?? []) if (isInside(r.shape, [p.x, p.y])) seed = (base ^ Math.imul(r.seed | 0, 2654435761)) | 0;
  return seed;
}

/** A segment from a to b (cells) and how far round it nothing stands; a point when a = b. */
export interface KeepOff {
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly r: number;
}

/** How far (cells) point (x, y) lies from the segment. */
function segmentDistance(k: KeepOff, x: number, y: number): number {
  const dx = k.bx - k.ax;
  const dy = k.by - k.ay;
  const t = Math.max(0, Math.min(1, ((x - k.ax) * dx + (y - k.ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(k.ax + dx * t - x, k.ay + dy * t - y);
}

/** A string's hash, for seeding by rule id. */
export function idHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const smooth = (e0: number, e1: number, v: number) => {
  if (e1 <= e0) return v >= e1 ? 1 : 0;
  const x = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return x * x * (3 - 2 * x);
};

/** How well `v` lies in `r`: 1 inside, falling to 0 over its soft edge. */
export function inRange(v: number, r: Range): number {
  let w = 1;
  if (r.min !== undefined) w *= r.soft ? smooth(r.min - r.soft, r.min, v) : v >= r.min ? 1 : 0;
  if (r.max !== undefined) w *= r.soft ? 1 - smooth(r.max, r.max + r.soft, v) : v <= r.max ? 1 : 0;
  return w;
}

/** What a rule reads at a place (cells, grid space): fields, ground class, water, rock, biome. */
export interface Site {
  readonly fields: BlockFields;
  /** The support point's place in its block (and its fields). */
  readonly o: number;
  readonly block: RasterBlock | undefined;
  readonly cellBlock: RasterBlock | undefined;
  readonly c: number;
}

export function siteAt(ctx: Pick<ScatterContext, 'blocks' | 'fieldsOf'>, cx: number, cy: number): Site {
  const px = Math.round(cx * SUBDIVISIONS);
  const py = Math.round(cy * SUBDIVISIONS);
  const bx = Math.floor(px / BLOCK_POINTS);
  const by = Math.floor(py / BLOCK_POINTS);
  const fx = Math.floor(cx);
  const fy = Math.floor(cy);
  const cbx = Math.floor(fx / BLOCK_CELLS);
  const cby = Math.floor(fy / BLOCK_CELLS);
  return {
    fields: ctx.fieldsOf(bx, by),
    o: (py - by * BLOCK_POINTS) * BLOCK_POINTS + (px - bx * BLOCK_POINTS),
    block: ctx.blocks.get(`${bx}_${by}`),
    cellBlock: ctx.blocks.get(`${cbx}_${cby}`),
    c: (fy - cby * BLOCK_CELLS) * BLOCK_CELLS + (fx - cbx * BLOCK_CELLS),
  };
}

/** The ground class at a site: the painted one holding at least half, else `auto`. */
function groundAt(s: Site): string {
  const b = s.block;
  if (!b) return 'auto';
  const c = b.planes.ground1Class[s.o]!;
  return c && b.planes.ground1Weight[s.o]! >= 128 ? (GROUND_CLASSES[c - 1] ?? 'auto') : 'auto';
}

/** The palette place whose biome holds most at a site. */
export function biomeSlot(s: Site): number {
  const b = s.cellBlock;
  if (!b) return 0;
  const w = [b.planes.biome1[s.c]!, b.planes.biome2[s.c]!, b.planes.biome3[s.c]!, b.planes.biome4[s.c]!];
  return w.reduce((best, v, i) => (v > w[best]! ? i : best), 0);
}

/**
 * How well `rule` holds at a site (0 … 1): never on unknown ground, on water or in rock. A rule
 * blocking sight reads only the place itself (E-94); others keep half a cell off rock.
 */
export function weight(rule: Rule, s: Site): number {
  const f = s.fields;
  if (!f.known[s.o]) return 0;
  const b = s.block;
  if (b && (b.planes.water[s.o]! >= WATER_ON || b.planes.solid[s.o] === 255)) return 0;
  // Never in rock – also untouched ground where that is rock (read at the place itself).
  if (f.distRock[s.o] === 0) return 0;
  if (!rule.sight && f.distRock[s.o]! < 0.5) return 0;
  // Not under a cliff's band (it lies over the lower ground below the edge) nor right on its edge:
  // read from the steps there, which the TV knows as the DM does.
  if (rule.type !== 'hanging' && rule.type !== 'talus') {
    const foot = f.distCliffFoot[s.o]!;
    const top = f.distCliffTop[s.o]!;
    // Below a cliff (its foot nearer than its top): the band; above it: only its very edge.
    if ((foot < top && foot < BAND_CLEAR) || top < EDGE_CLEAR) return 0;
  }
  if (rule.when.ground && !rule.when.ground.includes(groundAt(s) as never)) return 0;
  let w = 1;
  for (const [name, r] of Object.entries(rule.when.fields)) {
    if (!r) continue;
    w *= inRange((f as unknown as Record<string, Float32Array>)[name]![s.o]!, r);
    if (!w) return 0;
  }
  return w;
}

interface Candidate {
  readonly rule: Rule;
  readonly key: string;
  /** Grid space (cells). */
  readonly x: number;
  readonly y: number;
  readonly n: number;
}

/** The candidates of `rule` whose conditions let them stand in the cells x0 … x1, y0 … y1 (before keeping clear). */
function candidates(ctx: ScatterContext, slot: number, rule: Rule, x0: number, y0: number, x1: number, y1: number): Candidate[] {
  const out: Candidate[] = [];
  // Only what is near the area counts.
  const pad = (rule.cluster?.radius ?? 0) + 4;
  const keepOff = (ctx.keepOff ?? []).filter((k) => Math.max(k.ax, k.bx) + k.r >= x0 - pad && Math.min(k.ax, k.bx) - k.r <= x1 + pad && Math.max(k.ay, k.by) + k.r >= y0 - pad && Math.min(k.ay, k.by) - k.r <= y1 + pad);
  const clear = (x: number, y: number) => keepOff.every((k) => segmentDistance(k, x, y) >= k.r + rule.footprint * 0.5);
  const ruleSeed = idHash(rule.id);
  const sp = rule.spacing;
  const reach = rule.cluster?.radius ?? 0;
  for (let j = Math.floor((y0 - reach) / sp); j <= Math.floor((y1 + reach) / sp); j++)
    for (let i = Math.floor((x0 - reach) / sp); i <= Math.floor((x1 + reach) / sp); i++) {
      // Rolled anew where an area says so; denser or sparser where the brush painted.
      const centre = fromCellSpace(ctx.grid, { x: (i + 0.5) * sp, y: (j + 0.5) * sp });
      const seed = (seedAt(ctx.seed, ctx.reseeds, centre) ^ ruleSeed) | 0;
      const factor = densityAt(ctx.regions, rule, centre) * seasonDensity(ctx.season, rule.id);
      if (factor <= 0) continue;
      const kx = (i + 0.2 + 0.6 * hashNoise(i, j, seed)) * sp;
      const ky = (j + 0.2 + 0.6 * hashNoise(i, j, seed + 1)) * sp;
      const stands = (x: number, y: number, salt: number) => {
        if (!clear(x, y)) return false;
        const s = siteAt(ctx, x, y);
        if (biomeSlot(s) !== slot) return false;
        return hashNoise(i * 31 + salt, j, seed + 2) < Math.min(1, rule.density * factor) * weight(rule, s);
      };
      const key = `${ctx.keyPrefix ?? 'scatter'}:${rule.id}:${i}_${j}`;
      if (rule.type === 'point') {
        if (kx >= x0 && kx < x1 && ky >= y0 && ky < y1 && stands(kx, ky, 0)) out.push({ rule, key: `${key}:0`, x: kx, y: ky, n: 0 });
        continue;
      }
      // A cluster: its kernel decides; satellites round it stand where their own place allows.
      if (!stands(kx, ky, 0)) continue;
      const [lo, hi] = rule.cluster!.count;
      const count = lo + Math.floor(hashNoise(i, j, seed + 3) * (hi - lo + 1));
      for (let n = 0; n <= count; n++) {
        const a = hashNoise(i * 7 + n, j, seed + 4) * Math.PI * 2;
        const r = n === 0 ? 0 : Math.sqrt(hashNoise(i * 7 + n, j, seed + 5)) * rule.cluster!.radius;
        const x = kx + Math.cos(a) * r;
        const y = ky + Math.sin(a) * r;
        if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
        if (n > 0 && (!clear(x, y) || weight(rule, siteAt(ctx, x, y)) <= hashNoise(i * 7 + n, j, seed + 6))) continue;
        out.push({ rule, key: `${key}:${n}`, x, y, n });
      }
    }
  return out;
}

/** The objects of block (bx, by): those standing in its cells. */
export function scatterBlock(ctx: ScatterContext, bx: number, by: number): Placed[] {
  const x0 = bx * BLOCK_CELLS;
  const y0 = by * BLOCK_CELLS;
  const x1 = x0 + BLOCK_CELLS;
  const y1 = y0 + BLOCK_CELLS;
  const out: Placed[] = [];
  /** Earlier layers' candidates near the block, to keep clear of; `local`: of a rule blocking sight. */
  const earlier: { x: number; y: number; r: number; local: boolean }[] = [];
  const margin = 3;
  ctx.palette.forEach((biome, slot) => {
    if (!biome) return;
    const set = ctx.rules.get(biome);
    if (!set) return;
    for (const layer of SCATTER_LAYERS) {
      const rules = set.rules.filter((r) => r.layer === layer && (r.type === 'point' || r.type === 'cluster'));
      const near: { x: number; y: number; r: number; local: boolean }[] = [];
      for (const rule of rules) {
        const assets = ctx.assets.filter((a) => rule.assets.tags.every((t) => a.tags.includes(t)));
        if (!assets.length) continue;
        for (const c of candidates(ctx, slot, rule, x0 - margin, y0 - margin, x1 + margin, y1 + margin)) {
          near.push({ x: c.x, y: c.y, r: rule.footprint, local: !!rule.sight });
          if (c.x < x0 || c.x >= x1 || c.y < y0 || c.y >= y1) continue;
          // What blocks sight keeps clear only of what blocks sight: so it depends on local data alone.
          if (earlier.some((e) => (e.local || !rule.sight) && Math.hypot(e.x - c.x, e.y - c.y) < e.r + rule.footprint * 0.5)) continue;
          const seed = (seedAt(ctx.seed, ctx.reseeds, fromCellSpace(ctx.grid, { x: c.x, y: c.y })) ^ idHash(c.key)) | 0;
          const asset = assets[Math.floor(hashNoise(1, 2, seed) * assets.length)]!;
          const scale = rule.scale[0] + (rule.scale[1] - rule.scale[0]) * hashNoise(3, 4, seed);
          const at = fromCellSpace(ctx.grid, { x: c.x, y: c.y });
          out.push({
            key: c.key,
            rule: rule.id,
            group: rule.group,
            layer,
            asset: asset.id,
            x: at.x,
            y: at.y,
            size: asset.cells * scale * ctx.grid.cellWidth,
            rotation: rule.rotate ? Math.floor(hashNoise(5, 6, seed) * 360) : 0,
            canopy: !!asset.canopy,
            ...(rule.sight ? { sight: rule.sight * scale * ctx.grid.cellWidth } : {}),
          });
        }
      }
      earlier.push(...near);
    }
  });
  return out;
}
