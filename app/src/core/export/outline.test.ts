import { describe, expect, it } from 'vitest';
import { maskOutlines } from './outline';

/** Outlines of a mask (E-98): where water is deep or rushing, as polygons for regions. */
const mask = (rows: string[]) => ({ width: rows[0]!.length, height: rows.length, at: (x: number, y: number) => rows[y]?.[x] === '#' });
const area = (pts: readonly { x: number; y: number }[]) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]!; return s + p.x * q.y - q.x * p.y; }, 0) / 2;

describe('mask outlines', () => {
  it('a block of points is one rectangle round their squares', () => {
    const [o, ...rest] = maskOutlines(mask(['....', '.##.', '.##.', '....']), 0);
    expect(rest).toEqual([]);
    expect(o!.hole).toBe(false);
    expect(o!.points).toHaveLength(4);
    expect(Math.abs(area(o!.points))).toBe(4);
    expect(o!.points.map((p) => [p.x, p.y]).sort()).toEqual([[1, 1], [1, 3], [3, 1], [3, 3]]);
  });

  it('a ring has its hole; two apart are two', () => {
    const ring = maskOutlines(mask(['###', '#.#', '###']), 0);
    expect(ring.map((o) => o.hole).sort()).toEqual([false, true]);
    expect(Math.abs(area(ring.find((o) => o.hole)!.points))).toBe(1);
    expect(maskOutlines(mask(['#..#']), 0)).toHaveLength(2);
  });

  it('straightens stairs within the tolerance and leaves out specks smaller than asked', () => {
    const stair = mask(['#....', '##...', '###..', '####.', '#####']);
    expect(maskOutlines(stair, 0)[0]!.points.length).toBeGreaterThan(6);
    expect(maskOutlines(stair, 0.8)[0]!.points.length).toBeLessThanOrEqual(4);
    expect(maskOutlines(mask(['#....', '.....', '..###', '..###']), 0, 2)).toHaveLength(1);
  });
});
