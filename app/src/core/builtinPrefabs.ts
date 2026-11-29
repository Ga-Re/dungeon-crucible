/**
 * The prefabs shipped with the app (E-96): a few of Gemäßigt – a camp, a well, a woodpile, a stone
 * circle – built of built-in objects and a patch of ground. They are written into the library when
 * first placed (DM 2026-11-29), and from then on are the DM's own file. Sparse on purpose: a few
 * things, natural ground (DM's look preferences). Pure.
 */
import { BUILTIN_OBJECT } from './build/rules/assets';
import { classId, type GroundClass } from './build/terrain/groundTool';
import { SUBDIVISIONS } from './build/terrain/block';
import { hashNoise } from './build/variance';
import { PREFAB_VERSION, type Prefab } from './prefab';

export const BUILTIN_PREFABS = ['camp', 'well', 'woodpile', 'stone-circle'] as const;
export type BuiltinPrefab = (typeof BUILTIN_PREFABS)[number];

const obj = (id: string) => `${BUILTIN_OBJECT}${id}`;
const square = (n: number): Prefab['outline'] => [[[0, 0], [n, 0], [n, n], [0, n]]];

/**
 * A patch of ground: `ground` round (cx, cy) out to `r` cells, its edge ragged by noise and fading
 * over the outer third – only the first ground class is written, the rest of the raster stays.
 */
function groundPatch(ground: GroundClass, cx: number, cy: number, r: number, seed: number): NonNullable<Prefab['raster']> {
  const points: [number, number, number, ...number[]][] = [];
  const reach = Math.ceil((r + 1) * SUBDIVISIONS);
  for (let py = Math.floor(cy * SUBDIVISIONS) - reach; py <= Math.ceil(cy * SUBDIVISIONS) + reach; py++) {
    for (let px = Math.floor(cx * SUBDIVISIONS) - reach; px <= Math.ceil(cx * SUBDIVISIONS) + reach; px++) {
      const x = px / SUBDIVISIONS;
      const y = py / SUBDIVISIONS;
      // The edge wanders in a few soft waves round the circle, and a little from point to point: no perfect circle.
      const angle = Math.atan2(y - cy, x - cx);
      const wander = 0.14 * Math.sin(3 * angle + seed) + 0.08 * Math.sin(5 * angle + seed * 2.3) + (hashNoise(px, py, seed) - 0.5) * 0.08;
      const edge = r * (1 + wander) - Math.hypot(x - cx, y - cy);
      if (edge <= 0) continue;
      const t = Math.min(1, edge / (r / 3));
      points.push([px, py, Math.round(edge * 100) / 100, classId(ground), Math.round(255 * t * t * (3 - 2 * t))]);
    }
  }
  return { channels: ['ground1Class', 'ground1Weight'], points, cells: [] };
}

let n = 0;
const asset = (id: string, x: number, y: number, rotation = 0, scale = 1): Prefab['assets'][number] => ({ id: `a${++n}`, assetPath: obj(id), x, y, rotation, scale });

/** A shipped prefab, named `name` (translated by the caller). */
export function builtinPrefab(which: BuiltinPrefab, name: string): Prefab {
  n = 0;
  const base = { kind: 'prefab', schemaVersion: PREFAB_VERSION, name, featherCells: 0, params: {} } as const;
  switch (which) {
    case 'camp':
      // A fire on trampled earth, two logs to sit on, a bedroll.
      return { ...base, outline: square(6), raster: groundPatch('earth', 3, 3, 2.4, 11), assets: [asset('campfire', 3, 3), asset('log', 3.1, 1.35, 4), asset('log', 4.6, 3.9, 64), asset('bedroll', 1.4, 3.7, 82)] };
    case 'well':
      return { ...base, outline: square(4), raster: groundPatch('gravel', 2, 2, 1.8, 23), assets: [asset('well', 2, 2)] };
    case 'woodpile':
      // A woodpile with a chopping block beside it.
      return { ...base, outline: square(3), raster: groundPatch('earth', 1.5, 1.5, 1.3, 37), assets: [asset('woodpile', 1.4, 1.3), asset('stump', 2.35, 2.25)] };
    case 'stone-circle': {
      // Seven stones on a ring, a little irregular; the grass stays as it is.
      const stones = Array.from({ length: 7 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2 + (hashNoise(i, 3, 51) - 0.5) * 0.3;
        const r = 2.9 + (hashNoise(i, 7, 51) - 0.5) * 0.4;
        return asset('standing-stone', 4 + Math.cos(a) * r, 4 + Math.sin(a) * r, Math.round(hashNoise(i, 9, 51) * 360), 0.85 + hashNoise(i, 11, 51) * 0.3);
      });
      return { ...base, outline: square(8), assets: stones };
    }
  }
}
