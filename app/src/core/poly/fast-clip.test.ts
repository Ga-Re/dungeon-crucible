import { describe, expect, it } from 'vitest';
import { intersection, union } from 'polyclip-ts';
import { createSampleScene } from '../../sample/crypt';
import { litAreas, updateVision } from '../vision';
import { intersectAreas, subtractAreas, uniteAreas, withoutHoles } from './fast-clip';
import { asGeom, fromClip } from './polygon-clip';
import type { Polygon, Ring } from './types';

const rect = (x: number, y: number, w: number, h: number): Ring => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const ringArea = (r: Ring) => Math.abs(r.reduce((sum, [x, y], i) => { const [nx, ny] = r[(i + 1) % r.length]!; return sum + x * ny - nx * y; }, 0) / 2);
const area = (ps: readonly Polygon[]) => ps.reduce((sum, p) => sum + ringArea(p.outer) - p.holes.reduce((s, h) => s + ringArea(h), 0), 0);

describe('fast cuts and unions (DC-182)', () => {
  it('takes one area out of another, and leaves it whole when there is nothing to take', () => {
    const a = [{ outer: rect(0, 0, 100, 100), holes: [] }];
    expect(area(subtractAreas(a, [{ outer: rect(50, 0, 100, 100), holes: [] }]))).toBeCloseTo(5000, 3);
    expect(area(subtractAreas(a, []))).toBeCloseTo(10000, 3);
    expect(subtractAreas(a, [{ outer: rect(-1, -1, 200, 200), holes: [] }])).toEqual([]);
    expect(subtractAreas([], a)).toEqual([]);
  });

  it('cuts two areas to what both cover', () => {
    const cut = intersectAreas([{ outer: rect(0, 0, 100, 100), holes: [] }], [{ outer: rect(50, 50, 100, 100), holes: [] }]);
    expect(cut).toHaveLength(1);
    expect(area(cut)).toBeCloseTo(2500, 3);
  });

  it('keeps a hole open, whichever way its ring runs, and closes it where another polygon covers it', () => {
    const holed: Polygon = { outer: rect(0, 0, 100, 100), holes: [rect(40, 40, 20, 20)] };
    const turned: Polygon = { outer: [...rect(0, 0, 100, 100)].reverse(), holes: [[...rect(40, 40, 20, 20)].reverse()] };
    const all = [{ outer: rect(-10, -10, 200, 200), holes: [] }];
    for (const p of [holed, turned]) {
      const cut = intersectAreas([p], all);
      expect(cut).toHaveLength(1);
      expect(cut[0]!.holes).toHaveLength(1);
      expect(area(cut)).toBeCloseTo(10000 - 400, 3);
    }
    // The second polygon of the same list lies over the hole: the list is their union.
    expect(area(intersectAreas([holed, { outer: rect(30, 30, 40, 40), holes: [] }], all))).toBeCloseTo(10000, 3);
  });

  it('never gains area from holes that overlap, repeat or reach outside their polygon', () => {
    const all = [{ outer: rect(-1000, -1000, 3000, 3000), holes: [] }];
    const cut = (holes: Ring[]) => area(intersectAreas([{ outer: rect(0, 0, 100, 100), holes }], all));
    expect(cut([rect(20, 20, 40, 40), rect(40, 40, 40, 40)])).toBeCloseTo(10000 - 2800, 3);
    expect(cut([rect(30, 30, 40, 40), rect(30, 30, 40, 40)])).toBeCloseTo(10000 - 1600, 3);
    expect(cut([rect(80, 40, 60, 10)])).toBeCloseTo(10000 - 200, 3);
  });

  it('gives an island inside a hole as an area of its own', () => {
    const ringShape: Polygon = { outer: rect(0, 0, 100, 100), holes: [rect(20, 20, 60, 60)] };
    const island: Polygon = { outer: rect(40, 40, 20, 20), holes: [] };
    const both = uniteAreas([ringShape], [island]);
    expect(both).toHaveLength(2);
    expect(area(both)).toBeCloseTo(10000 - 3600 + 400, 3);
  });

  it('unites overlapping areas into one, and nothing with nothing is nothing', () => {
    const one = uniteAreas([{ outer: rect(0, 0, 100, 100), holes: [] }], [{ outer: rect(50, 0, 100, 100), holes: [] }]);
    expect(one).toHaveLength(1);
    expect(area(one)).toBeCloseTo(15000, 3);
    expect(uniteAreas([], [])).toEqual([]);
    expect(intersectAreas([{ outer: rect(0, 0, 10, 10), holes: [] }], [])).toEqual([]);
    expect(intersectAreas([{ outer: rect(0, 0, 10, 10), holes: [] }], [{ outer: rect(20, 20, 10, 10), holes: [] }])).toEqual([]);
  });

  it('agrees with polyclip-ts on what the sample crypt\'s characters see and what is lit', () => {
    const lit = litAreas(createSampleScene());
    const scene = { ...createSampleScene(), ambient: 'lit' as const };
    const pc = scene.tokens.find((t) => t.kind === 'pc')!;
    for (let step = 0; step < 12; step++) {
      pc.x += 23;
      pc.y += (step % 3) * 7;
      const seen = updateVision(scene).find((v) => v.tokenId === pc.id)!.sight;
      const cut = area(fromClip(intersection(asGeom(seen), asGeom(lit))));
      const united = area(fromClip(union(asGeom(seen), asGeom(lit))));
      expect(Math.abs(area(intersectAreas(seen, lit)) - cut)).toBeLessThan(Math.max(1, cut * 1e-4));
      expect(Math.abs(area(uniteAreas(seen, lit)) - united)).toBeLessThan(Math.max(1, united * 1e-4));
    }
  });
});

describe('areas without holes, for drawing', () => {
  it('cuts polygons with holes into pieces without any that cover the same', () => {
    // A frame with three cells (a wall round three rooms), a hole touching the outline at a corner, and a plain one.
    const ladder: Polygon = { outer: rect(0, 0, 100, 310), holes: [rect(10, 10, 80, 90), rect(10, 110, 80, 90), rect(10, 210, 80, 90)] };
    const touching: Polygon = { outer: rect(200, 0, 100, 100), holes: [[[200, 0], [250, 20], [220, 60]]] };
    const plain: Polygon = { outer: rect(400, 0, 50, 50), holes: [] };
    for (const input of [[ladder], [touching], [ladder, touching, plain]]) {
      const pieces = withoutHoles(input);
      expect(pieces.every((p) => p.holes.length === 0)).toBe(true);
      expect(area(pieces)).toBeCloseTo(area(input), 1);
      // The same area, nothing twice: united again they are what went in.
      expect(area(uniteAreas(pieces, []))).toBeCloseTo(area(input), 1);
    }
    expect(withoutHoles([plain])).toEqual([plain]);
  });
});

describe('remembering what is seen (DC-184)', () => {
  it('on the way leaves the explored areas the objects they are, and put down makes all one', async () => {
    const { rememberOnTheWay, rememberSeen } = await import('../fogModel');
    const explored: Polygon = { outer: rect(0, 0, 100, 100), holes: [] };
    const fog = { revealed: [{ outer: rect(300, 0, 50, 50), holes: [] }], remembered: [explored] };
    const step1 = rememberOnTheWay(fog, [{ outer: rect(90, 0, 50, 50), holes: [] }], 1);
    const step2 = rememberOnTheWay(step1, [{ outer: rect(130, 0, 50, 50), holes: [] }, { outer: rect(290, 0, 20, 20), holes: [] }], 1);
    expect(step2.remembered[0]).toBe(explored);
    // The way so far: one area for the two that touch, one for the one apart.
    expect(step2.remembered).toHaveLength(3);
    expect(area(step2.remembered.slice(1))).toBeCloseTo(90 * 50 + 400, 3);
    const put = rememberSeen(step2, [{ outer: rect(130, 0, 50, 50), holes: [] }]);
    // One with the explored area, without what is revealed.
    expect(put.remembered).toHaveLength(2);
    expect(area(put.remembered)).toBeCloseTo(100 * 100 + 80 * 50 + 200, 3);
    expect(area(intersectAreas(put.remembered, fog.revealed))).toBeCloseTo(0, 3);
  });
});
