import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import {
  addWallLinePoint, finishWallLine, finishWallLineCommand, openingAt, openingGhost, placeOpening, produceFrame, setTvScene, setWorkspace, sightWalls, startOpeningCommand, startTerrainCommand, startWallLineCommand,
  state, terrainShape, toggleOpening, undo, updateOpeningCommand, updateTerrainCommand, beginTerrainStroke, moveTerrainStroke,
} from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';

/** Openings in the Map Forge and in play (E-92, DC-129c). */
let files: Map<string, string>;
const MAP = 'library/keep.map.json';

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

const at = (x: number, y: number) => ({ x: x * 70, y: y * 70 });

async function keep(rockGround = false) {
  const doc = { ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Keep', walls: [], zones: [], ...(rockGround ? { rockGround: true } : {}) };
  files.set(MAP, JSON.stringify(doc));
  await newCampaign('C', false);
  await openMapTab(MAP);
}

/** A stone wall from (2, 2) to (12, 2). */
function wall() {
  startWallLineCommand();
  for (const p of [at(2, 2), at(12, 2)]) addWallLinePoint(p, false);
  finishWallLine();
  finishWallLineCommand();
}

describe('placing openings', () => {
  it('a door goes into the wall line near the pointer and cuts its gap; one step of undo', async () => {
    await keep();
    wall();
    startOpeningCommand();
    expect(openingGhost(at(6, 2.2))).toMatchObject({ a: at(5.5, 2), b: at(6.5, 2) });
    placeOpening(at(6, 2.2));
    const opening = state.scene.map.intent?.openings?.[0];
    expect(opening).toMatchObject({ kind: 'door', width: 70 });
    // Closed: the door is a wall of sight in its gap; the line's walls leave the gap.
    const walls = sightWalls(state.scene);
    expect(walls.find((w) => w.id === opening!.id)).toMatchObject({ kind: 'door', open: false });
    expect(terrainShape()?.walls?.lines).toHaveLength(2);
    expect(terrainShape()?.openings).toHaveLength(1);
    undo();
    expect(state.scene.map.intent?.openings ?? []).toEqual([]);
  });

  it('in the rock a door spans the corridor from wall to wall', async () => {
    await keep(true);
    startTerrainCommand('room');
    updateTerrainCommand({ roomShape: 'rect', rockStyle: 'built' });
    beginTerrainStroke(at(2, 4));
    moveTerrainStroke(at(14, 6), { straight: false, invert: false }, true);
    startOpeningCommand();
    const ghost = openingGhost(at(8, 5.1));
    expect(ghost?.a.x).toBeCloseTo(8 * 70, 0);
    expect(Math.abs(ghost!.b.y - ghost!.a.y)).toBeCloseTo(140, -1);
    placeOpening(at(8, 5.1));
    expect(state.scene.map.intent?.openings?.[0]).not.toHaveProperty('wall');
  });

  it('nowhere to sit (no line near, solid rock): no opening', async () => {
    await keep(true);
    startOpeningCommand();
    expect(openingGhost(at(8, 8))).toBeNull();
    placeOpening(at(8, 8));
    expect(state.scene.map.intent?.openings ?? []).toEqual([]);
  });
});

describe('openings in play', () => {
  async function played(secret: boolean) {
    await keep();
    wall();
    startOpeningCommand();
    updateOpeningCommand({ secret });
    placeOpening(at(6, 2));
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    return state.scene.map.intent!.openings![0]!.id;
  }

  it('a click opens and shuts a door; its state is the scene\'s and saved with it', async () => {
    const id = await played(false);
    expect(openingAt(at(6, 2), 20)).toBe(id);
    toggleOpening(id);
    expect(sightWalls(state.scene).find((w) => w.id === id)).toMatchObject({ open: true });
    await saveCampaign();
    const scene = [...files.entries()].find(([k]) => k.endsWith('.scene.json'));
    expect(JSON.parse(scene![1]).doors[id]).toBe(true);
  });

  it('a secret door is wall until found; the TV knows nothing of it till then', async () => {
    const id = await played(true);
    setTvScene(state.scenePath);
    state.scene.fog = { revealed: [rectPolygon(0, 0, 20 * 70, 6 * 70)], remembered: [] };
    expect(sightWalls(state.scene).find((w) => w.id === id)).toMatchObject({ kind: 'wall' });
    expect(produceFrame(1).map.openings).toEqual([]);
    // The TV's wall runs on through it.
    expect(produceFrame(2).map.wallLines?.lines).toHaveLength(1);
    toggleOpening(id);
    expect(sightWalls(state.scene).find((w) => w.id === id)).toMatchObject({ kind: 'secret-door', open: false });
    expect(produceFrame(3).map.openings).toHaveLength(1);
  });
});
