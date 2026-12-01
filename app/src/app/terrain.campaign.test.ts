import { deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { encodePng } from '../core/png';
import { builtMap } from '../core/mapCopy';
import { mapToFile } from '../core/storeys';
import { emptyTerrain, fillTerrain, starterTerrainRef, weightAt } from '../core/terrain';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { addLight, setTool, state, undo } from './store';
import {
  addGroundSlots, applyGroundBiome, beginGroundStroke, endGroundStroke, fillGround, paintGround, setGroundOption, setGroundSlot,
  shownGround, shownTerrainLook, stepGroundSize, type GroundStroke,
} from './terrain';
import { loadShownTerrain, shownTerrainUnreadable } from './terrainFiles';
import { clearTerrain } from './terrainState';

/** The ground brush (E-102, DC-146): slots in the map file, weights as PNG beside it, undo per stroke. */
let files: Map<string, string>;
let data: Map<string, Uint8Array>;
const MAP = 'library/maps/dungeons/wiese/map.json';
const DATA = 'library/maps/dungeons/wiese';

const mapFile = (slots: string[] = []) => ({
  kind: 'map', schemaVersion: 23, name: 'Wiese', widthPx: 700, heightPx: 350, grid: DEFAULT_GRID,
  storeys: [{ id: 'eg', name: 'Erdgeschoss', ground: { media: { file: 'eg.ground.png', isVideo: false }, slots, blend: 'organic' } }],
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
    writeMapData: async (map: string, name: string, bytes: Uint8Array) => void data.set(`${map.slice(0, -'/map.json'.length)}/${name}`, bytes),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  // The asset protocol: files written before are there, others refused.
  vi.stubGlobal('fetch', async (url: string) => {
    const rel = decodeURIComponent(url.slice('dc-asset://file/'.length)).slice('/root/'.length);
    const bytes = data.get(rel);
    return bytes ? { ok: true, arrayBuffer: async () => bytes.slice().buffer } : { ok: false, status: 403 };
  });
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
  vi.unstubAllGlobals();
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
  await loadShownTerrain();
  setTool('ground');
}

/** Holds the brush at `p` (map px) for `seconds`; the stroke goes on until ended. */
function stroke(p: { x: number; y: number }, seconds: number, erase = false): GroundStroke {
  const s = beginGroundStroke(erase);
  expect(s).not.toBeNull();
  expect(paintGround(s!, p, p, seconds)).toBe(true);
  return s!;
}

const savedMap = () => JSON.parse(files.get(MAP)!);

describe('slots', () => {
  it('a map not painted yet offers Dungeondraft’s start (temperate, four slots) and keeps them once painted', async () => {
    await openMap();
    expect(shownGround().slots).toEqual(['temperate-grass', 'temperate-ground', 'temperate-earth', 'temperate-rock'].map(starterTerrainRef));
    stroke({ x: 350, y: 175 }, 0.2);
    await saveCampaign(true);
    expect(savedMap().storeys[0].ground).toMatchObject({ slots: shownGround().slots, media: { file: 'eg.ground.png' } });
  });

  it('a biome sets the first four slots, more slots take its other textures; a texture changes one slot; each undoable', async () => {
    await openMap();
    applyGroundBiome('winter');
    expect(shownGround().slots[0]).toBe(starterTerrainRef('winter-snow'));
    addGroundSlots();
    expect(shownGround().slots).toHaveLength(8);
    expect(shownGround().slots[4]).toBe(starterTerrainRef('winter-earth'));
    applyGroundBiome('desert');
    expect(shownGround().slots.slice(4)).toEqual(['winter-earth', 'winter-grass', 'winter-leaves', 'winter-moss'].map(starterTerrainRef));
    setGroundSlot(2, 'pack:Mein/terrain/lava.webp');
    expect(shownGround().slots[2]).toBe('pack:Mein/terrain/lava.webp');
    undo();
    expect(shownGround().slots[2]).toBe(starterTerrainRef('desert-gravel'));
  });

  it('size: [ and ] step at least half a cell, never past the limits', () => {
    setGroundOption({ size: 0.5 });
    stepGroundSize(1);
    expect(state.groundOptions.size).toBe(1);
    stepGroundSize(-1);
    stepGroundSize(-1);
    expect(state.groundOptions.size).toBe(0.5);
    setGroundOption({ size: 100 });
    expect(state.groundOptions.size).toBe(30);
  });
});

describe('painting', () => {
  it('a held brush builds up; a stroke is one undo step', async () => {
    await openMap();
    setGroundOption({ slot: 1, size: 2, intensity: 1 });
    const s = stroke({ x: 350, y: 175 }, 0.05);
    const centre = (t: ReturnType<typeof emptyTerrain>) => Math.floor(175 * t.height / 350) * t.width + Math.floor(350 * t.width / 700);
    const first = weightAt(shownTerrainLook()!.weights, 1, centre(shownTerrainLook()!.weights));
    paintGround(s, { x: 350, y: 175 }, { x: 350, y: 175 }, 0.05);
    endGroundStroke(s);
    const look = shownTerrainLook()!;
    expect(weightAt(look.weights, 1, centre(look.weights))).toBeGreaterThan(first);
    undo();
    expect(weightAt(shownTerrainLook()!.weights, 1, centre(look.weights))).toBe(0);
  });

  it('Alt erases on a picture map, also one whose picture is gone', async () => {
    await openMap();
    fillGround(0);
    const s = stroke({ x: 350, y: 175 }, 0.1, true);
    // Held: a few frames take the rest of the rim of the brush's middle.
    for (let i = 0; i < 5; i++) paintGround(s, { x: 350, y: 175 }, { x: 350, y: 175 }, 0.1);
    const w = shownTerrainLook()!.weights;
    expect(weightAt(w, 0, 20 * w.width + 40)).toBe(0);
    // A picture map whose picture is gone (trashed while used) is still one: Alt erases.
    state.scene = { ...state.scene, map: { ...state.scene.map, imageUrl: null } };
    expect(beginGroundStroke(true)).not.toBeNull();
  });

  it('undone while held, the stroke stops: the weights an undo step holds are never painted', async () => {
    await openMap();
    setGroundOption({ slot: 1, intensity: 1 });
    const first = stroke({ x: 350, y: 175 }, 0.1);
    endGroundStroke(first);
    const afterFirst = shownTerrainLook()!.weights;
    const before = Array.from(afterFirst.a);
    addLight({ x: 100, y: 100 });
    const second = stroke({ x: 200, y: 100 }, 0.1);
    undo();
    expect(shownTerrainLook()!.weights).toBe(afterFirst);
    expect(paintGround(second, { x: 200, y: 100 }, { x: 200, y: 100 }, 0.1)).toBe(false);
    expect(paintGround(first, { x: 200, y: 100 }, { x: 200, y: 100 }, 0.1)).toBe(false);
    expect(Array.from(afterFirst.a)).toEqual(before);
  });

  it('a save while the brush is held does not end the changes: the end of the stroke is saved too', async () => {
    await openMap();
    setGroundOption({ slot: 1, intensity: 1 });
    const s = stroke({ x: 350, y: 175 }, 0.05);
    await saveCampaign();
    expect(state.dirty).toBe(false);
    paintGround(s, { x: 350, y: 175 }, { x: 100, y: 175 }, 0.1);
    endGroundStroke(s);
    expect(state.dirty).toBe(true);
    data.clear();
    await saveCampaign();
    expect(data.has(`${DATA}/eg.weights.png`)).toBe(true);
  });

  it('"Fill" covers the storey with the chosen slot, undoable', async () => {
    await openMap();
    fillGround(2);
    const w = shownTerrainLook()!.weights;
    expect(weightAt(w, 2, 0)).toBe(255);
    undo();
    expect(weightAt(shownTerrainLook()!.weights, 2, 0)).toBe(0);
  });
});

describe('the files', () => {
  it('saving writes the weights as PNG beside the map – slots 5–8 only once used – and reads them back', async () => {
    await openMap();
    fillGround(1);
    await saveCampaign(true);
    expect([...data.keys()]).toEqual([`${DATA}/eg.weights.png`]);
    // Nothing changed: nothing written again.
    data.delete(`${DATA}/eg.weights.png`);
    await saveCampaign(true);
    expect(data.size).toBe(0);
    addGroundSlots();
    fillGround(5);
    await saveCampaign(true);
    expect([...data.keys()].sort()).toEqual([`${DATA}/eg.weights.png`, `${DATA}/eg.weights2.png`]);
    // Opened afresh: the weights come from the files.
    await closeCampaign();
    clearTerrain();
    await openMap();
    expect(weightAt(shownTerrainLook()!.weights, 5, 0)).toBe(255);
    expect(weightAt(shownTerrainLook()!.weights, 1, 0)).toBe(0);
  });

  it('a map shown but not painted writes no weights, whatever else is saved', async () => {
    await openMap();
    addLight({ x: 100, y: 100 });
    await saveCampaign(true);
    expect(data.size).toBe(0);
  });

  it('slots 5–8 without slots 1–4, or of another size, are kept: the brush stays off', async () => {
    const png = (w: number, h: number) => encodePng({ width: w, height: h, data: new Uint8Array(w * h * 4) }, async (d) => new Uint8Array(deflateSync(d)));
    data.set(`${DATA}/eg.weights2.png`, await png(80, 40));
    await openMap();
    expect(shownTerrainUnreadable()).toBe(true);
    await closeCampaign();
    clearTerrain();
    data.set(`${DATA}/eg.weights.png`, await png(80, 40));
    data.set(`${DATA}/eg.weights2.png`, await png(40, 20));
    await openMap();
    expect(shownTerrainUnreadable()).toBe(true);
    fillGround(0);
    await saveCampaign(true);
    expect(data.get(`${DATA}/eg.weights2.png`)!.length).toBeGreaterThan(0);
    expect((await png(40, 20)).length).toBe(data.get(`${DATA}/eg.weights2.png`)!.length);
  });

  it('a weights file there but refused by the asset protocol counts as unreadable, not as none', async () => {
    data.set(`${DATA}/eg.weights.png`, new Uint8Array([9]));
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 403 }));
    await openMap();
    expect(shownTerrainUnreadable()).toBe(true);
  });

  it('another map shown: its own ground, not the one painted before', async () => {
    const OTHER = 'library/maps/dungeons/burg/map.json';
    files.set(OTHER, JSON.stringify({ ...mapFile(), name: 'Burg', widthPx: 1400 }));
    await openMap();
    fillGround(1);
    await openMapTab(OTHER);
    await loadShownTerrain();
    expect(shownTerrainLook()!.width).toBe(1400);
    expect(weightAt(shownTerrainLook()!.weights, 1, 0)).toBe(0);
  });

  it('a map built without a picture (DC-163) opens with its first slot everywhere; nothing written until painted', async () => {
    const BUILT = 'library/maps/dungeons/wachturm/map.json';
    files.set(BUILT, JSON.stringify(mapToFile(builtMap('Wachturm', 10, 5, ['a', 'b', 'c', 'd']))));
    await newCampaign('C', false);
    await openMapTab(BUILT);
    await loadShownTerrain();
    expect(state.scene.map.imageUrl).toBeNull();
    const w = shownTerrainLook()!.weights;
    expect(w.width).toBe(80);
    expect(weightAt(w, 0, 0)).toBe(255);
    expect(weightAt(w, 0, w.width * w.height - 1)).toBe(255);
    // Nothing below to show: Alt does not erase.
    expect(beginGroundStroke(true)).toBeNull();
    await saveCampaign(true);
    expect(data.size).toBe(0);
  });

  it('a weights file that cannot be read is never written over: the brush stays off', async () => {
    files.set(MAP, JSON.stringify(mapFile(['pack:Grundset/terrain/grass.webp'])));
    data.set(`${DATA}/eg.weights.png`, new Uint8Array([1, 2, 3]));
    await openMap();
    expect(shownTerrainUnreadable()).toBe(true);
    expect(beginGroundStroke(false)).toBeNull();
    fillGround(0);
    await saveCampaign(true);
    expect([...data.get(`${DATA}/eg.weights.png`)!]).toEqual([1, 2, 3]);
    expect(state.log.some((l) => l.key === 'log.terrainUnreadable')).toBe(true);
  });

  it('weights an image program saved (same size, RGBA) are read', async () => {
    files.set(MAP, JSON.stringify(mapFile(['a', 'b'])));
    const t = fillTerrain(emptyTerrain(80, 40), 1);
    data.set(`${DATA}/eg.weights.png`, await encodePng({ width: 80, height: 40, data: new Uint8Array(t.a.buffer) }, async (d) => new Uint8Array(deflateSync(d))));
    await openMap();
    expect(weightAt(shownTerrainLook()!.weights, 1, 0)).toBe(255);
  });
});
