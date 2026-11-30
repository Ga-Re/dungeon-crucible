import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { addWallPoint, continueWallAt, finishWallCommand, setPathOption, setTool, sightWalls, startPathCommand, state, undo } from './store';

/** The path tool (DC-156): drawn as walls are, with its options; cliffs block sight from below. */
let files: Map<string, string>;
const MAP = 'library/halle.map.json';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 21, name: 'Halle', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID,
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
  state.textures = { ...state.textures, entries: [{ ref: 'pack:Pfade/Cliff_Top_Paths/top.webp', pack: 'Pfade', path: 'Cliff_Top_Paths/top.webp', name: 'top', art: 'paths' }] };
}

const paths = () => state.scene.mapAside?.paths ?? [];

describe('drawing paths', () => {
  it('points, then done: a path with the options and the first path texture – one step to undo', async () => {
    await openMap();
    setPathOption({ width: 2, smooth: 0.3, end: 'fade', order: 'under' });
    expect(state.tool).toBe('paths');
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 350, y: 350 });
    addWallPoint({ x: 350, y: 0 });
    finishWallCommand();
    expect(paths()).toHaveLength(1);
    expect(paths()[0]).toMatchObject({ kind: 'path', texture: 'pack:Pfade/Cliff_Top_Paths/top.webp', width: 140, smooth: 0.3, end: 'fade', order: 'under' });
    expect(paths()[0]!.start).toBeUndefined();
    // The tool stays, ready for the next; no wall was drawn.
    expect(state.wallCommand?.target).toBe('path');
    expect(state.scene.mapAside?.walls ?? []).toHaveLength(0);
    undo();
    expect(paths()).toHaveLength(0);
  });

  it('continued from its start, a path keeps its direction (a cliff\u2019s high side stays where it was)', async () => {
    await openMap();
    setPathOption({ kind: 'cliff' });
    addWallPoint({ x: 100, y: 350 });
    addWallPoint({ x: 400, y: 350 });
    finishWallCommand();
    startPathCommand();
    expect(continueWallAt({ x: 100, y: 350 }, 5)).toBe(true);
    addWallPoint({ x: 0, y: 350 });
    finishWallCommand();
    expect(paths()).toHaveLength(1);
    expect(paths()[0]!.points.map((p) => p.x)).toEqual([0, 100, 400]);
  });

  it('a cliff blocks sight from below; another tool ends the drawing and keeps what was drawn', async () => {
    await openMap();
    setPathOption({ kind: 'cliff', smooth: 0 });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 700, y: 350 });
    setTool('select');
    expect(paths()).toHaveLength(1);
    expect(sightWalls(state.scene).some((w) => w.kind === 'cliff' && w.id.startsWith(paths()[0]!.id))).toBe(true);
  });
});
