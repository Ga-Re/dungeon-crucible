import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { lineLength, openingCut, openingFrame, openingPose, pictureCuts, pointAlong, sightWithOpenings, sliceLine, straightRun, tvOpenings, wallPlaceAt, snapOpeningAt } from './openings';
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

  it('stays on the straight stretch its middle lies on: never round a corner, a gentle bend is no corner', () => {
    const corner = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 300 }];
    expect(straightRun(corner, 50)).toEqual({ start: 0, end: 100 });
    expect(straightRun(corner, 150)).toEqual({ start: 100, end: 400 });
    // Centred on the corner: pushed back onto the stretch it is on.
    const f = openingFrame(door({ at: 90 }), corner, 70)!;
    expect([f.s0, f.s1]).toEqual([30, 100]);
    const g = openingFrame(door({ at: 110 }), corner, 70)!;
    expect([g.s0, g.s1]).toEqual([100, 170]);
    // A stretch shorter than the opening: the opening is as wide as the stretch.
    const short = openingFrame(door({ at: 20 }), [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 300 }], 70)!;
    expect([short.s0, short.s1]).toEqual([0, 40]);
    const gentle = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 10 }, { x: 300, y: 30 }];
    expect(straightRun(gentle, 120)).toEqual({ start: 0, end: lineLength(gentle) });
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

/** Doors on the TV (DC-152, DM 2026-11-30): drawn live with their state; a secret door only once open. */
describe('an opening\u2019s picture', () => {
  const f = openingFrame(door(), [{ x: 0, y: 0 }, { x: 300, y: 0 }], 70)!;
  const r = (v: number) => Math.round(v * 1000) / 1000;

  it('closed: in its gap along the wall, turned round when flipped', () => {
    expect(openingPose(f, { kind: 'door' }, false)).toEqual({ x: 150, y: 0, angle: 0, length: 70 });
    expect(openingPose(f, { kind: 'door', flipped: true }, false).angle).toBeCloseTo(Math.PI);
  });

  it('an open door swings round its hinge (the gap\u2019s start) a quarter turn, to the other side when flipped; a window never opens', () => {
    const open = openingPose(f, { kind: 'door' }, true);
    expect([r(open.x), r(open.y), r(open.angle)]).toEqual([115, -35, r(-Math.PI / 2)]);
    const other = openingPose(f, { kind: 'door', flipped: true }, true);
    expect([r(other.x), r(other.y)]).toEqual([115, 35]);
    expect(openingPose(f, { kind: 'window' }, true)).toEqual(openingPose(f, { kind: 'window' }, false));
  });

  it('what the TV gets: doors and windows with a look; a secret door only when open; holes and plain openings never', () => {
    const list: Opening[] = [
      door({ id: 'd', look: 'pack:door' }),
      door({ id: 'w', kind: 'window', look: 'pack:window', at: 60 }),
      door({ id: 's', kind: 'secret-door', look: 'pack:secret', at: 240 }),
      door({ id: 'h', kind: 'hole', look: null }),
      door({ id: 'p', look: null }),
    ];
    const closed = tvOpenings([wall], list, thick, 70, () => false);
    expect(closed.map((o) => o.look)).toEqual(['pack:door', 'pack:window']);
    const open = tvOpenings([wall], list, thick, 70, (o) => o.id === 's' || o.id === 'd');
    expect(open.map((o) => o.look)).toEqual(['pack:door', 'pack:window', 'pack:secret']);
    expect(open[0]!.angle).toBeCloseTo(-Math.PI / 2);
  });
});

/** An open secret door on the TV (DC-152, DM 2026-11-30): its gap cut out of the map's picture, where it is wall. */
describe('the gaps cut out of the picture', () => {
  it('only open secret doors on a wall with a picture; the cut covers the wall\u2019s body there, no more', () => {
    const list: Opening[] = [door({ id: 's', kind: 'secret-door', look: null, at: 150 }), door({ id: 'd', at: 60 })];
    expect(pictureCuts([wall], list, thick, 70, () => false)).toEqual([]);
    const cuts = pictureCuts([wall], list, thick, 70, () => true);
    expect(cuts).toHaveLength(1);
    expect(areaContains(cuts, { x: 150, y: 9 })).toBe(true);
    expect(areaContains(cuts, { x: 150, y: 14 })).toBe(false);
    expect(areaContains(cuts, { x: 100, y: 0 })).toBe(false);
    // A wall that is only a sight line is not in the picture: nothing to cut.
    expect(pictureCuts([{ ...wall, style: null }], list, thick, 70, () => true)).toEqual([]);
  });
});

describe('snapOpeningAt (DC-149: openings snap to the grid)', () => {
  const snap = (p: { x: number; y: number }) => ({ x: Math.round(p.x / 70) * 70, y: Math.round(p.y / 70) * 70 });
  const across = [{ x: 0, y: 300 }, { x: 700, y: 300 }];

  it('a door one cell wide fills the cell under the pointer', () => {
    expect(snapOpeningAt(across, 380, 70, snap)).toBeCloseTo(385);
    expect(snapOpeningAt(across, 340, 70, snap)).toBeCloseTo(315);
  });

  it('two cells wide: centred on the nearest grid corner', () => {
    expect(snapOpeningAt(across, 380, 140, snap)).toBeCloseTo(350);
  });

  it('measured along the wall: a middle off the grid line (a wall drawn to one side) changes nothing', () => {
    const down = [{ x: 217, y: 10 }, { x: 217, y: 710 }];
    // The start 290 - 35 = 255 px along, at y 265: snapped to y 280, i.e. 270 px along.
    expect(snapOpeningAt(down, 290, 70, snap)).toBeCloseTo(305);
  });

  it('on the section the start lies on, past a corner', () => {
    const ell = [{ x: 0, y: 0 }, { x: 280, y: 0 }, { x: 280, y: 700 }];
    // 400 px along: 120 down the second section; the start at 85 px down snaps to 70.
    expect(snapOpeningAt(ell, 400, 70, snap)).toBeCloseTo(385);
  });
});
