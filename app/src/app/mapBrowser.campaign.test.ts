import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { state } from './store';
import { browserTree, chooseInBrowser, elementMarks, marksCenter } from './mapBrowser';

/** The Map Forge's browser (DC-177, E-110): what lies on each storey, by kind; a click chooses it. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const square = (x: number, y: number, s: number) => ({ outer: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]], holes: [] });

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 27, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      {
        id: 'eg', name: 'Erdgeschoss',
        patterns: [{ id: 'pt1', texture: 'pack:Grundset/patterns/floor-stone.webp', shape: [square(0, 0, 140)] }],
        walls: [{ id: 'w1', style: null, sight: 'block', points: [{ x: 0, y: 0 }, { x: 140, y: 0 }] }],
        roofs: [{ id: 'r1', shape: [square(280, 280, 140)], form: 'hip', texture: null, overhang: 0, ridge: 0 }],
      },
      { id: 'og', name: 'Obergeschoss', lights: [{ id: 'l9', x: 1, y: 1, brightFt: 5, dimFt: 10, color: '#ffffff' }] },
    ],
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

describe('the Map Forge browser (DC-177)', () => {
  it('lists each storey by kind – the one shown as edited, the others as stored – and a click chooses an element', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    const tree = browserTree();
    expect(tree.map((s) => [s.id, s.shown, s.groups.map((g) => [g.kind, g.items.map((i) => i.id)])])).toEqual([
      ['eg', true, [['wall', ['w1']], ['roof', ['r1']], ['pattern', ['pt1']]]],
      ['og', false, [['light', ['l9']]]],
    ]);
    expect(tree[0]!.groups.find((g) => g.kind === 'pattern')!.items[0]!.label).toEqual({ text: 'floor-stone' });
    chooseInBrowser({ kind: 'roof', id: 'r1' });
    expect(state.shapeSelection).toEqual({ kind: 'roof', id: 'r1' });
    expect(state.tool).toBe('select');
    // A wall without a style is a simple wall in the Map Forge: chosen as its chain.
    chooseInBrowser({ kind: 'wall', id: 'w1' });
    expect([state.shapeSelection, state.selectedWallIds]).toEqual([null, ['w1']]);
    expect(marksCenter(elementMarks('roof', 'r1')!)).toEqual({ x: 350, y: 350 });
  });
});
