import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { state, undo } from './store';
import {
  drawPatternPart, paintPatternStroke, patternStrokeLook, setPatternOption, shownPatterns,
} from './patterns';

/** The pattern tool (E-102, DC-147): drawn into the storey shown, every change one undo step, saved in the map file. */
let files: Map<string, string>;
const MAP = 'library/maps/dungeons/halle/map.json';
const STONE = 'pack:Grundset/patterns/floor-stone.webp';
const WOOD = 'pack:Grundset/patterns/floor-wood.webp';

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
  state.textures = { ...state.textures, entries: [
    { ref: STONE, pack: 'Grundset', path: 'patterns/floor-stone.webp', name: 'floor-stone', art: 'patterns' },
    { ref: WOOD, pack: 'Grundset', path: 'patterns/floor-wood.webp', name: 'floor-wood', art: 'patterns' },
  ] };
  state.patternOptions = { shape: 'rect', texture: null, rotation: 0, color: null, opacity: 1, outline: false, softEdge: 0, brushSize: 2 };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
}

describe('drawing', () => {
  it('a shape: a pattern with the look chosen (the first pattern texture if none), on top, undoable, saved in the storey', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    setPatternOption({ texture: WOOD, rotation: 90, color: '#aa7744', opacity: 0.5, outline: true });
    drawPatternPart(rectPolygon(70, 70, 210, 210), false);
    expect(state.tool).toBe('patterns');
    expect(shownPatterns().map((p) => [p.texture, p.rotation, p.color, p.opacity, p.outline])).toEqual([[STONE, 0, undefined, 1, false], [WOOD, 90, '#aa7744', 0.5, true]]);
    undo();
    expect(shownPatterns()).toHaveLength(1);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].patterns).toHaveLength(1);
  });

  it('Alt cuts holes into every pattern it touches; nothing touched, no step', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    drawPatternPart(rectPolygon(40, 40, 60, 60), true);
    expect(shownPatterns()[0]!.shape[0]!.holes).toHaveLength(1);
    const steps = state.canUndo;
    drawPatternPart(rectPolygon(900, 600, 950, 650), true);
    expect(state.canUndo).toBe(steps);
    undo();
    expect(shownPatterns()[0]!.shape[0]!.holes).toHaveLength(0);
  });

  it('brush strokes melt into one pattern; Alt with the brush erases', async () => {
    await openMap();
    setPatternOption({ shape: 'brush', brushSize: 1 });
    paintPatternStroke([{ x: 100, y: 100 }, { x: 300, y: 100 }], false);
    paintPatternStroke([{ x: 300, y: 100 }, { x: 300, y: 300 }], false);
    expect(shownPatterns()).toHaveLength(1);
    paintPatternStroke([{ x: 600, y: 600 }, { x: 650, y: 600 }], false);
    expect(shownPatterns()).toHaveLength(2);
    paintPatternStroke([{ x: 560, y: 600 }, { x: 700, y: 600 }], true);
    expect(shownPatterns()).toHaveLength(1);
  });

  it('a stroke shows while painted as a band of its texture as wide as the brush (DC-168); a stroke inside a pattern of the same look is no step', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 700, 700), false);
    setPatternOption({ shape: 'brush', brushSize: 1.5, rotation: 45, opacity: 0.5 });
    const before = shownPatterns();
    const cell = state.scene.map.grid.cellWidth;
    expect(patternStrokeLook()).toMatchObject({ widthPx: 1.5 * cell, rotation: 45, opacity: 0.5 });
    expect(shownPatterns()).toBe(before);
    setPatternOption({ brushSize: 1, rotation: 0, opacity: 1 });
    const undoable = state.canUndo;
    const steps = (await import('./store')).historySteps().done.length;
    paintPatternStroke([{ x: 200, y: 200 }, { x: 300, y: 200 }], false);
    expect((await import('./store')).historySteps().done.length).toBe(steps);
    expect(state.canUndo).toBe(undoable);
  });
});
