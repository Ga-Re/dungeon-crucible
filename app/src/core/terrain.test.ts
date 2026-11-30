import { describe, expect, it } from 'vitest';
import { copyTerrain, emptyTerrain, fillTerrain, paintTerrain, slotInUse, terrainSize, TERRAIN_TEXELS_PER_CELL, weightAt } from './terrain';

/** The painted ground (E-102, DC-146): weights per slot, as Dungeondraft's terrain brush. */
const centre = (t: { width: number }, x: number, y: number) => y * t.width + x;
const sum = (t: ReturnType<typeof emptyTerrain>, i: number) => Array.from({ length: 8 }, (_, k) => weightAt(t, k, i)).reduce((a, b) => a + b, 0);

describe('the size of the weights', () => {
  it('eight texels per cell, rounded up; never empty', () => {
    expect(terrainSize(1400, 700, 140)).toEqual({ width: 10 * TERRAIN_TEXELS_PER_CELL, height: 5 * TERRAIN_TEXELS_PER_CELL });
    expect(terrainSize(150, 10, 140)).toEqual({ width: 9, height: 1 });
    expect(terrainSize(0, 0, 140)).toEqual({ width: 1, height: 1 });
  });
});

describe('empty and filled', () => {
  it('empty: no slot anywhere (the picture shows); filled: one slot full everywhere, the others nothing', () => {
    const e = emptyTerrain(4, 3);
    expect(e.a).toHaveLength(48);
    for (let k = 0; k < 8; k++) expect(slotInUse(e, k)).toBe(false);
    const f = emptyTerrain(4, 3, 5);
    for (let i = 0; i < 12; i++) expect(weightAt(f, 5, i)).toBe(255);
    expect([0, 1, 2, 3, 4, 6, 7].some((k) => slotInUse(f, k))).toBe(false);
  });

  it('"Fill" replaces whatever was painted', () => {
    const t = emptyTerrain(8, 8, 0);
    paintTerrain(t, 2, { x: 4, y: 4, radius: 3, amount: 1 });
    const f = fillTerrain(t, 1);
    expect(slotInUse(f, 0)).toBe(false);
    expect(slotInUse(f, 2)).toBe(false);
    expect(weightAt(f, 1, centre(f, 4, 4))).toBe(255);
    // A new weights object: the old one (an undo step) stays as it was.
    expect(slotInUse(t, 2)).toBe(true);
  });
});

describe('the brush', () => {
  it('builds up while it rests: the centre first, the rim later; nothing outside the radius', () => {
    const t = emptyTerrain(20, 20);
    const dab = { x: 10, y: 10, radius: 5, amount: 0.3 };
    paintTerrain(t, 0, dab);
    const mid = weightAt(t, 0, centre(t, 10, 10));
    const rim = weightAt(t, 0, centre(t, 13, 10));
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(255);
    expect(rim).toBeLessThan(mid);
    expect(weightAt(t, 0, centre(t, 16, 10))).toBe(0);
    for (let n = 0; n < 40; n++) paintTerrain(t, 0, dab);
    expect(weightAt(t, 0, centre(t, 10, 10))).toBe(255);
    expect(weightAt(t, 0, centre(t, 13, 10))).toBeGreaterThan(rim);
  });

  it('a texture replaces the other: the weights never add up to more than full', () => {
    const t = emptyTerrain(10, 10, 0);
    for (let n = 0; n < 3; n++) paintTerrain(t, 6, { x: 5, y: 5, radius: 4, amount: 0.4 });
    for (let i = 0; i < 100; i++) expect(sum(t, i)).toBeLessThanOrEqual(255);
    expect(weightAt(t, 6, centre(t, 5, 5))).toBeGreaterThan(weightAt(t, 0, centre(t, 5, 5)));
    for (let n = 0; n < 40; n++) paintTerrain(t, 6, { x: 5, y: 5, radius: 4, amount: 0.4 });
    expect(weightAt(t, 0, centre(t, 5, 5))).toBe(0);
    expect(weightAt(t, 6, centre(t, 5, 5))).toBe(255);
  });

  it('without a slot (Alt on a picture map) every slot goes back and the picture shows again', () => {
    const t = emptyTerrain(10, 10, 3);
    for (let n = 0; n < 40; n++) paintTerrain(t, null, { x: 5, y: 5, radius: 3, amount: 0.5 });
    expect(sum(t, centre(t, 5, 5))).toBe(0);
    expect(weightAt(t, 3, centre(t, 0, 0))).toBe(255);
  });

  it('at the map’s edge it paints what is inside; outside the map nothing changes', () => {
    const t = emptyTerrain(6, 6);
    expect(paintTerrain(t, 1, { x: 0, y: 0, radius: 2, amount: 1 })).toBe(true);
    expect(weightAt(t, 1, 0)).toBeGreaterThan(0);
    expect(paintTerrain(t, 1, { x: -10, y: -10, radius: 2, amount: 1 })).toBe(false);
  });

  it('says whether anything changed: painting a full slot again is no change', () => {
    const t = emptyTerrain(6, 6, 2);
    expect(paintTerrain(t, 2, { x: 3, y: 3, radius: 2, amount: 1 })).toBe(false);
    expect(paintTerrain(t, 4, { x: 3, y: 3, radius: 2, amount: 1 })).toBe(true);
  });

  it('slots 5–8 shared by a copy stay untouched while slots 1–4 are painted or erased', () => {
    const t = emptyTerrain(6, 6, 0);
    const c = copyTerrain(t, true);
    expect(c.b).toBe(t.b);
    paintTerrain(c, 2, { x: 3, y: 3, radius: 2, amount: 1 });
    paintTerrain(c, null, { x: 3, y: 3, radius: 2, amount: 1 });
    expect(t.b.every((v) => v === 0)).toBe(true);
  });

  it('a copy is its own: painting the copy leaves the original (undo)', () => {
    const t = emptyTerrain(6, 6, 0);
    const c = copyTerrain(t);
    paintTerrain(c, 1, { x: 3, y: 3, radius: 2, amount: 1 });
    expect(slotInUse(t, 1)).toBe(false);
    expect(slotInUse(c, 1)).toBe(true);
  });
});
