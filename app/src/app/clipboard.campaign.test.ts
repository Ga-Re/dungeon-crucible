import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { addPath, copySelection, createLayer, historySteps, jumpHistory, setCurrentLayer, cutSelection, pasteAt, selectArea, selectionNow, startPasteCommand, startPathCommand, state, undo, updatePasteCommand, updatePathCommand } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { BASE_LAYER } from '../core/layers';
import { fromCellSpace } from '../core/grid';
import { emptyTerrain, encodeTerrain, EncodeCache, pointOf, setPoints } from '../core/build/terrain/state';

/** Selecting, copying, cutting and pasting the intent (E-96, Teil B §19.3). */
let files: Map<string, string>;
const MAP = 'library/copy.map.json';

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

/** A map with a raised block over cells 2–4 × 2–3 and a light in it; walls and zones of the sample removed. */
async function open() {
  const scene = createSampleScene();
  const pts: [number, number, number][] = [];
  for (let y = 8; y < 16; y++) for (let x = 8; x < 20; x++) pts.push([x, y, 1]);
  const terrain = setPoints(emptyTerrain(['temperate']), 'map', 'step', pts);
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Copy', walls: [], zones: [], lights: [], sounds: [], assets: [], terrain: await encodeTerrain(terrain, new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  const grid = state.scene.map.grid;
  const at = (x: number, y: number) => fromCellSpace(grid, { x, y });
  const area = (x0: number, y0: number, x1: number, y1: number) => rectPolygon(at(x0, y0).x, at(x0, y0).y, at(x1, y1).x, at(x1, y1).y);
  return { grid, at, area };
}

describe('copy and paste (E-96)', () => {
  it('copies the raster and a path in the selection; pastes them turned elsewhere with new ids; one step of undo', async () => {
    const { at, area } = await open();
    startPathCommand();
    updatePathCommand({ kind: 'trail', widthCells: 1 });
    // A path from cell 1 to cell 9 along row 3: the selection (cells 1–6 × 1–5) cuts it at cell 6.
    const path = addPath(Array.from({ length: 17 }, (_, i) => at(1 + i * 0.5, 3)))!;
    selectArea([area(1, 1, 6, 5)], 'replace');
    expect(copySelection()).toBe(true);
    expect(startPasteCommand()).toBe(true);
    updatePasteCommand({ rotation: 90 });
    pasteAt(at(20, 20));
    const t = terrainOf(MAP)!;
    // The block (support points 8–19 × 8–15; 4–15 × 4–11 from the anchor at cell 1, 1) turned clockwise round cell 20, 20.
    expect(pointOf(t, 'map', 'step', 80 - 6, 80 + 8)).toBe(1);
    expect(pointOf(t, 'map', 'step', 80 + 8, 80 - 6)).toBe(0);
    const paths = state.scene.map.intent!.paths!;
    expect(paths).toHaveLength(2);
    const copy = paths.find((p) => p.id !== path)!;
    // The copy runs down from cell (18, 20) – turned – and ends where the selection cut it (5 cells on).
    const xs = copy.nodes.map((n) => n.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(state.scene.map.grid.cellWidth * 0.5);
    undo();
    expect(state.scene.map.intent!.paths).toHaveLength(1);
    expect(pointOf(terrainOf(MAP)!, 'map', 'step', 80 - 6, 80 + 8)).toBe(0);
  });

  it('cut: the raster goes back to plain ground, a path loses the piece inside, the selection goes; the clipboard holds it', async () => {
    const { at, area } = await open();
    startPathCommand();
    addPath(Array.from({ length: 17 }, (_, i) => at(1 + i * 0.5, 3)));
    selectArea([area(1, 1, 6, 5)], 'replace');
    expect(cutSelection()).toBe(true);
    expect(pointOf(terrainOf(MAP)!, 'map', 'step', 10, 10)).toBe(0);
    expect(selectionNow()).toBeNull();
    const rest = state.scene.map.intent!.paths!;
    expect(rest).toHaveLength(1);
    expect(Math.min(...rest[0]!.nodes.map((n) => n.x))).toBeGreaterThanOrEqual(at(6, 0).x - 1);
    startPasteCommand();
    pasteAt(at(1, 1));
    expect(pointOf(terrainOf(MAP)!, 'map', 'step', 10, 10)).toBe(1);
  });

  it('cut taking a whole path away leaves no path behind', async () => {
    const { at, area } = await open();
    startPathCommand();
    addPath(Array.from({ length: 5 }, (_, i) => at(2 + i * 0.5, 3)));
    selectArea([area(1, 1, 6, 5)], 'replace');
    cutSelection();
    expect(state.scene.map.intent?.paths).toBeUndefined();
  });

  it('a selection grows with Shift and shrinks with Alt', async () => {
    const { area } = await open();
    selectArea([area(0, 0, 2, 2)], 'replace');
    selectArea([area(2, 0, 4, 2)], 'add');
    expect(selectionNow()).toHaveLength(1);
    selectArea([area(1, 0, 3, 2)], 'subtract');
    expect(selectionNow()).toHaveLength(2);
    selectArea([area(0, 0, 4, 2)], 'subtract');
    expect(selectionNow()).toBeNull();
  });

  it('Verlauf: each step named by its tool; a jump goes back or forward several steps at once', async () => {
    const { at, area } = await open();
    startPathCommand();
    addPath(Array.from({ length: 9 }, (_, i) => at(1 + i, 3)));
    addPath(Array.from({ length: 9 }, (_, i) => at(1 + i, 6)));
    selectArea([area(0, 0, 4, 4)], 'replace');
    copySelection();
    startPasteCommand();
    pasteAt(at(20, 20));
    expect(historySteps().done.slice(-3)).toEqual(['tool.path', 'tool.path', 'tool.paste']);
    jumpHistory(-3);
    expect(state.scene.map.intent?.paths).toBeUndefined();
    expect(historySteps().undone).toEqual(['tool.path', 'tool.path', 'tool.paste']);
    jumpHistory(2);
    expect(state.scene.map.intent?.paths).toHaveLength(2);
    expect(historySteps().undone).toEqual(['tool.paste']);
  });

  it('a door comes with its wall though it was set a little off the line; a crossing follows its path piece', async () => {
    const { at, area } = await open();
    const m = state.scene.map;
    const cell = m.grid.cellWidth;
    m.intent = {
      ...m.intent,
      wallLines: [{ id: 'wl', points: [at(1, 3), at(9, 3)], closed: false, style: 'stone', thickness: 0.3, seed: 1 }],
      // Clicked a third of a cell beside the line's middle.
      openings: [{ id: 'op', wall: 'wl', x: at(3, 3).x, y: at(3, 3).y + cell * 0.33, width: cell, kind: 'door', secret: false }],
    };
    startPathCommand();
    const path = addPath(Array.from({ length: 17 }, (_, i) => at(1 + i * 0.5, 6)))!;
    m.intent = { ...m.intent, crossings: [{ id: 'cx', kind: 'bridge', a: at(3, 5.6), b: at(3, 6.6), width: cell, path }] };
    selectArea([area(0, 0, 6, 8)], 'replace');
    copySelection();
    startPasteCommand();
    pasteAt(at(20, 20));
    const intent = state.scene.map.intent!;
    const door = intent.openings!.find((o) => o.id !== 'op')!;
    const wall = intent.wallLines!.find((l) => l.id === door.wall)!;
    expect(wall).toBeDefined();
    expect(wall.id).not.toBe('wl');
    const crossing = intent.crossings!.find((c) => c.id !== 'cx')!;
    const copied = intent.paths!.find((p) => p.id === crossing.path)!;
    expect(copied).toBeDefined();
    expect(copied.id).not.toBe(path);
  });

  it('pasted things land on the current layer and storey, not where they came from', async () => {
    const { at, area } = await open();
    const dam = createLayer('Damm')!;
    startPathCommand();
    addPath(Array.from({ length: 9 }, (_, i) => at(1 + i * 0.5, 3)));
    expect(state.scene.map.intent!.paths![0]!.layer).toBe(dam);
    selectArea([area(0, 0, 6, 5)], 'replace');
    copySelection();
    setCurrentLayer(BASE_LAYER);
    startPasteCommand();
    pasteAt(at(20, 20));
    const pasted = state.scene.map.intent!.paths!.filter((p) => p.layer !== dam);
    expect(pasted).toHaveLength(1);
    expect(pasted[0]!.layer).toBeUndefined();
  });

  it('cut leaves what the selection does not touch exactly as it was; a door beyond the cut stays on its piece', async () => {
    const { at, area } = await open();
    const m = state.scene.map;
    const cell = m.grid.cellWidth;
    startPathCommand();
    const far = addPath(Array.from({ length: 9 }, (_, i) => at(10 + i, 12)))!;
    const before = structuredClone(m.intent!.paths!.find((p) => p.id === far));
    m.intent = {
      ...m.intent,
      wallLines: [
        { id: 'ring', points: [at(10, 15), at(14, 15), at(14, 18), at(10, 18)], closed: true, style: 'stone', thickness: 0.3, seed: 2 },
        { id: 'wl', points: [at(1, 3), at(12, 3)], closed: false, style: 'stone', thickness: 0.3, seed: 1 },
      ],
      openings: [{ id: 'op', wall: 'wl', x: at(10, 3).x, y: at(10, 3).y + cell * 0.2, width: cell, kind: 'door', secret: false }],
    };
    const ring = structuredClone(m.intent.wallLines![0]);
    // The cut takes cells 4–7 of the wall: it splits in two, the door (at cell 10) goes with the second piece.
    selectArea([area(4, 0, 7, 5)], 'replace');
    cutSelection();
    const intent = state.scene.map.intent!;
    expect(intent.paths!.find((p) => p.id === far)).toEqual(before);
    expect(intent.wallLines!.find((l) => l.id === 'ring')).toEqual(ring);
    const pieces = intent.wallLines!.filter((l) => l.id !== 'ring');
    expect(pieces).toHaveLength(2);
    const door = intent.openings!.find((o) => o.id === 'op')!;
    const piece = pieces.find((l) => l.id === door.wall)!;
    expect(Math.min(...piece.points.map((q) => q.x))).toBeGreaterThan(at(6.9, 0).x);
  });
});

