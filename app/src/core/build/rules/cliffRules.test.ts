import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from '../../grid';
import { emptyTerrain, setPoints, shownStack } from '../terrain/state';
import { cliffLines } from '../terrain/cliffs';
import { blockFields } from './fields';
import { ruleSetSchema } from './schema';
import { cliffObjects, type CliffRun } from './cliffRules';

/** Rules along cliffs (E-94, Teil B §13.3): hanging over the face, talus at the foot. */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 };
const RULES = ruleSetSchema.parse({
  version: 1,
  biome: 'temperate',
  rules: [
    { id: 'temperate.ivy', type: 'hanging', layer: 'small', group: 'bushes', density: 0.8, spacing: 1, hang: [0.4, 0.8], cliff: { dropFt: { min: 10 } }, assets: { tags: ['ivy'] } },
    { id: 'temperate.scree', type: 'talus', layer: 'small', group: 'stones', density: 0.8, spacing: 1, reach: 1.5, assets: { tags: ['stones'] } },
  ],
});
const ASSETS = [{ id: 'ivy', tags: ['ivy'], cells: 0.8 }, { id: 'scree', tags: ['stones'], cells: 0.4 }];

/** A plateau of step `steps` on the left (points 0–40), its cliff running down the middle (x ≈ 1012 px). */
function setup(steps: number) {
  const pts: [number, number, number][] = [];
  for (let y = 0; y <= 127; y++) for (let x = 0; x <= 40; x++) pts.push([x, y, steps]);
  const blocks = shownStack(setPoints(emptyTerrain(['temperate']), 'map', 'step', pts), 'map', []);
  const source = { blocks, missingIsUnknown: false };
  const runs: CliffRun[] = cliffLines(source, { grid, noiseCells: 0 }).map((l) => ({ points: l.points, closed: l.closed, dropFt: l.drop * 10, width: 45 * l.drop }));
  const kept = new Map<string, ReturnType<typeof blockFields>>();
  const fieldsOf = (x: number, y: number) => {
    const k = `${x}_${y}`;
    let f = kept.get(k);
    if (!f) kept.set(k, (f = blockFields(x, y, blocks, { stepFt: 10, feetPerCell: 5 })));
    return f;
  };
  const ctx = { blocks, grid, palette: ['temperate' as const], rules: new Map([['temperate' as const, RULES]]), assets: ASSETS, seed: 3, fieldsOf };
  return { ctx, runs };
}

describe('rules along cliffs', () => {
  it('ivy hangs from the top edge down the face, as far as the rule says of its height; scree lies beyond the foot', () => {
    const { ctx, runs } = setup(2);
    expect(runs.length).toBeGreaterThan(0);
    // Those along the cliff down the middle (the plateau's other edges lie at the block's edges).
    const middle = (o: { x: number; y: number }) => o.x > 800 && o.x < 1400 && o.y > 300 && o.y < 2900;
    const objects = cliffObjects(ctx, runs).filter(middle);
    const ivy = objects.filter((o) => o.rule === 'temperate.ivy');
    const scree = objects.filter((o) => o.rule === 'temperate.scree');
    expect(ivy.length).toBeGreaterThan(5);
    expect(scree.length).toBeGreaterThan(5);
    for (const o of ivy) {
      expect(Math.abs(o.x - 1012.5)).toBeLessThan(5);
      expect(o.hang!.length).toBeGreaterThanOrEqual(90 * 0.4 - 1e-6);
      expect(o.hang!.length).toBeLessThanOrEqual(90 * 0.8 + 1e-6);
    }
    // The lower side is to the right: beyond the band (90 px) and within its reach.
    for (const o of scree) {
      expect(o.x).toBeGreaterThan(1012.5 + 90 - 20);
      expect(o.x).toBeLessThan(1012.5 + 90 + 150 + 20);
    }
    expect(cliffObjects(ctx, runs).filter(middle)).toEqual(objects);
  });

  it('a cliff lower than the rule asks for has no ivy', () => {
    const { ctx, runs } = setup(1);
    expect(cliffObjects(ctx, runs.map((r) => ({ ...r, dropFt: 5 }))).some((o) => o.rule === 'temperate.ivy')).toBe(false);
  });
});
