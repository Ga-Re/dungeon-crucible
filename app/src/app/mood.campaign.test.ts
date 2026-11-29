import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, loadScene, newCampaign, newSceneOnMap, openMapTab, reloadCampaign, resetScene, saveCampaign } from './campaign';
import { moodOf, moodSoundsOf, placeAsset, produceFrame, rainOf, resetSceneMood, shownMoodOf, setLeakCheck, setMood, setSourceLevel, setTvScene, setWorkspace, soundListeners, soundView, state, terrainShape, undo, updateLeakCheck, withSceneLevels } from './store';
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

async function open(rockGround = false) {
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Mood', ...(rockGround ? { rockGround: true } : {}), terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
}

describe('the mood (E-97)', () => {
  it('under the ground no weather, clouds or season are drawn or heard; the haze stays; the panel keeps them', async () => {
    await open(true);
    setMood({ timeOfDay: 'evening', season: 'winter', weather: 'rain', clouds: 0.6, haze: 0.4 });
    expect(moodOf(state.scene)).toMatchObject({ season: 'winter', weather: 'rain', clouds: 0.6 });
    expect(shownMoodOf(state.scene)).toEqual({ timeOfDay: 'evening', haze: 0.4 });
    const shape = terrainShape()!;
    expect(shape.snowCover).toBeFalsy();
    expect(shape.rain).toBeFalsy();
    expect(shape.season).toBeFalsy();
    expect(rainOf(state.scene)).toBeNull();
  });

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

describe('the map\'s own sounds (E-72, E-97)', () => {
  it('trees together make a forest; rain is heard everywhere; a scene sets their levels, kept in its file', async () => {
    await open();
    const g = state.scene.map.grid;
    for (const [x, y] of [[2, 2], [3, 2], [2.5, 3.5]]) placeAsset('builtin:object/tree-a', { x: g.originX + x * g.cellWidth, y: g.originY + y * g.cellHeight }, { snap: false });
    expect(moodSoundsOf(state.scene).map((x) => x.id)).toEqual(['forest~0_0']);
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setMood({ weather: 'rain' });
    expect(rainOf(state.scene)).toMatchObject({ muffle: 0 });
    setSourceLevel('forest~0_0', 0.2);
    setSourceLevel('rain', 0);
    expect(withSceneLevels(state.scene, moodSoundsOf(state.scene))[0]!.level).toBe(0.2);
    expect(rainOf(state.scene)!.gain).toBe(0);
    await saveCampaign();
    const path = state.scenePath!;
    expect(JSON.parse(files.get(`campaigns/c/${path}`)!).soundLevels).toMatchObject({ 'forest~0_0': 0.2, rain: 0 });
    await reloadCampaign();
    await loadScene(path);
    expect(state.scene.derivedLevels).toEqual({ 'forest~0_0': 0.2, rain: 0 });
    // Its own level again: as worked out.
    setWorkspace('play');
    setSourceLevel('forest~0_0', null);
    expect(state.scene.derivedLevels).toEqual({ rain: 0 });
  });

  it('in the Map Forge the test figure listens (E-43); without it nothing plays there', async () => {
    await open();
    expect(soundView()).toBeNull();
    setLeakCheck(true);
    updateLeakCheck({ figure: { x: 300, y: 400 } });
    expect(soundView()).toBe(state.scene);
    expect(soundListeners(state.scene)).toEqual([{ x: 300, y: 400 }]);
  });
});
