import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { addPath, applyFogArea, beginTerrainStroke, startPathCommand, createLayer, fogAll, moveTerrainStroke, produceFrame, setCurrentLayer, setLayerActive, setTvScene, setWorkspace, startTerrainCommand, state, terrainShape, tvRasterBlocks, undo, updateTerrainCommand } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { emptyTerrain, encodeTerrain, EncodeCache, pointOf } from '../core/build/terrain/state';
import { BASE_LAYER } from '../core/layers';
import { rectPolygon } from '../core/fogModel';
import { pointAt } from '../core/build/terrain/block';
import type { GridConfig } from '../core/grid';

/** Painting terrain into a drawing layer (E-58, E-96): a layer "Damm gebrochen" holds water the base has not. */
let files: Map<string, string>;
const MAP = 'library/dam.map.json';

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

async function open() {
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Dam', walls: [], terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  return state.scene.map.grid;
}

/** "Wasser malen" round cell (6, 6). */
function paint(grid: GridConfig) {
  startTerrainCommand('water');
  updateTerrainCommand({ sizeCells: 3, softness: 0.2, strength: 1 });
  beginTerrainStroke({ x: grid.originX + 6 * grid.cellWidth, y: grid.originY + 6 * grid.cellHeight });
  moveTerrainStroke({ x: grid.originX + 6 * grid.cellWidth + 1, y: grid.originY + 6 * grid.cellHeight }, { straight: false, invert: false }, true);
}

/** The water at support point (24, 24) – cell (6, 6) – in blocks shown. */
const waterIn = (blocks: ReadonlyMap<string, Parameters<typeof pointAt>[0]>) => {
  const b = blocks.get('0_0');
  return b ? pointAt(b, 'water', 24, 24) : 0;
};

describe('painting into a layer (E-96)', () => {
  it('with a layer chosen the stroke lands in its patches, the base stays; the Map Forge shows it; one step of undo', async () => {
    const grid = await open();
    const dam = createLayer('Damm gebrochen')!;
    paint(grid);
    const t = terrainOf(MAP)!;
    expect(pointOf(t, 'map', 'water', 24, 24)).toBe(0);
    expect(t.stacks.get('map')!.layers.get(dam)?.size).toBeGreaterThan(0);
    expect(waterIn(terrainShape()!.source.blocks)).toBe(255);
    undo();
    expect(terrainOf(MAP)!.stacks.get('map')?.layers.get(dam)).toBeUndefined();
    // The base chosen again: strokes go into the base.
    setCurrentLayer(BASE_LAYER);
    paint(grid);
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(255);
  });

  it('the TV shows the layer\'s water only while the scene has the layer on', async () => {
    const grid = await open();
    createLayer('Damm gebrochen');
    paint(grid);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    const dam = state.scene.map.layers[0]!.id;
    fogAll(false);
    applyFogArea(rectPolygon(grid.originX, grid.originY, grid.originX + 10 * grid.cellWidth, grid.originY + 10 * grid.cellHeight), 'reveal');
    // The TV's blocks by checksum: block 0_0 as sent.
    const tvWater = (seq: number) => {
      const sum = produceFrame(seq).map.raster!.blocks['0_0']!;
      return waterIn(new Map([['0_0', tvRasterBlocks().get(sum)!]]));
    };
    expect(tvWater(1)).toBe(255);
    setLayerActive(dam, false);
    expect(tvWater(2)).toBe(0);
  });

  it('a path drawn with a layer chosen lies on it: the TV shows it only with the layer on', async () => {
    const grid = await open();
    createLayer('Damm gebrochen');
    startPathCommand();
    const at = (x: number, y: number) => ({ x: grid.originX + x * grid.cellWidth, y: grid.originY + y * grid.cellHeight });
    addPath(Array.from({ length: 11 }, (_, i) => at(1 + i, 3)));
    expect(state.scene.map.intent?.paths?.[0]?.layer).toBe(state.scene.map.layers[0]!.id);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    applyFogArea(rectPolygon(grid.originX, grid.originY, grid.originX + 20 * grid.cellWidth, grid.originY + 10 * grid.cellHeight), 'reveal');
    expect(produceFrame(1).map.paths).toHaveLength(1);
    setLayerActive(state.scene.map.layers[0]!.id, false);
    expect(produceFrame(2).map.paths).toEqual([]);
  });
});
