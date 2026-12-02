import { describe, expect, test } from 'vitest';
import { isInside } from '../core/poly/fog';
import { benchDrag, benchDragPoint, benchDragWalls } from './bench-drag';
import { BENCH_MAP } from './bench-scene';

// The benchmark's dragged figure (DC-183).

describe('bench drag scene', () => {
  test('many short walls, all on the map', () => {
    const walls = benchDragWalls();
    expect(walls.length).toBeGreaterThan(700);
    for (const w of walls) {
      for (const [x, y] of [[w.x1, w.y1], [w.x2, w.y2]] as const) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(BENCH_MAP.width);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(BENCH_MAP.height);
      }
    }
  });

  test('the figure wanders in small steps and stays on the map', () => {
    for (let n = 0; n < 3000; n += 7) {
      const a = benchDragPoint(n);
      const b = benchDragPoint(n + 1);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(20);
      expect(a.x).toBeGreaterThan(100);
      expect(a.x).toBeLessThan(BENCH_MAP.width - 100);
      expect(a.y).toBeGreaterThan(100);
      expect(a.y).toBeLessThan(BENCH_MAP.height - 100);
    }
  });

  test('each step sees where the figure stands and remembers where it was', () => {
    const drag = benchDrag();
    const first = drag.step(0);
    expect(isInside(first.clear, [first.token.x, first.token.y])).toBe(true);
    let last = first;
    for (let n = 1; n <= 60; n++) last = drag.step(n);
    expect(isInside(last.clear, [last.token.x, last.token.y])).toBe(true);
    // Left behind: open (remembered), and more is remembered than at the start.
    expect(isInside(last.open, [first.token.x, first.token.y])).toBe(true);
    expect(drag.vertices()).toBeGreaterThan(0);
    expect(last.lights.length).toBe(4);
  });
});
