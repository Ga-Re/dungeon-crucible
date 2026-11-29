import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import { addWallLinePoint, exportWallsOf, finishWallLine, finishWallLineCommand, placeAsset, placeOpening, setWorkspace, sightWalls, startOpeningCommand, startWallLineCommand, state, updateOpeningCommand, updateWallLineCommand } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { exportWalls } from '../core/export/walls';

/** What an export takes of a scene's walls (E-98): secret doors as secret even unfound, portcullises, trunks. */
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

describe('export walls of a scene', () => {
  it('a secret door not found goes out as secret, a portcullis blocks movement only, a trunk sight only', async () => {
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Keep', walls: [], zones: [] }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    startWallLineCommand();
    for (const p of [at(2, 2), at(14, 2)]) addWallLinePoint(p, false);
    finishWallLine();
    finishWallLineCommand();
    startOpeningCommand();
    updateOpeningCommand({ secret: true });
    placeOpening(at(4, 2));
    updateOpeningCommand({ kind: 'portcullis' });
    placeOpening(at(10, 2));
    placeAsset('builtin:object/tree-a', at(6, 8), { snap: false });
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    const [secret, gate] = state.scene.map.intent!.openings!;
    // In play the secret door is still a wall to sight …
    expect(sightWalls(state.scene).find((w) => w.id === secret!.id)).toMatchObject({ kind: 'wall' });
    const w = exportWallsOf(state.scene, terrainOf(MAP));
    // … but the export knows it as a secret door, without finding it in the scene.
    expect(w.walls.find((x) => x.id === secret!.id)).toMatchObject({ kind: 'secret-door' });
    expect(state.scene.openingsOpen[`${secret!.id}:found`]).toBeFalsy();
    expect(w.moveOnly).toEqual([{ x1: 9 * 70, y1: 140, x2: 11 * 70, y2: 140 }]);
    expect(gate!.kind).toBe('portcullis');
    // The trunk's walls block sight, not movement.
    const trunk = [...w.sightOnly];
    expect(trunk.length).toBeGreaterThan(0);
    const out = exportWalls(w.walls, { tolerance: 3.5, sightOnly: w.sightOnly, moveOnly: w.moveOnly }).walls;
    expect(out.filter((x) => !x.move)).not.toHaveLength(0);
    expect(out.filter((x) => x.door === 'secret')).toHaveLength(1);
    expect(out.filter((x) => x.move && x.sight === 'none')).toHaveLength(1);
  });

  it('a fence blocks movement in the export, though not sight', async () => {
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Keep', walls: [], zones: [] }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    startWallLineCommand();
    updateWallLineCommand({ style: 'fence' });
    for (const p of [at(2, 4), at(8, 4)]) addWallLinePoint(p, false);
    finishWallLine();
    finishWallLineCommand();
    expect(sightWalls(state.scene)).toEqual([]);
    expect(exportWallsOf(state.scene, terrainOf(MAP)).moveOnly).toEqual([{ x1: 140, y1: 280, x2: 560, y2: 280 }]);
  });
});
