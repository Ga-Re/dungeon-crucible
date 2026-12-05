import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { shownBuildings } from './buildings';
import { closeCampaign, newCampaign, openMapTab, saveCampaign, switchScene } from './campaign';
import { roofShapes, shownRoofs } from './roofs';
import { produceFrame, setWorkspace, state } from './store';
import { addBuildingFloor, showStorey, shownStorey, shownStoreys } from './storeys';

/** Building floors (DC-201): a floor above takes outline and roof; from below the roof covers the house on the TV. */
let files: Map<string, string>;
const MAP = 'library/maps/haus/map.json';
const SCENE = 'campaigns/c/scenes/haus.scene.json';
const all = [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [] }];
const shape = [{ outer: [[200, 200], [500, 200], [500, 500], [200, 500]], holes: [] }];
const pc = (x: number) => ({ id: 'p1', name: 'P', label: 'P', kind: 'pc', x, y: 350, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' });

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Haus', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [{
      id: 'eg', name: 'Erdgeschoss',
      buildings: [{ id: 'b1', shape, floor: 'builtin:textures/patterns/wood', wall: null }],
      roofs: [{ id: 'r1', building: 'b1', form: 'hip', texture: null, overhang: 0, ridge: 0 }],
    }],
  })]]);
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`)),
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

describe('a building with floors (DC-201)', () => {
  it('"floor above" adds a level with the building and its roof, shown with the floor chosen; saved with the shared mark', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    await addBuildingFloor('b1', 1, 'Obergeschoss');
    expect(shownStoreys().map((s) => s.name)).toEqual(['Erdgeschoss', 'Obergeschoss']);
    expect(shownStorey()).not.toBe('eg');
    expect(shownBuildings()).toHaveLength(1);
    expect(state.shapeSelection).toMatchObject({ kind: 'building', id: shownBuildings()[0]!.id });
    expect(shownRoofs()).toMatchObject([{ id: 'r1', building: shownBuildings()[0]!.id }]);
    // Below, the roof is the upper floor's: not in the list there, but drawn over the house.
    await showStorey('eg');
    expect(shownRoofs()).toEqual([]);
    state.roofView = 'full';
    expect(roofShapes().shapes).toHaveLength(1);
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.storeys[0].buildings[0].group).toBe(saved.storeys[1].buildings[0].group);
    expect(saved.storeys[0].buildings[0].group).toBeTruthy();
    expect(saved.storeys[0].roofs ?? []).toEqual([]);
  });

  it('on the TV the roof covers the ground floor until a player character stands in the house', async () => {
    const scene = (x: number) => JSON.stringify({ kind: 'scene', schemaVersion: 20, name: 'Haus', map: MAP, fogs: { eg: { revealed: all, remembered: [] } }, tokens: [pc(x)] });
    await newCampaign('C', false);
    await openMapTab(MAP);
    await addBuildingFloor('b1', 1, 'Obergeschoss');
    await saveCampaign(true);
    files.set(SCENE, scene(50));
    setWorkspace('play');
    await switchScene('scenes/haus.scene.json');
    state.tvScenePath = state.scenePath;
    expect(produceFrame(Date.now()).roofs).toMatchObject([{ form: 'hip', level: false }]);
    await closeCampaign();
    files.set(SCENE, scene(350));
    await newCampaign('C', false);
    setWorkspace('play');
    await switchScene('scenes/haus.scene.json');
    state.tvScenePath = state.scenePath;
    expect(produceFrame(Date.now()).roofs).toEqual([]);
  });
});
