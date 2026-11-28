import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { applyFogArea, beginTerrainStroke, fogAll, moveTerrainStroke, produceFrame, setTvScene, setWorkspace, startTerrainCommand, state, undo, updateTerrainCommand } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { emptyTerrain, encodeTerrain, EncodeCache, pointOf } from '../core/build/terrain/state';
import { paintRelief } from '../core/build/terrain/heightTool';
import { brushWeights } from '../core/build/terrain/groundTool';

/** Water in the Map Forge and on the TV (E-47, E-93, DC-130a). */
let files: Map<string, string>;
const MAP = 'library/lake.map.json';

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

/** A drawn map with a basin 6 ft deep round cell (6, 6). */
async function basin() {
  const grid = createSampleScene().map.grid;
  const t = paintRelief(emptyTerrain(['temperate']), 'map', brushWeights([{ x: 6 * grid.cellWidth, y: 6 * grid.cellHeight }], 8, 0.8, grid), 'lower', { amountFt: 6, strength: 1, startFt: 0 });
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Lake', terrain: await encodeTerrain(t, new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  return grid;
}

/** Paints water over the basin with the tool "Wasser malen". */
function paint(grid: { cellWidth: number; cellHeight: number }, erase = false) {
  startTerrainCommand('water');
  updateTerrainCommand({ sizeCells: 5, softness: 0.2, strength: 1 });
  beginTerrainStroke({ x: 6 * grid.cellWidth, y: 6 * grid.cellHeight });
  moveTerrainStroke({ x: 6 * grid.cellWidth + 1, y: 6 * grid.cellHeight }, { straight: false, invert: erase }, true);
}

describe('water (E-93)', () => {
  it('"Wasser malen" paints the water plane, Alt takes it away; each stroke one step of undo', async () => {
    const grid = await basin();
    paint(grid);
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(255);
    paint(grid, true);
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(0);
    undo();
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(255);
  });

  it('the TV gets a lake\'s level only once some of it was explored', async () => {
    const grid = await basin();
    paint(grid);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    expect(produceFrame(1).map.water).toEqual([]);
    applyFogArea(rectPolygon(0, 0, 7 * grid.cellWidth, 7 * grid.cellHeight), 'reveal');
    const water = produceFrame(2).map.water;
    expect(water).toHaveLength(1);
    expect(water[0]).toMatchObject({ flowing: false });
    expect(water[0]!.levelFt).toBeGreaterThan(-6);
  });
});
