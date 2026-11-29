import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { addPath, applyFogArea, deleteSelectedPathPart, fogAll, insertPathNode, movePathNode, pathAt, produceFrame, redo, selectPath, setTvScene, setWorkspace, startPathCommand, state, undo, updatePathCommand, updateSelectedPath } from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { samplePath } from '../core/build/paths';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { emptyTerrain, encodeTerrain, EncodeCache } from '../core/build/terrain/state';

/** Paths in the Map Forge and on the TV (E-63, E-95, DC-132a). */
let files: Map<string, string>;
const MAP = 'library/road.map.json';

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

async function open() {
  const scene = createSampleScene();
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Road', walls: [], terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  return state.scene.map.grid.cellWidth;
}
const stroke = (y: number, x0: number, x1: number, cell: number) => Array.from({ length: 41 }, (_, i) => ({ x: (x0 + ((x1 - x0) * i) / 40) * cell, y: y * cell + Math.sin(i / 6) * cell * 0.3 }));

describe('paths (E-95)', () => {
  it('drawn freehand: a smooth path of the kind and width chosen; one step of undo', async () => {
    const cell = await open();
    startPathCommand();
    updatePathCommand({ kind: 'track', widthCells: 1.5 });
    const id = addPath(stroke(5, 1, 15, cell))!;
    const p = state.scene.map.intent?.paths?.[0];
    expect(p).toMatchObject({ id, kind: 'track', width: 1.5 * cell });
    expect(p!.nodes.length).toBeGreaterThan(2);
    expect(pathAt({ x: 8 * cell, y: 5 * cell + Math.sin(20 / 6) * cell * 0.3 }, 5)).toBe(id);
    undo();
    expect(state.scene.map.intent?.paths).toBeUndefined();
  });

  it('a path\'s end snaps onto another; editing: move a point, insert one, change its kind, delete a point and the path', async () => {
    const cell = await open();
    startPathCommand();
    const a = addPath(stroke(5, 1, 15, cell))!;
    const b = addPath([{ x: 8 * cell, y: 12 * cell }, { x: 8 * cell, y: 9 * cell }, { x: 8.1 * cell, y: 5.4 * cell }])!;
    const end = state.scene.map.intent!.paths!.find((p) => p.id === b)!.nodes.at(-1)!;
    // Snapped onto the first path (it runs near y = 5 cells there), not where the stroke ended.
    expect(end.y).toBeLessThan(5.3 * cell);
    selectPath(a, 1);
    const n = state.scene.map.intent!.paths!.find((p) => p.id === a)!.nodes.length;
    movePathNode(1, { x: 3 * cell, y: 2 * cell }, false, true);
    expect(state.scene.map.intent!.paths!.find((p) => p.id === a)!.nodes[1]).toMatchObject({ x: 3 * cell, y: 2 * cell });
    insertPathNode({ x: 10 * cell, y: 5 * cell });
    expect(state.scene.map.intent!.paths!.find((p) => p.id === a)!.nodes.length).toBe(n + 1);
    updateSelectedPath({ kind: 'cobblestone' });
    expect(state.scene.map.intent!.paths!.find((p) => p.id === a)!.kind).toBe('cobblestone');
    selectPath(a, 1);
    deleteSelectedPathPart();
    expect(state.scene.map.intent!.paths!.find((p) => p.id === a)!.nodes.length).toBe(n);
    selectPath(a, null);
    deleteSelectedPathPart();
    expect(state.scene.map.intent!.paths!.map((p) => p.id)).toEqual([b]);
  });

  it('a point inserted keeps the curve\'s shape; undo while it is selected leaves no stale selection; a loop is a path', async () => {
    const cell = await open();
    startPathCommand();
    const a = addPath(stroke(5, 1, 15, cell))!;
    const path = () => state.scene.map.intent!.paths!.find((p) => p.id === a)!;
    const before = samplePath(path(), cell * 0.05);
    selectPath(a, null);
    insertPathNode({ x: 9 * cell, y: 6 * cell });
    const n = path().nodes.length;
    const off = (q: { x: number; y: number }) => Math.min(...before.slice(1).map((b, i) => {
      const a = before[i]!;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / (Math.hypot(b.x - a.x, b.y - a.y) ** 2 || 1)));
      return Math.hypot(a.x + (b.x - a.x) * t - q.x, a.y + (b.y - a.y) * t - q.y);
    }));
    for (const q of samplePath(path(), cell * 0.25)) expect(off(q)).toBeLessThan(cell * 0.03);
    // The inserted node selected (the last but one): a step back takes it away, its selection goes too.
    selectPath(a, n - 1);
    undo();
    expect(path().nodes.length).toBe(n - 1);
    expect(state.selectedPath).toEqual({ id: a, node: null });
    redo();
    expect(path().nodes.length).toBe(n);
    // With nothing stale selected, Delete takes the path itself.
    expect(deleteSelectedPathPart()).toBe(true);
    expect(state.scene.map.intent?.paths?.some((p) => p.id === a)).toBeFalsy();
    const ring = Array.from({ length: 41 }, (_, i) => ({ x: (8 + Math.cos((i / 40) * Math.PI * 2) * 3) * cell, y: (8 + Math.sin((i / 40) * Math.PI * 2) * 3) * cell }));
    expect(addPath(ring)).not.toBeNull();
  });

  it('the TV gets a path only as far as it was explored', async () => {
    const cell = await open();
    startPathCommand();
    updatePathCommand({ kind: 'trail' });
    addPath(stroke(5, 1, 15, cell));
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    expect(produceFrame(1).map.paths).toEqual([]);
    applyFogArea(rectPolygon(0, 0, 8 * cell, 10 * cell), 'reveal');
    const paths = produceFrame(2).map.paths;
    expect(paths).toHaveLength(1);
    expect(paths[0]!.kind).toBe('trail');
    expect(Math.max(...paths[0]!.points.map((p) => p.x))).toBeLessThanOrEqual(8 * cell + 1e-6);
  });
});
