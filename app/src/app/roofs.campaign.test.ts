import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab, saveCampaign, switchScene } from './campaign';
import { moveToken, produceFrame, setTool, setWorkspace, state, undo } from './store';
import { drawRoofPart, roofShapes, roofToolClick, setRoofOpen, setRoofView, setSun, shownRoofs } from './roofs';
import { setBuildings } from './buildings';
import { deleteSelectedShape, selectedRoof, updateSelectedRoof } from './shapeSelection';

/** Roofs (DC-160, E-109): put on with the tool, saved with the storey, closed on the TV until a character is inside. */
let files: Map<string, string>;
const MAP = 'library/maps/dorf/map.json';
const SCENE = 'campaigns/c/scenes/dorf.scene.json';
const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });

const mapFile = {
  kind: 'map', schemaVersion: 28, name: 'Dorf', widthPx: 1400, heightPx: 1400, grid: DEFAULT_GRID,
  storeys: [{ id: 'eg', name: 'Erdgeschoss', buildings: [{ id: 'haus', shape: [rect(140, 140, 420, 280)], floor: null, wall: 'builtin:textures/walls/brick' }] }],
};

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify(mapFile)]]);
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

describe('roofs in the Map Forge (DC-160)', () => {
  it('a click on a building roofs it, again chooses its roof; a rectangle gets one of its own; saved with the storey and the sun', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setTool('roofs');
    const cell = state.scene.map.grid.cellWidth;
    expect(roofToolClick({ x: 300, y: 300 })).toBe(true);
    const [onHouse] = shownRoofs();
    expect(onHouse).toMatchObject({ building: 'haus', form: 'hip', texture: null, overhang: cell * 0.25, ridge: 0 });
    expect(selectedRoof()?.id).toBe(onHouse!.id);
    // Again: no second roof, the one there is chosen.
    expect(roofToolClick({ x: 300, y: 300 })).toBe(true);
    expect(shownRoofs()).toHaveLength(1);
    // Off any building: nothing (a rectangle may be dragged).
    expect(roofToolClick({ x: 1000, y: 1000 })).toBe(false);
    drawRoofPart(rect(840, 700, 140, 420));
    const own = shownRoofs()[1]!;
    expect(own).toMatchObject({ shape: [rect(840, 700, 140, 420)], ridge: 90 });
    updateSelectedRoof({ form: 'gable', color: '#405060' });
    setSun(90);
    expect(roofShapes().shapes).toHaveLength(2);
    setRoofView('off');
    expect(roofShapes().shapes).toEqual([]);
    setRoofView('full');
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.sun).toBe(90);
    expect(saved.storeys[0].roofs).toEqual([
      { id: onHouse!.id, building: 'haus', form: 'hip', texture: null, overhang: cell * 0.25, ridge: 0 },
      { id: own.id, shape: [rect(840, 700, 140, 420)], form: 'gable', texture: null, color: '#405060', overhang: cell * 0.25, ridge: 90 },
    ]);
    // Undo takes the steps back one by one.
    undo();
    expect(state.scene.map.sun).toBeUndefined();
    undo();
    expect(shownRoofs()[1]!.form).toBe('hip');
  });

  it('a roof goes with its building, and by itself', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setTool('roofs');
    roofToolClick({ x: 300, y: 300 });
    drawRoofPart(rect(840, 700, 140, 140));
    deleteSelectedShape();
    expect(shownRoofs().map((r) => r.building)).toEqual(['haus']);
    setBuildings([]);
    expect(shownRoofs()).toEqual([]);
  });
});

describe('roofs on the TV (DC-160)', () => {
  it('closed while no player character is inside, gone while one is; by hand as the DM sets it, saved with the scene', async () => {
    const roofed = { ...mapFile, storeys: [{ ...mapFile.storeys[0], roofs: [{ id: 'dach', building: 'haus', form: 'gable', texture: null, overhang: 0, ridge: 0 }] }] };
    files.set(MAP, JSON.stringify(roofed));
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 20, name: 'Dorf', map: MAP,
      fogs: { eg: { revealed: [rect(0, 0, 1400, 1400)], remembered: [] } },
      tokens: [{ id: 't1', name: 'Held', label: 'H', kind: 'pc', x: 105, y: 105, size: 1, ringColor: '#ffffff', visionFt: 60, hp: 5, maxHp: 5, ac: 10, initiative: 0 }],
    }));
    setWorkspace('play');
    await switchScene('scenes/dorf.scene.json');
    state.tvScenePath = state.scenePath;
    expect(produceFrame(Date.now()).roofs).toMatchObject([{ form: 'gable', part: { outer: rect(140, 140, 420, 280).outer } }]);
    moveToken('t1', { x: 300, y: 300 }, true);
    expect(produceFrame(Date.now()).roofs).toEqual([]);
    // The DM's view leaves out what the TV has open.
    expect(roofShapes().shapes).toEqual([]);
    setRoofOpen('dach', false);
    expect(produceFrame(Date.now()).roofs).toHaveLength(1);
    await saveCampaign(true);
    expect(JSON.parse(files.get(SCENE)!).roofs).toEqual({ dach: false });
    setRoofOpen('dach', undefined);
    expect(produceFrame(Date.now()).roofs).toEqual([]);
  });
});
