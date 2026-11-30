import { describe, expect, it } from 'vitest';
import type { PathLine } from './sidecar';
import { pathMiddle, pathSightWalls, pathStrip, pathWidth, smoothLine } from './pathLines';

/** Paths (E-102, DC-156): a strip along a line of points, corners rounded, ends cut, faded or narrowing. */
const path = (extra: Partial<PathLine> = {}): PathLine => ({ id: 'p1', kind: 'path', texture: 'pack:Pfade/trail.webp', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], ...extra });
const r = (v: number) => Math.round(v * 100) / 100;

describe('the line of a path', () => {
  it('sharp: as drawn; smoothed: the corner rounded, the ends where they were', () => {
    const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(smoothLine(line, 0, false)).toEqual(line);
    const round = smoothLine(line, 1, false);
    expect(round[0]).toEqual({ x: 0, y: 0 });
    expect(round.at(-1)).toEqual({ x: 100, y: 100 });
    expect(round.length).toBeGreaterThan(5);
    // The corner itself is cut off.
    expect(round.some((p) => p.x === 100 && p.y === 0)).toBe(false);
    expect(round.every((p) => p.x <= 100 && p.y >= 0)).toBe(true);
  });

  it('its width: as set, else a cell', () => {
    expect(pathWidth(path(), 70)).toBe(70);
    expect(pathWidth(path({ width: 30 }), 70)).toBe(30);
  });
});

describe('the strip', () => {
  it('two edges, the texture along it every tile, across it from left (0) to right (1)', () => {
    const s = pathStrip(pathMiddle(path({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }] })), 40, 80, 'hard', 'hard');
    // Two vertices per point of the middle.
    expect(s.positions).toEqual([0, -20, 0, 20, 200, -20, 200, 20]);
    expect(s.uvs).toEqual([0, 0, 0, 1, 2.5, 0, 2.5, 1]);
    expect(s.alphas).toEqual([1, 1, 1, 1]);
    expect(s.indices).toEqual([0, 1, 2, 1, 3, 2]);
  });

  it('a faded end: transparent there; a growing end: no width there', () => {
    const middle = pathMiddle(path({ points: [{ x: 0, y: 0 }, { x: 400, y: 0 }] }));
    const fade = pathStrip(middle, 40, 80, 'fade', 'hard');
    expect(fade.alphas[0]).toBe(0);
    expect(fade.alphas.at(-1)).toBe(1);
    const grow = pathStrip(middle, 40, 80, 'hard', 'grow');
    expect(grow.positions.slice(-4).map(r)).toEqual([400, 0, 400, 0]);
  });
});

describe('what a path does to sight', () => {
  it('a cliff blocks from below along its middle; a path only when it blocks light', () => {
    const cliff = pathSightWalls([path({ kind: 'cliff' })]);
    expect(cliff.length).toBeGreaterThan(0);
    expect(cliff.every((w) => w.kind === 'cliff' && w.id.startsWith('p1~'))).toBe(true);
    expect(pathSightWalls([path()])).toEqual([]);
    expect(pathSightWalls([path({ blockLight: true })]).every((w) => w.kind === 'wall')).toBe(true);
  });
});
