import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, loadScene, newCampaign, newSceneOnMap, openMapTab, reloadCampaign, resetScene, saveCampaign } from './campaign';
import { moodOf, produceFrame, resetSceneMood, setMood, setTvScene, setWorkspace, state, terrainShape, undo } from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { emptyTerrain, encodeTerrain, EncodeCache } from '../core/build/terrain/state';

/** The mood (E-71, E-97): the map's set in the Map Forge, a scene's own over it, shown on the TV. */
let files: Map<string, string>;
const MAP = 'library/mood.map.json';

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
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Mood', terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
}

describe('the mood (E-97)', () => {
  it('the Map Forge sets the map\'s; the sun sinks with the evening; one step of undo', async () => {
    await open();
    setMood({ timeOfDay: 'evening', season: 'autumn' });
    expect(moodOf(state.scene)).toEqual({ timeOfDay: 'evening', season: 'autumn' });
    expect(terrainShape()!.sunElevation).toBeLessThan(25);
    setMood({ season: undefined });
    expect(moodOf(state.scene)).toEqual({ timeOfDay: 'evening' });
    undo();
    expect(moodOf(state.scene).season).toBe('autumn');
    await saveCampaign();
    expect(JSON.parse(files.get(MAP)!).mood).toEqual({ timeOfDay: 'evening', season: 'autumn' });
  });

  it('a scene sets its own over the map\'s, kept in its file and its start; "wie Karte" takes it away; the TV shows it', async () => {
    await open();
    setMood({ timeOfDay: 'evening', season: 'autumn' });
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setMood({ timeOfDay: 'night', weather: 'rain' });
    expect(moodOf(state.scene)).toEqual({ timeOfDay: 'night', season: 'autumn', weather: 'rain' });
    setTvScene(state.scenePath);
    expect(produceFrame(1).map.mood).toEqual({ timeOfDay: 'night', season: 'autumn', weather: 'rain' });
    await saveCampaign();
    const file = JSON.parse(files.get(`campaigns/c/${state.scenePath!}`)!);
    expect(file.schemaVersion).toBe(15);
    expect(file.mood).toEqual({ timeOfDay: 'night', weather: 'rain' });
    // Read again: the scene's own mood comes back.
    const path = state.scenePath!;
    await reloadCampaign();
    await loadScene(path);
    expect(moodOf(state.scene).timeOfDay).toBe('night');
    resetSceneMood();
    expect(moodOf(state.scene)).toEqual({ timeOfDay: 'evening', season: 'autumn' });
  });

  it('a scene file of version 14 is read without a mood of its own', async () => {
    await open();
    await saveCampaign();
    await newSceneOnMap(MAP);
    await saveCampaign();
    const path = state.scenePath!;
    const doc = JSON.parse(files.get(`campaigns/c/${path}`)!);
    files.set(`campaigns/c/${path}`, JSON.stringify({ ...doc, schemaVersion: 14 }));
    await reloadCampaign();
    await loadScene(path);
    expect(state.scene.moodOverride).toBeUndefined();
    // Reset to the start: the start has no mood, the scene's own goes.
    setWorkspace('play');
    setMood({ timeOfDay: 'night' });
    await resetScene();
    expect(state.scene.moodOverride).toBeUndefined();
  });
});
