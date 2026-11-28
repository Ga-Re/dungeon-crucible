import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { dmFramesBelow, fogAll, produceFrame, setTvScene, setTvStorey, setUnderground, setUndergroundFade, setWorkingStorey, setWorkspace, state, tvRasterBlocks, undergroundNow, undo } from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { applyRock, roomPoints } from '../core/build/terrain/rock';
import { emptyTerrain, encodeTerrain, EncodeCache, setPoints } from '../core/build/terrain/state';

/** An underground below the map, seen through it (E-62, A.8, DC-129e). */
let files: Map<string, string>;
const MAP = 'library/hills.map.json';

beforeEach(() => {
  files = new Map();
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

/** An open map with a hill on it, a tower storey, and a cellar with a cave carved, cells (2, 2) to (6, 5). */
async function hills() {
  const grid = createSampleScene().map.grid;
  const c = (x: number, y: number) => ({ x: x * grid.cellWidth, y: y * grid.cellHeight });
  let t = setPoints(emptyTerrain(['temperate']), 'map', 'step', [[4, 4, 2]]);
  t = applyRock(t, 'cave', roomPoints('rect', [c(2, 2), c(6, 5)], grid), 'carve', 'cave');
  const storeys = [{ id: 'cave', name: 'Cave', level: -1, footprint: [] }, { id: 'tower', name: 'Tower', level: 1, footprint: [] }];
  const doc = { ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Hills', storeys, terrain: await encodeTerrain(t, new EncodeCache()) };
  files.set(MAP, JSON.stringify(doc));
  await newCampaign('C', false);
  await openMapTab(MAP);
}

describe('a cellar as an underground (E-62, A.8)', () => {
  it('only a cellar right below the map can be one; one step of undo', async () => {
    await hills();
    setUnderground('tower', true);
    expect(undergroundNow('tower')).toBeNull();
    setUnderground('cave', true);
    expect(undergroundNow('cave')).toMatchObject({ storey: 'cave', entrances: [] });
    setUndergroundFade('cave', 2);
    expect(undergroundNow('cave')?.fade).toBe(2);
    undo();
    undo();
    expect(undergroundNow('cave')).toBeNull();
  });

  it('on the TV: the map itself beneath it with its terrain and its own fog, seen through; in and out with its fade', async () => {
    await hills();
    setUnderground('cave', true);
    setUndergroundFade('cave', 2);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(true);
    setTvStorey('cave');
    expect(state.tvCut).toMatchObject({ play: 'fade', ms: 2000 });
    setWorkingStorey('cave');
    fogAll(true);
    const frame = produceFrame(1);
    expect(frame.through).toBe(true);
    expect(frame.storeyClip).toHaveLength(1);
    expect(frame.below).toHaveLength(1);
    const surface = frame.below![0]!;
    expect(surface.map.raster).not.toBeNull();
    // Its blocks go to the TV with the cave's.
    for (const sum of Object.values(surface.map.raster!.blocks)) expect(tvRasterBlocks().has(sum)).toBe(true);
    setTvStorey('tower');
    expect(produceFrame(2).through).toBeUndefined();
  });

  it('a cellar that is no underground shows nothing beneath', async () => {
    await hills();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    setTvStorey('cave');
    const frame = produceFrame(1);
    expect(frame.through).toBeUndefined();
    expect(frame.below ?? []).toEqual([]);
  });

  it('in the Map Forge the map shows around it with its terrain, seen through', async () => {
    await hills();
    setUnderground('cave', true);
    setWorkingStorey('cave');
    const frame = dmFramesBelow({ centerX: 0, centerY: 0, zoom: 1, rotation: 0, width: 800, height: 600 })!;
    expect(frame.through).toBe(true);
    expect(frame.below![0]!.map.raster).not.toBeNull();
  });
});
