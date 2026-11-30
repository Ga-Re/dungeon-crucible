import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { state, undo } from './store';
import { beginShapeEdit, deleteSelectedShape, moveOpening, pickOpening, pickWallLine, removeShapePoint, selectedOpening, updateSelectedOpening } from './shapeSelection';
import { addWallPoint, continueWallAt, discoverZone, finishWallCommand, mergeWallAt, setTool, sightWalls, startWallCommand, toggleDoor } from './store';
import { placeFreeOpening, placeOpening, setOpeningOption } from './openings';

/** The openings tool (DC-149): on walls drawn as lines and free-standing; doors, gaps, editing through the selection. */
let files: Map<string, string>;
const MAP = 'library/halle.map.json';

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

  it('a wall continued from its start keeps its openings where they were', async () => {
    await openMap();
    startWallCommand();
    addWallPoint({ x: 200, y: 300 });
    addWallPoint({ x: 700, y: 300 });
    finishWallCommand();
    placeOpening({ x: 450, y: 300 }, 8);
    expect(openings()[0]!.at).toBeCloseTo(250, 0);
    startWallCommand();
    expect(continueWallAt({ x: 200, y: 300 }, 5)).toBe(true);
    addWallPoint({ x: 100, y: 300 });
    finishWallCommand();
    expect(lines()[0]!.points.map((p) => p.x)).toEqual([100, 200, 700]);
    expect(openings()[0]!.at).toBeCloseTo(350, 0);
  });

  it('a wall joined on brings its openings along, re-measured; turned round, a door still opens to the same side', async () => {
    await openMap();
    startWallCommand();
    addWallPoint({ x: 0, y: 300 });
    addWallPoint({ x: 200, y: 300 });
    finishWallCommand();
    const a = lines()[0]!;
    // Drawn the other way: it is turned round when joined.
    addWallPoint({ x: 700, y: 300 });
    addWallPoint({ x: 400, y: 300 });
    finishWallCommand();
    setOpeningOption({ kind: 'door', flipped: false });
    placeOpening({ x: 550, y: 300 }, 8);
    startWallCommand();
    expect(continueWallAt({ x: 200, y: 300 }, 5)).toBe(true);
    expect(mergeWallAt({ x: 400, y: 300 }, 5)).toBe(true);
    expect(lines()).toHaveLength(1);
    const o = openings()[0]!;
    expect(o.wall).toBe(a.id);
    expect(o.at).toBeCloseTo(550, 0);
    expect(o.flipped).toBe(true);
  });

  it('a wall gone by removing its points takes its openings', async () => {
    await wallAcross();
    placeOpening({ x: 350, y: 300 }, 8);
    setTool('select');
    pickWallLine({ x: 100, y: 300 }, 8);
    removeShapePoint({ part: 0, ring: 0, index: 0 });
    expect(lines()).toHaveLength(0);
    expect(openings()).toHaveLength(0);
  });

  it('a secret zone discovered opens the secret doors kept aside that touch it', async () => {
    await wallAcross();
    setOpeningOption({ kind: 'secret-door', open: false });
    placeOpening({ x: 350, y: 300 }, 8);
    const id = openings()[0]!.id;
    expect(sightWalls(state.scene).find((w) => w.id === id)!.open).toBe(false);
    state.scene.zones.push({ id: 'z1', name: 'Z', shape: [{ outer: [[300, 300], [400, 300], [400, 400], [300, 400]], holes: [] }], secret: true, color: '#ffffff' });
    discoverZone('z1');
    expect(state.scene.openingsOpen[id]).toBe(true);
    expect(sightWalls(state.scene).find((w) => w.id === id)!.open).toBe(true);
  });

  it('a kind changed in the Properties: only doors start open; a hole has no picture', async () => {
    await wallAcross();
    setOpeningOption({ kind: 'door', open: true });
    placeOpening({ x: 350, y: 300 }, 8);
    setTool('select');
    pickOpening({ x: 350, y: 300 }, 8);
    updateSelectedOpening({ kind: 'window' });
    expect(selectedOpening()!.open).toBeUndefined();
    updateSelectedOpening({ kind: 'hole' });
    expect(selectedOpening()!.look).toBeNull();
  });
});
