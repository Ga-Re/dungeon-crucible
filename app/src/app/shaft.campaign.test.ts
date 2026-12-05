import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, switchScene } from './campaign';
import { produceFrame, setWorkspace, state } from './store';
import { setTvStorey } from './storeys';

// Every storey has a picture; none is read for holes (the storeys are open where they have no ground).
vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: (key: string) => `dc-asset://file/${key.split('#')[1]}.webp` }));
vi.mock('./holes', () => ({ holeMask: () => null }));

/** An opening through several storeys (E-114): the TV shows every storey seen down through it. */
let files: Map<string, string>;
const MAP = 'library/maps/mine/map.json';
const SCENE = 'campaigns/c/scenes/mine.scene.json';
const all = [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [] }];
const shaft = [[280, 280], [420, 280], [420, 420], [280, 420]];
const ground = (id: string, hole: number[][] | null) => [{ id, shape: [{ outer: all[0]!.outer, holes: hole ? [hole] : [] }] }];
const figure = (id: string, storey: string, x: number) => ({ id, name: id, label: 'W', kind: 'monster', x, y: 350, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey });

const open = async (middle: number[][] | null) => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Mine', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      { id: 'ug', name: 'UG' },
      { id: 'eg', name: 'EG', height: 20, land: ground('l1', middle) },
      { id: 'og', name: 'OG', height: 20, land: ground('l2', shaft) },
    ],
  })]]);
  files.set(SCENE, JSON.stringify({
    kind: 'scene', schemaVersion: 20, name: 'Mine', map: MAP, tvStorey: 'og',
    fogs: { og: { revealed: all, remembered: [] } },
    tokens: [figure('deep', 'ug', 350), figure('deepshut', 'ug', 100), figure('mid', 'eg', 350)],
  }));
  await newCampaign('C', false);
  setWorkspace('play');
  await switchScene('scenes/mine.scene.json');
  state.tvScenePath = state.scenePath;
  setTvStorey('og');
};

beforeEach(() => {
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

describe('an opening through several storeys on the TV (E-114)', () => {
  it('the storey under the one below goes along where both above are open – its figures in the shaft too', async () => {
    await open(shaft);
    const frame = produceFrame(Date.now());
    const below = frame.map.below!;
    expect(below.pictureUrl).toContain('eg');
    expect(below.cutouts!.areas.length).toBeGreaterThan(0);
    expect(below.under.map((u) => u.pictureUrl)).toEqual([expect.stringContaining('ug')]);
    // The deepest one is drawn whole.
    expect(below.under[0]!.cutouts).toBeNull();
    expect(frame.tokens.map((t) => t.id).sort()).toEqual(['deep', 'mid']);
  });

  it('nothing further down where the storey below is closed under the opening', async () => {
    await open(null);
    const frame = produceFrame(Date.now());
    expect(frame.map.below!.under).toEqual([]);
    expect(frame.map.below!.cutouts).toBeNull();
    expect(frame.tokens.map((t) => t.id)).toEqual(['mid']);
  });
});
