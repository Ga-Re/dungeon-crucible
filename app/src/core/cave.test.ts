import { describe, expect, it } from 'vitest';
import { anyDug, caveFileData, caveFileName, caveFromFile, computeBand, copyCave, dugAt, emptyCave, paintCave, paintCaveShape } from './cave';

/** The cave's mask (DC-155, E-108). */
describe('the cave mask', () => {
  it('is all rock at first; a dab digs a disc, soft at its rim; Alt fills it back', () => {
    const m = emptyCave(32, 32);
    expect(anyDug(m)).toBe(false);
    expect(caveFileName('eg')).toBe('eg.cave.png');
    expect(paintCave(m, { x: 16.3, y: 16, radius: 4 }, true)).toBe(true);
    expect(dugAt(m, 16, 16)).toBe(255);
    expect(dugAt(m, 0, 0)).toBe(0);
    const rim = dugAt(m, 20, 16);
    expect(rim).toBeGreaterThan(0);
    expect(rim).toBeLessThan(255);
    // Digging again where it is dug changes nothing.
    expect(paintCave(m, { x: 16, y: 16, radius: 2 }, true)).toBe(false);
    paintCave(m, { x: 16, y: 16, radius: 8 }, false);
    expect(anyDug(m)).toBe(false);
  });

  it('a shape digs what lies inside it; a ring inside another is a hole', () => {
    const m = emptyCave(32, 32);
    const square = (a: number, b: number) => [{ x: a, y: a }, { x: b, y: a }, { x: b, y: b }, { x: a, y: b }];
    expect(paintCaveShape(m, [square(4, 28), square(12, 20)], true)).toBe(true);
    expect(dugAt(m, 6, 6)).toBe(255);
    expect(dugAt(m, 16, 16)).toBe(0);
    expect(dugAt(m, 2, 2)).toBe(0);
  });

  it('the rock band reaches its width round what is dug, fading out', () => {
    const m = emptyCave(40, 10);
    paintCaveShape(m, [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]], true);
    computeBand(m, 5);
    const g = (x: number) => m.data[(5 * 40 + x) * 4 + 1]!;
    expect(g(12)).toBe(255);
    expect(g(14)).toBe(255);
    expect(g(15)).toBe(128);
    expect(g(30)).toBe(0);
  });

  it('is written as grey (the band left out) and read back; a copy is its own', () => {
    const m = emptyCave(8, 8);
    paintCave(m, { x: 4, y: 4, radius: 2 }, true);
    computeBand(m, 2);
    const file = caveFileData(m);
    expect(file[1]).toBe(file[0]);
    const back = caveFromFile(8, 8, file);
    expect(dugAt(back, 4, 4)).toBe(255);
    expect(back.data[(4 * 8 + 4) * 4 + 1]).toBe(0);
    const c = copyCave(m);
    paintCave(c, { x: 0, y: 0, radius: 2 }, true);
    expect(dugAt(m, 0, 0)).toBe(0);
  });
});
