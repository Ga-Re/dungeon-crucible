import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { addLight, copySelection, cutSelection, historySteps, jumpHistory, pasteAt, placeAsset, selectArea, selectionNow, setTool, startPasteCommand, state, undo, updatePasteCommand } from './store';
import { mapSidecarFromScene } from '../core/persistence';
import { mapToFile } from '../core/storeys';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { fromCellSpace } from '../core/grid';

/** Selecting, copying, cutting and pasting in the Map Forge (E-96, E-99): walls, areas, lights, assets. */
let files: Map<string, string>;
const MAP = 'library/maps/dungeons/copy/map.json';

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

/** An empty map (the sample's walls, areas and lights removed), open in the Map Forge. */
async function open() {
  files.set(MAP, JSON.stringify(mapToFile({ ...mapSidecarFromScene(createSampleScene(), 'file:eg.ground.png', 'map'), name: 'Copy', walls: [], zones: [], lights: [], sounds: [], assets: [] })));
  await newCampaign('C', false);
  await openMapTab(MAP);
  const grid = state.scene.map.grid;
  const at = (x: number, y: number) => fromCellSpace(grid, { x, y });
  const area = (x0: number, y0: number, x1: number, y1: number) => rectPolygon(at(x0, y0).x, at(x0, y0).y, at(x1, y1).x, at(x1, y1).y);
  return { at, area };
}

describe('copy and paste (E-96, E-99)', () => {
  it('copies a wall, an area, a light and an asset in the selection; pastes them turned elsewhere with new ids; one step of undo', async () => {
    const { at, area } = await open();
    const sc = state.scene;
    sc.walls.push({ id: 'w1', kind: 'wall', x1: at(1, 2).x, y1: at(1, 2).y, x2: at(4, 2).x, y2: at(4, 2).y });
    sc.zones.push({ id: 'z1', name: 'Hall', color: '#88aa55', secret: false, discovered: true, shape: [area(1, 1, 3, 3)] });
    addLight(at(2, 2));
    placeAsset('library/barrel.png', at(3, 1), { snap: false });
    selectArea([area(0, 0, 5, 4)], 'replace');
    expect(copySelection()).toBe(true);
    expect(startPasteCommand()).toBe(true);
    updatePasteCommand({ rotation: 90 });
    const steps = historySteps().done.length;
    pasteAt(at(20, 20));
    expect(historySteps().done.length).toBe(steps + 1);
    expect(sc.walls).toHaveLength(2);
    expect(sc.zones).toHaveLength(2);
    expect(sc.lights).toHaveLength(2);
    expect(sc.map.assets).toHaveLength(2);
    const ids = [sc.walls[1]!, sc.zones[1]!, sc.lights[1]!, sc.map.assets[1]!].map((x) => x.id);
    expect(ids.some((id) => ['w1', 'z1', sc.lights[0]!.id, sc.map.assets[0]!.id].includes(id))).toBe(false);
    // The wall from cell 1 to 4 on row 2, two cells below the anchor (0, 0), turned clockwise round cell 20, 20: a column to the left.
    const w = sc.walls[1]!;
    expect([w.x1, w.y1, w.x2, w.y2].map(Math.round)).toEqual([at(18, 21).x, at(18, 21).y, at(18, 24).x, at(18, 24).y].map(Math.round));
    expect(sc.map.assets[1]!.rotation).toBe(90);
    undo();
    expect(state.scene.walls).toHaveLength(1);
    expect(state.scene.map.assets).toHaveLength(1);
  });

  it('cut: a wall keeps its pieces outside the selection, an area its part outside, the rest inside goes', async () => {
    const { at, area } = await open();
    const sc = state.scene;
    sc.walls.push({ id: 'w1', kind: 'wall', x1: at(1, 2).x, y1: at(1, 2).y, x2: at(12, 2).x, y2: at(12, 2).y });
    sc.zones.push({ id: 'z1', name: 'Hall', color: '#88aa55', secret: false, discovered: true, shape: [area(1, 1, 9, 3)] });
    addLight(at(5, 2));
    addLight(at(11, 2));
    selectArea([area(4, 0, 7, 5)], 'replace');
    expect(cutSelection()).toBe(true);
    // The wall splits in two around the cut; the first piece keeps its id.
    const walls = state.scene.walls;
    expect(walls).toHaveLength(2);
    expect(walls[0]!.id).toBe('w1');
    expect(walls.map((w) => [Math.round(Math.min(w.x1, w.x2)), Math.round(Math.max(w.x1, w.x2))])).toEqual([[at(1, 0).x, at(4, 0).x], [at(7, 0).x, at(12, 0).x]].map((p) => p.map(Math.round)));
    expect(state.scene.zones[0]!.shape).toHaveLength(2);
    expect(state.scene.lights).toHaveLength(1);
    expect(selectionNow()).toBeNull();
    // What was cut can be pasted again.
    expect(startPasteCommand()).toBe(true);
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
    setTool('light');
    addLight(at(1, 1));
    addLight(at(2, 1));
    selectArea([area(0, 0, 4, 4)], 'replace');
    copySelection();
    startPasteCommand();
    pasteAt(at(20, 20));
    expect(historySteps().done.slice(-3)).toEqual(['tool.light', 'tool.light', 'tool.paste']);
    jumpHistory(-3);
    expect(state.scene.lights).toHaveLength(0);
    expect(historySteps().undone).toEqual(['tool.light', 'tool.light', 'tool.paste']);
    jumpHistory(2);
    expect(state.scene.lights).toHaveLength(2);
    expect(historySteps().undone).toEqual(['tool.paste']);
  });

  it('mirrored: a cliff keeps its higher side, its ends swapped', async () => {
    const { at, area } = await open();
    state.scene.walls.push({ id: 'c1', kind: 'cliff', x1: at(1, 2).x, y1: at(1, 2).y, x2: at(3, 2).x, y2: at(3, 2).y });
    selectArea([area(0, 0, 4, 4)], 'replace');
    copySelection();
    startPasteCommand();
    updatePasteCommand({ flip: true });
    pasteAt(at(20, 20));
    const c = state.scene.walls[1]!;
    // Mirrored left–right round the anchor: from x 20-3 to 20-1, drawn the other way so the upper side stays left of it.
    expect(Math.round(c.x1)).toBe(Math.round(at(17, 0).x));
    expect(Math.round(c.x2)).toBe(Math.round(at(19, 0).x));
  });
});
