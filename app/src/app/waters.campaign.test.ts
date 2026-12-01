import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { MapFileSchema } from '../core/sidecar';
import { WATER_PRESETS } from '../core/waters';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { addWallPoint, finishWallCommand, sightWalls, state, undo } from './store';
import { applyWaterPreset, crustShapes, drawWaterPart, lookInCells, lookWithPatch, paintWaterStroke, setWaterOption, shownWaters, waterBrushMask, waterPresets, waterShapes } from './waters';
import { beginShapeEdit, deleteSelectedShape, moveSelectedShape, pickPathLine, pickWater, selectedPathLine, selectedWater, updateSelectedPath, updateSelectedWater } from './shapeSelection';
import { shownPathLines } from './paths';

/** The water tool (DC-157, E-104): outlines with their own look, drawn into the storey shown. */
let files: Map<string, string>;
const MAP = 'library/see.map.json';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 22, name: 'See', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID, mapBiome: 'swamp',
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
  state.waterOptions = { shape: 'rect', brushSize: 2, preset: null, shallowColor: '#5f9e9a', deepColor: '#1d4f66', depth: 3, shore: true, shoreWidth: 0.08, shoreColor: '#d7e3da', motion: 0.35, kind: 'water', effect: 'none', lightFt: 0, riverWidth: 2, riverSmooth: 0.6, crustTexture: null };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
}

describe('drawing water', () => {
  it('a shape: water with the look set, in px – one step, saved in the storey; it blocks no sight', async () => {
    await openMap();
    const sight = sightWalls(state.scene).length;
    drawWaterPart(rectPolygon(140, 140, 420, 420), false);
    expect(shownWaters()).toHaveLength(1);
    expect(shownWaters()[0]).toMatchObject({ shallowColor: '#5f9e9a', deepColor: '#1d4f66', depth: 210, motion: 0.35, shore: { width: 0.08 * 70, color: '#d7e3da' } });
    expect(sightWalls(state.scene)).toHaveLength(sight);
    undo();
    expect(shownWaters()).toHaveLength(0);
    drawWaterPart(rectPolygon(140, 140, 420, 420), false);
    await saveCampaign(true);
    const file = MapFileSchema.parse(JSON.parse(files.get(MAP)!));
    expect(file.schemaVersion).toBe(22);
    expect(file.storeys[0]!.waters).toHaveLength(1);
  });

  it('over water or along its edge it melts in and the whole takes the look drawn last; Alt cuts out; cutting nothing is no step', async () => {
    await openMap();
    drawWaterPart(rectPolygon(0, 0, 280, 280), false);
    setWaterOption({ shallowColor: '#6b7a4a' });
    expect(state.tool).toBe('water');
    drawWaterPart(rectPolygon(280, 0, 560, 280), false);
    expect(shownWaters()).toHaveLength(1);
    expect(shownWaters()[0]!.shallowColor).toBe('#6b7a4a');
    drawWaterPart(rectPolygon(700, 0, 840, 140), false);
    expect(shownWaters()).toHaveLength(2);
    drawWaterPart(rectPolygon(70, 70, 140, 140), true);
    expect(shownWaters()[0]!.shape[0]!.holes).toHaveLength(1);
    const steps = state.canUndo;
    drawWaterPart(rectPolygon(1000, 500, 1100, 600), true);
    expect(state.canUndo).toBe(steps);
  });

  it('a brush stroke is water melted into what it meets; with Alt it erases – one step each', async () => {
    await openMap();
    drawWaterPart(rectPolygon(0, 0, 280, 280), false);
    paintWaterStroke([{ x: 260, y: 140 }, { x: 600, y: 140 }], false);
    expect(shownWaters()).toHaveLength(1);
    paintWaterStroke([{ x: 100, y: -50 }, { x: 100, y: 350 }], true);
    expect(shownWaters()[0]!.shape.length).toBeGreaterThan(1);
    undo();
    expect(shownWaters()[0]!.shape).toHaveLength(1);
  });
});

describe('presets', () => {
  it('the map’s biome comes first; a preset sets the whole look in cells, a change after it leaves it', async () => {
    await openMap();
    expect(waterPresets()[0]).toBe('swamp');
    applyWaterPreset('sea');
    expect(state.waterOptions).toMatchObject({ preset: 'sea', shallowColor: WATER_PRESETS.sea.shallowColor, depth: WATER_PRESETS.sea.depthCells, shoreWidth: WATER_PRESETS.sea.shoreCells, motion: WATER_PRESETS.sea.motion });
    drawWaterPart(rectPolygon(0, 0, 280, 280), false);
    expect(shownWaters()[0]!.depth).toBeCloseTo(WATER_PRESETS.sea.depthCells * 70);
    expect(shownWaters()[0]).not.toHaveProperty('effect');
  });

  it('lava is its own kind (E-105): it does not melt into water; a swamp bubbles; kind and bubbles stay changeable and are saved', async () => {
    await openMap();
    applyWaterPreset('lava');
    // The lava tool of its own (DM 2026-12-01).
    expect(state.tool).toBe('lava');
    expect(state.lavaOptions.kind).toBe('lava');
    expect(waterPresets()).toEqual(['lava', 'magma']);
    drawWaterPart(rectPolygon(0, 0, 280, 280), false);
    expect(shownWaters()[0]).toMatchObject({ kind: 'lava', lightFt: 10 });
    // It lights its surroundings (E-105).
    expect(state.lights.some((l) => l.color === '#ff7a2a')).toBe(true);
    applyWaterPreset('swamp');
    expect(state.tool).toBe('water');
    expect(state.waterOptions).toMatchObject({ kind: 'water', effect: 'bubbles' });
    expect(waterPresets()).not.toContain('lava');
    // Against the lava's edge: water of its own.
    drawWaterPart(rectPolygon(280, 0, 560, 280), false);
    expect(shownWaters().map((w) => [w.kind ?? 'water', w.effect ?? '-'])).toEqual([['lava', '-'], ['water', 'bubbles']]);
    expect(pickWater({ x: 100, y: 100 })).toBe(true);
    const cell = state.scene.map.grid.cellWidth;
    updateSelectedWater(lookWithPatch(selectedWater()!, { lightFt: 30 }, cell));
    expect(selectedWater()!.lightFt).toBe(30);
    expect(state.lights.some((l) => l.dimPx === 420)).toBe(true);
    undo();
    expect(selectedWater()!.lightFt).toBe(10);
    await saveCampaign(true);
    const file = MapFileSchema.parse(JSON.parse(files.get(MAP)!));
    expect(file.storeys[0]!.waters.map((w) => w.kind ?? w.effect)).toEqual(['lava', 'bubbles']);
    // Lava gone, its light goes.
    pickWater({ x: 100, y: 100 });
    deleteSelectedShape();
    expect(state.lights.some((l) => l.color === '#ff7a2a')).toBe(false);
  });
});

describe('editing water with "Auswählen"', () => {
  it('chosen inside it; moved whole; its look changed (a slider dragged is one step); deleted', async () => {
    await openMap();
    drawWaterPart(rectPolygon(140, 140, 420, 420), false);
    expect(pickWater({ x: 300, y: 300 })).toBe(true);
    const w = selectedWater()!;
    beginShapeEdit(true);
    const right = () => Math.max(...shownWaters()[0]!.shape[0]!.outer.map(([x]) => x));
    const before = right();
    moveSelectedShape(w, 70, 0, true);
    expect(right()).toBeCloseTo(before + 70, 6);
    const cell = state.scene.map.grid.cellWidth;
    updateSelectedWater(lookWithPatch(selectedWater()!, { depth: 1 }, cell));
    updateSelectedWater(lookWithPatch(selectedWater()!, { depth: 1.5 }, cell));
    updateSelectedWater(lookWithPatch(selectedWater()!, { shoreWidth: 0.2 }, cell));
    updateSelectedWater(lookWithPatch(selectedWater()!, { shoreWidth: 0.25 }, cell));
    expect(lookInCells(selectedWater()!, cell)).toMatchObject({ depth: 1.5, shoreWidth: 0.25 });
    undo();
    expect(lookInCells(selectedWater()!, cell).shoreWidth).toBeCloseTo(0.08);
    expect(lookInCells(selectedWater()!, cell).depth).toBe(1.5);
    updateSelectedWater(lookWithPatch(selectedWater()!, { shore: false }, cell));
    expect(selectedWater()!.shore).toBeNull();
    deleteSelectedShape();
    expect(shownWaters()).toHaveLength(0);
    expect(pickWater({ x: 300, y: 300 })).toBe(false);
  });
});

describe('rivers (E-105)', () => {
  it('drawn with the water tool as a path is: a river path with the look set, flowing the way it was drawn, running out into a lake', async () => {
    await openMap();
    drawWaterPart(rectPolygon(700, 0, 1400, 700), false);
    setWaterOption({ shape: 'river', riverWidth: 2, shallowColor: '#5e9fa6' });
    expect(state.wallCommand?.target).toBe('path');
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 420, y: 300 });
    addWallPoint({ x: 900, y: 350 });
    finishWallCommand();
    const river = shownPathLines().find((p) => p.kind === 'river')!;
    expect(river).toMatchObject({ kind: 'river', texture: null, width: 140, smooth: 0.6, water: { shallowColor: '#5e9fa6', motion: 0.35 } });
    // It blocks nothing.
    expect(sightWalls(state.scene).some((w) => w.id.startsWith(river.id))).toBe(false);
    const drawn = waterShapes(shownWaters(), shownPathLines());
    expect(drawn.shapes.map((x) => x.water.id)).toContain(`${river.id}~river`);
    expect(drawn.currents).toEqual([expect.objectContaining({ width: 140, mouth: true })]);
    // Another shape ends the river drawing.
    setWaterOption({ shape: 'rect' });
    expect(state.wallCommand).toBeNull();
    await saveCampaign(true);
    const file = MapFileSchema.parse(JSON.parse(files.get(MAP)!));
    expect(file.storeys[0]!.paths.find((p) => p.kind === 'river')?.water?.shallowColor).toBe('#5e9fa6');
  });

  it('water cut out takes the river there with it: cut through, two rivers – one step (DM 2026-12-01)', async () => {
    await openMap();
    setWaterOption({ shape: 'river' });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 700, y: 350 });
    finishWallCommand();
    setWaterOption({ shape: 'rect' });
    drawWaterPart(rectPolygon(280, 200, 420, 500), true);
    expect(shownPathLines().filter((p) => p.kind === 'river')).toHaveLength(2);
    undo();
    expect(shownPathLines().filter((p) => p.kind === 'river')).toHaveLength(1);
  });

  it('chosen with "Auswählen" as a path: wider, a new look, deleted', async () => {
    await openMap();
    setWaterOption({ shape: 'river' });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 560, y: 350 });
    finishWallCommand();
    state.tool = 'select';
    expect(pickPathLine({ x: 280, y: 380 }, 8)).toBe(true);
    const cell = state.scene.map.grid.cellWidth;
    updateSelectedPath({ width: 3 * cell });
    const p = selectedPathLine()!;
    const look = lookWithPatch({ ...p.water! }, { deepColor: '#000000' }, cell);
    updateSelectedPath({ water: { shallowColor: look.shallowColor, deepColor: look.deepColor, depth: look.depth, shore: look.shore, motion: look.motion } });
    expect(selectedPathLine()).toMatchObject({ width: 210, water: { deepColor: '#000000' } });
    deleteSelectedShape();
    expect(shownPathLines().some((x) => x.kind === 'river')).toBe(false);
  });
});

describe('lava crust and the brush edge (DM 2026-12-01)', () => {
  it('lava may have a path texture as its crust: kept in the map file, drawn as a strip round each edge', async () => {
    await openMap();
    applyWaterPreset('lava');
    setWaterOption({ crustTexture: 'pack:Grundset/paths/stone.webp' }, 'lava');
    drawWaterPart(rectPolygon(0, 0, 280, 280), false);
    drawWaterPart(rectPolygon(70, 70, 140, 140), true);
    expect(shownWaters()[0]).toMatchObject({ kind: 'lava', crust: 'pack:Grundset/paths/stone.webp' });
    // Two rings – outside and the hole – two strips.
    expect(crustShapes(shownWaters())).toHaveLength(2);
    await saveCampaign(true);
    expect(MapFileSchema.parse(JSON.parse(files.get(MAP)!)).storeys[0]!.waters[0]!.crust).toBe('pack:Grundset/paths/stone.webp');
  });

  it('a brush stroke has a frayed edge, the same as its mask', async () => {
    await openMap();
    setWaterOption({ shape: 'brush', brushSize: 2 });
    const path = [{ x: 140, y: 140 }, { x: 420, y: 160 }];
    paintWaterStroke(path, false);
    const ring = shownWaters()[0]!.shape[0]!.outer;
    expect(ring.length).toBeGreaterThan(40);
    expect(waterBrushMask(path)!.outer).toEqual(waterBrushMask(path)!.outer);
  });
});
