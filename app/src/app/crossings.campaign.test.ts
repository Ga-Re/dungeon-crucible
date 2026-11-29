import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { acceptProposalAt, addCrossing, addPath, applyFogArea, crossingProposals, deleteSelectedCrossing, fogAll, produceFrame, selectedCrossingNow, setTvScene, setWorkspace, sightWalls, startCrossingCommand, startPathCommand, state, undo, updateCrossingCommand, updatePathCommand } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { fromCellSpace } from '../core/grid';
import { emptyTerrain, encodeTerrain, EncodeCache, setPoints } from '../core/build/terrain/state';

/** Crossings in the Map Forge, for sight and on the TV (E-63, E-95, DC-132b). */
let files: Map<string, string>;
const MAP = 'library/gorge.map.json';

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

/** A map whose ground rises a terrace from cell 10 on (a cliff along x = 10 cells), 30 × 20 cells. */
async function open() {
  const scene = createSampleScene();
  const step: [number, number, number][] = [];
  for (let y = 0; y <= 80; y++) for (let x = 40; x <= 120; x++) step.push([x, y, 1]);
  const terrain = setPoints(emptyTerrain(['temperate']), 'map', 'step', step);
  files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Gorge', walls: [], terrain: await encodeTerrain(terrain, new EncodeCache()) }));
  await newCampaign('C', false);
  await openMapTab(MAP);
  const grid = state.scene.map.grid;
  return { cell: grid.cellWidth, at: (x: number, y: number) => fromCellSpace(grid, { x, y }) };
}

const cliffWalls = () => sightWalls(state.scene, terrainOf(MAP)).filter((w) => w.kind === 'cliff');

describe('crossings (E-95)', () => {
  it('a path up the cliff gets stairs proposed; a click takes them; they open the cliff\'s sight on their width; one step of undo', async () => {
    const { cell, at } = await open();
    const closed = cliffWalls();
    expect(closed.length).toBeGreaterThan(0);
    startPathCommand();
    updatePathCommand({ kind: 'cobblestone', widthCells: 1 });
    const path = addPath(Array.from({ length: 21 }, (_, i) => at(5 + i * 0.5, 5)))!;
    const [proposal] = crossingProposals();
    expect(proposal).toMatchObject({ path, fit: { kind: 'stairs', style: 'stone' } });
    const mid = { x: (proposal!.fit.a.x + proposal!.fit.b.x) / 2, y: (proposal!.fit.a.y + proposal!.fit.b.y) / 2 };
    const id = acceptProposalAt(mid)!;
    expect(state.scene.map.intent?.crossings).toEqual([expect.objectContaining({ id, kind: 'auto', path })]);
    expect(crossingProposals()).toEqual([]);
    // No wall left of the cliff at x = 10 cells where the stairs are, round y = 5 cells (the terrace's far edge keeps its own).
    const y = at(0, 5).y;
    const edge = at(10, 0).x;
    const crossesHere = (w: { x1: number; y1: number; y2: number }) => Math.abs(w.x1 - edge) < cell && Math.min(w.y1, w.y2) < y && Math.max(w.y1, w.y2) > y;
    expect(closed.some(crossesHere)).toBe(true);
    expect(cliffWalls().some(crossesHere)).toBe(false);
    expect(cliffWalls().length).toBeGreaterThanOrEqual(closed.length - 2);
    undo();
    expect(state.scene.map.intent?.crossings).toBeUndefined();
    expect(cliffWalls().some(crossesHere)).toBe(true);
  });

  it('a ladder keeps the cliff\'s sight; by hand, kind fixed; selected and deleted', async () => {
    const { cell, at } = await open();
    startCrossingCommand();
    updateCrossingCommand({ kind: 'ladder', widthCells: 0.5 });
    const id = addCrossing(at(9, 8), at(10.4, 8))!;
    expect(selectedCrossingNow()).toMatchObject({ crossing: { id, kind: 'ladder' }, fit: { kind: 'ladder' } });
    const y = at(0, 8).y;
    const edge = at(10, 0).x;
    expect(cliffWalls().some((w) => Math.abs(w.x1 - edge) < cell && Math.min(w.y1, w.y2) < y && Math.max(w.y1, w.y2) > y)).toBe(true);
    updateCrossingCommand({ kind: 'auto' });
    const auto = addCrossing(at(9, 12), at(10.4, 12))!;
    expect(state.scene.map.intent?.crossings?.find((c) => c.id === auto)?.kind).toBe('auto');
    expect(selectedCrossingNow()?.fit.kind).toBe('stairs');
    expect(deleteSelectedCrossing()).toBe(true);
    expect(state.scene.map.intent?.crossings?.map((c) => c.id)).toEqual([id]);
  });

  it('the TV gets a crossing only as far as it was explored, without ids', async () => {
    const { at } = await open();
    startCrossingCommand();
    updateCrossingCommand({ kind: 'stairs', widthCells: 1 });
    addCrossing(at(8, 5), at(12, 5));
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    fogAll(false);
    expect(produceFrame(1).map.crossings).toEqual([]);
    const right = at(10, 0).x;
    applyFogArea(rectPolygon(0, 0, right, at(0, 20).y), 'reveal');
    const crossings = produceFrame(2).map.crossings;
    expect(crossings).toHaveLength(1);
    expect(crossings[0]).toMatchObject({ kind: 'stairs', style: 'stone' });
    expect(Math.max(...crossings[0]!.points.map((p) => p.x))).toBeLessThanOrEqual(right + 1e-6);
    expect(JSON.stringify(crossings)).not.toContain('cx-');
  });
});
