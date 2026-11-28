import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab } from './campaign';
import {
  addWallLinePoint, deleteSelectedWallLine, dropWallLinePoint, finishWallLine, finishWallLineCommand, insertWallLinePoint, moveWallLinePoint, produceFrame, selectWallLine, setTvScene, setWorkspace, sightWalls,
  startWallLineCommand, state, terrainShape, undo, updateWallLine, updateWallLineCommand, wallLineAt,
} from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';

/** Wall lines in the Map Forge (E-92, DC-129b): drawn with "Wandlinie", edited with "Auswählen", walls of sight, on the TV only what was explored. */
let files: Map<string, string>;
const MAP = 'library/yard.map.json';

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

/** A drawn map open in the Map Forge, without walls of its own. */
async function yard() {
  const doc = { ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Yard', walls: [], zones: [] };
  files.set(MAP, JSON.stringify(doc));
  await newCampaign('C', false);
  await openMapTab(MAP);
}
const at = (x: number, y: number) => ({ x: x * 70, y: y * 70 });
const lines = () => state.scene.map.intent?.wallLines ?? [];
const lineWalls = () => sightWalls(state.scene).filter((w) => w.id.startsWith('wl')).length;

describe('drawing a wall line', () => {
  it('clicks set points on the grid at 0/45/90 degrees; Enter draws the line, one step of undo', async () => {
    await yard();
    startWallLineCommand();
    updateWallLineCommand({ style: 'palisade' });
    addWallLinePoint(at(2.1, 2.1), false);
    addWallLinePoint(at(8, 2.4), false);
    addWallLinePoint(at(8.2, 6), false);
    expect(state.wallLineCommand!.points).toEqual([at(2, 2), at(8, 2), at(8, 6)]);
    expect(dropWallLinePoint()).toBe(true);
    addWallLinePoint(at(8, 6), false);
    finishWallLine();
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatchObject({ style: 'palisade', closed: false, thickness: 0.35 });
    // A palisade blocks sight: a wall per segment.
    expect(lineWalls()).toBe(2);
    expect(terrainShape()?.walls?.lines).toHaveLength(1);
    // The command stays for the next line; undo takes the line back.
    expect(state.wallLineCommand!.points).toEqual([]);
    undo();
    expect(lines()).toHaveLength(0);
  });

  it('a click on the first point closes the line; a fence blocks no sight', async () => {
    await yard();
    startWallLineCommand();
    updateWallLineCommand({ style: 'fence' });
    for (const p of [at(1, 1), at(5, 1), at(5, 4), at(1, 1)]) addWallLinePoint(p, false);
    expect(lines()[0]).toMatchObject({ closed: true, style: 'fence' });
    expect(lineWalls()).toBe(0);
    finishWallLineCommand();
    expect(state.wallLineCommand).toBeNull();
  });
});

describe('editing a wall line', () => {
  async function oneLine() {
    await yard();
    startWallLineCommand();
    for (const p of [at(2, 2), at(8, 2)]) addWallLinePoint(p, false);
    finishWallLine();
    finishWallLineCommand();
    return lines()[0]!.id;
  }

  it('a point moves (snapped), a new one goes into a segment, Del deletes the point, then the line', async () => {
    const id = await oneLine();
    expect(wallLineAt(at(5, 2.05), 10)).toEqual({ id, point: null, segment: 0 });
    insertWallLinePoint(id, 0, at(5, 2));
    expect(lines()[0]!.points).toHaveLength(3);
    moveWallLinePoint(id, 1, at(5.1, 4.9), false, true);
    expect(lines()[0]!.points[1]).toEqual(at(5, 5));
    selectWallLine(id, 1);
    deleteSelectedWallLine();
    expect(lines()[0]!.points).toHaveLength(2);
    selectWallLine(id, null);
    deleteSelectedWallLine();
    expect(lines()).toHaveLength(0);
    expect(state.selectedWallLine).toBeNull();
  });

  it('style, thickness and castle wall change in the properties; a castle wall gets towers', async () => {
    const id = await oneLine();
    updateWallLine(id, { style: 'hedge' });
    expect(lines()[0]).toMatchObject({ style: 'hedge', thickness: 0.6 });
    updateWallLine(id, { style: 'stone', fortified: true });
    expect(terrainShape()?.walls?.towers.length).toBeGreaterThanOrEqual(2);
    updateWallLine(id, { fortified: false });
    expect(lines()[0]).not.toHaveProperty('fortified');
  });
});

describe('wall lines on the TV (E-85)', () => {
  it('only the pieces inside what the players explored', async () => {
    await yard();
    startWallLineCommand();
    for (const p of [at(1, 1), at(15, 1)]) addWallLinePoint(p, false);
    finishWallLine();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    state.scene.fog = { revealed: [rectPolygon(0, 0, 5 * 70, 3 * 70)], remembered: [] };
    const tv = produceFrame(1).map.wallLines;
    expect(tv?.lines).toHaveLength(1);
    expect(Math.max(...tv!.lines[0]!.points.map((p) => p.x))).toBeCloseTo(5 * 70);
    state.scene.fog = { revealed: [], remembered: [] };
    expect(produceFrame(2).map.wallLines).toBeNull();
  });
});
