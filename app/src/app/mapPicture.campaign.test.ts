import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { builtMap } from '../core/mapCopy';
import { mapToFile } from '../core/storeys';
import { ringArea } from '../core/poly/shapes';
import type { PictureInput } from '../render/pixi/map-picture';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import type { DirtyRect } from '../core/pictureDirty';
import { forgetPictures, pictureIdle, pictureVersion, saveMapPicture, setPicturePainter, type PicturePart } from './mapPicture';
import { drawPatternPart } from './patterns';
import { addWallPoint, applyMapToTv, finishWallCommand, produceFrame, setTool, setTvScene, setWorkspace, shownTerrainKey, startWallCommand, state, undo } from './store';
import { fillGround } from './terrain';
import { loadShownTerrain } from './terrainFiles';
import { clearTerrain } from './terrainState';
import { placeOpening, setOpeningOption } from './openings';
import { pictureWallGroups, shownWallGroups } from './walls';

/** The storey picture made on saving (DC-152): painted when what it shows changed, beside the map file. */
let files: Map<string, string>;
let data: Map<string, Uint8Array>;
const MAP = 'library/maps/wiese/map.json';
const DATA = 'library/maps/wiese';

const mapFile = (slots: string[] = []) => ({
  kind: 'map', schemaVersion: 30, name: 'Wiese', widthPx: 700, heightPx: 350, grid: DEFAULT_GRID,
  storeys: [{ id: 'eg', name: 'Erdgeschoss', ground: { media: { resource: 'eg.ground.png', isVideo: false }, slots, blend: 'organic' } }],
});

beforeEach(() => {
  clearTerrain();
  files = new Map([[MAP, JSON.stringify(mapFile())]]);
  data = new Map();
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys(), ...data.keys()].filter((k) => k.startsWith(`${dir}/`)),
    createCampaign: async (name: string) => name.toLowerCase(),
    absolutePath: async (rel: string) => `/root/${rel}`,
    listLibrary: async () => library,
    writeMapData: async (map: string, name: string, bytes: Uint8Array) => void data.set(`${map.slice(0, -"/map.json".length)}/${name}`, bytes),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  // The asset protocol: files written before are there, others refused.
  vi.stubGlobal('fetch', async (url: string) => {
    const rel = decodeURIComponent(url.slice('dc-asset://file/'.length)).slice('/root/'.length);
    const bytes = data.get(rel);
    return bytes ? { ok: true, arrayBuffer: async () => bytes.slice().buffer } : { ok: false, status: 403 };
  });
  state.root = { root: '/root', suggested: '/root' };
  state.textures = { ...state.textures, entries: [{ ref: STONE, pack: 'Grundset', path: 'patterns/floor-stone.webp', name: 'floor-stone', art: 'patterns' }] };
  state.patternOptions = { shape: 'rect', texture: STONE, rotation: 0, color: null, opacity: 1, outline: false, softEdge: 0, brushSize: 2 };
  painted = [];
  library = [];
  forgetPictures();
  dropPainter = setPicturePainter(async (input) => {
    painted.push(input);
    return new Uint8Array([painted.length]);
  });
});
afterEach(async () => {
  dropPainter();
  await closeCampaign();
  delete window.dc;
  vi.unstubAllGlobals();
});

let painted: PictureInput[];
/** The library listing (its times decide whether a storey picture is older than its map). */
let library: LibraryEntry[] = [];
let dropPainter: () => void;
const STONE = 'pack:Grundset/patterns/floor-stone.webp';
const PICTURE = `${DATA}/eg.render.webp`;

async function openMap(file = MAP) {
  await newCampaign('C', false);
  await openMapTab(file);
  await loadShownTerrain();
}

/** Saved, and the picture painted if it is to be. */
async function save() {
  await saveCampaign(true);
  await saveMapPicture(state.mapFile);
}

const area = (groups: ReturnType<typeof shownWallGroups>) => groups.flatMap((g) => g.shape).reduce((n, p) => n + Math.abs(ringArea(p.outer)), 0);

describe('the storey picture', () => {
  it('a picture map with nothing built gets none; once built, at 140 px per cell; unchanged, not painted again', async () => {
    await openMap();
    await save();
    expect(painted).toHaveLength(0);
    setTool('ground');
    fillGround(1);
    await save();
    expect(painted).toHaveLength(1);
    expect(painted[0]).toMatchObject({ width: 1400, height: 700, scale: 2 });
    expect(data.get(PICTURE)).toEqual(new Uint8Array([1]));
    expect(pictureVersion(shownTerrainKey())).toBe(1);
    await save();
    expect(painted).toHaveLength(1);
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    await save();
    expect(painted).toHaveLength(2);
    expect(painted[1]!.patterns).toHaveLength(1);
  });

  it('a change paints only where it lies; states a newer one waits behind are not painted', async () => {
    const parts: PicturePart[] = [];
    dropPainter();
    dropPainter = setPicturePainter(async (input, part) => {
      painted.push(input);
      parts.push(part);
      return new Uint8Array([painted.length]);
    });
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    await save();
    expect(parts[0]!.dirty).toBe('all');
    drawPatternPart(rectPolygon(560, 210, 630, 280), false);
    await save();
    const dirty = parts[1]!.dirty as DirtyRect[];
    expect(dirty).toHaveLength(1);
    // Its box and what it may reach beyond (two cells): not the pattern at the other end.
    expect(dirty[0]).toEqual({ x: 420, y: 70, width: 350, height: 350 });
    // Three changes asked for before the first is painted: only the newest is.
    for (const x of [0, 140, 280]) {
      drawPatternPart(rectPolygon(x, 210, x + 70, 280), false);
      void saveMapPicture(state.mapFile);
    }
    await saveMapPicture(state.mapFile);
    expect(painted).toHaveLength(3);
    expect(painted[2]!.patterns).toHaveLength(5);
    expect(parts[2]!.dirty).toHaveLength(3);
    expect(data.get(PICTURE)).toEqual(new Uint8Array([3]));
  });

  it('after a picture that failed, the next one is painted whole', async () => {
    const dirty: PicturePart['dirty'][] = [];
    dropPainter();
    dropPainter = setPicturePainter(async (_input, part) => {
      dirty.push(part.dirty);
      if (dirty.length === 2) throw new Error('lost');
      return new Uint8Array([1]);
    });
    await openMap();
    for (const x of [0, 140, 280]) {
      drawPatternPart(rectPolygon(x, 0, x + 70, 70), false);
      await save();
    }
    expect(dirty[0]).toBe('all');
    expect(dirty[1]).not.toBe('all');
    expect(dirty[2]).toBe('all');
  });

  it('built away again: painted empty, so the old picture never shows what is gone', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    await save();
    undo();
    await save();
    expect(painted).toHaveLength(2);
    expect(painted[1]!.patterns).toHaveLength(0);
  });

  it('a built map without its picture gets it when it opens; with it, it is taken as it is', async () => {
    const BUILT = 'library/maps/wachturm/map.json';
    files.set(BUILT, JSON.stringify(mapToFile(builtMap('Wachturm', 10, 5, ['a', 'b', 'c', 'd']))));
    await openMap(BUILT);
    await saveMapPicture(BUILT);
    expect(painted).toHaveLength(1);
    expect(data.has('library/maps/wachturm/eg.render.webp')).toBe(true);
    await closeCampaign();
    clearTerrain();
    painted = [];
    await openMap(BUILT);
    await saveMapPicture(BUILT);
    expect(painted).toHaveLength(0);
    // Older than its map file (the app ended before it was painted): painted again when the map opens.
    await closeCampaign();
    clearTerrain();
    library = [{ name: 'maps/wachturm/map.json', size: 1, mtimeMs: 2000, sidecar: null, pictures: { 'eg.render.webp': { size: 1, mtimeMs: 1000 } } }];
    await openMap(BUILT);
    await new Promise((done) => setTimeout(done, 0));
    await pictureIdle();
    expect(painted).toHaveLength(1);
  });

  it('a secret door is wall in the picture (the TV must not see it); a door leaves its gap', async () => {
    await openMap();
    state.textures = { ...state.textures, entries: [...state.textures.entries, { ref: 'pack:Grundset/walls/brick.webp', pack: 'Grundset', path: 'walls/brick.webp', name: 'brick', art: 'walls' }] };
    startWallCommand();
    addWallPoint({ x: 0, y: 140 });
    addWallPoint({ x: 700, y: 140 });
    finishWallCommand();
    const whole = area(pictureWallGroups());
    setOpeningOption({ kind: 'secret-door', freestanding: false });
    placeOpening({ x: 350, y: 140 }, 8);
    expect(area(pictureWallGroups())).toBeCloseTo(whole, 0);
    expect(area(shownWallGroups())).toBeLessThan(whole - 1);
    setOpeningOption({ kind: 'door' });
    placeOpening({ x: 140, y: 140 }, 8);
    expect(area(pictureWallGroups())).toBeLessThan(whole - 1);
  });

  it('a picture that failed is logged and painted again on the next save; pictures after it are still painted', async () => {
    await openMap();
    let fail = true;
    dropPainter();
    dropPainter = setPicturePainter(async (input) => {
      if (fail) throw new Error('GPU lost');
      painted.push(input);
      return new Uint8Array([1]);
    });
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    await save();
    expect(state.log[0]).toMatchObject({ key: 'log.pictureFailed', params: { name: 'Wiese' } });
    expect(data.has(PICTURE)).toBe(false);
    fail = false;
    await save();
    expect(painted).toHaveLength(1);
    expect(data.has(PICTURE)).toBe(true);
  });

  it('asked for, then the campaign closed: the picture is still painted as it was asked for', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    await saveCampaign(true);
    await closeCampaign();
    expect(painted).toHaveLength(1);
    expect(painted[0]!.patterns).toHaveLength(1);
    expect(data.has(PICTURE)).toBe(true);
  });

  it('the TV\u2019s map: its picture waits with its other changes until they go to the TV (E-30)', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    await save();
    expect(painted).toHaveLength(1);
    await newSceneOnMap(MAP);
    await loadShownTerrain();
    setTvScene(state.scenePath!);
    const url = () => produceFrame(Date.now()).map.pictureUrl;
    await pictureIdle();
    const before = url();
    expect(before).toContain('eg.render.webp');
    setWorkspace('forge');
    drawPatternPart(rectPolygon(280, 0, 420, 140), false);
    expect(state.tvMapPending).toBe(true);
    await save();
    expect(painted).toHaveLength(1);
    expect(url()).toBe(before);
    applyMapToTv();
    await pictureIdle();
    expect(painted).toHaveLength(2);
    expect(url()).not.toBe(before);
  });
});
