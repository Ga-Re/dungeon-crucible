import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, newSceneOnMap, openCampaign, openMapTab, reassignSceneMap, saveCampaign } from './campaign';
import { assignMissing, closeMissing } from './missing';
import { moveLibraryMap, refreshLibraryMaps } from './library';
import { addVariant, moveVaultItems, refreshVault } from './vault';
import { fakeLibrary } from '../test/fakeLibrary';
import { checkpoint, placeAsset, state } from './store';
import { ensureIds, rescanIndex, withRefs } from './libraryIndex';

// No sound here: what plays is the soundboard's state.
vi.mock('./audio', async (original) => ({ ...(await original<typeof import('./audio')>()), playAmbience: () => undefined, stopAmbience: () => undefined }));

/** References into the library by id (E-107, DC-170): things the DM moves in the Finder are still found. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const FASS = 'library/assets/objects/fass.png';

const mapFile = (extra: object = {}) => JSON.stringify({
  kind: 'map', schemaVersion: 26, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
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
    // As the main process moves: a map folder or a file with its sidecar, into a folder of its type.
    moveInLibrary: async (rel: string, toDir: string) => {
      const to = `${toDir}/${rel.split('/').pop()!}`;
      move(rel, to);
      return to;
    },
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

describe('what the library lacks (E-107, DC-170 b)', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('an asset gone from the library is asked about when the map opens; assigned anew, every reference follows', async () => {
    files.set('library/assets/objects/tonne.png', '');
    await newCampaign('C', false);
    await openMapTab(MAP);
    placeAsset(FASS, { x: 70, y: 70 });
    placeAsset(FASS, { x: 140, y: 70 });
    await saveCampaign(true);
    await closeCampaign();
    files.delete(FASS);
    files.delete(`${FASS}.dm.json`);
    await openCampaign('c');
    await openMapTab(MAP);
    await settle();
    expect(state.missing?.items).toEqual([{ path: FASS, kind: 'asset' }]);
    // The placements stay, shown as placeholders.
    expect(state.scene.map.assets.map((a) => a.assetPath)).toEqual([FASS, FASS]);
    assignMissing(FASS, 'library/assets/objects/tonne.png');
    expect(state.missing).toBeNull();
    expect(state.scene.map.assets.map((a) => a.assetPath)).toEqual(['library/assets/objects/tonne.png', 'library/assets/objects/tonne.png']);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].assets.map((a: { assetPath: { path: string } }) => a.assetPath.path)).toEqual(['library/assets/objects/tonne.png', 'library/assets/objects/tonne.png']);
  });

  it('"Später" leaves the placeholders; back in the library, the thing shows again', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    placeAsset(FASS, { x: 70, y: 70 });
    await saveCampaign(true);
    await closeCampaign();
    const kept = [files.get(FASS)!, files.get(`${FASS}.dm.json`)!];
    files.delete(FASS);
    files.delete(`${FASS}.dm.json`);
    await openCampaign('c');
    await openMapTab(MAP);
    await settle();
    expect(state.missing).not.toBeNull();
    closeMissing();
    await saveCampaign(true);
    await closeCampaign();
    // Put back under another folder: found by its id.
    files.set('library/assets/objects/back/fass.png', kept[0]!);
    files.set('library/assets/objects/back/fass.png.dm.json', kept[1]!);
    await openCampaign('c');
    await openMapTab(MAP);
    await settle();
    expect(state.missing).toBeNull();
    expect(state.scene.map.assets.map((a) => a.assetPath)).toEqual(['library/assets/objects/back/fass.png']);
  });

  it('a scene whose map is gone is not shown: its map is asked for, and with one assigned it opens', async () => {
    files.set('library/maps/halle/map.json', mapFile({ name: 'Halle' }));
    await newCampaign('C', false);
    await newSceneOnMap(MAP);
    const scenePath = state.scenePath!;
    await saveCampaign(true);
    await closeCampaign();
    for (const k of [...files.keys()]) if (k.startsWith('library/maps/turm/')) files.delete(k);
    await openCampaign('c');
    expect(state.missing).toMatchObject({ items: [{ kind: 'map' }], scene: scenePath });
    await reassignSceneMap(scenePath, 'library/maps/halle/map.json');
    expect(state.missing).toBeNull();
    expect(state.mapFile).toBe('library/maps/halle/map.json');
    expect(sceneFile().map.path).toBe('library/maps/halle/map.json');
  });
});

describe('moving in the catalog and the Vault (E-107, DC-170 c)', () => {
  it('a map moves into another category; its scene still finds it; not while it is open', async () => {
    await newCampaign('C', false);
    await newSceneOnMap(MAP);
    await saveCampaign(true);
    await refreshLibraryMaps();
    // Open in its scene's tab: not moved, said in the log.
    expect(await moveLibraryMap(MAP, 'dungeons')).toBeNull();
    expect(state.log.some((l) => l.key === 'log.moveOpenMap')).toBe(true);
    await closeCampaign();
    await newCampaign('D', false);
    await refreshLibraryMaps();
    expect(await moveLibraryMap(MAP, 'dungeons')).toBe('library/maps/dungeons/turm/map.json');
    expect(files.has('library/maps/dungeons/turm/map.json') && !files.has(MAP)).toBe(true);
    await closeCampaign();
    await openCampaign('c');
    expect(state.mapFile).toBe('library/maps/dungeons/turm/map.json');
  });

  it('an asset moves into another folder; the open map refers to it there at once', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    placeAsset(FASS, { x: 70, y: 70 });
    await refreshVault();
    expect(await moveVaultItems([FASS], 'library/assets/objects/barrels')).toEqual(['library/assets/objects/barrels/fass.png']);
    expect(state.scene.map.assets.map((a) => a.assetPath)).toEqual(['library/assets/objects/barrels/fass.png']);
    expect(state.vault.selected).toEqual(['library/assets/objects/barrels/fass.png']);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].assets[0].assetPath.path).toBe('library/assets/objects/barrels/fass.png');
  });
});

describe('a sound moved while it plays (E-107)', () => {
  it('the soundboard follows it; the live scene keeps it by its id', async () => {
    await newCampaign('C', false);
    await newSceneOnMap(MAP);
    state.soundboard.ambience.push({ id: 'library/audio/ambient/wind.ogg', volume: 0.5, playing: true });
    checkpoint();
    await saveCampaign(true);
    const id = sceneFile().ambience[0].path.id;
    await refreshVault();
    await moveVaultItems(['library/audio/ambient/wind.ogg'], 'library/audio/ambient/outside');
    expect(state.soundboard.ambience.find((a) => a.playing)?.id).toBe('library/audio/ambient/outside/wind.ogg');
    checkpoint();
    await saveCampaign(true);
    expect(sceneFile().ambience[0].path).toEqual({ id, path: 'library/audio/ambient/outside/wind.ogg' });
  });
  it('a placed asset made a package\'s variant (DC-172) keeps its id: the map follows at once and finds it again by its id', async () => {
    const fake = fakeLibrary(files);
    Object.assign(window.dc!, { listLibrary: fake.listLibrary, createThingFolder: fake.createThingFolder });
    files.set('library/assets/objects/fass_2.png', '');
    await newCampaign('C', false);
    await openMapTab(MAP);
    placeAsset(FASS, { x: 70, y: 70 });
    checkpoint();
    await saveCampaign(true);
    const id = JSON.parse(files.get(`${FASS}.dm.json`)!).id;
    await refreshVault();
    expect(await addVariant(FASS, 'library/assets/objects/fass_2.png')).toBe(true);
    const now = 'library/assets/objects/fass/fass.png';
    expect(JSON.parse(files.get('library/assets/objects/fass/asset.json')!).variants[0]).toMatchObject({ file: 'fass.png', id });
    expect(state.scene.map.assets[0]!.assetPath).toBe(now);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].assets[0].assetPath).toEqual({ id, path: now });
    // Moved back by hand in the Finder: found by its id in the package.
    await closeCampaign();
    move('library/assets/objects/fass', 'library/assets/objects/cellar/fass');
    await openCampaign('c');
    await openMapTab(MAP);
    expect(state.scene.map.assets[0]!.assetPath).toBe('library/assets/objects/cellar/fass/fass.png');
  });
  it('a texture of the DM\'s own (DC-173) gets its id in a sidecar of its own at its first reference', async () => {
    const T = 'library/textures/walls/stone/quader.webp';
    files.set(T, '');
    Object.assign(window.dc!, { listLibrary: fakeLibrary(files).listLibrary });
    await rescanIndex();
    await ensureIds([T]);
    const side = JSON.parse(files.get(`${T}.dm.json`)!);
    expect(side).toMatchObject({ kind: 'asset', assetKind: 'texture', id: expect.stringMatching(/^l-/) });
    expect(withRefs({ walls: [{ style: T }] })).toEqual({ walls: [{ style: { id: side.id, path: T } }] });
  });
});
