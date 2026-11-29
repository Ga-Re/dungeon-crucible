import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, followStairs, newCampaign, newSceneOnMap, openMapTab, saveCampaign, scenesOnMap, setEditStart } from './campaign';
import { addEntrance, answerStairAsk, applyFogArea, setStairScene, dmFramesBelow, entranceOf, fogAll, moveToken, produceFrame, removeEntrance, setEntranceFound, setTvScene, setTvStorey, setUnderground, setUndergroundFade, setWorkingStorey, setWorkspace, state, tvRasterBlocks, undergroundNow, undo, updateEntrance } from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { applyRock, roomPoints, VOID_RIM } from '../core/build/terrain/rock';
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

  it('the TV\'s outline shows a carved room only as far as it was explored, even where its terrain reaches beyond', async () => {
    await hills();
    const cell = state.scene.map.grid.cellWidth;
    setUnderground('cave', true);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    setTvStorey('cave');
    setWorkingStorey('cave');
    fogAll(false);
    // The cave runs from cell 2 to 6: explored up to cell 4 only.
    applyFogArea(rectPolygon(0, 0, 4 * cell, 10 * cell), 'reveal');
    const clip = produceFrame(1).storeyClip!;
    const xs = clip.flatMap((p) => p.outer.map(([x]) => x));
    expect(Math.max(...xs)).toBeLessThanOrEqual(4 * cell + (VOID_RIM / 4) * cell + 1);
  });

  it('back on the map itself, the terrain of the storeys shown beneath goes', async () => {
    await hills();
    setUnderground('cave', true);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(true);
    setTvStorey('cave');
    const surface = produceFrame(1).below![0]!.map.raster!.blocks;
    setTvStorey('');
    const own = produceFrame(2).map.raster!.blocks;
    const sent = new Set(tvRasterBlocks().keys());
    expect([...sent].sort()).toEqual([...new Set(Object.values(own))].sort());
    expect(Object.keys(surface).length).toBeGreaterThan(0);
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

describe('entrances to an underground (A.8)', () => {
  /** The hills with the cave an underground and an entrance at cells (8, 8)–(9, 9), saved; a scene on the TV. */
  async function withEntrance(secret = false) {
    await hills();
    const cell = state.scene.map.grid.cellWidth;
    expect(addEntrance({ x: 8 * cell, y: 8 * cell, w: cell, h: cell })).toBeNull();
    expect(state.log[0]?.key).toBe('log.entranceNeedsUnderground');
    setUnderground('cave', true);
    const id = addEntrance({ x: 8 * cell, y: 8 * cell, w: cell, h: cell })!;
    expect(entranceOf(id)?.ug.storey).toBe('cave');
    if (secret) updateEntrance(id, { secret: true });
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    // The sample's two player characters, on the map itself.
    state.scene.tokens.push(...createSampleScene().tokens.filter((t) => t.kind === 'pc'));
    return { id, at: { x: 8.5 * cell, y: 8.5 * cell } };
  }
  const pcs = () => state.scene.tokens.filter((t) => t.kind === 'pc');

  it('one step of undo to draw and to remove', async () => {
    await hills();
    setUnderground('cave', true);
    const cell = state.scene.map.grid.cellWidth;
    const id = addEntrance({ x: 0, y: 0, w: cell, h: cell })!;
    removeEntrance(id);
    expect(entranceOf(id)).toBeNull();
    undo();
    expect(entranceOf(id)).not.toBeNull();
    undo();
    expect(entranceOf(id)).toBeNull();
  });

  it('a figure set down in it is asked down, like on stairs; with all player characters below the TV follows with its fade', async () => {
    const { at } = await withEntrance();
    const frame = produceFrame(1);
    expect(frame.below ?? []).toEqual([]);
    for (const t of pcs()) {
      moveToken(t.id, at, true);
      expect(state.stairAsks.find((a) => a.tokenId === t.id)?.to).toBe('cave');
      answerStairAsk(t.id, true);
    }
    expect(state.scene.tvStorey).toBe('cave');
    expect(state.tvCut).toMatchObject({ play: 'fade', ms: 800 });
    // From below, the same entrance leads up.
    setWorkingStorey('cave');
    const t = pcs()[0]!;
    moveToken(t.id, { x: at.x + 1, y: at.y }, true);
    expect(state.stairAsks.find((a) => a.tokenId === t.id)?.to).toBe('');
  });

  it('a secret one leads nowhere and tells the TV nothing until found; found is the scene\'s and saved', async () => {
    const { id, at } = await withEntrance(true);
    const t = pcs()[0]!;
    moveToken(t.id, at, true);
    expect(state.stairAsks).toEqual([]);
    // Its cave mouth (E-94) neither, until found – then where explored.
    applyFogArea(rectPolygon(at.x - 200, at.y - 200, at.x + 200, at.y + 200), 'reveal');
    expect(produceFrame(10).map.caveMouths).toEqual([]);
    setEntranceFound(id, true);
    expect(produceFrame(11).map.caveMouths).toHaveLength(1);
    moveToken(t.id, { x: at.x + 1, y: at.y }, true);
    expect(state.stairAsks.find((a) => a.tokenId === t.id)?.to).toBe('cave');
    await saveCampaign();
    const scene = [...files.entries()].find(([k]) => k.endsWith('.scene.json'));
    expect(JSON.parse(scene![1]).doors[`${id}:found`]).toBe(true);
  });
});

describe('stairs on to a deeper level (A.8, O-A3)', () => {
  const MINES = 'library/mines.map.json';
  /** The hills, with stairs in the cave leading on to the map of the mines; a scene on the TV, the party in the cave on the stairs. */
  async function down() {
    const grid = createSampleScene().map.grid;
    const stairs = [{ id: 'st-down', x: 3 * grid.cellWidth, y: 3 * grid.cellHeight, w: grid.cellWidth, h: grid.cellHeight, from: 'cave', dir: 'n', toMap: MINES }];
    const storeys = [{ id: 'cave', name: 'Cave', level: -1, footprint: [] }];
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Hills', storeys, stairs }));
    files.set(MINES, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Mines' }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    setWorkingStorey('cave');
    state.scene.tokens.push(...createSampleScene().tokens.filter((t) => t.kind === 'pc'));
    return { at: { x: 3.5 * grid.cellWidth, y: 3.5 * grid.cellHeight }, hills: state.scenePath! };
  }

  it('a player character on them is offered the map further down; a new scene there goes on the TV', async () => {
    const { at, hills } = await down();
    const t = state.scene.tokens.find((x) => x.kind === 'pc')!;
    moveToken(t.id, at, true);
    expect(state.stairAsks).toEqual([]);
    expect(state.sceneAsks).toEqual([expect.objectContaining({ tokenId: t.id, map: MINES })]);
    expect(await scenesOnMap(MINES)).toEqual([]);
    await followStairs(t.id, { newOn: MINES });
    expect(state.scenePath).not.toBe(hills);
    expect(state.tvScenePath).toBe(state.scenePath);
    expect(state.sceneDoc?.mapSidecar).toBe(MINES);
  });

  it('a map that cannot be opened: the offer stands, the DM is told, nothing changes', async () => {
    const { at, hills } = await down();
    files.delete(MINES);
    const t = state.scene.tokens.find((x) => x.kind === 'pc')!;
    moveToken(t.id, at, true);
    await followStairs(t.id, { newOn: MINES });
    expect(state.scenePath).toBe(hills);
    expect(state.tvScenePath).toBe(hills);
    expect(state.sceneAsks).toHaveLength(1);
    expect(state.log[0]?.key).toBe('log.stairsOnFailed');
  });

  it('a link is the scene\'s, not its start state\'s', async () => {
    await down();
    await setEditStart(true);
    setStairScene('st-down', 'scenes/x.scene.json');
    expect(state.scene.stairScenes).toEqual({});
    await setEditStart(false);
  });

  it('the scene may name its own scene for them; it goes before the map and is saved with the scene', async () => {
    const { at, hills } = await down();
    await newSceneOnMap(MINES);
    const mines = state.scenePath!;
    await (await import('./campaign')).switchScene(hills);
    setWorkingStorey('cave');
    setStairScene('st-down', mines);
    // The party went on to the cellar's view of the map before: back on the stairs here.
    if (!state.scene.tokens.some((x) => x.kind === 'pc')) state.scene.tokens.push(...createSampleScene().tokens.filter((x) => x.kind === 'pc'));
    const t = state.scene.tokens.find((x) => x.kind === 'pc')!;
    moveToken(t.id, at, true);
    expect(state.sceneAsks).toEqual([expect.objectContaining({ scene: mines })]);
    await saveCampaign();
    const file = JSON.parse([...files.entries()].find(([k]) => k.endsWith(hills))![1]);
    expect(file.stairScenes).toEqual({ 'st-down': mines });
    await followStairs(t.id, { scene: mines });
    expect(state.scenePath).toBe(mines);
  });
});
