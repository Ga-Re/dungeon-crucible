import { describe, expect, it } from 'vitest';
import { lightAt, mixColor } from './lightAnimation';

/** How lights move (DC-172, L-10). */
describe('light animations', () => {
  const at = (kind: Parameters<typeof lightAt>[0], ts: number[]) => ts.map((t) => lightAt(kind, t, 0.3));

  it('steady, or none, never changes', () => {
    expect(at(undefined, [0, 1.3, 7])).toEqual([{ level: 1, mix: 0 }, { level: 1, mix: 0 }, { level: 1, mix: 0 }]);
    expect(lightAt({ kind: 'flicker', strength: 0, speed: 1 }, 2, 0)).toEqual({ level: 1, mix: 0 });
  });

  it('each moving kind stays between dark and full and changes over time; stronger goes lower', () => {
    for (const kind of ['flicker', 'pulse', 'candle', 'strobe'] as const) {
      const levels = Array.from({ length: 200 }, (_, i) => lightAt({ kind, strength: 0.8, speed: 1 }, i * 0.05, 0.3).level);
      expect(Math.min(...levels)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...levels)).toBeLessThanOrEqual(1);
      expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.05);
    }
    const low = (s: number) => Math.min(...Array.from({ length: 200 }, (_, i) => lightAt({ kind: 'pulse', strength: s, speed: 1 }, i * 0.05, 0).level));
    expect(low(1)).toBeLessThan(low(0.3));
  });

  it('a shift moves its colour, not its brightness; colours mix', () => {
    const mixes = Array.from({ length: 100 }, (_, i) => lightAt({ kind: 'shift', strength: 1, speed: 1, color2: '#0000ff' }, i * 0.1, 0));
    expect(mixes.every((m) => m.level === 1)).toBe(true);
    expect(Math.max(...mixes.map((m) => m.mix))).toBeGreaterThan(0.9);
    expect(mixColor('#ff0000', '#0000ff', 0.5)).toBe('#800080');
  });
});
