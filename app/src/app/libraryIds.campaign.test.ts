import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, newSceneOnMap, openCampaign, openMapTab, saveCampaign } from './campaign';
import { checkpoint, placeAsset, state } from './store';
import { rescanIndex } from './libraryIndex';

/** References into the library by id (E-107, DC-170): things the DM moves in the Finder are still found. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const FASS = 'library/assets/objects/fass.png';

const mapFile = (extra: object = {}) => JSON.stringify({
  kind: 'map', schemaVersion: 24, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
  storeys: [{ id: 'eg', name: 'Erdgeschoss' }], ...extra,
});

/** The listing as the main process makes it: map files with their text, content files with their sidecars. */
function entries(): LibraryEntry[] {
  return [...files.keys()]
    .filter((k) => (k.startsWith('library/maps/') && k.endsWith('/map.json')) || (/^library\/(assets|audio|handouts)\//.test(k) && !k.endsWith('.dm.json')))
    .map((k) => ({ name: k.slice('library/'.length), size: 1, mtimeMs: 1, sidecar: k.endsWith('/map.json') ? files.get(k)! : (files.get(`${k}.dm.json`) ?? null) }));
}

/** Moves a file or folder as the Finder would (its sidecar along). */
function move(from: string, to: string): void {
  for (const k of [...files.keys()]) {
    if (k === from || k.startsWith(`${from}/`) || k === `${from}.dm.json`) {
      files.set(to + k.slice(from.length), files.get(k)!);
      files.delete(k);
    }
  }
}

beforeEach(() => {
  files = new Map([[MAP, mapFile()], [FASS, ''], ['library/audio/ambient/wind.ogg', '']]);
  const api: Partial<DcApi> = {
    listLibrary: async () => entries(),
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`) && !k.slice(dir.length + 1).includes('/')),
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

const sceneFile = () => JSON.parse(files.get([...files.keys()].find((k) => k.endsWith('.scene.json'))!)!);

describe('references by id (E-107)', () => {
  it('a scene, its placed asset and its sound are written by id; things referred to the first time get one', async () => {
    await newCampaign('C', false);
    await newSceneOnMap(MAP);
    placeAsset(FASS, { x: 70, y: 70 });
    // The scene's ambience: what the soundboard plays for it.
    state.soundboard.ambience.push({ id: 'library/audio/ambient/wind.ogg', volume: 0.5, playing: true });
    checkpoint();
    await saveCampaign(true);
    const mapId = JSON.parse(files.get(MAP)!).id;
    expect(mapId).toMatch(/^l-/);
    const scene = sceneFile();
    expect(scene.map).toEqual({ id: mapId, path: MAP });
    // The asset had no sidecar: it got one, with its id.
    const fass = JSON.parse(files.get(`${FASS}.dm.json`)!);
    expect(fass).toMatchObject({ kind: 'asset', name: 'fass', id: expect.stringMatching(/^l-/) });
    // Placed in the Map Forge: on the map.
    expect(JSON.parse(files.get(MAP)!).storeys[0].assets[0].assetPath).toEqual({ id: fass.id, path: FASS });
    expect(scene.ambience[0].path).toEqual({ id: expect.stringMatching(/^l-/), path: 'library/audio/ambient/wind.ogg' });
  });

  it('moved in the Finder, the map, the asset and the sound are found by their ids; the files say where they are now', async () => {
    await newCampaign('C', false);
    await newSceneOnMap(MAP);
    placeAsset(FASS, { x: 70, y: 70 });
    // The scene's ambience: what the soundboard plays for it.
    state.soundboard.ambience.push({ id: 'library/audio/ambient/wind.ogg', volume: 0.5, playing: true });
    checkpoint();
    await saveCampaign(true);
    const scenePath = state.scenePath!;
    await closeCampaign();
    move('library/maps/turm', 'library/maps/dungeons/wachturm');
    move(FASS, 'library/assets/objects/barrels/fass.png');
    move('library/audio/ambient/wind.ogg', 'library/audio/ambient/outside/wind.ogg');
    await openCampaign('c');
    expect(state.mapFile).toBe('library/maps/dungeons/wachturm/map.json');
    expect(state.scenePath).toBe(scenePath);
    expect(state.scene.map.assets.map((a) => a.assetPath)).toEqual(['library/assets/objects/barrels/fass.png']);
    expect(state.sceneDoc!.ambience.map((a) => a.path)).toEqual(['library/audio/ambient/outside/wind.ogg']);
    // Saved again, the files carry the paths of now.
    state.sceneDoc!.name = 'Turm 2';
    await saveCampaign(true);
    expect(sceneFile().map.path).toBe('library/maps/dungeons/wachturm/map.json');
  });

  it('a map on another map\'s picture follows that map where it moved', async () => {
    files.set('library/maps/turm/eg.ground.png', '');
    files.set(MAP, mapFile({ id: 'l-turm', storeys: [{ id: 'eg', name: 'EG', ground: { media: { resource: 'eg.ground.png' } } }] }));
    files.set('library/maps/nacht/map.json', mapFile({ name: 'Nacht', storeys: [{ id: 'eg', name: 'EG', ground: { media: { resource: { id: 'l-turm', path: 'library/maps/turm/eg.ground.png' } } } }] }));
    move('library/maps/turm', 'library/maps/alt/turm');
    await newCampaign('C', false);
    await openMapTab('library/maps/nacht/map.json');
    expect(state.mapResource).toBe('library/maps/alt/turm/eg.ground.png');
  });

  it('an id two things carry (copied in the Finder): the older keeps it, the copy gets its own, said in the log', async () => {
    files.set(MAP, mapFile({ id: 'l-turm' }));
    files.set('library/maps/turm-kopie/map.json', mapFile({ id: 'l-turm', name: 'Kopie' }));
    const list = entries();
    list.find((e) => e.name === 'maps/turm-kopie/map.json')!.mtimeMs = 5;
    window.dc!.listLibrary = async () => list;
    await rescanIndex();
    expect(JSON.parse(files.get(MAP)!).id).toBe('l-turm');
    const copy = JSON.parse(files.get('library/maps/turm-kopie/map.json')!);
    expect(copy.id).toMatch(/^l-/);
    expect(copy.id).not.toBe('l-turm');
    expect(copy.name).toBe('Kopie');
    expect(state.log.some((l) => l.key === 'log.duplicateId')).toBe(true);
  });
});
