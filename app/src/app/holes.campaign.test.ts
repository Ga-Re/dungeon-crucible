import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, switchScene } from './campaign';
import { moveToken, toggleHidden, produceFrame, setAssetInfo, setWorkspace, state } from './store';
import { setTvStorey, showStorey } from './storeys';

// The upper storey's picture is "there" and see-through everywhere but its left column (built).
vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: () => 'dc-asset://file/pic.webp' }));
vi.mock('./holes', () => ({ holeMask: () => ({ width: 10, height: 1, alpha: new Uint8Array([255, 0, 0, 0, 0, 0, 0, 0, 0, 0]) }) }));

/** The storey below through the holes, built from the scene's documents (DC-179). */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const SCENE = 'campaigns/c/scenes/turm.scene.json';
const all = [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [] }];
const asset = (id: string, x: number) => ({ id, assetPath: 'library/assets/fass.webp', x, y: 350, rotation: 0, scale: 1 });

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      { id: 'eg', name: 'EG', assets: [asset('a1', 350), asset('a2', 455), asset('a3', 35)], openings: [{ id: 's1', kind: 'secret-door', look: 'pack:p/door.webp', from: { x: 300, y: 600 }, to: { x: 370, y: 600 } }] },
      { id: 'og', name: 'OG' },
    ],
  })]]);
  files.set(SCENE, JSON.stringify({
    kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP, tvStorey: 'og', hidden: ['a2'],
    fogs: { og: { revealed: all, remembered: [] } },
    tokens: [{ id: 'm1', name: 'Wache', label: 'W', kind: 'monster', x: 350, y: 350, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' }],
  }));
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
  setAssetInfo({ 'library/assets/fass.webp': { name: 'Fass', kind: 'prop', sizeCells: { w: 1, h: 1 }, url: 'dc-asset://file/fass.webp', video: false } });
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

describe('the storey below through the holes (DC-179)', () => {
  it('its shown assets in a hole go; a hidden one, one under the built part and a closed secret door never; its figures follow live', async () => {
    await newCampaign('C', false);
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    state.tvScenePath = state.scenePath;
    await showStorey('eg');
    setTvStorey('og');
    const below = () => produceFrame(Date.now()).map.below!;
    expect(below().assets.map((a) => a.x)).toEqual([350]);
    expect(below().openings).toEqual([]);
    expect(produceFrame(Date.now()).tokens.map((t) => t.id)).toEqual(['m1']);
    // Dragged on the storey below (shown to the DM): at once where it is now.
    moveToken('m1', { x: 420, y: 420 }, false);
    expect(produceFrame(Date.now()).tokens[0]).toMatchObject({ id: 'm1', x: 420, y: 420 });
  });

  it('a change to the storey below reaches the TV (its asset hidden in the scene)', async () => {
    await newCampaign('C', false);
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    state.tvScenePath = state.scenePath;
    await showStorey('eg');
    setTvStorey('og');
    expect(produceFrame(Date.now()).map.below!.assets).toHaveLength(1);
    toggleHidden('a1');
    expect(produceFrame(Date.now()).map.below!.assets).toEqual([]);
  });
});
