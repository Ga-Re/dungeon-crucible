import { describe, expect, it } from 'vitest';
import type { PathLine } from './sidecar';
import { pathMiddle, pathSightWalls, pathStrip, pathWidth, smoothLine } from './pathLines';

/** Paths (E-102, DC-156): a strip along a line of points, corners rounded, ends cut, faded or narrowing. */
const path = (extra: Partial<PathLine> = {}): PathLine => ({ id: 'p1', kind: 'path', texture: 'pack:Pfade/trail.webp', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], ...extra });
const r = (v: number) => Math.round(v * 100) / 100;

describe('the line of a path', () => {
  it('sharp: as drawn; smoothed: the corner rounded, the ends where they were', () => {
    const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(smoothLine(line, 0)).toEqual(line);
    const round = smoothLine(line, 1);
    expect(round[0]).toEqual({ x: 0, y: 0 });
    expect(round.at(-1)).toEqual({ x: 100, y: 100 });
    expect(round.length).toBeGreaterThan(5);
    // The corner itself is cut off.
    expect(round.some((p) => p.x === 100 && p.y === 0)).toBe(false);
    expect(round.every((p) => p.x <= 100 && p.y >= 0)).toBe(true);
  });

  it('a sharp corner bends wider, so a wide strip does not fold; a right angle with long sections stays as it was', () => {
    const sharp = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 0, y: 60 }];
    const corner = { x: 300, y: 0 };
    const away = (line: { x: number; y: number }[]) => Math.min(...line.map((p) => Math.hypot(p.x - corner.x, p.y - corner.y)));
    expect(away(smoothLine(sharp, 0.5, false, 40))).toBeGreaterThan(away(smoothLine(sharp, 0.5)) * 2);
    // Never past its ends.
    expect(smoothLine(sharp, 0.5, false, 40).every((p) => p.x >= 0 && p.x <= 300)).toBe(true);
    const right = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(smoothLine(right, 0.5, false, 40)).toEqual(smoothLine(right, 0.5));
  });

  it('its width: as set, else a cell', () => {
    expect(pathWidth(path(), 70)).toBe(70);
    expect(pathWidth(path({ width: 30 }), 70)).toBe(30);
  });
});

describe('the strip', () => {
  it('two edges, the texture along it every tile, across it from left (0) to right (1)', () => {
    const s = pathStrip(pathMiddle(path({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }] }), 70), 40, 80, 'hard', 'hard');
    // Two vertices per point of the middle.
    expect(s.positions).toEqual([0, -20, 0, 20, 200, -20, 200, 20]);
    expect(s.uvs).toEqual([0, 0, 0, 1, 2.5, 0, 2.5, 1]);
    expect(s.alphas).toEqual([1, 1, 1, 1]);
    expect(s.indices).toEqual([0, 1, 2, 1, 3, 2]);
  });

  it('a faded end: transparent there; a growing end: no width there', () => {
    const middle = pathMiddle(path({ points: [{ x: 0, y: 0 }, { x: 400, y: 0 }] }), 70);
    const fade = pathStrip(middle, 40, 80, 'fade', 'hard');
    expect(fade.alphas[0]).toBe(0);
    expect(fade.alphas.at(-1)).toBe(1);
    const grow = pathStrip(middle, 40, 80, 'hard', 'grow');
    expect(grow.positions.slice(-4).map(r)).toEqual([400, 0, 400, 0]);
  });
});

describe('the strip keeps its width', () => {
  it('fully smoothed over equal sections (two corners meet in the middle): no point twice, no flare', () => {
    const middle = pathMiddle(path({ points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 100 }], smooth: 1 }), 70);
    for (let i = 1; i < middle.length; i++) expect(Math.hypot(middle[i]!.x - middle[i - 1]!.x, middle[i]!.y - middle[i - 1]!.y)).toBeGreaterThan(0);
    const s = pathStrip(middle, 40, 80, 'hard', 'hard');
    for (let i = 0; i < s.positions.length; i += 4) {
      const half = Math.hypot(s.positions[i]! - s.positions[i + 2]!, s.positions[i + 1]! - s.positions[i + 3]!) / 2;
      expect(half).toBeLessThanOrEqual(40);
    }
  });

  it('a point dragged onto its neighbour, a hairpin: at most twice the half width out', () => {
    const doubled = pathStrip([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], 40, 80, 'hard', 'hard');
    expect(doubled.positions.every((v, i) => (i % 2 === 1 ? Math.abs(v) <= 20 + 1e-9 : true))).toBe(true);
    const hairpin = pathStrip([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 5 }], 40, 80, 'hard', 'hard');
    expect(Math.max(...hairpin.positions.filter((_, i) => i % 2 === 0))).toBeLessThanOrEqual(100 + 40);
  });
});

describe('a closed path (DC-156: as in Dungeondraft, ended on its first point)', () => {
  const square = (extra: Partial<PathLine> = {}) => path({ points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }], closed: true, ...extra });

  it('its middle runs round and back to where it began; smoothed, every corner is rounded – where it closes too', () => {
    const sharp = pathMiddle(square(), 70);
    expect(sharp[0]).toEqual(sharp.at(-1));
    expect(sharp).toHaveLength(5);
    const round = pathMiddle(square({ smooth: 1 }), 70);
    expect(round[0]).toEqual(round.at(-1));
    // No corner of the square is left, the one it began on neither.
    for (const c of [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }, { x: 0, y: 200 }]) expect(round.some((p) => p.x === c.x && p.y === c.y)).toBe(false);
  });

  it('its strip closes without a seam: the last edge vertices are the first, the texture a whole number of tiles round', () => {
    const middle = pathMiddle(square({ smooth: 1 }), 70);
    const s = pathStrip(middle, 40, 70, 'fade', 'grow', true);
    expect(s.positions.slice(-4).map(r)).toEqual(s.positions.slice(0, 4).map(r));
    const tiles = s.uvs.at(-2)!;
    expect(Math.abs(tiles - Math.round(tiles))).toBeLessThan(1e-9);
    // A loop has no ends: nothing fades, nothing narrows.
    expect(s.alphas.every((a) => a === 1)).toBe(true);
  });
});

describe('what a path does to sight', () => {
  it('a cliff blocks from below along its middle; a path only when it blocks light', () => {
    const cliff = pathSightWalls([path({ kind: 'cliff' })], 70);
    expect(cliff.length).toBeGreaterThan(0);
    expect(cliff.every((w) => w.kind === 'cliff' && w.id.startsWith('p1~'))).toBe(true);
    expect(pathSightWalls([path()], 70)).toEqual([]);
    expect(pathSightWalls([path({ blockLight: true })], 70).every((w) => w.kind === 'wall')).toBe(true);
  });
});
