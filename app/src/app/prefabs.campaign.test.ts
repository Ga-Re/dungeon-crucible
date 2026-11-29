import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { applyFogArea, setCurrentLayer, tvRasterBlocks, beginStamp, endStamp, moveStamp, placingPrefab, previewPlacing, setPlacing, startPlacing, stopPlacing, assetExtras, assetSoundsOf, placeHere, createLayer, deletePrefab, dissolvePrefab, fogAll, placePrefab, prefabAt, produceFrame, selectArea, setAssetInfo, setLayerActive, setTvScene, setWorkspace, shownPlacements, state, terrainShape, turnPrefab, undo, type AssetInfo } from './store';
import { builtinPrefabFile, placeBuiltinPrefab, refreshVault, savePrefab } from './vault';
import { setTerrain, terrainOf } from './terrain';
import { layerView, writeLayer } from '../core/build/terrain/state';
import { BASE_LAYER } from '../core/layers';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { emptyTerrain, encodeTerrain, EncodeCache, pointOf, setPoints } from '../core/build/terrain/state';
import { blockKeyOf, localPoint, pointAt } from '../core/build/terrain/block';
import { rectPolygon } from '../core/fogModel';
import { fromCellSpace } from '../core/grid';

/** Prefabs (E-65, E-96): saved from a selection, placed as linked instances, changed as a whole, dissolved. */
let files: Map<string, string>;
const MAP = 'library/camp.map.json';
const FIRE = 'library/fire.png';
const fire: AssetInfo = { name: 'Campfire', kind: 'prop', url: 'dc-asset://file/fire.png', video: false, sizeCells: { w: 1, h: 1 } };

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
    listLibrary: async (): Promise<LibraryEntry[]> => [...files.keys()].filter((k) => k.startsWith('library/') && !k.endsWith('.dm.json')).map((k) => ({ name: k.slice('library/'.length), size: 1, mtimeMs: 0, sidecar: files.get(`${k}.dm.json`) ?? null })),
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

/** A map with a raised block over cells 2–3 × 2–3 and a campfire on it at cell (2.5, 2.5). */
async function open() {
  const pts: [number, number, number][] = [];
  for (let y = 8; y < 16; y++) for (let x = 8; x < 16; x++) pts.push([x, y, 1]);
  const terrain = setPoints(emptyTerrain(['temperate']), 'map', 'step', pts);
  const scene = createSampleScene();
  const grid = scene.map.grid;
  const at = (x: number, y: number) => fromCellSpace(grid, { x, y });
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Camp', walls: [], zones: [], lights: [], sounds: [], assets: [{ id: 'f1', assetPath: FIRE, ...at(2.5, 2.5), rotation: 0, scale: 1 }], terrain: await encodeTerrain(terrain, new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  setAssetInfo({ [FIRE]: fire });
  const area = (x0: number, y0: number, x1: number, y1: number) => rectPolygon(at(x0, y0).x, at(x0, y0).y, at(x1, y1).x, at(x1, y1).y);
  return { at, area };
}

/** The step at support point (px, py) as shown. */
const shownStep = (px: number, py: number) => {
  const b = terrainShape()!.source.blocks.get(blockKeyOf(px, py));
  const l = localPoint(px, py);
  return b ? pointAt(b, 'step', l.x, l.y) : 0;
};

describe('prefabs (E-96)', () => {
  it('saved from the selection: a new library file with its raster and the assets in it', async () => {
    const { area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = await savePrefab('Lager');
    expect(path).toBe('library/lager.prefab.json');
    const doc = JSON.parse(files.get(path!)!);
    expect(doc).toMatchObject({ kind: 'prefab', schemaVersion: 1, name: 'Lager' });
    expect(doc.assets).toHaveLength(1);
    expect(doc.assets[0]).toMatchObject({ assetPath: FIRE, x: 1.5, y: 1.5 });
    expect(state.prefabs[path!]?.name).toBe('Lager');
    // A second one of the same name gets a file of its own.
    expect(await savePrefab('Lager')).toBe('library/lager-2.prefab.json');
  });

  it('placed: its raster and assets show where it lies, nothing is painted; it follows its file; turned as a whole; one step of undo each', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    // Its middle (cell 3, 3 from the anchor at 1, 1) near cell (22, 22): the anchor at (20, 20).
    const id = placePrefab(path, at(22, 22))!;
    const pl = state.scene.map.intent!.prefabs![0]!;
    expect(fromCellSpace(state.scene.map.grid, { x: 20, y: 20 })).toEqual({ x: pl.x, y: pl.y });
    // The block (support points 4–11 from the anchor) shows one step up; the map's own raster there is flat.
    expect(shownStep(80 + 6, 80 + 6)).toBe(1);
    expect(pointOf(terrainOf(MAP)!, 'map', 'step', 86, 86)).toBe(0);
    const asset = shownPlacements(state.scene).find((a) => a.id === `${id}_a1`)!;
    expect(asset).toMatchObject({ assetPath: FIRE, ...at(21.5, 21.5) });
    expect(state.scene.map.assets).toHaveLength(1);
    expect(prefabAt(at(21.5, 21.5))).toBe(id);
    // The file changes (the fire moves a cell right): the instance shows it.
    const doc = JSON.parse(files.get(path)!);
    doc.assets[0].x = 2.5;
    files.set(path, JSON.stringify(doc));
    await refreshVault();
    expect(shownPlacements(state.scene).find((a) => a.id === `${id}_a1`)).toMatchObject(at(22.5, 21.5));
    // Turned a quarter in place: its middle (22, 22) stays, the anchor goes to (24, 20); right of it becomes below it.
    turnPrefab(id);
    expect(state.scene.map.intent!.prefabs![0]).toMatchObject(at(24, 20));
    expect(shownPlacements(state.scene).find((a) => a.id === `${id}_a1`)).toMatchObject(at(24 - 1.5, 22.5));
    undo();
    expect(state.scene.map.intent!.prefabs![0]!.rotation).toBe(0);
    deletePrefab(id);
    expect(state.scene.map.intent?.prefabs).toBeUndefined();
    expect(shownStep(86, 86)).toBe(0);
  });

  it('dissolved: its raster painted, its assets placed with new ids, the link gone; one step of undo', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    const id = placePrefab(path, at(22, 22))!;
    expect(dissolvePrefab(id)).toBe(true);
    expect(state.scene.map.intent?.prefabs).toBeUndefined();
    expect(pointOf(terrainOf(MAP)!, 'map', 'step', 86, 86)).toBe(1);
    expect(state.scene.map.assets).toHaveLength(2);
    expect(state.scene.map.assets.some((a) => a.id.startsWith(id))).toBe(false);
    undo();
    expect(state.scene.map.intent!.prefabs).toHaveLength(1);
    expect(pointOf(terrainOf(MAP)!, 'map', 'step', 86, 86)).toBe(0);
    expect(state.scene.map.assets).toHaveLength(1);
  });

  it('a shipped prefab is copied into the library when first placed, then used as the DM\'s own file; its fire brings light and sound', async () => {
    const { at } = await open();
    const path = builtinPrefabFile('camp');
    await placeBuiltinPrefab('camp');
    expect(files.has(path)).toBe(true);
    expect(state.placing?.path).toBe(path);
    placeHere(at(10, 10));
    const id = state.scene.map.intent!.prefabs![0]!.id;
    expect(shownPlacements(state.scene).filter((a) => a.id.startsWith(`${id}_`)).map((a) => a.assetPath)).toContain('builtin:object/campfire');
    expect(assetExtras(state.scene).lights?.some((l) => l.id.startsWith(`${id}_`))).toBe(true);
    expect(assetSoundsOf(state.scene).map((s) => s.sound)).toEqual(['builtin:campfire']);
    // The DM changed the file: placing it again takes it as it is.
    const doc = JSON.parse(files.get(path)!);
    doc.assets = doc.assets.slice(0, 1);
    files.set(path, JSON.stringify(doc));
    await placeBuiltinPrefab('camp');
    expect(JSON.parse(files.get(path)!).assets).toHaveLength(1);
  });

  it('the TV shows an instance on a layer only while the layer is on', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    const layer = createLayer('Lager aufgebaut')!;
    placePrefab(path, at(6, 22));
    expect(state.scene.map.intent!.prefabs![0]!.layer).toBe(layer);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    applyFogArea(rectPolygon(at(0, 0).x, at(0, 0).y, at(12, 30).x, at(12, 30).y), 'reveal');
    // Reading the library dropped the fire's info (the test library has no sidecar for it).
    setAssetInfo({ [FIRE]: fire });
    // The map's own fire, and the instance's.
    expect(produceFrame(1).assets).toHaveLength(2);
    // Its raster too: the block one step up – the anchor at (4, 20), the block 6 support points in.
    const tvStep = (seq: number) => {
      const sum = produceFrame(seq).map.raster?.blocks[blockKeyOf(22, 86)];
      const b = sum ? tvRasterBlocks().get(sum) : undefined;
      const l = localPoint(22, 86);
      return b ? pointAt(b, 'step', l.x, l.y) : null;
    };
    expect(tvStep(2)).toBe(1);
    setLayerActive(layer, false);
    expect(produceFrame(3).assets).toHaveLength(1);
    expect(tvStep(4)).toBe(0);
  });

  it('the TV gets an instance\'s raster only where it was explored', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    placePrefab(path, at(46, 22));
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    // Explored: the map's left part only (the instance lies at cells 44–48).
    applyFogArea(rectPolygon(at(0, 0).x, at(0, 0).y, at(30, 40).x, at(30, 40).y), 'reveal');
    const f = produceFrame(1);
    expect(f.map.raster?.blocks[blockKeyOf(46 * 4, 22 * 4)]).toBeUndefined();
  });

  it('placing mirrored: the preview lies where the click puts the instance', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 7, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    startPlacing(path, 'Lager');
    setPlacing({ randomRotation: false, rotation: 90, randomFlip: false, flip: true });
    previewPlacing(at(20, 20));
    const ghost = placingPrefab()!.placement;
    beginStamp(at(20, 20));
    endStamp();
    stopPlacing();
    expect(state.scene.map.intent!.prefabs![0]).toMatchObject({ x: ghost.x, y: ghost.y, rotation: 90, flip: true });
  });

  it('a stroke with a sound places one source only (a row of them would be no Stempel)', async () => {
    const { at } = await open();
    startPlacing('builtin:fire', 'Fire');
    beginStamp(at(5, 5));
    for (let x = 6; x < 15; x++) moveStamp(at(x, 5));
    endStamp();
    stopPlacing();
    expect(state.scene.sounds).toHaveLength(1);
  });

  it('dissolved into the base beside a raised layer: its steps stay as shown (relative to the step under its anchor with the layer on)', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    // A layer raises the ground two steps up to support point 85: under the instance's anchor (80, 80), not under all of it.
    const layer = createLayer('Hoch')!;
    const t = terrainOf(MAP)!;
    const view = layerView(t, 'map', layer, []);
    const pts: [number, number, number][] = [];
    for (let y = 70; y <= 85; y++) for (let x = 70; x <= 85; x++) pts.push([x, y, 2]);
    setTerrain(MAP, writeLayer(t, 'map', layer, view, setPoints(view, 'map', 'step', pts)));
    setCurrentLayer(BASE_LAYER);
    const id = placePrefab(path, at(22, 22))!;
    // Beyond the layer's patch: the instance's block, one step above the step under its anchor.
    expect(shownStep(89, 89)).toBe(3);
    dissolvePrefab(id);
    expect(shownStep(89, 89)).toBe(3);
    // Where the layer has a patch, it covers the base as it covers anything painted there.
    expect(shownStep(84, 84)).toBe(2);
  });
});
