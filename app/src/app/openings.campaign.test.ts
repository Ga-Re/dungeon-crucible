import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { state, undo } from './store';
import { beginShapeEdit, deleteSelectedShape, moveOpening, pickOpening, pickWallLine, selectedOpening, updateSelectedOpening } from './shapeSelection';
import { addWallPoint, finishWallCommand, setTool, sightWalls, startWallCommand, toggleDoor } from './store';
import { placeFreeOpening, placeOpening, setOpeningOption } from './openings';

/** The openings tool (DC-149): on walls drawn as lines and free-standing; doors, gaps, editing through the selection. */
let files: Map<string, string>;
const MAP = 'library/halle.map.json';
const STONE = 'pack:Grundset/patterns/floor-stone.webp';
const WOOD = 'pack:Grundset/patterns/floor-wood.webp';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 20, name: 'Halle', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [{ id: 'eg', name: 'Erdgeschoss', ground: { slots: [], blend: 'organic' } }],
  })]]);
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async () => [],
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.textures = { ...state.textures, entries: [
    { ref: STONE, pack: 'Grundset', path: 'patterns/floor-stone.webp', name: 'floor-stone', art: 'patterns' },
    { ref: WOOD, pack: 'Grundset', path: 'patterns/floor-wood.webp', name: 'floor-wood', art: 'patterns' },
  ] };
  state.patternOptions = { shape: 'rect', texture: null, rotation: 0, color: null, opacity: 1, outline: false, softEdge: 0, brushSize: 2 };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
}

const openings = () => state.scene.mapAside?.openings ?? [];
const lines = () => state.scene.mapAside?.walls ?? [];

async function wallAcross() {
  await openMap();
  startWallCommand();
  addWallPoint({ x: 0, y: 300 });
  addWallPoint({ x: 700, y: 300 });
  finishWallCommand();
}

describe('openings', () => {
  it('a click on a wall puts the opening there with the options; it leaves a gap, a closed door blocks it; one step', async () => {
    await wallAcross();
    setOpeningOption({ kind: 'door', width: 1, flipped: true });
    expect(state.tool).toBe('openings');
    expect(placeOpening({ x: 350, y: 303 }, 8)).toBe(true);
    const o = openings()[0]!;
    expect(o).toMatchObject({ kind: 'door', look: 'pack:Grundset/openings/door-wood.webp', wall: lines()[0]!.id, flipped: true, width: 70 });
    expect(o.at).toBeCloseTo(350, 0);
    const sight = sightWalls(state.scene);
    expect(sight.find((w) => w.id === o.id)).toMatchObject({ kind: 'door', open: false });
    expect(sight.some((w) => w.kind === 'wall' && w.x1 < 350 && w.x2 > 350 && Math.abs(w.y1 - 300) < 1)).toBe(false);
    expect(placeOpening({ x: 350, y: 600 }, 8)).toBe(false);
    undo();
    expect(openings()).toHaveLength(0);
  });

  it('a kind brings its own look; a hole leaves only the gap; free-standing by dragging', async () => {
    await wallAcross();
    setOpeningOption({ kind: 'window' });
    expect(state.openingOptions.look).toBe('pack:Grundset/openings/window.webp');
    setOpeningOption({ kind: 'hole' });
    expect(state.openingOptions.look).toBeNull();
    placeOpening({ x: 100, y: 300 }, 8);
    expect(sightWalls(state.scene).some((w) => w.id === openings()[0]!.id)).toBe(false);
    setOpeningOption({ kind: 'door', freestanding: true });
    expect(placeFreeOpening({ x: 0, y: 0 }, { x: 0, y: 70 })).toBe(true);
    expect(openings()[1]).toMatchObject({ from: { x: 0, y: 0 }, to: { x: 0, y: 70 } });
    expect(placeFreeOpening({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(false);
  });

  it('a door opens and closes (one step each), starting as the map says', async () => {
    await wallAcross();
    setOpeningOption({ kind: 'door', open: true });
    placeOpening({ x: 350, y: 300 }, 8);
    const id = openings()[0]!.id;
    expect(sightWalls(state.scene).find((w) => w.id === id)!.open).toBe(true);
    toggleDoor(id);
    expect(sightWalls(state.scene).find((w) => w.id === id)!.open).toBe(false);
    undo();
    expect(sightWalls(state.scene).find((w) => w.id === id)!.open).toBe(true);
  });

  it('chosen with "Auswählen": slides along its wall, its kind and width change, deleted; a wall deleted takes its openings', async () => {
    await wallAcross();
    placeOpening({ x: 350, y: 300 }, 8);
    setTool('select');
    expect(pickOpening({ x: 350, y: 300 }, 8)).toBe(true);
    const base = selectedOpening()!;
    beginShapeEdit(true);
    moveOpening(base, { x: 500, y: 305 }, 150, 5, 8);
    expect(selectedOpening()!.at).toBeCloseTo(500, 0);
    updateSelectedOpening({ kind: 'window', width: 140 });
    expect(selectedOpening()).toMatchObject({ kind: 'window', width: 140 });
    deleteSelectedShape();
    expect(openings()).toHaveLength(0);
    undo();
    expect(openings()).toHaveLength(1);
    pickWallLine({ x: 100, y: 300 }, 8);
    deleteSelectedShape();
    expect(lines()).toHaveLength(0);
    expect(openings()).toHaveLength(0);
  });
});
