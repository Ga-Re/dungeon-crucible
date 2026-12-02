import { describe, expect, it } from 'vitest';
import { exploredShare, rectPolygon } from './fogModel';

describe('share of the map explored (status bar)', () => {
  it('counts what is revealed, remembered or seen, a hole left out and overlaps once', () => {
    const fog = { revealed: [rectPolygon(0, 0, 500, 1000)], remembered: [{ outer: rectPolygon(400, 0, 1000, 500).outer, holes: [rectPolygon(600, 100, 800, 300).outer] }] };
    // Left half, plus the upper right quarter without its hole of 200 × 200.
    expect(exploredShare(fog, [], 1000, 1000, 100)).toBeCloseTo(0.5 + 0.25 - 0.04, 2);
    expect(exploredShare(fog, [rectPolygon(600, 100, 800, 300)], 1000, 1000, 100)).toBeCloseTo(0.75, 2);
    expect(exploredShare({ revealed: [], remembered: [] }, [], 1000, 1000)).toBe(0);
  });
});
