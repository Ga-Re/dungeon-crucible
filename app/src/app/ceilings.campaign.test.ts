import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, switchScene } from './campaign';
import { drawCeilingPart } from './ceilings';
import { shownRoofs } from './roofs';
import { produceFrame, setWorkspace, state, undo } from './store';
import { setTvStorey, showStorey } from './storeys';

// What is built on a storey has a picture, named after it.
vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: (key: string) => `dc-asset://file/${key.split(/[#|:]/).at(-1)}.webp` }));

/** Ceilings (DC-200): a cave under a plateau – the TV shows the plateau until a player character stands under it. */
let files: Map<string, string>;
const MAP = 'library/maps/klippe/map.json';
const SCENE = 'campaigns/c/scenes/klippe.scene.json';
const all = [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [] }];
const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });
const pc = (x: number) => ({ id: 'p1', name: 'P', label: 'P', kind: 'pc', x, y: 350, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' });

function setUp(x: number, roofs: unknown[]): void {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 29, name: 'Klippe', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [{ id: 'eg', name: 'Höhle', roofs }, { id: 'og', name: 'Plateau' }],
  })]]);
  files.set(SCENE, JSON.stringify({
    kind: 'scene', schemaVersion: 20, name: 'Klippe', map: MAP, tvStorey: 'eg',
    fogs: { eg: { revealed: all, remembered: [] } },
    tokens: [pc(x)],
  }));
}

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

async function onTv(): Promise<void> {
  await newCampaign('C', false);
  setWorkspace('play');
  await switchScene('scenes/klippe.scene.json');
  state.tvScenePath = state.scenePath;
  setTvStorey('eg');
  await showStorey('eg');
}

const ceiling = { id: 'c1', shape: [rect(300, 0, 400, 700)], form: 'flat', texture: null, overhang: 0, ridge: 0, ceiling: true };

describe('ceilings on the TV (DC-200)', () => {
  it('closed while no player character stands under it: the picture of the storey above within its shape', async () => {
    setUp(100, [ceiling]);
    await onTv();
    const roofs = produceFrame(Date.now()).roofs;
    expect(roofs).toHaveLength(1);
    expect(roofs[0]).toMatchObject({ level: true, form: 'flat', color: null });
    expect(roofs[0]!.texture).toContain('og');
    expect(roofs[0]!.texture).not.toContain('eg');
  });

  it('open while a player character stands under it', async () => {
    setUp(500, [ceiling]);
    await onTv();
    expect(produceFrame(Date.now()).roofs).toEqual([]);
  });

  it('drawn with the tool it reaches the TV; undone, it is gone', async () => {
    setUp(100, []);
    await onTv();
    drawCeilingPart(rect(300, 0, 400, 700), false);
    expect(shownRoofs()).toMatchObject([{ ceiling: true }]);
    expect(produceFrame(Date.now()).roofs).toMatchObject([{ level: true }]);
    undo();
    expect(shownRoofs()).toEqual([]);
    expect(produceFrame(Date.now()).roofs).toEqual([]);
  });
});

describe('a cliff as a height step (DC-200)', () => {
  it('its upper side becomes a new level with ground, shown at once, and a ceiling below; an open cliff makes none', async () => {
    const { makeHeightStep, shownStorey, shownStoreys } = await import('./storeys');
    const { openMapTab, saveCampaign } = await import('./campaign');
    const { shownMaterials } = await import('./materials');
    const { shownPathLines } = await import('./paths');
    const cliff = (id: string, points: { x: number; y: number }[]) => ({ id, kind: 'cliff', texture: null, points });
    files = new Map([[MAP, JSON.stringify({
      kind: 'map', schemaVersion: 29, name: 'Klippe', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
      storeys: [{
        id: 'eg', name: 'Boden', ground: { slots: ['builtin:textures/terrain/temperate-grass'], blend: 'organic' },
        // (Three points each: a plain cliff of two is a segment in the view.)
        paths: [cliff('k1', [{ x: 350, y: 0 }, { x: 350, y: 350 }, { x: 350, y: 700 }]), cliff('k2', [{ x: 100, y: 300 }, { x: 150, y: 320 }, { x: 200, y: 300 }])],
      }],
    })]]);
    await newCampaign('C', false);
    await openMapTab(MAP);
    const [edge, open] = shownPathLines();
    expect(await makeHeightStep(open!, 'Plateau')).toBe(false);
    expect(shownStoreys()).toHaveLength(1);
    expect(await makeHeightStep(edge!, 'Plateau')).toBe(true);
    expect(shownStoreys().map((s) => s.name)).toEqual(['Boden', 'Plateau']);
    expect(shownStorey()).not.toBe('eg');
    expect(shownMaterials()).toMatchObject([{ fill: 'builtin:textures/terrain/temperate-grass' }]);
    await showStorey('eg');
    expect(shownRoofs()).toMatchObject([{ ceiling: true }]);
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.storeys[0].roofs).toHaveLength(1);
    expect(saved.storeys[1].materials).toHaveLength(1);
  });
});
