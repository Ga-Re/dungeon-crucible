/**
 * Sound sources the map makes of itself (E-72, E-97), next to the water's: wind where the ground
 * stands high and open, a forest where trees stand together, drips in caves, and rain everywhere
 * while it rains. Each source has a fixed key from where it is (`wind~<block>`, `forest~<group>`,
 * `drip~<cell>`), so a scene's level for it stays with it. Played like placed sources (walls damp
 * them), never on the TV. Pure.
 */
import { fromCellSpace, toCellSpace, type GridConfig } from './grid';
import type { SoundSource } from './scene';
import { BLOCK_POINTS, SUBDIVISIONS, type RasterBlock } from './build/terrain/block';
import type { Mood } from './build/intent';

/** How many steps above the map's usual ground a block's highest must stand for wind (20 ft at 10 ft steps). */
const WIND_RISE = 2;
/** How much of a block the high ground must cover: four cells. */
const WIND_POINTS = 4 * SUBDIVISIONS * SUBDIVISIONS;

/**
 * Wind over the high open ground: per block with high ground, at its middle; louder the higher, and
 * in rain or snow. High against the map's usual ground (its most common step), so a single pit does
 * not make the land around it a height.
 */
export function windSources(blocks: ReadonlyMap<string, RasterBlock>, grid: GridConfig, stepFt: number, weather: Mood['weather']): SoundSource[] {
  const counts = new Map<number, number>();
  const tops: { key: string; bx: number; by: number; top: number; sx: number; sy: number; n: number }[] = [];
  for (const [key, b] of blocks) {
    const steps = b.planes.step;
    let top = -Infinity;
    for (let i = 0; i < steps.length; i++) {
      const v = steps[i]!;
      counts.set(v, (counts.get(v) ?? 0) + 1);
      if (v > top) top = v;
    }
    const [bx, by] = key.split('_').map(Number) as [number, number];
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let i = 0; i < steps.length; i++) {
      if (steps[i] !== top) continue;
      sx += i % BLOCK_POINTS;
      sy += Math.floor(i / BLOCK_POINTS);
      n++;
    }
    tops.push({ key, bx, by, top, sx, sy, n });
  }
  let usual = 0;
  let most = -1;
  for (const [v, n] of counts) {
    if (n > most || (n === most && v < usual)) {
      usual = v;
      most = n;
    }
  }
  const loud = weather === 'rain' || weather === 'snow' ? 1.5 : 1;
  return tops.flatMap((t) => {
    const rise = t.top - usual;
    if (rise < WIND_RISE || t.n < WIND_POINTS) return [];
    const px = t.bx * BLOCK_POINTS + t.sx / t.n;
    const py = t.by * BLOCK_POINTS + t.sy / t.n;
    const at = fromCellSpace(grid, { x: px / SUBDIVISIONS, y: py / SUBDIVISIONS });
    const riseFt = rise * stepFt;
    return [{ id: `wind~${t.key}`, sound: 'builtin:wind', x: at.x, y: at.y, radiusFt: Math.min(80, 20 + riseFt), volume: Math.round(Math.min(0.8, (0.18 + riseFt * 0.006) * loud) * 100) / 100, fade: true }];
  });
}

/** Trees together within this many cells make a forest's sound. */
const FOREST_GROUP_CELLS = 6;
const FOREST_TREES = 3;

/** A forest's sound where three or more trees stand in one group of cells, at their middle. */
export function forestSources(trees: readonly { readonly x: number; readonly y: number }[], grid: GridConfig): SoundSource[] {
  const groups = new Map<string, { x: number; y: number; n: number }>();
  for (const t of trees) {
    const c = toCellSpace(grid, t);
    const key = `${Math.floor(c.x / FOREST_GROUP_CELLS)}_${Math.floor(c.y / FOREST_GROUP_CELLS)}`;
    const g = groups.get(key) ?? { x: 0, y: 0, n: 0 };
    groups.set(key, { x: g.x + t.x, y: g.y + t.y, n: g.n + 1 });
  }
  return [...groups].flatMap(([key, g]) => (g.n < FOREST_TREES ? [] : [{ id: `forest~${key}`, sound: 'builtin:forest', x: g.x / g.n, y: g.y / g.n, radiusFt: 35, volume: Math.round(Math.min(0.6, 0.25 + (g.n - FOREST_TREES) * 0.05) * 100) / 100, fade: true }]));
}

/** Drips in caves: one per cave room of a few cells or more, at a point well inside it. */
export function dripSources(rooms: readonly { readonly style: string; readonly areaCells: number; readonly label: { readonly x: number; readonly y: number } }[], grid: GridConfig): SoundSource[] {
  return rooms.flatMap((r) => {
    if (r.style !== 'cave' || r.areaCells < 4) return [];
    const c = toCellSpace(grid, r.label);
    return [{ id: `drip~${Math.floor(c.x)}_${Math.floor(c.y)}`, sound: 'builtin:drip', x: r.label.x, y: r.label.y, radiusFt: 25, volume: 0.3, fade: true }];
  });
}

/**
 * Rain heard everywhere while it rains (E-97): muffled when everyone listens from inside (`inside`
 * per listener); none underground.
 */
export function rainHearing(weather: Mood['weather'], inside: readonly boolean[], underground: boolean): { gain: number; muffle: number } | null {
  if (weather !== 'rain' || underground) return null;
  return inside.length && inside.every(Boolean) ? { gain: 0.3, muffle: 0.7 } : { gain: 0.55, muffle: 0 };
}

