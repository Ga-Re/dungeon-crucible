import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from './grid';
import { dripSources, forestSources, rainHearing, windSources } from './moodSound';
import { emptyTerrain, setPoints, shownStack } from './build/terrain/state';

/** Sound sources the map makes of itself (E-72, E-97): wind, forest, drips, rain. Cells of 100 px, 5 ft. */
const grid = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 };

describe('wind', () => {
  it('blows where the ground stands high and open: a plateau two steps up, none on flat land', () => {
    const flat = shownStack(emptyTerrain(['temperate']), 'map', []);
    expect(windSources(flat, grid, 10, undefined)).toEqual([]);
    const pts: [number, number, number][] = [];
    for (let y = 20; y < 60; y++) for (let x = 20; x < 60; x++) pts.push([x, y, 3]);
    const t = setPoints(emptyTerrain(['temperate']), 'map', 'step', pts);
    const [w, ...rest] = windSources(shownStack(t, 'map', []), grid, 10, undefined);
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ id: 'wind~0_0', sound: 'builtin:wind', fade: true });
    // On the plateau's middle (cells 5–15).
    expect(w!.x).toBeCloseTo(1000, -2);
    expect(w!.y).toBeCloseTo(1000, -2);
    // Rain or snow make it louder.
    expect(windSources(shownStack(t, 'map', []), grid, 10, 'rain')[0]!.volume).toBeGreaterThan(w!.volume);
  });

  it('measures from the usual ground: a single pit does not make the flat land around it windy', () => {
    const pit: [number, number, number][] = [];
    for (let y = 20; y < 30; y++) for (let x = 20; x < 30; x++) pit.push([x, y, -3]);
    const t = setPoints(emptyTerrain(['temperate']), 'map', 'step', pit);
    expect(windSources(shownStack(t, 'map', []), grid, 10, undefined)).toEqual([]);
  });
});

describe('forest', () => {
  it('sounds where three or more trees stand together; its key from where it is', () => {
    const tree = (x: number, y: number) => ({ x, y });
    expect(forestSources([tree(100, 100), tree(200, 100)], grid)).toEqual([]);
    const [f] = forestSources([tree(100, 100), tree(200, 100), tree(150, 250), tree(3000, 3000)], grid);
    expect(f).toMatchObject({ id: 'forest~0_0', sound: 'builtin:forest' });
    expect(f!.x).toBeCloseTo(150);
  });
});

describe('drips', () => {
  it('in caves, not in built rooms, nor in tiny ones', () => {
    const rooms = [
      { style: 'cave' as const, areaCells: 40, label: { x: 1250, y: 850 } },
      { style: 'built' as const, areaCells: 40, label: { x: 3000, y: 300 } },
      { style: 'cave' as const, areaCells: 2, label: { x: 500, y: 500 } },
    ];
    expect(dripSources(rooms, grid)).toEqual([expect.objectContaining({ id: 'drip~12_8', sound: 'builtin:drip', x: 1250, y: 850 })]);
  });
});

describe('rain', () => {
  it('heard everywhere while it rains; muffled when everyone listens from inside; none underground', () => {
    expect(rainHearing(undefined, [false], false)).toBeNull();
    expect(rainHearing('rain', [false, true], false)).toEqual({ gain: expect.any(Number), muffle: 0 });
    const inside = rainHearing('rain', [true, true], false)!;
    expect(inside.muffle).toBeGreaterThan(0);
    expect(inside.gain).toBeLessThan(rainHearing('rain', [false], false)!.gain);
    expect(rainHearing('rain', [false], true)).toBeNull();
    expect(rainHearing('snow', [false], false)).toBeNull();
  });
});
