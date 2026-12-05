import { belowCliff, sightBlockers } from './scene';
import { describe, expect, it } from 'vitest';
import { areaContains } from './areas';
import { rectPolygon } from './fogModel';
import type { Storey } from './sidecar';
import { groundAt, levelAt, lowered, massRoofs, openAreas, raised, riseCliffs, rockUnder } from './terrainSteps';

const storey = (id: string, more: Partial<Storey> = {}): Storey => ({
  id, name: id, ground: { slots: [], blend: 'organic' }, patterns: [], buildings: [], waters: [], walls: [], openings: [], paths: [], zones: [], pois: [], lights: [], sounds: [], assets: [], transitions: [], roofs: [], materials: [], ...more,
});
let n = 0;
const ids = (id = 'new') => ({ land: () => `land-${++n}`, storey: storey(id) });
const W = 1000;
const H = 800;
const at = (x: number, y: number) => ({ x, y });

describe('terrain in steps (E-113)', () => {
  it('a storey without `land` has ground everywhere; with it, only there and under its buildings', () => {
    expect(groundAt(storey('eg'), at(5, 5))).toBe(true);
    const upper = storey('og', { land: [{ id: 'l', shape: [rectPolygon(0, 0, 100, 100)] }], buildings: [{ id: 'b', shape: [rectPolygon(500, 500, 600, 600)] } as Storey['buildings'][number]] });
    expect(groundAt(upper, at(50, 50))).toBe(true);
    expect(groundAt(upper, at(550, 550))).toBe(true);
    expect(groundAt(upper, at(300, 300))).toBe(false);
    expect(levelAt([storey('eg'), upper], at(50, 50), 1)).toBe(1);
    expect(levelAt([storey('eg'), upper], at(50, 50), 0)).toBe(0);
    expect(levelAt([storey('eg'), upper], at(300, 300), 1)).toBe(0);
  });

  it('raised from the ground floor: a storey is added, the area is its ground; raised again beside it, it melts', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('plateau'), { fill: 'grass' })!;
    expect(one.storeys.map((s) => s.id)).toEqual(['eg', 'plateau']);
    expect(one.target).toBe('plateau');
    expect(one.storeys[1]!.land).toHaveLength(1);
    expect(one.storeys[1]!.land![0]!.fill).toBe('grass');
    const two = raised(one.storeys, 0, at(400, 150), rectPolygon(250, 100, 500, 300), ids(), { fill: 'stone' })!;
    expect(two.storeys).toHaveLength(2);
    expect(two.storeys[1]!.land).toHaveLength(1);
    expect(two.storeys[1]!.land![0]!.fill).toBe('grass');
    expect(areaContains(two.storeys[1]!.land![0]!.shape, at(450, 200))).toBe(true);
  });

  it('it is the start that counts: started on the plateau while it is shown, the area goes one step higher', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!;
    // Seen from the ground floor the plateau is not stood on: still one step up from the ground.
    expect(raised(one.storeys, 0, at(150, 150), rectPolygon(120, 120, 200, 200), ids('p2'))!.storeys).toHaveLength(2);
    const two = raised(one.storeys, 1, at(150, 150), rectPolygon(120, 120, 200, 200), ids('p2'))!;
    expect(two.storeys.map((s) => s.id)).toEqual(['eg', 'p1', 'p2']);
    // Started beside the plateau on the storey of the plateau: the plateau grows.
    const wider = raised(one.storeys, 1, at(400, 150), rectPolygon(280, 100, 450, 300), ids())!;
    expect(wider.storeys).toHaveLength(2);
    expect(areaContains(wider.storeys[1]!.land![0]!.shape, at(440, 200))).toBe(true);
  });

  it('a storey above with ground everywhere cannot be raised onto', () => {
    expect(raised([storey('keller'), storey('eg')], 0, at(10, 10), rectPolygon(0, 0, 50, 50), ids())).toBeNull();
  });

  it('lowered on a plateau: it is taken away there; where nothing is touched, nothing changes', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!;
    const cut = lowered(one.storeys, 1, at(150, 150), rectPolygon(100, 100, 200, 300), ids(), W, H)!;
    expect(cut.storeys).toHaveLength(2);
    expect(areaContains(cut.storeys[1]!.land![0]!.shape, at(150, 200))).toBe(false);
    expect(areaContains(cut.storeys[1]!.land![0]!.shape, at(250, 200))).toBe(true);
    expect(cut.storeys[0]!.land).toBeUndefined();
  });

  it('lowered on a rise seen from the storey it stands on: taken out of the rise, no pit under it (DM 2026-12-04)', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!;
    const cut = lowered(one.storeys, 0, at(150, 150), rectPolygon(120, 120, 200, 200), ids('grube'), W, H)!;
    expect(cut.storeys.map((s) => s.id)).toEqual(['eg', 'p1']);
    expect(cut.storeys[0]!.land).toBeUndefined();
    expect(groundAt(cut.storeys[1]!, at(150, 150))).toBe(false);
    expect(groundAt(cut.storeys[1]!, at(250, 250))).toBe(true);
    // Started beside the rise: a pit in the ground, as before.
    expect(lowered(one.storeys, 0, at(500, 500), rectPolygon(450, 450, 600, 600), ids('grube'), W, H)!.storeys.map((s) => s.id)).toEqual(['grube', 'eg', 'p1']);
    // Under a storey with ground everywhere nothing above is touched.
    const cellar = lowered([storey('keller'), storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('tief'), W, H)!;
    expect(cellar.storeys.map((s) => s.id)).toEqual(['tief', 'keller', 'eg']);
    expect(cellar.storeys[2]!.land).toBeUndefined();
  });

  it('lowered on the bottom storey: a storey with ground everywhere is added below, the pit is open above it', () => {
    const pit = lowered([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('grube'), W, H)!;
    expect(pit.storeys.map((s) => s.id)).toEqual(['grube', 'eg']);
    expect(pit.storeys[0]!.land).toBeUndefined();
    expect(groundAt(pit.storeys[1]!, at(150, 150))).toBe(false);
    expect(groundAt(pit.storeys[1]!, at(600, 600))).toBe(true);
    // Started in the pit while the ground floor is shown: one step down again, a storey below the pit's.
    const deeper = lowered(pit.storeys, 1, at(150, 150), rectPolygon(120, 120, 200, 200), ids('tiefer'), W, H)!;
    expect(deeper.storeys.map((s) => s.id)).toEqual(['tiefer', 'grube', 'eg']);
    expect(groundAt(deeper.storeys[1]!, at(150, 150))).toBe(false);
  });

  it('a shape started low takes the plateau it reaches into down with it, up to the storey shown', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!;
    const pit = lowered(one.storeys, 1, at(50, 150), rectPolygon(0, 100, 200, 300), ids('grube'), W, H)!;
    expect(pit.storeys.map((s) => s.id)).toEqual(['grube', 'eg', 'p1']);
    expect(groundAt(pit.storeys[1]!, at(50, 150))).toBe(false);
    expect(groundAt(pit.storeys[2]!, at(150, 150))).toBe(false);
    expect(groundAt(pit.storeys[2]!, at(250, 150))).toBe(true);
  });

  it('open is where a storey has neither ground nor a building; what lies above covers as a ceiling', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!.storeys;
    expect(openAreas(one, 0, W, H)).toEqual([]);
    const open = openAreas(one, 1, W, H);
    expect(areaContains(open, at(150, 150))).toBe(false);
    expect(areaContains(open, at(600, 600))).toBe(true);
    const roofs = massRoofs(one, 0, W, H);
    expect(roofs).toHaveLength(1);
    expect(roofs[0]).toMatchObject({ id: `mass-${one[1]!.land![0]!.id}`, ceiling: true });
    expect(massRoofs(one, 1, W, H)).toEqual([]);
    // A storey with ground everywhere lies over all of the one below.
    expect(areaContains(massRoofs([storey('keller'), storey('eg')], 0, W, H)[0]!.shape!, at(999, 799))).toBe(true);
  });

  it('rock stands under the ground of the storey above: under a rise, everywhere under a full storey, nowhere on top', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!.storeys;
    const under = rockUnder(one, 0, W, H);
    expect(areaContains(under, at(150, 150))).toBe(true);
    expect(areaContains(under, at(600, 600))).toBe(false);
    expect(rockUnder(one, 1, W, H)).toEqual([]);
    expect(areaContains(rockUnder([storey('keller'), storey('eg')], 0, W, H), at(999, 799))).toBe(true);
  });

  it('the edge of a rise is a cliff for the storey below: seen down from it, not up onto it; open where a cave comes out', () => {
    const one = raised([storey('eg')], 0, at(150, 150), rectPolygon(100, 100, 300, 300), ids('p1'))!.storeys;
    const cliffs = riseCliffs(one, 0, 35);
    expect(cliffs).toHaveLength(4);
    expect(cliffs.every((w) => w.kind === 'cliff')).toBe(true);
    // From outside every edge may block (those facing away are cut by sight itself); from inside none.
    expect(sightBlockers(cliffs, at(50, 200)).length).toBeGreaterThan(0);
    expect(sightBlockers(cliffs, at(200, 200))).toEqual([]);
    expect(cliffs.every((w) => !belowCliff(w, at(200, 200)))).toBe(true);
    // Nothing on the rise's own storey, nothing under a storey with ground everywhere.
    expect(riseCliffs(one, 1, 35)).toEqual([]);
    expect(riseCliffs([storey('keller'), storey('eg')], 0, 35)).toEqual([]);
    // A slope does not block; set by hand it does.
    const slope = one.map((s2, i2) => (i2 === 1 ? { ...s2, land: s2.land!.map((l) => ({ ...l, rim: 'slope' as const })) } : s2));
    expect(riseCliffs(slope, 0, 35)).toEqual([]);
    expect(riseCliffs(slope.map((s2, i2) => (i2 === 1 ? { ...s2, land: s2.land!.map((l) => ({ ...l, rimSight: true })) } : s2)), 0, 35)).toHaveLength(4);
    // A cave coming out on the right side between y 180 and 220: that stretch of the edge is open.
    const open = riseCliffs(one, 0, 20, (p) => p.x > 270 && p.y > 180 && p.y < 220);
    const right = open.filter((w) => w.x1 === 300 && w.x2 === 300);
    expect(right.length).toBeGreaterThan(4);
    expect(right.some((w) => (w.y1 + w.y2) / 2 > 180 && (w.y1 + w.y2) / 2 < 220)).toBe(false);
    expect(right.some((w) => (w.y1 + w.y2) / 2 < 170)).toBe(true);
  });
});
