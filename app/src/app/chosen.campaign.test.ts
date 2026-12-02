import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { cornerScale, moveBy, rotateAbout, scaleAbout } from '../core/transform';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { addLight, canPaste, pasteAt, setTool, setWorkspace, startPasteCommand, state, toggleSelectKind, undo, updatePasteCommand } from './store';
import { beginTransform, chooseInFrame, chooseRefs, chosenBounds, chosenRefs, copyNow, cutNow, deleteChosen, shiftChoose, transformChosen, transformHandles } from './chosen';
import { pickPattern } from './shapeSelection';

/** "Auswählen" (DC-150): a frame chooses what lies in it, of every kind; moved, turned, scaled and deleted together. */
let files: Map<string, string>;
const MAP = 'library/maps/hof/map.json';
const rect = (x0: number, y0: number, x1: number, y1: number) => [rectPolygon(x0, y0, x1, y1)];

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 29, name: 'Hof', widthPx: 1400, heightPx: 1400, grid: DEFAULT_GRID,
    storeys: [{
      id: 'eg', name: 'EG',
      walls: [{ id: 'w1', style: 'pack:p/brick.webp', points: [{ x: 140, y: 140 }, { x: 420, y: 140 }] }],
      openings: [{ id: 'd1', kind: 'door', wall: 'w1', at: 140, width: 70 }],
      patterns: [
        { id: 'p1', texture: 'pack:p/stone.webp', shape: rect(140, 280, 280, 420) },
        { id: 'p2', texture: 'pack:p/stone.webp', shape: rect(1000, 1000, 1100, 1100) },
        { id: 'p3', texture: 'pack:p/stone.webp', shape: rect(140, 500, 200, 560), locked: true },
      ],
      lights: [{ id: 'l1', x: 210, y: 210, brightFt: 20, dimFt: 40, color: '#ffb14a', on: true }],
      assets: [{ id: 'a1', assetPath: 'library/assets/objects/barrel.png', x: 350, y: 350, rotation: 0, scale: 1 }],
    }],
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
  setWorkspace('forge');
  setTool('select');
}

const kinds = () => chosenRefs().map((r) => `${r.kind}:${r.id}`).sort();
const wall = () => state.scene.mapAside!.walls.find((w) => w.id === 'w1')!;
const door = () => state.scene.mapAside!.openings.find((o) => o.id === 'd1')!;
const asset = () => state.scene.map.assets.find((a) => a.id === 'a1')!;

describe('the frame of "Auswählen" (DC-150)', () => {
  it('chooses what lies wholly in it, of every kind – not what is locked, not what the filter leaves out', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    expect(kinds()).toEqual(['asset:a1', 'light:l1', 'opening:d1', 'pattern:p1', 'wall:w1']);
    expect(state.chosenMixed).toHaveLength(5);
    expect(chosenBounds()).toMatchObject({ x0: 140, y0: 140 });
    toggleSelectKind('patterns');
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    expect(kinds()).not.toContain('pattern:p1');
    toggleSelectKind('patterns');
  });

  it('Shift adds, Alt takes away; one kind left is that kind’s selection as always', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 260 }, { x: 300, y: 440 });
    expect(state.shapeSelection).toEqual({ kind: 'pattern', id: 'p1' });
    expect(state.chosenMixed).toEqual([]);
    chooseInFrame({ x: 950, y: 950 }, { x: 1150, y: 1150 }, 'add');
    expect(state.shapeSelection).toEqual({ kind: 'pattern', id: 'p1' });
    expect(state.shapeMore).toEqual(['p2']);
    chooseInFrame({ x: 300, y: 300 }, { x: 400, y: 400 }, 'add');
    expect(kinds()).toEqual(['asset:a1', 'pattern:p1', 'pattern:p2']);
    chooseInFrame({ x: 950, y: 950 }, { x: 1150, y: 1150 }, 'remove');
    expect(kinds()).toEqual(['asset:a1', 'pattern:p1']);
    // A click chooses one alone again: the mixed choice ends.
    expect(pickPattern({ x: 200, y: 350 })).toBe(true);
    expect(state.chosenMixed).toEqual([]);
  });

  it('scaled together, one undo step: lines, areas, assets and lights; a door keeps its share of its wall', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    const base = beginTransform()!;
    transformChosen(base, scaleAbout({ x: 140, y: 140 }, 1.5, 1.5));
    transformChosen(base, scaleAbout({ x: 140, y: 140 }, 2, 2), true);
    expect(wall().points[1]).toMatchObject({ x: 700, y: 140 });
    expect(door().at).toBeCloseTo(280);
    expect(asset()).toMatchObject({ x: 560, y: 560, scale: 2 });
    expect(state.scene.lights.find((l) => l.id === 'l1')).toMatchObject({ x: 280, y: 280 });
    expect(state.scene.mapAside!.storeys[0]!.patterns.find((p) => p.id === 'p1')!.shape[0]!.outer).toContainEqual([420, 700]);
    // The locked pattern and the one outside stayed.
    expect(state.scene.mapAside!.storeys[0]!.patterns.find((p) => p.id === 'p3')!.shape[0]!.outer).toContainEqual([200, 560]);
    undo();
    expect(wall().points[1]).toMatchObject({ x: 420, y: 140 });
    expect(asset()).toMatchObject({ x: 350, y: 350, scale: 1 });
  });

  it('turned and moved: assets turn with it; the pattern’s texture turns too', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    const base = beginTransform()!;
    transformChosen(base, rotateAbout({ x: 140, y: 140 }, 90), true);
    expect(wall().points[1]!.x).toBeCloseTo(140);
    expect(wall().points[1]!.y).toBeCloseTo(420);
    expect(asset().rotation).toBeCloseTo(90);
    expect(state.scene.mapAside!.storeys[0]!.patterns.find((p) => p.id === 'p1')!.rotation).toBeCloseTo(90);
    const again = beginTransform()!;
    transformChosen(again, moveBy(70, 0), true);
    expect(wall().points[0]).toMatchObject({ x: 210, y: 140 });
  });

  it('its frame has a handle at each corner and one above; a corner dragged scales from the opposite one', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 260 }, { x: 300, y: 440 });
    const h = transformHandles(0, 20)!;
    expect(h.corners).toEqual([{ x: 140, y: 280 }, { x: 280, y: 280 }, { x: 280, y: 420 }, { x: 140, y: 420 }]);
    expect(h.turn).toEqual({ x: 210, y: 260 });
    transformChosen(beginTransform()!, cornerScale(h.corners[0]!, h.corners[2]!, { x: 420, y: 560 }, false), true);
    expect(state.scene.mapAside!.storeys[0]!.patterns.find((p) => p.id === 'p1')!.shape[0]!.outer).toContainEqual([420, 560]);
    // Another tool, or a single asset (it has its own turning handle): no frame.
    setTool('pan');
    expect(transformHandles(0, 20)).toBeNull();
  });

  it('copied whole and pasted with new ids – a wall with its door; turned and mirrored, the door opens the other way', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    expect(copyNow()).toBe(true);
    expect(startPasteCommand()).toBe(true);
    expect(pasteAt({ x: 700, y: 700 })).toBe(true);
    const aside = state.scene.mapAside!;
    expect(aside.walls).toHaveLength(2);
    const copy = aside.walls.find((w) => w.id !== 'w1')!;
    // The anchor (the cell corner at the top left, 140|140) lands on 700|700.
    expect(copy.points).toEqual([{ x: 700, y: 700 }, { x: 980, y: 700 }]);
    const door = aside.openings.find((o) => o.id !== 'd1')!;
    expect(door).toMatchObject({ wall: copy.id, at: 140 });
    expect(state.scene.map.assets).toHaveLength(2);
    expect(state.scene.lights).toHaveLength(2);
    expect(aside.storeys[0]!.patterns.filter((p) => p.texture === 'pack:p/stone.webp')).toHaveLength(4);
    updatePasteCommand({ rotation: 90, flip: true });
    pasteAt({ x: 1050, y: 350 });
    const third = state.scene.mapAside!.openings.at(-1)!;
    expect(third.flipped).toBe(true);
    undo();
    expect(state.scene.mapAside!.walls).toHaveLength(2);
  });

  it('a building copied brings its door and roof; mirrored, the door keeps its place on the wall', async () => {
    const doc = JSON.parse(files.get(MAP)!);
    doc.storeys[0].buildings = [{ id: 'b1', shape: rect(700, 140, 840, 280), floor: null, wall: 'pack:p/brick.webp' }];
    doc.storeys[0].openings.push({ id: 'd2', kind: 'door', wall: 'b1~0', at: 35, width: 70 });
    doc.storeys[0].roofs = [{ id: 'r1', building: 'b1', form: 'gable', texture: null }];
    files.set(MAP, JSON.stringify(doc));
    await openMap();
    chooseInFrame({ x: 650, y: 100 }, { x: 900, y: 320 });
    expect(kinds()).toEqual(['building:b1', 'opening:d2', 'roof:r1']);
    copyNow();
    startPasteCommand();
    updatePasteCommand({ flip: true });
    pasteAt({ x: 1050, y: 700 });
    const aside = state.scene.mapAside!;
    const b = aside.storeys[0]!.buildings.find((x) => x.id !== 'b1')!;
    const door = aside.openings.find((o) => o.wall === `${b.id}~0`)!;
    // The ring 560 long, measured the other way round from the same corner.
    expect(door.at).toBeCloseTo(525);
    expect(door.flipped).toBe(true);
    expect(aside.storeys[0]!.roofs.find((r) => r.id !== 'r1')).toMatchObject({ building: b.id });
  });

  it('cut: copied, then gone – one undo step', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    expect(cutNow()).toBe(true);
    expect(state.scene.mapAside!.walls).toEqual([]);
    expect(canPaste()).toBe(true);
    undo();
    expect(state.scene.mapAside!.walls).toHaveLength(1);
  });

  it('a mixed choice ends with another workspace, layer or tab and keeps after an undo only what is still there', async () => {
    await openMap();
    addLight({ x: 300, y: 500 });
    chooseInFrame({ x: 100, y: 260 }, { x: 600, y: 600 });
    expect(kinds()).toContain('pattern:p1');
    expect(state.chosenMixed.some((r) => r.kind === 'light' && r.id !== 'l1')).toBe(true);
    undo();
    expect(state.chosenMixed.every((r) => r.kind !== 'light' || state.scene.lights.some((l) => l.id === r.id))).toBe(true);
    expect(kinds()).toContain('pattern:p1');
    setWorkspace('play');
    expect(state.chosenMixed).toEqual([]);
  });

  it('Shift + click adds an element of another kind (a mixed choice) and takes it away again', async () => {
    await openMap();
    expect(pickPattern({ x: 200, y: 350 })).toBe(true);
    expect(shiftChoose({ x: 210, y: 210 }, 5)).toBe(true);
    expect(kinds()).toEqual(['light:l1', 'pattern:p1']);
    expect(shiftChoose({ x: 210, y: 210 }, 5)).toBe(true);
    expect(state.shapeSelection).toEqual({ kind: 'pattern', id: 'p1' });
    expect(state.chosenMixed).toEqual([]);
  });

  it('cut takes away only what it copied: a door without its wall and a transition stay', async () => {
    const doc = JSON.parse(files.get(MAP)!);
    doc.storeys[0].transitions = [{ id: 't1', x: 630, y: 630, to: 'og', toId: 't2' }];
    doc.storeys.push({ id: 'og', name: 'OG', transitions: [{ id: 't2', x: 630, y: 630, to: 'eg', toId: 't1' }] });
    files.set(MAP, JSON.stringify(doc));
    await openMap();
    chooseRefs([{ kind: 'opening', id: 'd1' }, { kind: 'transition', id: 't1' }, { kind: 'pattern', id: 'p1' }]);
    expect(cutNow()).toBe(true);
    expect(door()).toBeDefined();
    expect(state.scene.mapAside!.storeys[0]!.transitions.map((t) => t.id)).toEqual(['t1']);
    expect(state.scene.mapAside!.storeys[0]!.patterns.map((p) => p.id)).toEqual(['p2', 'p3']);
    // Only a transition chosen: nothing to copy, the clipboard as it was, nothing gone.
    chooseRefs([{ kind: 'transition', id: 't1' }]);
    expect(cutNow()).toBe(false);
    expect(state.scene.mapAside!.storeys[0]!.transitions).toHaveLength(1);
  });

  it('pasted mirrored: a wall on one side of its line lies on the other, a cliff keeps its high side', async () => {
    const doc = JSON.parse(files.get(MAP)!);
    doc.storeys[0].walls[0].align = 'left';
    doc.storeys[0].paths = [{ id: 'c1', kind: 'cliff', points: [{ x: 140, y: 560 }, { x: 280, y: 600 }, { x: 420, y: 560 }] }];
    files.set(MAP, JSON.stringify(doc));
    await openMap();
    chooseRefs([{ kind: 'wall', id: 'w1' }, { kind: 'path', id: 'c1' }]);
    copyNow();
    startPasteCommand();
    updatePasteCommand({ flip: true });
    pasteAt({ x: 700, y: 700 });
    const aside = state.scene.mapAside!;
    expect(aside.walls.find((w) => w.id !== 'w1')!.align).toBe('right');
    const cliff = aside.paths.find((x) => x.id !== 'c1')!;
    // Mirrored left–right, then run the other way: still from left to right on the map.
    expect(cliff.points[0]!.x).toBeLessThan(cliff.points[2]!.x);
  });

  it('deleted together, one undo step; a wall takes its door along', async () => {
    await openMap();
    chooseInFrame({ x: 100, y: 100 }, { x: 600, y: 600 });
    deleteChosen();
    expect(state.scene.mapAside!.walls).toEqual([]);
    expect(state.scene.mapAside!.openings).toEqual([]);
    expect(state.scene.map.assets).toEqual([]);
    expect(state.scene.lights).toEqual([]);
    expect(state.scene.mapAside!.storeys[0]!.patterns.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(chosenRefs()).toEqual([]);
    undo();
    expect(state.scene.mapAside!.walls).toHaveLength(1);
    expect(state.scene.map.assets).toHaveLength(1);
  });
});
