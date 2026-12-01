import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { applyFogArea, setAssetSoundLevel, beginStamp, endStamp, moveStamp, setPlacing, startPlacing, stopPlacing, undo, updatePasteCommand, assetSoundsOf, copySelection, fogAll, placeAsset, produceFrame, selectArea, setAssetInfo, setTvScene, setWorkspace, state, startPasteCommand, pasteAt, type AssetInfo } from './store';
import { mapSidecarFromScene } from '../core/persistence';
import { mapToFile } from '../core/storeys';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { fromCellSpace } from '../core/grid';

/** What placed assets bring with Asset-Sidecar v4 (E-96, E-99): a campfire with a sound and a tint. */
let files: Map<string, string>;
const MAP = 'library/maps/dungeons/camp/map.json';
const FIRE = 'library/fire.png';
const fire: AssetInfo = {
  name: 'Campfire', kind: 'prop', url: 'dc-asset://file/fire.png', video: false, sizeCells: { w: 1, h: 1 },
  sound: { sound: 'builtin:fire', radiusFt: 20, volume: 0.7, fade: true }, tint: { hue: [-8, 8], value: [-0.05, 0.05] },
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

/** An empty map on a picture. */
async function open() {
  files.set(MAP, JSON.stringify(mapToFile({ ...mapSidecarFromScene(createSampleScene(), 'file:eg.ground.png', 'map'), name: 'Camp', walls: [], zones: [], lights: [], sounds: [], assets: [] })));
  await newCampaign('C', false);
  await openMapTab(MAP);
  setAssetInfo({ [FIRE]: fire });
  const grid = state.scene.map.grid;
  // The middle of cell (x, y).
  const mid = (x: number, y: number) => fromCellSpace(grid, { x: x + 0.5, y: y + 0.5 });
  return { grid, mid };
}

describe('placed assets with Asset-Sidecar v4 (E-96)', () => {
  it('its sound plays in the Orchestrator; the TV gets its tint, never the sound', async () => {
    const { mid, grid } = await open();
    placeAsset(FIRE, mid(5, 5), { snap: false });
    expect(assetSoundsOf(state.scene).map((s) => s.sound)).toEqual(['builtin:fire']);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    applyFogArea(rectPolygon(grid.originX, grid.originY, grid.originX + 12 * grid.cellWidth, grid.originY + 12 * grid.cellHeight), 'reveal');
    const f = produceFrame(1);
    expect(f.assets).toHaveLength(1);
    expect(Math.abs(f.assets[0]!.tint!.hue)).toBeLessThanOrEqual(8);
    expect(JSON.stringify(f)).not.toContain('builtin:fire');
    // Its level in this scene: silenced, kept in the scene file, given back.
    const id = assetSoundsOf(state.scene)[0]!.id;
    setAssetSoundLevel(id, 0);
    expect(assetSoundsOf(state.scene)[0]!.level).toBe(0);
    await saveCampaign();
    expect(JSON.parse(files.get(`campaigns/c/${state.scenePath}`)!).soundLevels).toEqual({ [id]: 0 });
    setAssetSoundLevel(id, null);
    expect(assetSoundsOf(state.scene)[0]!.level).toBeUndefined();
  });

  it('the Stempel: dragging places one every spacing along the stroke; one step of undo', async () => {
    const { mid, grid } = await open();
    startPlacing(FIRE, 'Campfire');
    setPlacing({ spacing: 2, randomRotation: false, rotation: 0, snap: false });
    beginStamp(mid(10, 20));
    for (let x = 11; x <= 30; x++) moveStamp(mid(x, 20));
    endStamp();
    const xs = state.scene.map.assets.map((a) => Math.round((a.x - grid.originX) / grid.cellWidth - 0.5)).sort((a, b) => a - b);
    expect(xs).toEqual([10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]);
    expect(state.log.find((l) => l.key === 'log.stamped')?.params).toMatchObject({ n: 11 });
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
    expect(JSON.parse(files.get(MAP)!).storeys[0].assets[0].flip).toBe(true);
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
