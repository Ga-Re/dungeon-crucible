import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, switchScene } from './campaign';
import { drawCutoutPart, shownCutouts } from './cutouts';
import { produceFrame, redo, setAssetInfo, setWorkspace, state, undo } from './store';
import { setTvStorey, showStorey } from './storeys';

// The upper storey's picture is "there" and built everywhere: it is open only where a cutout is.
vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: () => 'dc-asset://file/pic.webp' }));
vi.mock('./holes', () => ({ holeMask: () => ({ width: 1, height: 1, alpha: new Uint8Array([255]) }) }));

/** Cutouts (DC-199): the storey below shows through them on the TV, and nowhere else. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const SCENE = 'campaigns/c/scenes/turm.scene.json';
const all = [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [] }];
const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });
const asset = (id: string, x: number) => ({ id, assetPath: 'library/assets/fass.webp', x, y: 350, rotation: 0, scale: 1 });
const figure = (id: string, x: number) => ({ id, name: id, label: 'W', kind: 'monster', x, y: 350, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' });

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 29, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      { id: 'eg', name: 'EG', assets: [asset('a1', 350), asset('a2', 600)] },
      { id: 'og', name: 'OG', height: 20, cutouts: [{ id: 'c1', shape: [rect(280, 280, 140, 140)] }] },
    ],
  })]]);
  files.set(SCENE, JSON.stringify({
    kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP, tvStorey: 'og',
    fogs: { og: { revealed: all, remembered: [] } },
    tokens: [figure('m1', 350), figure('m2', 600)],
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

async function onTv(): Promise<void> {
  await newCampaign('C', false);
  setWorkspace('play');
  await switchScene('scenes/turm.scene.json');
  state.tvScenePath = state.scenePath;
  setTvStorey('og');
}

describe('cutouts on the TV (DC-199)', () => {
  it('the frame carries the cutout with the shade of its depth; of the storey below only what stands inside it', async () => {
    await onTv();
    const f = produceFrame(Date.now());
    expect(f.map.cutouts?.areas).toHaveLength(1);
    // 20 ft deep: darker than the 10 ft a storey has without a height.
    expect(f.map.cutouts!.shade).toBeCloseTo(0.12 + 20 * 0.012);
    expect(f.map.below!.assets.map((a) => a.x)).toEqual([350]);
    expect(f.tokens.map((t) => t.id)).toEqual(['m1']);
  });

  it('a cutout drawn on the storey shown opens it for the TV; undone, it is closed again', async () => {
    await onTv();
    await showStorey('og');
    drawCutoutPart(rect(560, 300, 100, 100), false);
    expect(shownCutouts().map((c) => c.id)).toHaveLength(2);
    expect(produceFrame(Date.now()).tokens.map((t) => t.id).sort()).toEqual(['m1', 'm2']);
    undo();
    expect(produceFrame(Date.now()).tokens.map((t) => t.id)).toEqual(['m1']);
    redo();
    // Alt over all of it: closed, nothing from below.
    drawCutoutPart(rect(0, 0, 700, 700), true);
    expect(shownCutouts()).toEqual([]);
    const closed = produceFrame(Date.now());
    expect(closed.map.cutouts).toBeNull();
    expect(closed.tokens).toEqual([]);
  });
});

describe('cutouts chosen (DC-199)', () => {
  it('a click inside chooses it; moved, it opens the level there; deleted, it is closed (each one undo step)', async () => {
    const { pickCutout, selectedCutout, moveSelectedShape, deleteSelectedShape } = await import('./shapeSelection');
    const { browserTree } = await import('./mapBrowser');
    await onTv();
    await showStorey('og');
    expect(pickCutout({ x: 20, y: 20 })).toBe(false);
    expect(pickCutout({ x: 350, y: 350 })).toBe(true);
    const chosen = selectedCutout()!;
    expect(chosen.id).toBe('c1');
    expect(JSON.stringify(browserTree())).toContain('"kind":"cutout","id":"c1"');
    // Moved over the figure at 600: that one shows, the other no more.
    moveSelectedShape(chosen, 250, 0, true);
    expect(produceFrame(Date.now()).tokens.map((t) => t.id)).toEqual(['m2']);
    deleteSelectedShape();
    expect(shownCutouts()).toEqual([]);
    undo();
    expect(shownCutouts().map((c) => c.id)).toEqual(['c1']);
  });
});
