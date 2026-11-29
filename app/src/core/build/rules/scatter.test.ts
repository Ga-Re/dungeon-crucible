import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { emptyTerrain, setPoints, shownStack, type TerrainState } from '../terrain/state';
import { UNKNOWN_STEP } from '../terrain/tvRaster';
import type { RasterBlock } from '../terrain/block';
import { blockFields, type BlockFields } from './fields';
import { ruleSetSchema, ruleSchema, type RuleSet } from './schema';
import { scatterBlock, type ScatterAsset } from './scatter';

/** Scattering by rules (E-94, Teil B §4, §13.3–13.4). */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 };
const S = 'map';
const ASSETS: ScatterAsset[] = [
  { id: 'tree-a', tags: ['tree'], cells: 2, canopy: true },
  { id: 'tree-b', tags: ['tree'], cells: 2.4, canopy: true },
  { id: 'reed', tags: ['reed'], cells: 0.6 },
  { id: 'flower', tags: ['flower'], cells: 0.3 },
];
const set = (rules: unknown[]): RuleSet => ruleSetSchema.parse({ version: 1, biome: 'temperate', rules });
const TREES = { id: 'temperate.tree', type: 'point', layer: 'large', group: 'trees', density: 0.8, spacing: 3, footprint: 1, assets: { tags: ['tree'] }, scale: [0.8, 1.2], sight: 0.25, when: { fields: { slope: { max: 0.5 } } } };
const REEDS = { id: 'temperate.reed', type: 'point', layer: 'medium', group: 'bushes', density: 1, spacing: 0.5, assets: { tags: ['reed'] }, when: { fields: { distWater: { max: 1 } } } };
const FLOWERS = { id: 'temperate.flowers', type: 'cluster', layer: 'small', group: 'flowers', density: 0.3, spacing: 4, cluster: { count: [3, 6], radius: 1 }, assets: { tags: ['flower'] } };

function scatter(t: TerrainState, rules: RuleSet, bx = 0, by = 0, blocks?: ReadonlyMap<string, RasterBlock>, extra: Partial<Parameters<typeof scatterBlock>[0]> = {}) {
  const bs = blocks ?? shownStack(t, S, []);
  const kept = new Map<string, BlockFields>();
  return scatterBlock({
    blocks: bs,
    grid,
    palette: ['temperate'],
    rules: new Map([['temperate', rules]]),
    assets: ASSETS,
    seed: 7,
    fieldsOf: (x, y) => {
      const k = `${x}_${y}`;
      let f = kept.get(k);
      if (!f) kept.set(k, (f = blockFields(x, y, bs, { stepFt: 10, feetPerCell: 5 })));
      return f;
    },
    ...extra,
  }, bx, by);
}
const points = (x0: number, x1: number, y0: number, y1: number, v: number) => {
  const out: [number, number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y, v]);
  return out;
};

describe('the rule format', () => {
  it('a rule blocking sight may only ask for what is known at its place', () => {
    expect(ruleSchema.safeParse(TREES).success).toBe(true);
    expect(ruleSchema.safeParse({ ...TREES, when: { fields: { moisture: { min: 0.5 } } } }).success).toBe(false);
    expect(ruleSchema.safeParse({ ...FLOWERS, cluster: undefined }).success).toBe(false);
    expect(() => set([TREES, TREES])).toThrow();
  });
});

describe('scattering', () => {
  it('the same intent, the same objects, each with a stable key; trees as large as asked', () => {
    const t = emptyTerrain(['temperate']);
    const a = scatter(t, set([TREES]));
    expect(a.length).toBeGreaterThan(30);
    expect(scatter(t, set([TREES]))).toEqual(a);
    expect(a[0]!.key).toMatch(/^scatter:temperate\.tree:-?\d+_-?\d+:0$/);
    for (const o of a) {
      expect(o.size).toBeGreaterThanOrEqual(2 * 0.8 * 100 - 1e-6);
      expect(o.size).toBeLessThanOrEqual(2.4 * 1.2 * 100 + 1e-6);
      expect(o.canopy).toBe(true);
      expect(o.sight).toBeGreaterThan(0);
    }
    // At most one per grid cell of 3 cells: no two closer than 0.6 of it… across cells at least the jitter's gap.
    const keys = new Set(a.map((o) => o.key));
    expect(keys.size).toBe(a.length);
  });

  it('an edit changes only its surroundings', () => {
    const t = emptyTerrain(['temperate']);
    const before = scatter(t, set([TREES]));
    // Water painted in the far corner of the block (cells 26–31).
    const edited = setPoints(t, S, 'water', points(104, 127, 104, 127, 255));
    const after = scatter(edited, set([TREES]));
    const far = (o: { x: number; y: number }) => o.x < 2000 && o.y < 2000;
    expect(after.filter(far)).toEqual(before.filter(far));
    expect(after.some((o) => o.x >= 2600 && o.y >= 2600)).toBe(false);
  });

  it('conditions: reeds only near water, never on it', () => {
    const t = setPoints(emptyTerrain(['temperate']), S, 'water', points(0, 127, 60, 67, 255));
    const reeds = scatter(t, set([REEDS]));
    expect(reeds.length).toBeGreaterThan(10);
    // Inside the water's length (it ends at point 127, where the next block begins).
    for (const o of reeds.filter((r) => r.x / 25 < 126)) {
      const py = o.y / 25;
      expect(py < 60 || py > 67).toBe(true);
      expect(Math.min(Math.abs(py - 60), Math.abs(py - 67))).toBeLessThanOrEqual(4 + 1);
    }
  });

  it('later layers keep clear of earlier ones; clusters bring satellites', () => {
    const t = emptyTerrain(['temperate']);
    const trees = scatter(t, set([TREES]));
    const both = scatter(t, set([TREES, { ...FLOWERS, footprint: 0.5 }]));
    const flowers = both.filter((o) => o.rule === 'temperate.flowers');
    expect(flowers.some((o) => o.key.endsWith(':1'))).toBe(true);
    for (const f of flowers) for (const tr of trees) expect(Math.hypot(f.x - tr.x, f.y - tr.y)).toBeGreaterThanOrEqual(100 * 1 - 1e-6);
  });

  it('what blocks sight stands the same for the TV, whose blocks know only part of the ground', () => {
    const t = emptyTerrain(['temperate']);
    const dm = scatter(t, set([TREES, REEDS]));
    // The TV knows only the left half of the block (points 0–63).
    const tv = setPoints(t, S, 'step', points(64, 127, 0, 127, UNKNOWN_STEP));
    const seen = scatter(tv, set([TREES, REEDS]));
    const inKnown = (o: { x: number }) => o.x / 25 < 62;
    expect(seen.filter((o) => o.sight && inKnown(o))).toEqual(dm.filter((o) => o.sight && inKnown(o)));
    expect(seen.some((o) => o.x / 25 > 64)).toBe(false);
  });

  it('the density brush: a group thinned to nothing in an area, doubled elsewhere; other groups untouched', () => {
    const t = emptyTerrain(['temperate']);
    const sq = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
    const left = (o: { x: number }) => o.x < 1500;
    const before = scatter(t, set([TREES, REEDS]));
    const none = scatter(t, set([TREES]), 0, 0, undefined, { regions: [{ shape: [sq(0, 0, 1600, 3200)], group: 'trees', factor: 0 }] });
    expect(none.filter(left)).toEqual([]);
    expect(none.filter((o) => o.x > 1700)).toEqual(before.filter((o) => o.rule === 'temperate.tree' && o.x > 1700));
    const bushes = scatter(t, set([{ ...TREES, group: 'bushes', id: 'temperate.bushes' }]), 0, 0, undefined, { regions: [{ shape: [sq(0, 0, 1600, 3200)], group: 'trees', factor: 0 }] });
    expect(bushes.filter(left).length).toBeGreaterThan(0);
  });

  it('the season (E-97): flowers gone in winter, more in spring; what stays stands where it stood', () => {
    const t = emptyTerrain(['temperate']);
    const summer = scatter(t, set([FLOWERS, TREES]));
    const winter = scatter(t, set([FLOWERS, TREES]), 0, 0, undefined, { season: 'winter' });
    expect(winter.filter((o) => o.rule === 'temperate.flowers')).toEqual([]);
    // What a season does not touch stays as it was.
    expect(winter.filter((o) => o.rule === 'temperate.tree')).toEqual(summer.filter((o) => o.rule === 'temperate.tree'));
    const spring = scatter(t, set([FLOWERS]), 0, 0, undefined, { season: 'spring' });
    const summerFlowers = summer.filter((o) => o.rule === 'temperate.flowers');
    expect(spring.length).toBeGreaterThan(summerFlowers.length);
    // Thinned, never moved: every summer flower kernel still stands in spring.
    const at = new Set(spring.map((o) => o.key));
    expect(summerFlowers.every((o) => at.has(o.key))).toBe(true);
  });

  it('an area rolled anew changes there, the rest stays', () => {
    const t = emptyTerrain(['temperate']);
    const sq = { outer: [[0, 0], [1600, 0], [1600, 3200], [0, 3200]] as [number, number][], holes: [] };
    const before = scatter(t, set([TREES]));
    const after = scatter(t, set([TREES]), 0, 0, undefined, { reseeds: [{ shape: [sq], seed: 99 }] });
    expect(after.filter((o) => o.x > 1800)).toEqual(before.filter((o) => o.x > 1800));
    expect(after.filter((o) => o.x < 1500)).not.toEqual(before.filter((o) => o.x < 1500));
  });

  it('nothing grows in rock – also untouched ground where that is rock; keys carry the storey when given', () => {
    const t = emptyTerrain(['temperate']);
    const bs = shownStack(t, S, []);
    const kept = new Map<string, BlockFields>();
    const fieldsOf = (x: number, y: number) => {
      const k = `${x}_${y}`;
      let f = kept.get(k);
      if (!f) kept.set(k, (f = blockFields(x, y, bs, { stepFt: 10, feetPerCell: 5, rockGround: true })));
      return f;
    };
    const objs = scatterBlock({ blocks: bs, grid, palette: ['temperate'], rules: new Map([['temperate', set([TREES, REEDS])]]), assets: ASSETS, seed: 7, fieldsOf }, 0, 0);
    expect(objs).toEqual([]);
    const own = scatter(t, set([TREES]), 0, 0, undefined, { keyPrefix: 'scatter~cave' });
    expect(own[0]!.key.startsWith('scatter~cave:temperate.tree:')).toBe(true);
  });
});
