import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { addSound, placeAsset, setTool, state, undo } from './store';
import { beginScatter, endScatter, moveScatter, setScatterOption, toggleScatterAsset } from './scatter';

/** The scatter tool (DC-151): several assets along a stroke or filling the brush; Alt erases; a stroke is one step. */
let files: Map<string, string>;
const MAP = 'library/maps/dungeons/halle/map.json';
const ROCK = 'library/rock.webp';
const FERN = 'library/fern.webp';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 23, name: 'Halle', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID,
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
  state.scatterPaths = [];
}

const placed = () => state.scene.map.assets;

describe('scattering', () => {
  it('nothing chosen: nothing happens; choosing an asset makes the tool active', async () => {
    await openMap();
    setTool('select');
    expect(beginScatter({ x: 100, y: 100 }, false)).toBe(false);
    toggleScatterAsset(ROCK);
    expect(state.tool).toBe('scatter');
    expect(state.scatterPaths).toEqual([ROCK]);
  });

  it('area: a press fills the brush to its density with the chosen assets – one step to undo', async () => {
    await openMap();
    toggleScatterAsset(ROCK);
    toggleScatterAsset(FERN);
    setScatterOption({ mode: 'area', sizeCells: 4, density: 1, rotation: [0, 90], scale: [1, 1] });
    expect(beginScatter({ x: 700, y: 350 }, false)).toBe(true);
    moveScatter({ x: 840, y: 350 });
    endScatter();
    const n = placed().length;
    expect(n).toBeGreaterThan(8);
    expect(placed().every((a) => [ROCK, FERN].includes(a.assetPath) && a.rotation >= 0 && a.rotation <= 90 && a.scale === 1)).toBe(true);
    expect(state.selectedAssetId).toBeNull();
    undo();
    expect(placed()).toHaveLength(0);
  });

  it('stroke: a click places one, dragging one more every spacing', async () => {
    await openMap();
    toggleScatterAsset(ROCK);
    setScatterOption({ mode: 'stroke', spacingCells: 1 });
    beginScatter({ x: 100, y: 100 }, false);
    expect(placed()).toHaveLength(1);
    moveScatter({ x: 100 + 5 * 70, y: 100 });
    endScatter();
    expect(placed()).toHaveLength(6);
  });

  it('Alt erases the chosen assets under the brush, nothing else', async () => {
    await openMap();
    placeAsset('library/house.webp', { x: 700, y: 350 }, { snap: false });
    toggleScatterAsset(ROCK);
    setScatterOption({ mode: 'area', sizeCells: 4, density: 1 });
    beginScatter({ x: 700, y: 350 }, false);
    endScatter();
    const rocks = placed().filter((a) => a.assetPath === ROCK).length;
    expect(rocks).toBeGreaterThan(0);
    beginScatter({ x: 700, y: 350 }, true);
    endScatter();
    expect(placed().map((a) => a.assetPath)).toEqual(['library/house.webp']);
    undo();
    expect(placed().filter((a) => a.assetPath === ROCK)).toHaveLength(rocks);
  });
});

describe('the sounds tool', () => {
  it('a source gets the radius, volume and fading chosen', async () => {
    await openMap();
    addSound({ x: 10, y: 10 }, 'builtin:wind', { radiusFt: 50, volume: 0.4, fade: false });
    expect(state.scene.sounds.at(-1)).toMatchObject({ sound: 'builtin:wind', radiusFt: 50, volume: 0.4, fade: false });
  });
});
