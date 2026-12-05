import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAP_VERSION } from '../core/sidecar';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { addLight, lightAt, pickable, setWorkspace, state, undo } from './store';
import { pickPattern, pickRoof } from './shapeSelection';
import { roofShapes } from './roofs';
import { shownInEditor } from './editorFlags';
import { elementsFromScene } from '../core/persistence';
import { shownPatternShapes } from './patterns';
import { browserTree, chooseInBrowser, elementMarks, marksCenter, setElementFlags } from './mapBrowser';

/** The Map Forge's browser (DC-177, E-110): what lies on each storey, by kind; a click chooses it. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const square = (x: number, y: number, s: number) => ({ outer: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]], holes: [] });

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      {
        id: 'eg', name: 'Erdgeschoss',
        patterns: [{ id: 'pt1', texture: 'pack:Grundset/patterns/floor-stone.webp', shape: [square(0, 0, 140)] }],
        walls: [{ id: 'w1', style: null, sight: 'block', points: [{ x: 0, y: 0 }, { x: 140, y: 0 }] }],
        roofs: [{ id: 'r1', shape: [square(280, 280, 140)], form: 'hip', texture: null, overhang: 0, ridge: 0 }],
      },
      { id: 'og', name: 'Obergeschoss', land: [], lights: [{ id: 'l9', x: 1, y: 1, brightFt: 5, dimFt: 10, color: '#ffffff' }] },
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

describe('hidden, locked and named in the editor (E-110)', () => {
  it('hidden: not drawn nor chosen in the Map Forge; locked: drawn, not chosen; named; all saved – the table draws them as ever', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWorkspace('forge');
    setElementFlags('roof', ['r1'], { editorHidden: true });
    expect(roofShapes().shapes).toEqual([]);
    expect(pickRoof({ x: 350, y: 350 })).toBe(false);
    setElementFlags('pattern', ['pt1'], { locked: true, name: '  Steinboden  ' });
    expect(shownPatternShapes()).toHaveLength(1);
    expect(pickPattern({ x: 70, y: 70 })).toBe(false);
    expect(browserTree()[0]!.groups.find((g) => g.kind === 'pattern')!.items[0]).toMatchObject({ label: { text: 'Steinboden' }, locked: true });
    addLight({ x: 350, y: 140 });
    const light = state.selectedLightId!;
    setElementFlags('light', [light], { editorHidden: true });
    expect(lightAt({ x: 350, y: 140 })).toBeNull();
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.schemaVersion).toBe(MAP_VERSION);
    expect(saved.storeys[0].roofs[0]).toMatchObject({ id: 'r1', editorHidden: true });
    expect(saved.storeys[0].patterns[0]).toMatchObject({ id: 'pt1', locked: true, name: 'Steinboden' });
    expect(saved.storeys[0].lights.find((l: { id: string }) => l.id === light)).toMatchObject({ editorHidden: true });
    // Shown again and unlocked: nothing stored.
    setElementFlags('roof', ['r1'], { editorHidden: false });
    setElementFlags('pattern', ['pt1'], { locked: false, name: '' });
    expect(roofShapes().shapes).toHaveLength(1);
    expect(browserTree()[0]!.groups.find((g) => g.kind === 'pattern')!.items[0]!.label).toEqual({ text: 'floor-stone' });
    undo();
    expect(browserTree()[0]!.groups.find((g) => g.kind === 'pattern')!.items[0]).toMatchObject({ locked: true });
    // Away from the Map Forge's editing the flags do not count.
    setWorkspace('play');
    expect(pickable({ editorHidden: true, locked: true })).toBe(true);
  });
});

describe('editor flags, the review (E-110)', () => {
  it('a name is cut to what the file takes; a light added while another is hidden is drawn', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWorkspace('forge');
    setElementFlags('pattern', ['pt1'], { name: 'x'.repeat(300) });
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].patterns[0].name).toHaveLength(120);
    addLight({ x: 140, y: 140 });
    const first = state.selectedLightId!;
    setElementFlags('light', [first], { editorHidden: true });
    expect(shownInEditor(state.scene.lights).map((l) => l.id)).toEqual([]);
    addLight({ x: 280, y: 280 });
    expect(shownInEditor(state.scene.lights).map((l) => l.id)).toEqual([state.selectedLightId]);
  });

  it('flags written as false make no scene change', () => {
    const els = elementsFromScene({ walls: [], zones: [{ id: 'z', name: 'Z', shape: [square(0, 0, 10)] as never, secret: false, color: '#fff', editorHidden: false, locked: false }], lights: [{ id: 'l', x: 0, y: 0, brightFt: 5, dimFt: 10, color: '#fff', on: true, editorHidden: false }], sounds: [] });
    expect(els.zones[0]).toMatchObject({ editorHidden: false, locked: false });
    expect(els.lights[0]).toMatchObject({ editorHidden: false });
  });
});
