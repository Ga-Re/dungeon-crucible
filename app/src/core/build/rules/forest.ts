/**
 * Forests (E-94, Teil B §13.3 `canopy`, S8): where crowns stand close – at least `FOREST_NEIGHBOURS`
 * within `FOREST_CELLS` –, they grow to a closed canopy (larger, so they merge) and a soft shadow
 * lies under the forest, darker inside than at its edge. The forest's sound (birds, wind in the
 * leaves) comes from the middle of each forest (E-72), keyed by where it is. Pure.
 */
import type { GridConfig } from '../../grid';
import type { SoundSource } from '../../scene';
import type { Placed } from './scatter';

/** How near (cells) crowns count as one forest, and how many it takes. */
export const FOREST_CELLS = 3.5;
export const FOREST_NEIGHBOURS = 3;
/** How much larger a crown in a forest grows. */
const CROWN_GROWTH = 1.3;

/** `byBlock` with crowns in a forest grown and marked (`forest`); the same arrays where none is. */
export function withForests(byBlock: ReadonlyMap<string, readonly Placed[]>, grid: GridConfig): ReadonlyMap<string, readonly Placed[]> {
  const crowns = [...byBlock.values()].flat().filter((o) => o.canopy);
  if (crowns.length <= FOREST_NEIGHBOURS) return byBlock;
  const reach = FOREST_CELLS * grid.cellWidth;
  // A coarse grid of the crowns, so neighbours are found without comparing all with all.
  const bucket = new Map<string, Placed[]>();
  const keyOf = (x: number, y: number) => `${Math.floor(x / reach)}_${Math.floor(y / reach)}`;
  for (const c of crowns) {
    const k = keyOf(c.x, c.y);
    bucket.set(k, [...(bucket.get(k) ?? []), c]);
  }
  const inForest = new Set<string>();
  for (const c of crowns) {
    const bx = Math.floor(c.x / reach);
    const by = Math.floor(c.y / reach);
    let n = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        for (const o of bucket.get(`${bx + dx}_${by + dy}`) ?? []) if (o !== c && Math.hypot(o.x - c.x, o.y - c.y) <= reach) n++;
    if (n >= FOREST_NEIGHBOURS) inForest.add(c.key);
  }
  if (!inForest.size) return byBlock;
  const out = new Map<string, readonly Placed[]>();
  for (const [k, objects] of byBlock) {
    const mine = objects.filter((o) => inForest.has(o.key)).map((o) => o.key);
    if (!mine.length) {
      out.set(k, objects);
      continue;
    }
    // The same array again for the same objects and forest: the drawing keeps its sprites (and its bakes).
    const sig = mine.join('|');
    const kept = grown.get(objects);
    if (kept?.sig === sig) {
      out.set(k, kept.out);
      continue;
    }
    const next = objects.map((o) => (inForest.has(o.key) ? { ...o, size: o.size * CROWN_GROWTH, forest: true } : o));
    grown.set(objects, { sig, out: next });
    out.set(k, next);
  }
  return out;
}

const grown = new WeakMap<readonly Placed[], { sig: string; out: readonly Placed[] }>();

/** The sound of each forest (E-72): one source at the middle of every group of forest crowns, keyed by its cell. */
export function forestSounds(byBlock: ReadonlyMap<string, readonly Placed[]>, grid: GridConfig): SoundSource[] {
  const forest = [...byBlock.values()].flat().filter((o) => o.forest);
  const reach = FOREST_CELLS * grid.cellWidth * 1.5;
  const groups: Placed[][] = [];
  for (const o of forest) {
    const g = groups.find((gr) => gr.some((x) => Math.hypot(x.x - o.x, x.y - o.y) <= reach));
    if (g) g.push(o);
    else groups.push([o]);
  }
  return groups
    .filter((g) => g.length >= FOREST_NEIGHBOURS + 1)
    .map((g) => {
      const x = g.reduce((s, o) => s + o.x, 0) / g.length;
      const y = g.reduce((s, o) => s + o.y, 0) / g.length;
      return { id: `scatter~forest~${Math.floor(x / grid.cellWidth)}_${Math.floor(y / grid.cellHeight)}`, sound: 'builtin:forest', x, y, radiusFt: 30 + Math.min(30, g.length * 2), volume: Math.min(0.6, 0.2 + g.length * 0.02), fade: true };
    });
}
