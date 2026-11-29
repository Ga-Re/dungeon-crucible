import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { beginStamp, endStamp, moveStamp, placingPrefab, previewPlacing, setPlacing, startPlacing, stopPlacing, deletePrefab, dissolvePrefab, placePrefab, prefabAt, selectArea, setAssetInfo, shownPlacements, state, turnPrefab, undo, type AssetInfo } from './store';
import { refreshVault, savePrefab } from './vault';
import { mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { fromCellSpace } from '../core/grid';

/** Prefabs (E-65, E-96, E-99): saved from a selection, placed as linked instances, changed as a whole, dissolved. */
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

/** A map with a campfire at cell (2.5, 2.5). */
async function open() {
  const scene = createSampleScene();
  const grid = scene.map.grid;
  const at = (x: number, y: number) => fromCellSpace(grid, { x, y });
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, 'library/camp.png', 'map'), name: 'Camp', walls: [], zones: [], lights: [], sounds: [], assets: [{ id: 'f1', assetPath: FIRE, ...at(2.5, 2.5), rotation: 0, scale: 1 }] }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  setAssetInfo({ [FIRE]: fire });
  const area = (x0: number, y0: number, x1: number, y1: number) => rectPolygon(at(x0, y0).x, at(x0, y0).y, at(x1, y1).x, at(x1, y1).y);
  return { at, area };
}

describe('prefabs (E-96)', () => {
  it('saved from the selection: a new library file with the assets in it; walls and lights stay out, the log says so', async () => {
    const { at, area } = await open();
    state.scene.walls.push({ id: 'w1', kind: 'wall', x1: at(1, 4).x, y1: at(1, 4).y, x2: at(4, 4).x, y2: at(4, 4).y });
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = await savePrefab('Lager');
    expect(path).toBe('library/lager.prefab.json');
    const doc = JSON.parse(files.get(path!)!);
    expect(doc).toMatchObject({ kind: 'prefab', schemaVersion: 1, name: 'Lager' });
    expect(doc).not.toHaveProperty('raster');
    expect(doc.assets).toHaveLength(1);
    expect(doc.assets[0]).toMatchObject({ assetPath: FIRE, x: 1.5, y: 1.5 });
    expect(state.log.some((l) => l.key === 'log.prefabOnlyAssets')).toBe(true);
    expect(state.prefabs[path!]?.name).toBe('Lager');
    // A second one of the same name gets a file of its own.
    expect(await savePrefab('Lager')).toBe('library/lager-2.prefab.json');
  });

  it('placed: its assets show where it lies, nothing is written into the map; it follows its file; turned as a whole; one step of undo each', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    // Its middle (cell 2, 2 from the anchor at 1, 1) near cell (22, 22): the anchor at (20, 20).
    const id = placePrefab(path, at(22, 22))!;
    const pl = state.scene.map.prefabs![0]!;
    expect(fromCellSpace(state.scene.map.grid, { x: 20, y: 20 })).toEqual({ x: pl.x, y: pl.y });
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
    expect(state.scene.map.prefabs![0]).toMatchObject(at(24, 20));
    expect(shownPlacements(state.scene).find((a) => a.id === `${id}_a1`)).toMatchObject(at(24 - 1.5, 22.5));
    undo();
    expect(state.scene.map.prefabs![0]!.rotation).toBe(0);
    deletePrefab(id);
    expect(state.scene.map.prefabs ?? []).toEqual([]);
  });

  it('dissolved: its assets placed with new ids, the link gone; one step of undo', async () => {
    const { at, area } = await open();
    selectArea([area(1, 1, 5, 5)], 'replace');
    const path = (await savePrefab('Lager'))!;
    const id = placePrefab(path, at(22, 22))!;
    expect(dissolvePrefab(id)).toBe(true);
    expect(state.scene.map.prefabs ?? []).toEqual([]);
    expect(state.scene.map.assets).toHaveLength(2);
    expect(state.scene.map.assets.some((a) => a.id.startsWith(id))).toBe(false);
    undo();
    expect(state.scene.map.prefabs).toHaveLength(1);
    expect(state.scene.map.assets).toHaveLength(1);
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
    expect(state.scene.map.prefabs![0]).toMatchObject({ x: ghost.x, y: ghost.y, rotation: 90, flip: true });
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
});
