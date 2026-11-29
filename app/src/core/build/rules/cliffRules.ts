/**
 * Rules along cliffs (E-94, Teil B §13.3): `hanging` – ivy, ferns, roots over a cliff's top edge,
 * hanging down its face as far as the rule says of the face's height; `talus` – stones on the lower
 * ground at its foot, smaller the further out. A candidate stands at a point of the cliff line as
 * likely as the rule's density times the line's length there over its spacing, times how well its
 * conditions hold a little into the upper side (hanging) or the lower side (talus). Keyed by the
 * support point it stands at, so an edit elsewhere leaves it be. Map px out. Pure.
 */
import { toCellSpace, type GridConfig } from '../../grid';
import type { Pt } from '../geom/contours';
import type { RasterBlock } from '../terrain/block';
import { SUBDIVISIONS } from '../terrain/block';
import type { TerrainBiome } from '../terrainKeys';
import { hashNoise } from '../variance';
import type { BlockFields } from './fields';
import type { Range, Rule, RuleSet } from './schema';
import { biomeSlot, densityAt, idHash, inRange, seedAt, siteAt, weight, type Placed, type ScatterAsset, type ScatterContext } from './scatter';

/** A cliff line as drawn: its top edge (map px, higher ground on the left), its drop and its band's width (map px). */
export interface CliffRun {
  readonly points: readonly Pt[];
  readonly closed: boolean;
  readonly dropFt: number;
  readonly width: number;
}

export interface CliffRuleContext {
  readonly blocks: ReadonlyMap<string, RasterBlock>;
  readonly grid: GridConfig;
  readonly palette: readonly (TerrainBiome | null)[];
  readonly rules: ReadonlyMap<TerrainBiome, RuleSet>;
  readonly assets: readonly ScatterAsset[];
  fieldsOf(bx: number, by: number): BlockFields;
  readonly seed: number;
  readonly regions?: ScatterContext['regions'];
  readonly keyPrefix?: string;
  readonly reseeds?: ScatterContext['reseeds'];
}

/** How far (cells) into a side its conditions are read. */
const SIDE_CELLS = 0.4;

export function cliffObjects(ctx: CliffRuleContext, runs: readonly CliffRun[]): Placed[] {
  const out: Placed[] = [];
  const cell = ctx.grid.cellWidth;
  for (const run of runs) {
    const pts = run.closed ? [...run.points, run.points[0]!] : run.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!len) continue;
      // Down the face: to the right of the line (its lower side).
      const down = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const upper = toCellSpace(ctx.grid, { x: mid.x - down.x * cell * SIDE_CELLS, y: mid.y - down.y * cell * SIDE_CELLS });
      const lower = toCellSpace(ctx.grid, { x: mid.x + down.x * (run.width + cell * SIDE_CELLS), y: mid.y + down.y * (run.width + cell * SIDE_CELLS) });
      const at = toCellSpace(ctx.grid, mid);
      const qx = Math.round(at.x * SUBDIVISIONS);
      const qy = Math.round(at.y * SUBDIVISIONS);
      ctx.palette.forEach((biome, slot) => {
        const set = biome ? ctx.rules.get(biome) : undefined;
        if (!set) return;
        for (const rule of set.rules) {
          if (rule.type !== 'hanging' && rule.type !== 'talus') continue;
          if (rule.cliff && !inRange(run.dropFt, rule.cliff.dropFt as Range)) continue;
          const side = rule.type === 'hanging' ? upper : lower;
          const site = siteAt(ctx, side.x, side.y);
          if (biomeSlot(site) !== slot) continue;
          const seed = (seedAt(ctx.seed, ctx.reseeds, mid) ^ idHash(rule.id)) | 0;
          const chance = rule.density * densityAt(ctx.regions, rule, mid) * (len / (rule.spacing * cell)) * weight(rule, site);
          if (hashNoise(qx, qy, seed) >= chance) continue;
          const assets = ctx.assets.filter((x) => rule.assets.tags.every((t) => x.tags.includes(t)));
          if (!assets.length) continue;
          const o = rule.type === 'hanging' ? hanging(rule, assets, run, mid, down, qx, qy, seed, cell) : talus(rule, assets, run, mid, down, qx, qy, seed, cell);
          out.push(ctx.keyPrefix ? { ...o, key: o.key.replace(/^scatter:/, `${ctx.keyPrefix}:`) } : o);
        }
      });
    }
  }
  return out;
}

function pick(assets: readonly ScatterAsset[], qx: number, qy: number, seed: number): ScatterAsset {
  return assets[Math.floor(hashNoise(qy, qx, seed + 1) * assets.length)]!;
}

function hanging(rule: Rule, assets: readonly ScatterAsset[], run: CliffRun, at: Pt, down: Pt, qx: number, qy: number, seed: number, cell: number): Placed {
  const asset = pick(assets, qx, qy, seed);
  const [lo, hi] = rule.hang!;
  const share = lo + (hi - lo) * hashNoise(qx, qy, seed + 2);
  const scale = rule.scale[0] + (rule.scale[1] - rule.scale[0]) * hashNoise(qx, qy, seed + 3);
  // It hangs straight down the face: turned so the picture's top lies on the edge.
  const rotation = (Math.atan2(down.y, down.x) * 180) / Math.PI - 90;
  return { key: `scatter:${rule.id}:${qx}_${qy}:0`, rule: rule.id, group: rule.group, layer: rule.layer, asset: asset.id, x: at.x, y: at.y, size: asset.cells * scale * cell, rotation, canopy: false, hang: { length: Math.max(cell * 0.3, run.width * share) } };
}

function talus(rule: Rule, assets: readonly ScatterAsset[], run: CliffRun, at: Pt, down: Pt, qx: number, qy: number, seed: number, cell: number): Placed {
  const asset = pick(assets, qx, qy, seed);
  // Out from the foot, mostly close to it; smaller the further.
  const t = hashNoise(qx, qy, seed + 2) ** 1.6;
  const out = run.width + t * (rule.reach ?? 1) * cell;
  const along = (hashNoise(qx, qy, seed + 4) - 0.5) * cell * 0.3;
  const scale = (rule.scale[0] + (rule.scale[1] - rule.scale[0]) * hashNoise(qx, qy, seed + 3)) * (1 - 0.55 * t);
  return { key: `scatter:${rule.id}:${qx}_${qy}:0`, rule: rule.id, group: rule.group, layer: rule.layer, asset: asset.id, x: at.x + down.x * out - down.y * along, y: at.y + down.y * out + down.x * along, size: asset.cells * scale * cell, rotation: Math.floor(hashNoise(qx, qy, seed + 5) * 360), canopy: false };
}
