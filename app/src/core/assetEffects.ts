/**
 * What placed assets bring with Asset-Sidecar v4 (E-96): where the rules' small things keep off
 * (`footprint`), the ground under them (`terrain`, laid into the blocks shown, so the ground, Auto,
 * the scatter and the TV read it alike and it moves with the asset), their sound, the shadow they
 * cast, their own tint, and whether a place suits them (`placeOn`, `requires`). Like the cover mask
 * and light, everything is given in cells of the footprint and turns and scales with the placement.
 * Pure.
 */
import { toMap } from './cover';
import { toCellSpace, type GridConfig } from './grid';
import type { MapAssetPlacement, SoundSource } from './scene';
import type { AssetSidecar } from './sidecar';
import { blockKeyOf, localPoint, newBlock, pointAt, SUBDIVISIONS, withPoints, type PointChannel, type RasterBlock } from './build/terrain/block';
import { classId, type GroundClass } from './build/terrain/groundTool';
import type { TerrainBiome } from './build/terrainKeys';

type Effects = Pick<AssetSidecar, 'sizeCells' | 'footprint' | 'terrain' | 'sound' | 'shadow' | 'tint' | 'placeOn' | 'requires'>;
/** What this needs of each asset, by path. */
export type EffectInfo = Readonly<Record<string, Readonly<Partial<Effects>>>>;
type Placement = Pick<MapAssetPlacement, 'id' | 'assetPath' | 'x' | 'y' | 'rotation' | 'scale' | 'flip' | 'layer' | 'storey'>;

const cellOf = (grid: GridConfig) => Math.min(grid.cellWidth, grid.cellHeight);
const sizeOf = (a: Partial<Effects>) => a.sizeCells ?? { w: 1, h: 1 };

/** A circle on the map (px). */
export interface Disc {
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** Where the rules' small things keep off round placed assets (map px). */
export function placementFootprints(placements: readonly Placement[], info: EffectInfo, grid: GridConfig): Disc[] {
  const out: Disc[] = [];
  for (const p of placements) {
    const a = info[p.assetPath];
    const f = a?.footprint;
    if (!f) continue;
    const [x, y] = toMap(p, sizeOf(a), grid, [f.x, f.y]);
    out.push({ x, y, r: f.r * cellOf(grid) * p.scale });
  }
  return out;
}

/** A ground class in a circle on the map (px). */
export interface GroundDisc extends Disc {
  readonly ground: GroundClass;
}

/** The ground placed assets lay round them (map px). */
export function placementGrounds(placements: readonly Placement[], info: EffectInfo, grid: GridConfig): GroundDisc[] {
  const out: GroundDisc[] = [];
  for (const p of placements) {
    const a = info[p.assetPath];
    const t = a?.terrain;
    if (!t) continue;
    const [x, y] = toMap(p, sizeOf(a), grid, [t.x, t.y]);
    out.push({ x, y, r: t.r * cellOf(grid) * p.scale, ground: t.ground });
  }
  return out;
}

/** Where a ground circle holds fully (a share of its radius); outside it fades to nothing at the edge. */
const FULL = 0.6;
const GROUND: readonly PointChannel[] = ['ground1Class', 'ground1Weight', 'ground2Class', 'ground2Weight'];

/**
 * `blocks` with each circle's class laid in: full in its middle, fading out to its edge; a class
 * there before stays as the second where the circle fades. Blocks no circle reaches stay the same
 * objects; none to lay gives `blocks` itself.
 */
export function withGroundDiscs(blocks: ReadonlyMap<string, RasterBlock>, discs: readonly GroundDisc[], grid: GridConfig): ReadonlyMap<string, RasterBlock> {
  if (!discs.length) return blocks;
  // Every channel's edits by block, in the order the circles come (a later one lies over an earlier).
  const out = new Map(blocks);
  for (const d of discs) {
    const c = toCellSpace(grid, d);
    const rc = d.r / grid.cellWidth;
    const id = classId(d.ground);
    const edits = new Map<string, Map<PointChannel, [number, number, number][]>>();
    for (let py = Math.floor((c.y - rc) * SUBDIVISIONS); py <= Math.ceil((c.y + rc) * SUBDIVISIONS); py++) {
      for (let px = Math.floor((c.x - rc) * SUBDIVISIONS); px <= Math.ceil((c.x + rc) * SUBDIVISIONS); px++) {
        const dist = Math.hypot(px / SUBDIVISIONS - c.x, py / SUBDIVISIONS - c.y);
        if (dist >= rc) continue;
        const t = Math.min(1, (rc - dist) / (rc * (1 - FULL)));
        const w = Math.round(255 * t * t * (3 - 2 * t));
        if (!w) continue;
        const key = blockKeyOf(px, py);
        const { x, y } = localPoint(px, py);
        const b = out.get(key) ?? newBlock();
        const c1 = pointAt(b, 'ground1Class', x, y);
        const w1 = pointAt(b, 'ground1Weight', x, y);
        let next: [number, number, number, number];
        if (w === 255) next = [id, 255, 0, 0];
        else if (c1 === id) next = [id, Math.max(w, w1), pointAt(b, 'ground2Class', x, y), Math.min(pointAt(b, 'ground2Weight', x, y), 255 - Math.max(w, w1))];
        else next = [id, w, c1, Math.min(w1, 255 - w)];
        let byChannel = edits.get(key);
        if (!byChannel) edits.set(key, (byChannel = new Map(GROUND.map((ch) => [ch, []]))));
        GROUND.forEach((ch, i) => byChannel!.get(ch)!.push([x, y, next[i]!]));
      }
    }
    for (const [key, byChannel] of edits) {
      let b = out.get(key) ?? newBlock();
      for (const [ch, list] of byChannel) b = withPoints(b, ch, list);
      out.set(key, b);
    }
  }
  return out;
}

/** The sound sources placed assets bring, by placement id (`<id>:sound`), at the footprint's middle. */
export function placementSounds(placements: readonly Placement[], info: EffectInfo): SoundSource[] {
  const out: SoundSource[] = [];
  for (const p of placements) {
    const s = info[p.assetPath]?.sound;
    if (!s) continue;
    out.push({ id: `${p.id}:sound`, sound: s.sound, x: p.x, y: p.y, radiusFt: s.radiusFt, volume: s.volume, fade: s.fade, ...(p.layer ? { layer: p.layer } : {}), ...(p.storey ? { storey: p.storey } : {}) });
  }
  return out;
}

/** How far a shadow falls per foot of height, in cells per cell: low, as the sun stands high over the table. */
const SHADOW_PER_FOOT = 0.15;

/**
 * Where a placed asset's shadow lies from it (map px): away from the light (`lightAngle`, degrees),
 * longer for higher things and the lower the sun stands (`sunElevation`, degrees; E-97).
 */
export function placementShadow(a: Readonly<Partial<Effects>>, scale: number, grid: GridConfig, lightAngle: number, sunElevation = 50): { dx: number; dy: number } | null {
  if (!a.shadow) return null;
  // As long as at the default sun (50°), longer as it sinks – at most four times (a long evening shadow).
  const low = Math.min(4, Math.tan((50 * Math.PI) / 180) / Math.tan((Math.max(5, sunElevation) * Math.PI) / 180));
  const len = (a.shadow.heightFt / grid.feetPerCell) * SHADOW_PER_FOOT * cellOf(grid) * scale * low;
  const r = (lightAngle * Math.PI) / 180;
  return { dx: Math.cos(r) * len, dy: Math.sin(r) * len };
}

/** FNV-1a of a text: the same on every machine. */
function textHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** How many steps a tint range has: each step is a picture of its own on the GPU, shared by every placement on it. */
const HUE_STEPS = 5;
const VALUE_STEPS = 3;

/**
 * A placement's own tint within the asset's range, picked by its id (the same on every machine):
 * one of a few steps, so a forest of stamped trees shares a handful of tinted pictures.
 */
export function placementTint(id: string, tint: AssetSidecar['tint']): { hue: number; value: number } | null {
  if (!tint) return null;
  const pick = ([lo, hi]: readonly [number, number], steps: number, seed: string) => lo + ((textHash(`${id}${seed}`) % steps) / (steps - 1)) * (hi - lo);
  return { hue: Math.round(pick(tint.hue, HUE_STEPS, ':hue') * 10) / 10, value: Math.round(pick(tint.value, VALUE_STEPS, ':value') * 1000) / 1000 };
}

/** What a place offers an asset (`placeOn`, `requires`). */
export interface SiteFacts {
  readonly water: boolean;
  /** Dry, within a cell of water. */
  readonly shore: boolean;
  /** Within a cell of a cliff's top or foot. */
  readonly cliffTop: boolean;
  readonly cliffFoot: boolean;
  /** Within half a cell of a wall line. */
  readonly wall: boolean;
  readonly biome: TerrainBiome | null;
  /** The painted class holding most; none: Auto. */
  readonly ground: GroundClass | null;
  /** Rise over run of the fine height. */
  readonly slope: number;
}

/** Steeper than this is not level ground. */
const FLAT_SLOPE = 0.25;

/** Whether an asset may stand at a place: one of its `placeOn`, and all it `requires`. */
export function placementFits(a: Readonly<Pick<Partial<Effects>, 'placeOn' | 'requires'>>, s: SiteFacts): boolean {
  if (a.placeOn) {
    const on = { ground: !s.water, water: s.water, shore: s.shore && !s.water, cliffTop: s.cliffTop, cliffFoot: s.cliffFoot, wall: s.wall };
    if (!a.placeOn.some((p) => on[p])) return false;
  }
  const r = a.requires;
  if (!r) return true;
  if (r.biomes?.length && !(s.biome && r.biomes.includes(s.biome))) return false;
  if (r.grounds?.length && !(s.ground && r.grounds.includes(s.ground))) return false;
  if (r.flat && (s.slope > FLAT_SLOPE || s.cliffTop || s.cliffFoot)) return false;
  return true;
}
