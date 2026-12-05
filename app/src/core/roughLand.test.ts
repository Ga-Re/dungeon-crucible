import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { ringArea } from './poly/shapes';
import { drawnStoreys, roughShape } from './roughLand';
import type { Storey } from './sidecar';

const size = { widthPx: 2100, heightPx: 1400 };
const square = [{ outer: [[700, 350], [1400, 350], [1400, 1050], [700, 1050]] as [number, number][], holes: [[[950, 600], [1150, 600], [1150, 800], [950, 800]] as [number, number][]] }];

describe('the rough outline of a piece of ground (DM 2026-12-04)', () => {
  it('not rough: the shape as drawn; rough: about the same area, its hole kept, its outline with many more points', () => {
    expect(roughShape(square, 0, size, 70)).toEqual(square);
    const rough = roughShape(square, 0.6, size, 70);
    expect(rough).toHaveLength(1);
    expect(rough[0]!.holes).toHaveLength(1);
    expect(rough[0]!.outer.length).toBeGreaterThan(20);
    const area = ringArea(rough[0]!.outer) - ringArea(rough[0]!.holes[0]!);
    expect(Math.abs(area - (700 * 700 - 200 * 200)) / (700 * 700)).toBeLessThan(0.08);
    expect(areaContains(rough, { x: 800, y: 500 })).toBe(true);
    expect(areaContains(rough, { x: 1050, y: 700 })).toBe(false);
    expect(areaContains(rough, { x: 300, y: 300 })).toBe(false);
  });

  it('ground that reaches the map\'s border reaches it exactly: only its pit is rough', () => {
    const whole = [{ outer: [[0, 0], [2100, 0], [2100, 1400], [0, 1400]] as [number, number][], holes: square[0]!.holes }];
    const rough = roughShape(whole, 0.6, size, 70);
    expect(rough).toHaveLength(1);
    const xs = rough[0]!.outer.map((p) => p[0]);
    const ys = rough[0]!.outer.map((p) => p[1]);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([0, 2100, 0, 1400]);
    expect(rough[0]!.outer.every(([x, y]) => x === 0 || x === 2100 || y === 0 || y === 1400)).toBe(true);
    expect(rough[0]!.holes[0]!.length).toBeGreaterThan(8);
  });

  it('the same shape gives the same outline wherever it is asked for; the drawn storeys stay the same objects while nothing changes', () => {
    expect(roughShape(square, 0.6, size, 70)).toEqual(roughShape(square, 0.6, size, 70));
    const storeys = [{ id: 'eg', name: 'EG' }, { id: 'og', name: 'OG', land: [{ id: 'l1', shape: square, roughness: 0.6 }] }] as unknown as Storey[];
    const drawn = drawnStoreys(storeys, size, 70);
    expect(drawnStoreys(storeys, size, 70)).toBe(drawn);
    expect(drawn[0]).toBe(storeys[0]);
    expect(drawn[1]!.land![0]!.shape[0]!.outer.length).toBeGreaterThan(20);
    // Another storey changed: the ground of this one is the same list still.
    const next = [{ ...storeys[0]!, name: 'Erdgeschoss' }, storeys[1]!];
    expect(drawnStoreys(next, size, 70)[1]).toBe(drawn[1]);
  });
});

describe('the edge strip of a piece of ground (DM 2026-12-05)', () => {
  it('reaches a third of its width out over the outline, on its own storey and on the one it stands on; there it leaves out what is dug', async () => {
    const { landSurfaces, riseEdges } = await import('./land');
    const { edgeStripWidth, materialEdgeRings } = await import('./materials');
    const rise = { id: 'l1', shape: [{ outer: square[0]!.outer, holes: [] }], rimTexture: 'cliff', rimWidth: 30 };
    const [own] = landSurfaces([rise], 70);
    const [below] = riseEdges([rise], 70);
    expect([own!.edgeReach, below!.edgeReach]).toEqual([10, 10]);
    expect([own!.edgeSkipsDug ?? false, below!.edgeSkipsDug]).toEqual([false, true]);
    expect(edgeStripWidth(own!)).toBe(40);
    // Its middle line lies 10 px inside the outline: the strip covers from 10 px outside to 30 px inside.
    const xs = materialEdgeRings(own!)[0]!.map((p) => p[0]);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([710, 1390]);
    expect(materialEdgeRings(below!)).toEqual(materialEdgeRings(own!));
    // No strip chosen: none on either storey.
    expect(riseEdges([{ id: 'l2', shape: rise.shape }], 70)).toEqual([]);
  });
});
