/**
 * The rules applied to the blocks shown (E-94), kept per block: its fields and its objects until it
 * or a block next to it changes. Shared by the DM's side and the TV, each with its own
 * cache. Pure apart from the cache it is given.
 */
import { toCellSpace, type GridConfig } from '../../grid';
import type { Wall } from '../../scene';
import { BLOCK_CELLS, BLOCK_POINTS } from '../terrain/block';
import type { RasterBlock } from '../terrain/block';
import type { TerrainBiome } from '../terrainKeys';
import { autoGroundAt } from './autoGround';
import { SCATTER_ASSETS } from './assets';
import { blockFields, type BlockFields } from './fields';
import { RULE_SETS } from './index';
import { inRange, scatterBlock, siteAt, type KeepOff, type Placed, type ScatterContext } from './scatter';
import { GROUND_CLASSES } from '../terrain/groundTool';
import { cliffObjects, type CliffRun } from './cliffRules';
import { FORTIFIED_THICKNESS } from '../wallLines';
import type { PathKind } from '../intent';
import { PATH_HEM } from '../paths';

export interface RuleInput {
  readonly blocks: ReadonlyMap<string, RasterBlock>;
  readonly grid: GridConfig;
  readonly palette: readonly (TerrainBiome | null)[];
  readonly stepFt: number;
  readonly rockGround: boolean;
  /** The map's seed (E-94: areas rerolled get their own with DC-131c). */
  readonly seed: number;
  /** Where nothing stands: round wall lines and towers (cells). */
  readonly keepOff?: readonly KeepOff[];
  /** How the objects' keys begin (`scatter~<storey>` on a storey). */
  readonly keyPrefix?: string;
  /** The density brush's areas and the areas rolled anew (E-94; map px). */
  readonly regions?: ScatterContext['regions'];
  readonly reseeds?: ScatterContext['reseeds'];
  /** The season (E-97): what grows thins or thickens by it. */
  readonly season?: string;
}

/**
 * What nothing stands on (cells): wall lines (`thickness` in cells) with half a cell to spare,
 * towers, paths with their hem, the footprints of placed assets (map px, E-96).
 */
export function keepOffOf(grid: GridConfig, walls: { readonly lines: readonly { readonly points: readonly { x: number; y: number }[]; readonly thickness: number; readonly fortified: boolean }[]; readonly towers: readonly { x: number; y: number }[] } | undefined, paths: readonly { readonly kind: PathKind; readonly points: readonly { x: number; y: number; w: number }[] }[] = [], footprints: readonly { readonly x: number; readonly y: number; readonly r: number }[] = []): KeepOff[] {
  const out: KeepOff[] = [];
  for (const f of footprints) {
    const c = toCellSpace(grid, f);
    out.push({ ax: c.x, ay: c.y, bx: c.x, by: c.y, r: f.r / grid.cellWidth });
  }
  // Paths (E-95): small things keep off their width and their trampled hem (sampled lines are thinned already).
  for (const p of paths) {
    const pts = p.points.map((q) => ({ ...toCellSpace(grid, q), r: (q.w * (1 + 2 * PATH_HEM[p.kind])) / grid.cellWidth / 2 + 0.15 }));
    for (let i = 1; i < pts.length; i++) out.push({ ax: pts[i - 1]!.x, ay: pts[i - 1]!.y, bx: pts[i]!.x, by: pts[i]!.y, r: Math.max(pts[i - 1]!.r, pts[i]!.r) });
  }
  if (!walls) return out;
  for (const l of walls.lines) {
    const r = (l.fortified ? FORTIFIED_THICKNESS : l.thickness) / 2 + 0.5;
    const pts = l.points.map((p) => toCellSpace(grid, p));
    for (let i = 1; i < pts.length; i++) out.push({ ax: pts[i - 1]!.x, ay: pts[i - 1]!.y, bx: pts[i]!.x, by: pts[i]!.y, r });
  }
  for (const t of walls.towers) {
    const c = toCellSpace(grid, t);
    out.push({ ax: c.x, ay: c.y, bx: c.x, by: c.y, r: 1.6 });
  }
  return out;
}

interface KeptFields {
  readonly refs: readonly (RasterBlock | undefined)[];
  readonly look: string;
  readonly fields: BlockFields;
}

interface KeptObjects {
  readonly refs: readonly (RasterBlock | undefined)[];
  readonly look: string;
  readonly objects: readonly Placed[];
}

/** Each input's look, worked out once (it holds polygons and wall lines). */
const lookOf = new WeakMap<RuleInput, string>();

export class RuleCache {
  readonly fields = new Map<string, KeptFields>();
  readonly objects = new Map<string, KeptObjects>();
}

const around = (bx: number, by: number, r: number) => {
  const out: string[] = [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) out.push(`${bx + dx}_${by + dy}`);
  return out;
};
const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The fields of a block of `input`, kept in `cache`. */
export function fieldsGetter(input: RuleInput, cache: RuleCache): (bx: number, by: number) => BlockFields {
  const first = input.palette[0];
  const moisture = (first && RULE_SETS.get(first)?.moisture) ?? 0.3;
  const look = JSON.stringify([input.stepFt, input.grid.feetPerCell, input.rockGround, moisture]);
  // Asked per point: checked against the cache once per block while this getter lives.
  const checked = new Map<string, BlockFields>();
  return (bx, by) => {
    const key = `${bx}_${by}`;
    const hit = checked.get(key);
    if (hit) return hit;
    const refs = around(bx, by, 1).map((k) => input.blocks.get(k));
    const kept = cache.fields.get(key);
    let fields = kept && kept.look === look && same(kept.refs, refs) ? kept.fields : null;
    if (!fields) {
      fields = blockFields(bx, by, input.blocks, { stepFt: input.stepFt, feetPerCell: input.grid.feetPerCell, baseMoisture: moisture, rockGround: input.rockGround });
      cache.fields.set(key, { refs, look, fields });
    }
    checked.set(key, fields);
    return fields;
  };
}

/**
 * The objects standing in block (bx, by) of `input`, kept in `cache` until a block next to it
 * changes (a block further off changes no field they read: distances reach only a few cells).
 */
export function blockObjects(input: RuleInput, cache: RuleCache, bx: number, by: number): readonly Placed[] {
  const key = `${bx}_${by}`;
  const refs = around(bx, by, 1).map((k) => input.blocks.get(k));
  let look = lookOf.get(input);
  if (look === undefined) lookOf.set(input, (look = JSON.stringify([input.grid, input.palette, input.stepFt, input.rockGround, input.seed, input.keepOff ?? [], input.regions ?? [], input.reseeds ?? [], input.keyPrefix ?? '', input.season ?? null])));
  const kept = cache.objects.get(key);
  if (kept && kept.look === look && same(kept.refs, refs)) return kept.objects;
  const objects = scatterBlock({ blocks: input.blocks, grid: input.grid, palette: input.palette, rules: RULE_SETS, assets: SCATTER_ASSETS, seed: input.seed, fieldsOf: fieldsGetter(input, cache), ...(input.keepOff?.length ? { keepOff: input.keepOff } : {}), ...(input.regions?.length ? { regions: input.regions } : {}), ...(input.reseeds?.length ? { reseeds: input.reseeds } : {}), ...(input.keyPrefix ? { keyPrefix: input.keyPrefix } : {}), ...(input.season ? { season: input.season } : {}) }, bx, by);
  cache.objects.set(key, { refs, look, objects });
  return objects;
}

/** What Auto turns into at a support point of `input` (for the ground drawing), worked out a block at a time. */
export function autoGetter(input: RuleInput, cache: RuleCache): (px: number, py: number) => ReadonlyMap<number, number> {
  const ctx = { blocks: input.blocks, palette: input.palette, rules: RULE_SETS, fieldsOf: fieldsGetter(input, cache) };
  const NONE: ReadonlyMap<number, number> = new Map();
  const byBlock = new Map<string, (ReadonlyMap<number, number> | null)[]>();
  return (px, py) => {
    const bx = Math.floor(px / BLOCK_POINTS);
    const by = Math.floor(py / BLOCK_POINTS);
    const key = `${bx}_${by}`;
    let points = byBlock.get(key);
    if (!points) {
      points = [];
      for (let y = 0; y < BLOCK_POINTS; y++)
        for (let x = 0; x < BLOCK_POINTS; x++) {
          const m = autoGroundAt(ctx, bx * BLOCK_POINTS + x, by * BLOCK_POINTS + y);
          points.push(m.size ? m : null);
        }
      byBlock.set(key, points);
    }
    return points[(py - by * BLOCK_POINTS) * BLOCK_POINTS + (px - bx * BLOCK_POINTS)] ?? NONE;
  };
}

/** Drops what `cache` keeps for blocks no longer among `keys`. */
export function pruneRules(cache: RuleCache, keys: ReadonlySet<string>): void {
  for (const k of cache.fields.keys()) if (!keys.has(k)) cache.fields.delete(k);
  for (const k of cache.objects.keys()) if (!keys.has(k)) cache.objects.delete(k);
}

/**
 * The objects by block over the map's `area` (map px): every block there (untouched ground has
 * Auto too) – with `known` (the TV's) only the blocks it was sent. Objects outside the area are
 * left out. Drops what the cache keeps for other blocks.
 */
export function objectsOver(input: RuleInput, cache: RuleCache, area: { x: number; y: number; width: number; height: number }, onlyKnown: boolean): Map<string, readonly Placed[]> {
  const keys = new Set(input.blocks.keys());
  if (!onlyKnown) {
    const a = toCellSpace(input.grid, { x: area.x, y: area.y });
    const b = toCellSpace(input.grid, { x: area.x + area.width, y: area.y + area.height });
    for (let by = Math.floor(Math.min(a.y, b.y) / BLOCK_CELLS); by <= Math.floor(Math.max(a.y, b.y) / BLOCK_CELLS); by++)
      for (let bx = Math.floor(Math.min(a.x, b.x) / BLOCK_CELLS); bx <= Math.floor(Math.max(a.x, b.x) / BLOCK_CELLS); bx++) keys.add(`${bx}_${by}`);
  }
  pruneRules(cache, keys);
  const out = new Map<string, readonly Placed[]>();
  for (const k of keys) {
    const [bx, by] = k.split('_').map(Number) as [number, number];
    const objects = blockObjects(input, cache, bx, by);
    // Cut to the area – kept per block, so the same objects give the same array (the drawing keeps its sprites).
    const areaKey = `${area.x},${area.y},${area.width},${area.height}`;
    const kept = cut.get(objects);
    if (kept?.area === areaKey) {
      out.set(k, kept.out);
      continue;
    }
    const inside = objects.filter((o) => o.x >= area.x && o.y >= area.y && o.x <= area.x + area.width && o.y <= area.y + area.height);
    const shown = inside.length === objects.length ? objects : inside;
    cut.set(objects, { area: areaKey, out: shown });
    out.set(k, shown);
  }
  return out;
}

const cut = new WeakMap<readonly Placed[], { area: string; out: readonly Placed[] }>();

/** The walls of sight round what blocks it (E-94): a hexagon round each trunk and boulder; they do not stop movement. */
export function scatterSightWalls(byBlock: ReadonlyMap<string, readonly Placed[]>): Wall[] {
  const out: Wall[] = [];
  for (const objects of byBlock.values())
    for (const o of objects) {
      if (!o.sight) continue;
      const pts = Array.from({ length: 6 }, (_, i) => ({ x: o.x + Math.cos((i * Math.PI) / 3) * o.sight!, y: o.y + Math.sin((i * Math.PI) / 3) * o.sight! }));
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % 6]!;
        out.push({ id: `${o.key}~${i}`, kind: 'wall', x1: p.x, y1: p.y, x2: q.x, y2: q.y });
      });
    }
  return out;
}

/** The objects along `runs` (cliffs as drawn) by the rules of `input` (E-94): hanging over faces, talus at feet. */
export function cliffRuleObjects(input: RuleInput, cache: RuleCache, runs: readonly CliffRun[]): Placed[] {
  return cliffObjects({ blocks: input.blocks, grid: input.grid, palette: input.palette, rules: RULE_SETS, assets: SCATTER_ASSETS, seed: input.seed, fieldsOf: fieldsGetter(input, cache), ...(input.regions?.length ? { regions: input.regions } : {}), ...(input.reseeds?.length ? { reseeds: input.reseeds } : {}), ...(input.keyPrefix ? { keyPrefix: input.keyPrefix } : {}) }, runs);
}

/** Why a rule put an object where it is (the rule debugger, E-94): its conditions there, each with the value found and whether it holds. */
export interface RuleExplained {
  readonly rule: string;
  readonly density: number;
  readonly checks: readonly { readonly name: string; readonly value: number | string; readonly range: string; readonly weight: number }[];
}

export function explainRule(input: RuleInput, cache: RuleCache, ruleId: string, p: { x: number; y: number }): RuleExplained | null {
  const rule = [...RULE_SETS.values()].flatMap((s) => s.rules).find((r) => r.id === ruleId);
  if (!rule) return null;
  const c = toCellSpace(input.grid, p);
  const site = siteAt({ blocks: input.blocks, fieldsOf: fieldsGetter(input, cache) }, c.x, c.y);
  const f = site.fields as unknown as Record<string, Float32Array>;
  const fmt = (n: number) => (Math.round(n * 100) / 100).toString();
  const checks = Object.entries(rule.when.fields).flatMap(([name, r]) => {
    if (!r) return [];
    const value = f[name]![site.o]!;
    const range = [r.min !== undefined ? `≥ ${fmt(r.min)}` : '', r.max !== undefined ? `≤ ${fmt(r.max)}` : ''].filter(Boolean).join(' ');
    return [{ name, value: fmt(value), range, weight: inRange(value, r) }];
  });
  const ground = rule.when.ground ? [{ name: 'ground', value: groundOf(site), range: rule.when.ground.join(', '), weight: rule.when.ground.includes(groundOf(site) as never) ? 1 : 0 }] : [];
  return { rule: rule.id, density: rule.density, checks: [...checks, ...ground] };
}

function groundOf(s: ReturnType<typeof siteAt>): string {
  const b = s.block;
  const c = b?.planes.ground1Class[s.o] ?? 0;
  return c && b!.planes.ground1Weight[s.o]! >= 128 ? (GROUND_CLASSES[c - 1] ?? 'auto') : 'auto';
}
