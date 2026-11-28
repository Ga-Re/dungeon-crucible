/**
 * The sound of water (E-72, E-93, Teil B §12.3): derived sound sources in the existing engine,
 * each with a fixed key from where it is, so a scene can find it again – a waterfall at the middle
 * of its fall, as loud as it is high and wide; a brook as points along it, every few cells, louder
 * the faster it runs; a lake quietly at its middle. Ice and dried-up beds are silent. Map px. Pure.
 */
import { fromCellSpace, type GridConfig } from '../../grid';
import type { SoundSource } from '../../scene';
import { SUBDIVISIONS } from './block';
import type { FoundWater, Waterfall } from './water';

/** The keys of derived water sounds start so (E-72: `water~fall~3_7`). */
export const WATER_SOUND = 'water~';
/** How far apart (cells) a brook's sources lie. */
const BROOK_CELLS = 6;
/** The fewest support points a piece of brook, or a lake, needs to be heard. */
const MIN_POINTS = 12;

export function waterSounds(found: FoundWater, falls: readonly Waterfall[], grid: GridConfig, stepFt: number): SoundSource[] {
  const out: SoundSource[] = [];
  const cellOf = (p: { x: number; y: number }) => {
    const c = fromCellSpace(grid, { x: 0, y: 0 });
    return `${Math.floor((p.x - c.x) / grid.cellWidth)}_${Math.floor((p.y - c.y) / grid.cellHeight)}`;
  };
  const px = (x: number, y: number) => fromCellSpace(grid, { x: x / SUBDIVISIONS, y: y / SUBDIVISIONS });
  const seen = new Set<string>();
  const add = (s: SoundSource) => {
    if (seen.has(s.id)) return;
    seen.add(s.id);
    out.push(s);
  };
  for (const f of falls) {
    const mid = f.points[Math.floor(f.points.length / 2)]!;
    let length = 0;
    for (let i = 1; i < f.points.length; i++) length += Math.hypot(f.points[i]!.x - f.points[i - 1]!.x, f.points[i]!.y - f.points[i - 1]!.y);
    const dropFt = f.drop * stepFt;
    const loud = (dropFt / 10) * (length / grid.cellWidth);
    add({ id: `${WATER_SOUND}fall~${cellOf(mid)}`, sound: 'builtin:waterfall', x: mid.x, y: mid.y, radiusFt: 30 + 10 * Math.min(5, dropFt / 10), volume: Math.min(1, 0.35 + 0.1 * loud), fade: true });
  }
  for (const b of found.bodies) {
    if (b.kind === 'frozen' || b.kind === 'dry') continue;
    const points = found.points(b.index);
    if (points.length < MIN_POINTS) continue;
    if (!b.flowing) {
      const [sx, sy] = points.reduce(([ax, ay], [x, y]) => [ax + x, ay + y], [0, 0]);
      const at = px(sx / points.length, sy / points.length);
      add({ id: `${WATER_SOUND}lake~${cellOf(at)}`, sound: 'builtin:brook', x: at.x, y: at.y, radiusFt: 15, volume: 0.12, fade: true });
      continue;
    }
    // A brook: its points by squares of BROOK_CELLS, a source at the middle of each.
    const side = BROOK_CELLS * SUBDIVISIONS;
    const pieces = new Map<string, { x: number; y: number; n: number; speed: number }>();
    for (const [x, y] of points) {
      // Keyed by the cell its square starts at, as the other sounds are by cell.
      const k = `${Math.floor(x / side) * BROOK_CELLS}_${Math.floor(y / side) * BROOK_CELLS}`;
      const p = pieces.get(k) ?? { x: 0, y: 0, n: 0, speed: 0 };
      p.x += x;
      p.y += y;
      p.n++;
      p.speed += found.flow(x, y)?.[2] ?? 0;
      pieces.set(k, p);
    }
    for (const [k, p] of pieces) {
      if (p.n < MIN_POINTS) continue;
      const at = px(p.x / p.n, p.y / p.n);
      add({ id: `${WATER_SOUND}brook~${k}`, sound: 'builtin:brook', x: at.x, y: at.y, radiusFt: 20, volume: Math.min(0.8, 0.25 + 0.4 * (p.speed / p.n)), fade: true });
    }
  }
  return out;
}
