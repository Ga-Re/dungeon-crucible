import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { isInside } from '../core/poly/fog';
import { closeCampaign, newCampaign, switchScene } from './campaign';
import { fogShown, moveToken, produceFrame, setWorkspace, state } from './store';
import { setTvStorey, showStorey } from './storeys';

vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: () => 'dc-asset://file/pic.webp' }));
vi.mock('./holes', () => ({ holeMask: () => ({ width: 1, height: 1, alpha: new Uint8Array([255]) }) }));

/**
 * Fog and sight over an edge (DM 2026-12-05): a plateau on the left of the map (to x = 280), ten feet
 * over the ground floor; a cell is 70 px, so a figure within 35 px of the edge looks straight down.
 */
let files: Map<string, string>;
const MAP = 'library/maps/klippe/map.json';
const SCENE = 'campaigns/c/scenes/klippe.scene.json';
const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });
const figure = (id: string, kind: 'pc' | 'monster', x: number, storey: string, more: object = {}) => ({ id, name: id, label: 'F', kind, x, y: 700, size: 1, ringColor: '#ffffff', visionFt: 500, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey, ...more });

function write(tokens: object[], fogs: object = {}): void {
  files.set(SCENE, JSON.stringify({ kind: 'scene', schemaVersion: 20, name: 'Klippe', map: MAP, fogs, tokens }));
}

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Klippe', widthPx: 1400, heightPx: 1400, grid: DEFAULT_GRID, ambient: 'lit',
    storeys: [
      { id: 'eg', name: 'EG' },
      { id: 'og', name: 'OG', land: [{ id: 'l1', shape: [rect(0, 0, 280, 1400)], roughness: 0 }] },
    ],
  })]]);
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

async function play(tv: string): Promise<void> {
  await newCampaign('C', false);
  setWorkspace('play');
  await switchScene('scenes/klippe.scene.json');
  state.tvScenePath = state.scenePath;
  setTvStorey(tv);
}

describe('a figure on a plateau looking down (DM 2026-12-05)', () => {
  it('sees the ground below only beyond what the edge hides – nearer to the cliff the nearer it stands –, and what it sees is explored below', async () => {
    write([figure('p1', 'pc', 140, 'og')]);
    await play('og');
    showStorey('og');
    // 140 px from the edge, 35 of them leaning: hidden as far as 2 × 105 = 210 px beyond it.
    moveToken('p1', { x: 140, y: 700 }, true);
    expect(isInside(state.visible, [200, 700])).toBe(true);
    expect(isInside(state.visible, [400, 700])).toBe(false);
    expect(isInside(state.visible, [560, 700])).toBe(true);
    const below = () => state.scene.sceneAside!.fogs.eg!;
    expect(isInside(below().remembered, [560, 700])).toBe(true);
    expect(isInside(below().remembered, [400, 700])).toBe(false);
    // Its own ground is not the storey below's.
    expect(isInside(below().remembered, [200, 700])).toBe(false);
    // At the edge: straight down.
    moveToken('p1', { x: 260, y: 700 }, true);
    expect(isInside(state.visible, [300, 700])).toBe(true);
    expect(isInside(below().remembered, [300, 700])).toBe(true);
    // The TV shows the same.
    expect(isInside(produceFrame(1).fog.open, [300, 700])).toBe(true);
  });
});

describe('what is explored below, seen from the storey above (DM 2026-12-05)', () => {
  it('is revealed or remembered there too, where one sees down – for the DM and on the TV; not stored with the storey above', async () => {
    write([], { eg: { revealed: [rect(700, 0, 700, 1400)], remembered: [rect(0, 0, 700, 1400)] } });
    await play('og');
    showStorey('og');
    const fog = fogShown(state.scene);
    expect(isInside(fog.revealed, [1000, 700])).toBe(true);
    expect(isInside(fog.remembered, [500, 700])).toBe(true);
    // The plateau itself is explored only up there.
    expect(isInside([...fog.revealed, ...fog.remembered], [140, 700])).toBe(false);
    expect(state.scene.fog.revealed).toEqual([]);
    const frame = produceFrame(1);
    expect(isInside(frame.fog.clear, [1000, 700])).toBe(true);
    expect(isInside(frame.fog.open, [500, 700])).toBe(true);
    expect(isInside(frame.fog.open, [140, 700])).toBe(false);
  });
});

describe('figures on a plateau, seen from below (DM 2026-12-05)', () => {
  const shown = () => produceFrame(Date.now()).tokens.filter((t) => t.above).map((t) => t.id).sort();

  it('one near the edge is seen, one far from it only from far enough away; a hidden one never; the players’ own always', async () => {
    write([
      figure('p1', 'pc', 420, 'eg'),
      figure('near', 'monster', 230, 'og'),
      figure('far', 'monster', 70, 'og'),
      figure('secret', 'monster', 250, 'og', { hidden: true }),
      figure('p2', 'pc', 70, 'og'),
    ]);
    await play('eg');
    // 140 px from the cliff: seen as far as 140 px (and a figure's half cell) behind the edge.
    moveToken('p1', { x: 420, y: 700 }, true);
    expect(shown()).toEqual(['near', 'p2']);
    moveToken('p1', { x: 490, y: 700 }, true);
    expect(shown()).toEqual(['far', 'near', 'p2']);
  });

  it('nobody up there is seen by a party that does not see the cliff', async () => {
    write([figure('p1', 'pc', 420, 'eg', { visionFt: 0, hp: 0 }), figure('near', 'monster', 230, 'og')]);
    await play('eg');
    expect(shown()).toEqual([]);
  });
});

describe('a plateau seen from the storey below (DM 2026-12-05)', () => {
  it('shows what was explored up there: revealed as it is, what is only remembered darker – and nothing else', async () => {
    write([], { eg: { revealed: [rect(0, 0, 1400, 700)], remembered: [] }, og: { revealed: [rect(0, 0, 280, 300)], remembered: [rect(0, 300, 280, 300)] } });
    await play('eg');
    const levels = produceFrame(1).roofs.filter((r) => r.level);
    const at = (y: number) => levels.filter((r) => isInside([r.part], [140, y])).map((r) => r.brightness);
    expect(at(150)).toEqual([1]);
    expect(at(450).length).toBe(1);
    expect(at(450)[0]).toBeLessThan(1);
    expect(at(1000)).toEqual([]);
  });
});
