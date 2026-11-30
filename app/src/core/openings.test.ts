import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { lineLength, openingCut, openingFrame, pointAlong, sightWithOpenings, sliceLine, wallPlaceAt } from './openings';
import type { Opening, WallLine } from './sidecar';

/** Openings (E-102, DC-149): on a wall drawn as a line, or free-standing. */
const wall: WallLine = { id: 'w1', style: 'pack:Grundset/walls/brick.webp', sight: 'block', points: [{ x: 0, y: 0 }, { x: 300, y: 0 }] };
const door = (extra: Partial<Opening> = {}): Opening => ({ id: 'd1', kind: 'door', look: null, wall: 'w1', at: 150, width: 70, ...extra });
const thick = () => 20;

describe('along a line', () => {
  it('length, a point and its direction, a slice', () => {
    const l = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(lineLength(l)).toBe(200);
    expect(pointAlong(l, 150)).toMatchObject({ p: { x: 100, y: 50 }, angle: Math.PI / 2 });
    expect(sliceLine(l, 50, 150)).toEqual([{ x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]);
  });
});

describe('an opening on a wall', () => {
  it('lies over its span of the middle; near an end it slides inward; free-standing by its ends', () => {
    const f = openingFrame(door(), [{ x: 0, y: 0 }, { x: 300, y: 0 }], 70)!;
    const r = (p: { x: number; y: number }) => ({ x: Math.round(p.x), y: Math.round(p.y) });
    expect([f.s0, f.s1, r(f.from), r(f.to), r(f.center)]).toEqual([115, 185, { x: 115, y: 0 }, { x: 185, y: 0 }, { x: 150, y: 0 }]);
    expect(openingFrame(door({ at: 10 }), [{ x: 0, y: 0 }, { x: 300, y: 0 }], 70)!.s0).toBe(0);
    expect(openingFrame({ id: 'f', kind: 'window', look: null, from: { x: 0, y: 0 }, to: { x: 0, y: 50 } }, null, 70)).toMatchObject({ center: { x: 0, y: 25 } });
  });

  it("leaves a gap in the wall's sight; a closed door blocks it, an open one not; a hole leaves it open; a window lets sight through", () => {
    const closed = sightWithOpenings([wall], [door()], thick, 70, () => false);
    expect(closed.filter((s) => s.kind === 'wall').map((s) => [Math.round(s.x1), Math.round(s.x2)])).toEqual([[0, 115], [185, 300]]);
    const d = closed.find((s) => s.id === 'd1')!;
    expect([d.kind, d.open, Math.round(d.x1), Math.round(d.x2)]).toEqual(['door', false, 115, 185]);
    expect(sightWithOpenings([wall], [door()], thick, 70, () => true).find((s) => s.id === 'd1')!.open).toBe(true);
    expect(sightWithOpenings([wall], [door({ kind: 'hole' })], thick, 70, () => false).some((s) => s.id === 'd1')).toBe(false);
    expect(sightWithOpenings([wall], [door({ kind: 'window' })], thick, 70, () => false).find((s) => s.id === 'd1')!.kind).toBe('window');
    // A wall that blocks no sight still has its door.
    const off = sightWithOpenings([{ ...wall, sight: 'none' }], [door()], thick, 70, () => false);
    expect(off.map((s) => s.id)).toEqual(['d1']);
  });

  it('cuts its span out of the wall body; a new one goes on the nearest wall', () => {
    const f = openingFrame(door(), [{ x: 0, y: 0 }, { x: 300, y: 0 }], 70)!;
    const cut = [openingCut(f, 20)];
    expect(areaContains(cut, { x: 150, y: 9 })).toBe(true);
    expect(areaContains(cut, { x: 100, y: 0 })).toBe(false);
    expect(wallPlaceAt([wall], { x: 120, y: 6 }, 5, thick)).toMatchObject({ wall: { id: 'w1' }, at: 120 });
    expect(wallPlaceAt([wall], { x: 120, y: 60 }, 5, thick)).toBeNull();
  });
});
