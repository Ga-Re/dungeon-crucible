import { describe, expect, it } from 'vitest';
import { emptyTerrain, setPoints, shownStack, type TerrainState } from '../terrain/state';
import { RELIEF_PER_FT } from '../terrain/heightTool';
import { GROUND_CLASSES } from '../terrain/groundTool';
import { blockGround } from '../terrain/groundSample';
import { blockFields } from './fields';
import { ruleSetSchema } from './schema';
import { autoGroundAt } from './autoGround';

/** Auto ground by the fields (E-94, Teil B §13.1). */
const S = 'map';
const EARTH = GROUND_CLASSES.indexOf('earth') + 1;
const MOSS = GROUND_CLASSES.indexOf('moss') + 1;
const RULES = ruleSetSchema.parse({
  version: 1,
  biome: 'temperate',
  rules: [],
  auto: [
    { class: 'earth', when: { fields: { slope: { min: 0.6, soft: 0.2 } } } },
    { class: 'moss', when: { fields: { moisture: { min: 0.6, soft: 0.1 } } }, strength: 0.8 },
  ],
});
const ctx = (t: TerrainState) => {
  const blocks = shownStack(t, S, []);
  const kept = new Map<string, ReturnType<typeof blockFields>>();
  const fieldsOf = (x: number, y: number) => {
    const k = `${x}_${y}`;
    let f = kept.get(k);
    if (!f) kept.set(k, (f = blockFields(x, y, blocks, { stepFt: 10, feetPerCell: 5 })));
    return f;
  };
  return { blocks, palette: ['temperate' as const], rules: new Map([['temperate' as const, RULES]]), fieldsOf };
};
const points = (x0: number, x1: number, y0: number, y1: number, v: (x: number, y: number) => number) => {
  const out: [number, number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y, v(x, y)]);
  return out;
};

describe('auto ground', () => {
  it('steep ground turns into earth, wet ground into moss, level dry ground stays Auto', () => {
    // A steep ramp (5 ft per cell, slope 1) in columns 0–40; water at columns 100–127.
    let t = setPoints(emptyTerrain(['temperate']), S, 'relief', points(0, 40, 0, 127, (x) => Math.round((40 - x) * 1.25 * RELIEF_PER_FT)));
    t = setPoints(t, S, 'water', points(100, 127, 0, 127, () => 255));
    const c = ctx(t);
    expect(autoGroundAt(c, 20, 60).get(EARTH)).toBeCloseTo(1, 5);
    expect(autoGroundAt(c, 98, 60).get(MOSS)).toBeCloseTo(0.8, 5);
    expect(autoGroundAt(c, 70, 60).size).toBe(0);
  });

  it('the ground drawing takes them out of the Auto share, after the painted classes', () => {
    let t = setPoints(emptyTerrain(['temperate']), S, 'relief', points(0, 40, 0, 127, (x) => Math.round((40 - x) * 1.25 * RELIEF_PER_FT)));
    // Grass painted at half strength over the ramp's upper rows.
    t = setPoints(t, S, 'ground1Class', points(0, 40, 0, 30, () => GROUND_CLASSES.indexOf('grass') + 1));
    t = setPoints(t, S, 'ground1Weight', points(0, 40, 0, 30, () => 128));
    const c = ctx(t);
    const g = blockGround(0, 0, c.blocks, (px, py) => autoGroundAt(c, px, py));
    const earth = g.classes.get(EARTH)!;
    const at = (x: number, y: number) => earth[(y * 129 + x) * 4]!;
    expect(at(20, 60)).toBe(255);
    expect(at(20, 10)).toBe(127);
    expect(blockGround(0, 0, c.blocks).classes.has(EARTH)).toBe(false);
  });
});
