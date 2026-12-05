import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, switchScene } from './campaign';
import { landOf } from '../core/storeys';
import { drawStepDraft, drawStepPart, setStepOption, shownLand } from './land';
import { drawnMaterials } from './materials';
import { produceFrame, redo, setAssetInfo, setTool, setWorkspace, state, undo } from './store';
import { addStorey, setTvStorey, showStorey, shownStorey, shownStoreys } from './storeys';
import { shownCovers } from './roofs';

// The upper storey's picture is "there" and built everywhere: it is open only where it has no ground.
vi.mock('./mapPicture', async (original) => ({ ...(await original<typeof import('./mapPicture')>()), pictureUrl: () => 'dc-asset://file/pic.webp' }));
vi.mock('./holes', () => ({ holeMask: () => ({ width: 1, height: 1, alpha: new Uint8Array([255]) }) }));

/** Terrain in steps (E-113): where a storey has no ground the storey below shows on the TV, and nowhere else. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const SCENE = 'campaigns/c/scenes/turm.scene.json';
const all = [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [] }];
const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as [number, number][], holes: [] });
const asset = (id: string, x: number) => ({ id, assetPath: 'library/assets/fass.webp', x, y: 350, rotation: 0, scale: 1 });
const figure = (id: string, x: number) => ({ id, name: id, label: 'W', kind: 'monster', x, y: 350, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' });

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      { id: 'eg', name: 'EG', assets: [asset('a1', 350), asset('a2', 600)] },
      // Ground everywhere but for a shaft in the middle.
      { id: 'og', name: 'OG', height: 20, land: [{ id: 'l1', shape: [{ outer: all[0]!.outer, holes: [rect(280, 280, 140, 140).outer] }] }] },
    ],
  })]]);
  files.set(SCENE, JSON.stringify({
    kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP, tvStorey: 'og',
    fogs: { og: { revealed: all, remembered: [] }, eg: { revealed: all, remembered: [] } },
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

const NAMES = { above: 'Plateau', below: 'Senke' };
const ids = (frame: ReturnType<typeof produceFrame>) => frame.tokens.map((t) => t.id).sort();

describe('where a storey has no ground, on the TV (E-113)', () => {
  it('the frame carries the open area with the shade of its depth; of the storey below only what stands inside it', async () => {
    await onTv();
    const f = produceFrame(Date.now());
    expect(f.map.cutouts?.areas).toHaveLength(1);
    // The storey below is not darkened (DM 2026-12-04); the edge's shadow still falls on it.
    expect(f.map.cutouts!.shade).toBe(0);
    expect(f.map.cutouts!.rimPx).toBeGreaterThan(0);
    expect(f.map.below!.assets.map((a) => a.x)).toEqual([350]);
    expect(ids(f)).toEqual(['m1']);
  });

  it('lowered on the storey shown, it is open there for the TV; undone, closed again; raised from the pit, the ground is back', async () => {
    await onTv();
    await showStorey('og');
    setTool('lower');
    drawStepPart(rect(560, 300, 100, 100), { x: 600, y: 350 }, false, NAMES);
    expect(shownStoreys().map((s) => s.id)).toEqual(['eg', 'og']);
    expect(ids(produceFrame(Date.now()))).toEqual(['m1', 'm2']);
    undo();
    expect(ids(produceFrame(Date.now()))).toEqual(['m1']);
    redo();
    // Alt raises instead – started in the shaft, so onto this storey: ground everywhere, nothing from below.
    drawStepPart(rect(0, 0, 700, 700), { x: 350, y: 350 }, true, NAMES);
    expect(shownStoreys().map((s) => s.id)).toEqual(['eg', 'og']);
    const closed = produceFrame(Date.now());
    expect(closed.map.cutouts).toBeNull();
    expect(closed.tokens).toEqual([]);
  });
});

describe('raising and lowering from the ground floor (E-113)', () => {
  it('a rise shows while it is drawn, as it will look – its edge strip on the storey it stands on, rough – and is in no file and no undo step until let go (DM 2026-12-04)', async () => {
    await onTv();
    await showStorey('eg');
    setTool('raise');
    setStepOption({ rimTexture: 'library/textures/cliff.webp', roughness: 0.6 });
    const steps = state.canUndo;
    const dirty = state.dirty;
    // Started in the shaft: a piece of its own on the storey above.
    drawStepDraft(rect(300, 300, 100, 100), { x: 350, y: 350 }, false, NAMES);
    expect(shownLand().map((l) => l.id)).toContain('draft-0');
    const strip = drawnMaterials(true).find((m) => m.id === 'rise-draft-0')!;
    expect(strip.edge).toBe('library/textures/cliff.webp');
    expect(strip.fill).toBe('');
    // Along the outline as it is drawn: rough, not the four corners drawn.
    expect(strip.shape[0]!.outer.length).toBeGreaterThan(8);
    expect([state.canUndo, state.dirty]).toEqual([steps, dirty]);
    expect(JSON.stringify(state.mapDoc)).not.toContain('draft-0');
    // Nothing drawn any more (Escape, another tool): the map as it was.
    drawStepDraft(null, null, false, NAMES);
    expect(shownLand().map((l) => l.id)).not.toContain('draft-0');
    expect(drawnMaterials(true).some((m) => m.id.startsWith('rise-'))).toBe(false);
    // Let go: the rise is made, with an id of its own.
    drawStepDraft(rect(300, 300, 100, 100), { x: 350, y: 350 }, false, NAMES);
    drawStepPart(rect(300, 300, 100, 100), { x: 350, y: 350 }, false, NAMES);
    expect(shownLand().some((l) => l.id.startsWith('draft-'))).toBe(false);
    expect(drawnMaterials(true).filter((m) => m.id.startsWith('rise-'))).toHaveLength(1);
    expect(state.canUndo).toBe(true);
  });

  it('raised where the storey above has ground already: it melts in; the view goes to the rise or – a setting – stays (E-114)', async () => {
    const { setStepFollows } = await import('./store');
    const { roofShapes } = await import('./roofs');
    await onTv();
    await showStorey('eg');
    setTool('raise');
    setStepFollows(false);
    drawStepPart(rect(0, 0, 100, 100), { x: 50, y: 50 }, false, NAMES);
    expect(shownStorey()).toBe('eg');
    expect(shownStoreys().map((s) => s.id)).toEqual(['eg', 'og']);
    expect(shownCovers().map((r) => r.id)).toEqual(['mass-l1']);
    // While the map is edited, the ground above is not drawn over the storey worked on: its rock stands there.
    expect(roofShapes().shapes.length).toBeGreaterThan(0);
    const layer = state.layer;
    state.layer = 'map';
    expect(roofShapes().shapes).toEqual([]);
    state.layer = layer;
    // For the TV the ground of the storey above covers this one as a ceiling.
    setTvStorey('eg');
    expect(produceFrame(Date.now()).roofs.length).toBeGreaterThan(0);
    // With the setting on, the rise's storey is shown after drawing.
    setStepFollows(true);
    drawStepPart(rect(300, 300, 400, 400), { x: 350, y: 350 }, false, NAMES);
    await vi.waitFor(() => expect(shownStorey()).toBe('og'));
  });

  it('lowered on the bottom storey: a storey below is made, the pit is open; a storey added below by hand lies under the map', async () => {
    await onTv();
    await showStorey('eg');
    setTool('lower');
    drawStepPart(rect(0, 0, 100, 100), { x: 50, y: 50 }, false, NAMES);
    expect(shownStoreys().map((s) => s.name)).toEqual(['Senke', 'EG', 'OG']);
    expect(shownStorey()).toBe('eg');
    expect(landOf(state.scene.mapAside)).toHaveLength(1);
    undo();
    expect(shownStoreys().map((s) => s.name)).toEqual(['EG', 'OG']);
    expect(landOf(state.scene.mapAside)).toEqual([]);
    await addStorey('Keller', true);
    expect(shownStoreys().map((s) => s.name)).toEqual(['Keller', 'EG', 'OG']);
    // Under the ground floor everything is covered by it.
    expect(shownCovers().map((r) => r.id)).toEqual(['mass-eg']);
  });
});

describe('a shaft in a storey\u2019s ground chosen (E-113)', () => {
  it('the storey\u2019s ground all over the map is no rise; its shaft is chosen as a pit; moved, it lies elsewhere; deleted, it is filled (each one undo step)', async () => {
    const { pickLand, selectedLand, moveSelectedShape, deleteSelectedShape } = await import('./shapeSelection');
    const { browserTree } = await import('./mapBrowser');
    await onTv();
    // From below, the ground of the storey above all over the map is nothing to choose.
    await showStorey('eg');
    expect(pickLand({ x: 20, y: 20 })).toBe(false);
    await showStorey('og');
    expect(pickLand({ x: 20, y: 20 })).toBe(false);
    expect(pickLand({ x: 350, y: 350 })).toBe(true);
    const chosen = selectedLand()!;
    expect(chosen.id).toBe('pit~l1~all~0');
    expect(JSON.stringify(browserTree())).toContain('"kind":"land","id":"pit~l1~all~0"');
    // Moved: the shaft lies over the figure at 600, the other is covered.
    moveSelectedShape(chosen, 250, 0, true);
    expect(ids(produceFrame(Date.now()))).toEqual(['m2']);
    deleteSelectedShape();
    expect(shownLand()).toEqual([]);
    expect(ids(produceFrame(Date.now()))).toEqual([]);
    undo();
    expect(shownLand().map((c) => c.id)).toEqual(['pit~l1~all~0']);
  });
});

describe('a pit chosen by itself (DM 2026-12-04)', () => {
  it('lowered on the ground floor: the pit is chosen where it was drawn, not the ground round it; moved and filled again', async () => {
    const { pickLand, selectedLand, moveSelectedShape, deleteSelectedShape } = await import('./shapeSelection');
    await onTv();
    await showStorey('eg');
    setTool('lower');
    drawStepPart(rect(40, 500, 100, 100), { x: 50, y: 510 }, false, NAMES);
    // The ground floor's ground all over the map with the pit in it.
    expect(landOf(state.scene.mapAside)).toHaveLength(1);
    expect(shownLand().map((l) => l.id.slice(0, 4))).toEqual(['pit~']);
    expect(pickLand({ x: 90, y: 550 })).toBe(true);
    const pit = selectedLand()!;
    expect(pit.id.startsWith('pit~')).toBe(true);
    moveSelectedShape(pit, 0, -200, true);
    const hole = landOf(state.scene.mapAside)[0]!.shape[0]!.holes[0]!;
    expect(Math.min(...hole.map((q) => q[1]))).toBeCloseTo(300);
    deleteSelectedShape();
    expect(landOf(state.scene.mapAside)[0]!.shape[0]!.holes).toEqual([]);
    // From the pit's own level the ground above all over the map is no rise to choose.
    undo();
    await showStorey(shownStoreys()[0]!.id);
    expect(shownLand()).toEqual([]);
  });
});
