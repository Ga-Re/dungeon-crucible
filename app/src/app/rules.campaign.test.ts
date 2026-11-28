import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { sightWalls, state } from './store';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { emptyTerrain, encodeTerrain, EncodeCache } from '../core/build/terrain/state';

/** What the rules scatter, on the DM's side (E-94, DC-131a). */
let files: Map<string, string>;
const MAP = 'library/meadow.map.json';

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

describe('scattered objects (E-94)', () => {
  it('on a drawn temperate map, trunks and boulders block sight; ground details do not', async () => {
    const scene = createSampleScene();
    const t = emptyTerrain(['temperate']);
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Meadow', walls: [], terrain: await encodeTerrain(t, new EncodeCache()) }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    expect(state.scene.map.drawn).toBe(true);
    const walls = sightWalls(state.scene, terrainOf(MAP)).filter((w) => w.id.startsWith('scatter:'));
    expect(walls.some((w) => w.id.startsWith('scatter:temperate.tree:'))).toBe(true);
    expect(walls.some((w) => w.id.startsWith('scatter:temperate.grass-tuft:'))).toBe(false);
    // Six sides round each.
    expect(walls.length % 6).toBe(0);
  });
});
