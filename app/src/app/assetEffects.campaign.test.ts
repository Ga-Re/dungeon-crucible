import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { applyFogArea, tvRasterBlocks, beginStamp, endStamp, moveStamp, setPlacing, startPlacing, stopPlacing, undo, updatePasteCommand, assetSoundsOf, copySelection, fogAll, moveAssetTo, placeAsset, produceFrame, selectArea, setAssetInfo, setTvScene, setWorkspace, state, startPasteCommand, pasteAt, terrainShape, type AssetInfo } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { emptyTerrain, encodeTerrain, EncodeCache, pointOf, setPoints } from '../core/build/terrain/state';
import { blockKeyOf, localPoint, pointAt } from '../core/build/terrain/block';
import { classId } from '../core/build/terrain/groundTool';
import { rectPolygon } from '../core/fogModel';
import { fromCellSpace } from '../core/grid';

/** What placed assets bring with Asset-Sidecar v4 (E-96): a campfire with earth, a footprint, a sound, a shadow and a tint. */
let files: Map<string, string>;
const MAP = 'library/camp.map.json';
const FIRE = 'library/fire.png';
const fire: AssetInfo = {
  name: 'Campfire', kind: 'prop', url: 'dc-asset://file/fire.png', video: false, sizeCells: { w: 1, h: 1 },
  footprint: { x: 0.5, y: 0.5, r: 1 }, terrain: { ground: 'earth', x: 0.5, y: 0.5, r: 1.5 },
  sound: { sound: 'builtin:fire', radiusFt: 20, volume: 0.7, fade: true }, shadow: { heightFt: 4 }, tint: { hue: [-8, 8], value: [-0.05, 0.05] },
  placeOn: ['ground'], requires: { flat: true },
};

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

/** A map with a pond round cell (20, 20). */
async function open() {
  const pond: [number, number, number][] = [];
  for (let y = 76; y <= 84; y++) for (let x = 76; x <= 84; x++) pond.push([x, y, 255]);
  const terrain = setPoints(emptyTerrain(['temperate']), 'map', 'water', pond);
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Camp', walls: [], zones: [], lights: [], sounds: [], assets: [], terrain: await encodeTerrain(terrain, new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  setAssetInfo({ [FIRE]: fire });
  const grid = state.scene.map.grid;
  // The middle of cell (x, y).
  const mid = (x: number, y: number) => fromCellSpace(grid, { x: x + 0.5, y: y + 0.5 });
  return { grid, mid };
}

/** The ground class and weight at support point (px, py) in blocks. */
const groundIn = (blocks: ReadonlyMap<string, Parameters<typeof pointAt>[0]>, px: number, py: number) => {
  const b = blocks.get(blockKeyOf(px, py));
  const l = localPoint(px, py);
  return b ? [pointAt(b, 'ground1Class', l.x, l.y), pointAt(b, 'ground1Weight', l.x, l.y)] : [0, 0];
};

describe('placed assets with Asset-Sidecar v4 (E-96)', () => {
  it('earth lies under the campfire as shown, not painted; it moves with it; a copy takes the fire, not its earth', async () => {
    const { mid, grid } = await open();
    const id = placeAsset(FIRE, mid(5, 5), { snap: false })!;
    // The middle of cell (5, 5) is support point (22, 22).
    expect(groundIn(terrainShape()!.source.blocks, 22, 22)).toEqual([classId('earth'), 255]);
    expect(pointOf(terrainOf(MAP)!, 'map', 'ground1Class', 22, 22)).toBe(0);
    moveAssetTo(id, mid(10, 5), true);
    expect(groundIn(terrainShape()!.source.blocks, 22, 22)).toEqual([0, 0]);
    expect(groundIn(terrainShape()!.source.blocks, 42, 22)).toEqual([classId('earth'), 255]);
    // Copied and pasted: a second fire, and its earth only because the fire is there.
    selectArea([rectPolygon(...Object.values(fromCellSpace(grid, { x: 8, y: 3 })) as [number, number], ...Object.values(fromCellSpace(grid, { x: 13, y: 8 })) as [number, number])], 'replace');
    copySelection();
    startPasteCommand();
    pasteAt(fromCellSpace(grid, { x: 30, y: 30 }));
    expect(state.scene.map.assets).toHaveLength(2);
    expect(pointOf(terrainOf(MAP)!, 'map', 'ground1Class', 30 * 4 + 10, 30 * 4 + 10)).toBe(0);
  });

  it('the footprint keeps the scatter off; its sound plays in the Orchestrator; the TV gets footprint, shadow and tint, never the sound', async () => {
    const { mid, grid } = await open();
    placeAsset(FIRE, mid(5, 5), { snap: false });
    expect(terrainShape()!.footprints).toEqual([{ x: mid(5, 5).x, y: mid(5, 5).y, r: grid.cellWidth }]);
    expect(assetSoundsOf(state.scene).map((s) => s.sound)).toEqual(['builtin:fire']);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    applyFogArea(rectPolygon(grid.originX, grid.originY, grid.originX + 12 * grid.cellWidth, grid.originY + 12 * grid.cellHeight), 'reveal');
    const f = produceFrame(1);
    expect(f.map.footprints).toHaveLength(1);
    expect(f.assets).toHaveLength(1);
    expect(f.assets[0]!.shadow!.dx).toBeGreaterThan(0);
    expect(Math.abs(f.assets[0]!.tint!.hue)).toBeLessThanOrEqual(8);
    expect(JSON.stringify(f)).not.toContain('builtin:fire');
    // The earth under it reaches the TV's raster as the DM sees it.
    const sum = f.map.raster!.blocks['0_0']!;
    expect(groundIn(new Map([['0_0', tvRasterBlocks().get(sum)!]]), 22, 22)).toEqual([classId('earth'), 255]);
  });

  it('placed only where it may stand: not in the pond, and the log says what it needs', async () => {
    const { mid } = await open();
    expect(placeAsset(FIRE, mid(20, 20), { snap: false })).toBeNull();
    expect(state.scene.map.assets).toHaveLength(0);
    expect(state.log[0]!.key).toBe('log.assetDoesNotFit');
    expect(placeAsset(FIRE, mid(5, 5), { snap: false })).not.toBeNull();
  });

  it('the Stempel: dragging places one every spacing along the stroke, places in the pond left out; one step of undo', async () => {
    const { mid, grid } = await open();
    startPlacing(FIRE, 'Campfire');
    setPlacing({ spacing: 2, randomRotation: false, rotation: 0, snap: false });
    // From cell (10, 20) to (30, 20): through the pond at cells 19–21.
    beginStamp(mid(10, 20));
    for (let x = 11; x <= 30; x++) moveStamp(mid(x, 20));
    endStamp();
    const xs = state.scene.map.assets.map((a) => Math.round((a.x - grid.originX) / grid.cellWidth - 0.5)).sort((a, b) => a - b);
    // Every second cell, but 20 (in the pond).
    expect(xs).toEqual([10, 12, 14, 16, 18, 22, 24, 26, 28, 30]);
    expect(state.log.map((l) => l.key)).toContain('log.stampSkipped');
    expect(state.log.find((l) => l.key === 'log.stamped')?.params).toMatchObject({ n: 10 });
    undo();
    expect(state.scene.map.assets).toHaveLength(0);
    stopPlacing();
  });

  it('mirrored: placed mirrored at random or always, kept in the file, sent to the TV; a paste mirrored mirrors it back', async () => {
    const { mid, grid } = await open();
    startPlacing(FIRE, 'Campfire');
    setPlacing({ flip: true, snap: false });
    beginStamp(mid(5, 5));
    endStamp();
    stopPlacing();
    expect(state.scene.map.assets[0]!.flip).toBe(true);
    await saveCampaign();
    expect(JSON.parse(files.get(MAP)!).assets[0].flip).toBe(true);
    // Copied and pasted mirrored: as drawn before.
    selectArea([rectPolygon(...Object.values(fromCellSpace(grid, { x: 4, y: 4 })) as [number, number], ...Object.values(fromCellSpace(grid, { x: 7, y: 7 })) as [number, number])], 'replace');
    copySelection();
    startPasteCommand();
    updatePasteCommand({ flip: true });
    pasteAt(fromCellSpace(grid, { x: 30, y: 30 }));
    expect(state.scene.map.assets[1]!.flip).toBeUndefined();
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    applyFogArea(rectPolygon(grid.originX, grid.originY, grid.originX + 12 * grid.cellWidth, grid.originY + 12 * grid.cellHeight), 'reveal');
    expect(produceFrame(1).assets[0]!.flip).toBe(true);
  });
});
