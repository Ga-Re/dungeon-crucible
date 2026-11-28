import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { waterSoundsOf, selectWaterAt, selectedWaterNow, startWaterBodyTool, updateSelectedWater, acceptSource, cancelSource, sourceGhost, startSourceCommand, updateSourceCommand, addFlowHint, aimFlowHint, applyFogArea, beginTerrainStroke, flowHintAt, flowHintMarks, fogAll, moveTerrainStroke, produceFrame, removeFlowHint, setTvScene, setWorkspace, startFlowCommand, startTerrainCommand, state, undo, updateTerrainCommand } from './store';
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

  it('"Fließrichtung": an arrow where the drag starts, pointing its way, only on water; dragged again it turns; Alt removes it – each one step of undo', async () => {
    const grid = await basin();
    paint(grid);
    startFlowCommand();
    expect(state.tool).toBe('flow');
    const at = { x: 6 * grid.cellWidth, y: 6 * grid.cellHeight };
    expect(addFlowHint({ x: 18 * grid.cellWidth, y: 18 * grid.cellHeight }, 0)).toBeNull();
    const id = addFlowHint(at, 90)!;
    expect(state.scene.map.intent?.flowHints).toEqual([{ id, x: at.x, y: at.y, angle: 90 }]);
    expect(flowHintAt({ x: at.x + 5, y: at.y }, grid.cellWidth * 0.5)).toBe(id);
    expect(flowHintMarks()).toEqual([{ id, x: at.x, y: at.y, angle: 90 }]);
    aimFlowHint(id, 180, true);
    aimFlowHint(id, 200, false);
    expect(state.scene.map.intent?.flowHints?.[0]?.angle).toBe(200);
    undo();
    expect(state.scene.map.intent?.flowHints?.[0]?.angle).toBe(90);
    removeFlowHint(id);
    expect(state.scene.map.intent?.flowHints).toBeUndefined();
    undo();
    expect(state.scene.map.intent?.flowHints).toHaveLength(1);
  });

  it('the TV gets an arrow with its body, only where explored; a lake keeps its level', async () => {
    const grid = await basin();
    paint(grid);
    const at = { x: 6 * grid.cellWidth, y: 6 * grid.cellHeight };
    addFlowHint(at, 90);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    // Explored: the lake's upper left, not the arrow.
    applyFogArea(rectPolygon(0, 0, 5 * grid.cellWidth, 5 * grid.cellHeight), 'reveal');
    let water = produceFrame(1).map.water;
    expect(water).toHaveLength(1);
    expect(water[0]).toMatchObject({ flowing: false, flow: [] });
    applyFogArea(rectPolygon(0, 0, 7 * grid.cellWidth, 7 * grid.cellHeight), 'reveal');
    water = produceFrame(2).map.water;
    expect(water[0]!.flow).toEqual([{ x: at.x, y: at.y, angle: 90 }]);
  });

  it('"Quelle": a click proposes a river as a ghost; OK paints it and notes its source – one step of undo; Escape drops the ghost, then the tool', async () => {
    const grid = await basin();
    startSourceCommand();
    expect(state.tool).toBe('source');
    expect(sourceGhost()).toBeNull();
    // On the basin's rim: it runs down into the basin and fills it.
    updateSourceCommand({ at: { x: 2 * grid.cellWidth, y: 6 * grid.cellHeight }, widthCells: 1, seed: 1 });
    const river = sourceGhost()!;
    expect(river.path.length).toBeGreaterThan(1);
    expect(river.lakes.length).toBeGreaterThan(0);
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(0);
    expect(acceptSource()).toBe(true);
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(255);
    expect(state.scene.map.intent?.waterSources).toHaveLength(1);
    expect(state.scene.map.intent?.waterSources?.[0]).toMatchObject({ x: 2 * grid.cellWidth, y: 6 * grid.cellHeight, width: grid.cellWidth });
    expect(sourceGhost()).toBeNull();
    undo();
    expect(pointOf(terrainOf(MAP)!, 'map', 'water', 24, 24)).toBe(0);
    expect(state.scene.map.intent?.waterSources).toBeUndefined();
    // Outside the map's area no river starts.
    updateSourceCommand({ at: { x: -5 * grid.cellWidth, y: 6 * grid.cellHeight } });
    expect(sourceGhost()).toBeNull();
    expect(acceptSource()).toBe(false);
    updateSourceCommand({ at: { x: 2 * grid.cellWidth, y: 6 * grid.cellHeight } });
    cancelSource();
    expect(sourceGhost()).toBeNull();
    expect(state.tool).toBe('source');
    cancelSource();
    expect(state.tool).toBe('select');
  });

  it('"Wasserkörper": a click selects a body; its kind and level set by hand – each one step of undo; as found again, the entry goes; the TV gets the kind', async () => {
    const grid = await basin();
    paint(grid);
    startWaterBodyTool();
    expect(state.tool).toBe('water-body');
    selectWaterAt({ x: 1 * grid.cellWidth, y: 1 * grid.cellHeight });
    expect(selectedWaterNow()).toBeNull();
    const at = { x: 6 * grid.cellWidth, y: 6 * grid.cellHeight };
    selectWaterAt(at);
    const found = selectedWaterNow()!;
    expect(found.body.kind).toBe('clear');
    expect(found.entry).toBeNull();
    expect(found.points.length).toBeGreaterThan(50);
    updateSelectedWater({ kind: 'bog' });
    updateSelectedWater({ levelFt: -1.1 });
    expect(state.scene.map.intent?.waterBodies).toEqual([expect.objectContaining({ x: at.x, y: at.y, kind: 'bog', levelFt: -1 })]);
    expect(selectedWaterNow()!.body).toMatchObject({ kind: 'bog', levelFt: -1 });
    undo();
    expect(state.scene.map.intent?.waterBodies?.[0]?.levelFt).toBeUndefined();
    updateSelectedWater({ kind: null });
    expect(state.scene.map.intent?.waterBodies).toBeUndefined();
    updateSelectedWater({ kind: 'murky' });
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    applyFogArea(rectPolygon(0, 0, 12 * grid.cellWidth, 12 * grid.cellHeight), 'reveal');
    expect(produceFrame(1).map.water[0]).toMatchObject({ kind: 'murky' });
  });

  it('the water sounds in the scene on the TV: a quiet lake with a key from where it is', async () => {
    const grid = await basin();
    paint(grid);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    const sounds = waterSoundsOf(state.scene);
    expect(sounds).toHaveLength(1);
    expect(sounds[0]).toMatchObject({ sound: 'builtin:brook', fade: true });
    expect(sounds[0]!.id).toMatch(/^water~lake~\d+_\d+$/);
  });
});
