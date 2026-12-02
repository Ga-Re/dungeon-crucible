import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { state, undo } from './store';
import { drawPatternPart, shownPatterns } from './patterns';
import {
  addShapePoint, beginShapeEdit, chooseWallJoint, clearShapeSelection, deleteSelectedShape, moveSelectedShape, moveSelectedWalls, moveShapePoint, pickPattern, pickWallLine, pickZone,
  removeSelectedWallJoint, removeShapePoint, selectedPattern, selectedShape, selectedWallLine, selectedZone, shapeEdgeAt, shapePointAt, splitSelectedWall, updateSelectedPattern,
  updateSelectedWall, wallJointAt, reorderSelectedPattern, selectedPatternPlace, updateZone, chosenSummary, chosenMoreMarks,
} from './shapeSelection';
import { choosingMore } from './store';
import { addWallPoint, finishWallCommand, selectToken, selectWallChain, setTool, setWorkspace, startWallCommand } from './store';
import { ringArea } from '../core/poly/shapes';

/** Editing through the selection (DC-150): patterns and walls drawn as lines – points, edges, the whole element. */
let files: Map<string, string>;
const MAP = 'library/maps/halle/map.json';
const STONE = 'pack:Grundset/patterns/floor-stone.webp';
const WOOD = 'pack:Grundset/patterns/floor-wood.webp';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 29, name: 'Halle', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID,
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

const walls = () => state.scene.mapAside?.walls ?? [];

describe('patterns', () => {
  it('chosen by a click: a corner dragged, one added on an edge, one removed – each one step; elsewhere, none is chosen', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    setTool('select');
    expect(pickPattern({ x: 70, y: 70 })).toBe(true);
    const at = shapePointAt({ x: 141, y: 141 }, 5)!;
    expect(at).not.toBeNull();
    beginShapeEdit();
    moveShapePoint(at, { x: 200, y: 200 }, false);
    moveShapePoint(at, { x: 210, y: 210 }, true);
    expect(selectedPattern()!.shape[0]!.outer).toContainEqual([210, 210]);
    expect(state.shapePoint).not.toBeNull();
    const edge = shapeEdgeAt({ x: 70, y: 1 }, 5)!;
    expect(addShapePoint(edge.at, { x: 70, y: -20 })).toEqual(state.shapePoint);
    expect(selectedPattern()!.shape[0]!.outer).toHaveLength(5);
    removeShapePoint(state.shapePoint!);
    expect(selectedPattern()!.shape[0]!.outer).toHaveLength(4);
    // Each change its own step, back one at a time.
    undo();
    expect(selectedPattern()!.shape[0]!.outer).toHaveLength(5);
    undo();
    expect(selectedPattern()!.shape[0]!.outer).toHaveLength(4);
    expect(selectedPattern()!.shape[0]!.outer).toContainEqual([210, 210]);
    undo();
    expect(selectedPattern()!.shape[0]!.outer).not.toContainEqual([210, 210]);
    clearShapeSelection();
    expect(pickPattern({ x: 1000, y: 600 })).toBe(false);
    expect(selectedPattern()).toBeNull();
  });

  it('a corner removed keeps the shape valid; with no corner chosen, Delete takes the whole pattern; moved whole', async () => {
    await openMap();
    drawPatternPart({ outer: [[0, 0], [100, 0], [100, 100], [55, 100], [55, 10], [45, 10], [45, 100], [0, 100]], holes: [] }, false);
    pickPattern({ x: 20, y: 50 });
    removeShapePoint({ part: 0, ring: 0, index: 1 });
    const area = selectedPattern()!.shape.reduce((n, p) => n + Math.abs(ringArea(p.outer)), 0);
    expect(area).toBeGreaterThan(0);
    const base = selectedPattern()!;
    beginShapeEdit();
    moveSelectedShape(base, 70, 0);
    expect(selectedPattern()!.shape[0]!.outer.every(([x]) => x >= 70)).toBe(true);
    deleteSelectedShape();
    expect(shownPatterns()).toHaveLength(0);
    undo();
    expect(shownPatterns()).toHaveLength(1);
  });
});

describe('walls drawn as lines', () => {
  it('chosen by a click on them: a point dragged, one added on a section, removed; deleted whole; each one step', async () => {
    await openMap();
    startWallCommand();
    addWallPoint({ x: 0, y: 300 });
    addWallPoint({ x: 200, y: 300 });
    addWallPoint({ x: 200, y: 500 });
    finishWallCommand();
    setTool('select');
    expect(pickWallLine({ x: 100, y: 302 }, 5)).toBe(true);
    const id = selectedWallLine()!.id;
    const at = shapePointAt({ x: 199, y: 301 }, 5)!;
    expect(at.index).toBe(1);
    beginShapeEdit();
    moveShapePoint(at, { x: 250, y: 300 }, true);
    expect(selectedWallLine()!.points[1]).toMatchObject({ x: 250, y: 300 });
    const edge = shapeEdgeAt({ x: 100, y: 301 }, 5)!;
    addShapePoint(edge.at, edge.point);
    expect(selectedWallLine()!.points).toHaveLength(4);
    expect(selectedWallLine()!.points[1]).toMatchObject({ x: 100, y: 300 });
    removeShapePoint({ part: 0, ring: 0, index: 1 });
    expect(selectedWallLine()!.points).toHaveLength(3);
    undo();
    expect(selectedWallLine()!.points).toHaveLength(4);
    undo();
    expect(selectedWallLine()!.points).toHaveLength(3);
    undo();
    expect(selectedWallLine()!.points[1]).toMatchObject({ x: 200, y: 300 });
    clearShapeSelection();
    pickWallLine({ x: 150, y: 300 }, 5);
    deleteSelectedShape();
    expect(walls().some((w) => w.id === id)).toBe(false);
    undo();
    expect(walls().some((w) => w.id === id)).toBe(true);
  });
});

describe('the choice stays honest', () => {
  it('undone away, another layer, or another element chosen: no pattern or wall stays chosen (Delete cannot reach it)', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    setTool('select');
    pickPattern({ x: 70, y: 70 });
    const edge = shapeEdgeAt({ x: 70, y: 1 }, 5)!;
    addShapePoint(edge.at, edge.point);
    // The point added is undone: the point chosen goes, the pattern stays chosen; a Delete of a point not there takes no step.
    undo();
    expect(state.shapePoint).toBeNull();
    expect(selectedPattern()).not.toBeNull();
    const steps = state.canRedo;
    removeShapePoint({ part: 0, ring: 0, index: 9 });
    expect(state.canRedo).toBe(steps);
    // The pattern itself undone: nothing chosen.
    undo();
    expect(state.shapeSelection).toBeNull();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    pickPattern({ x: 70, y: 70 });
    selectToken(state.scene.tokens[0]?.id ?? null);
    if (state.scene.tokens.length) expect(state.shapeSelection).toBeNull();
    pickPattern({ x: 70, y: 70 });
    setWorkspace('play');
    expect(state.shapeSelection).toBeNull();
  });
});

describe('swapping style and look (Properties)', () => {
  it('a pattern: texture, colour (reset), rotation; a slider dragged is one step, another field another', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    setTool('select');
    pickPattern({ x: 70, y: 70 });
    updateSelectedPattern({ texture: WOOD });
    updateSelectedPattern({ rotation: 15 });
    updateSelectedPattern({ rotation: 30 });
    updateSelectedPattern({ rotation: 45 });
    updateSelectedPattern({ color: '#336699' });
    expect(selectedPattern()).toMatchObject({ texture: WOOD, rotation: 45, color: '#336699' });
    updateSelectedPattern({ color: null });
    expect(selectedPattern()!.color).toBeUndefined();
    undo();
    expect(selectedPattern()!.color).toBe('#336699');
    undo();
    expect(selectedPattern()!.color).toBeUndefined();
    expect(selectedPattern()!.rotation).toBe(45);
    undo();
    expect(selectedPattern()!.rotation).toBe(0);
    expect(selectedPattern()!.texture).toBe(WOOD);
  });

  it('a wall: style to "Nur Sicht" and back, thickness, position (centre drops the field), sight off', async () => {
    await openMap();
    startWallCommand();
    addWallPoint({ x: 0, y: 300 });
    addWallPoint({ x: 200, y: 300 });
    finishWallCommand();
    setTool('select');
    pickWallLine({ x: 100, y: 300 }, 5);
    updateSelectedWall({ style: null });
    expect(selectedWallLine()!.style).toBeNull();
    updateSelectedWall({ style: 'pack:Grundset/walls/brick.webp', thickness: 35, align: 'left', sight: 'none' });
    expect(selectedWallLine()).toMatchObject({ style: 'pack:Grundset/walls/brick.webp', thickness: 35, align: 'left', sight: 'none' });
    updateSelectedWall({ align: 'center' });
    expect(selectedWallLine()!.align).toBeUndefined();
  });
});

describe('areas (DC-150: through the same point editing)', () => {
  it('chosen by a click: the Properties show the area; a corner dragged, one added, one removed, moved, deleted – each one step', async () => {
    await openMap();
    state.scene.zones.push({ id: 'raum', name: 'Raum', shape: [rectPolygon(0, 0, 140, 140)], secret: false, color: '#3366cc' });
    setTool('select');
    expect(pickZone({ x: 70, y: 70 })).toBe(true);
    expect(state.selectedZoneId).toBe('raum');
    expect(selectedShape()).toMatchObject({ id: 'raum' });
    const at = shapePointAt({ x: 140, y: 140 }, 5)!;
    beginShapeEdit();
    moveShapePoint(at, { x: 210, y: 210 }, true);
    expect(selectedZone()!.shape[0]!.outer).toContainEqual([210, 210]);
    const edge = shapeEdgeAt({ x: 70, y: 0 }, 5)!;
    addShapePoint(edge.at, edge.point);
    expect(selectedZone()!.shape[0]!.outer).toHaveLength(5);
    removeShapePoint(shapePointAt({ x: 70, y: 0 }, 5)!);
    expect(selectedZone()!.shape[0]!.outer).toHaveLength(4);
    const base = selectedZone()!;
    beginShapeEdit(true);
    moveSelectedShape(base, 70, 0, true);
    expect(selectedZone()!.shape[0]!.outer.every(([x]) => x >= 70)).toBe(true);
    deleteSelectedShape();
    expect(state.scene.zones).toHaveLength(0);
    expect(state.selectedZoneId).toBeNull();
    undo();
    expect(state.scene.zones.map((z) => z.id)).toEqual(['raum']);
    undo();
    undo();
    undo();
    undo();
    expect(state.scene.zones[0]!.shape[0]!.outer).toContainEqual([140, 140]);
  });
});

describe('simple walls of earlier maps (DC-150: a chain, point by point)', () => {
  const plain = (id: string, x1: number, y1: number, x2: number, y2: number) => ({ id, kind: 'wall' as const, x1, y1, x2, y2 });

  it('a point added on a selected wall, the chain moved, a point removed – each one step', async () => {
    await openMap();
    state.scene.walls.push(plain('a', 0, 0, 140, 0), plain('b', 140, 0, 140, 140), plain('frei', 500, 500, 600, 500));
    setTool('select');
    selectWallChain('a');
    expect(state.selectedWallIds.sort()).toEqual(['a', 'b']);
    expect(wallJointAt({ x: 141, y: 1 }, 5)).toEqual({ x: 140, y: 0 });
    // A press on the chain away from its ends: split there, the new point chosen.
    const ends = splitSelectedWall({ x: 70, y: 2 }, 5)!;
    expect(ends).toHaveLength(2);
    expect(state.wallJoint).toEqual({ x: 70, y: 0 });
    expect(state.scene.walls.filter((w) => state.selectedWallIds.includes(w.id))).toHaveLength(3);
    // Moved whole: the chain, not the loose wall.
    const base = state.scene.walls;
    beginShapeEdit(true);
    moveSelectedWalls(base, 0, 70, true);
    expect(state.scene.walls.find((w) => w.id === 'a')).toMatchObject({ y1: 70, y2: 70 });
    expect(state.scene.walls.find((w) => w.id === 'frei')).toMatchObject({ y1: 500 });
    // The point at the corner removed: the two walls there become one straight wall.
    chooseWallJoint({ x: 140, y: 70 });
    removeSelectedWallJoint();
    const chain = state.scene.walls.filter((w) => state.selectedWallIds.includes(w.id));
    expect(chain).toHaveLength(2);
    expect(chain.some((w) => w.x1 === 70 && w.y1 === 70 && w.x2 === 140 && w.y2 === 210)).toBe(true);
    undo();
    undo();
    undo();
    expect(state.scene.walls.map((w) => w.id).sort()).toEqual(['a', 'b', 'frei']);
  });
});

describe('more in the Properties (E-110)', () => {
  it('a pattern goes up and down among the patterns, each one step', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    drawPatternPart(rectPolygon(280, 0, 420, 140), false);
    drawPatternPart(rectPolygon(560, 0, 700, 140), false);
    const [a, b, c] = shownPatterns().map((p) => p.id);
    setTool('select');
    pickPattern({ x: 70, y: 70 });
    expect(selectedPatternPlace()).toEqual({ first: true, last: false });
    reorderSelectedPattern(1);
    expect(shownPatterns().map((p) => p.id)).toEqual([b, a, c]);
    reorderSelectedPattern('top');
    expect(shownPatterns().map((p) => p.id)).toEqual([b, c, a]);
    expect(selectedPatternPlace()).toEqual({ first: false, last: true });
    // Already on top: no step.
    reorderSelectedPattern('top');
    undo();
    expect(shownPatterns().map((p) => p.id)).toEqual([b, a, c]);
  });

  it('an area is renamed (never empty), coloured, given a fog look and made secret here', async () => {
    await openMap();
    state.scene.zones = [{ id: 'z1', name: 'Halle', shape: [rectPolygon(0, 0, 140, 140)], secret: false, color: '#ff0000' }];
    updateZone('z1', { name: '  ' });
    expect(state.scene.zones[0]!.name).toBe('Halle');
    updateZone('z1', { name: 'Thronsaal', secret: true, biome: 'asche' });
    expect(state.scene.zones[0]).toMatchObject({ name: 'Thronsaal', secret: true, biome: 'asche' });
    updateZone('z1', { biome: null });
    expect(state.scene.zones[0]!.biome).toBeUndefined();
  });

  it('a wall drawn as a line is closed and opened again; open, it stores nothing', async () => {
    await openMap();
    setTool('wall');
    startWallCommand();
    addWallPoint({ x: 0, y: 0 }, 5);
    addWallPoint({ x: 140, y: 0 }, 5);
    addWallPoint({ x: 140, y: 140 }, 5);
    finishWallCommand();
    setTool('select');
    pickWallLine({ x: 70, y: 0 }, 5);
    updateSelectedWall({ closed: true });
    expect(selectedWallLine()!.closed).toBe(true);
    updateSelectedWall({ closed: false });
    expect('closed' in selectedWallLine()!).toBe(false);
  });
});

describe('a wall line closed by dragging (DM 2026-12-02)', () => {
  it('its last point let go on its first closes it', async () => {
    await openMap();
    setTool('wall');
    startWallCommand();
    for (const q of [{ x: 0, y: 0 }, { x: 280, y: 0 }, { x: 280, y: 280 }, { x: 70, y: 210 }]) addWallPoint(q, 5);
    finishWallCommand();
    setTool('select');
    expect(pickWallLine({ x: 140, y: 0 }, 5)).toBe(true);
    const at = shapePointAt({ x: 70, y: 210 }, 5)!;
    beginShapeEdit();
    moveShapePoint(at, { x: 2, y: 3 }, true);
    expect(selectedWallLine()).toMatchObject({ closed: true });
    expect(selectedWallLine()!.points).toHaveLength(3);
  });
});

describe('several chosen (E-110)', () => {
  it('Shift adds patterns to the one chosen (and takes one away); a change goes to all, one step; differing values are named; Delete takes all', async () => {
    await openMap();
    drawPatternPart(rectPolygon(0, 0, 140, 140), false);
    drawPatternPart(rectPolygon(280, 0, 420, 140), false);
    drawPatternPart(rectPolygon(560, 0, 700, 140), false);
    setTool('select');
    pickPattern({ x: 70, y: 70 });
    updateSelectedPattern({ rotation: 90 });
    choosingMore(() => pickPattern({ x: 350, y: 70 }));
    choosingMore(() => pickPattern({ x: 630, y: 70 }));
    expect(state.shapeMore).toHaveLength(2);
    expect(chosenSummary()).toEqual({ count: 3, differing: ['rotation'] });
    expect(chosenMoreMarks()!.areas).toHaveLength(2);
    // Taken away again with Shift.
    choosingMore(() => pickPattern({ x: 630, y: 70 }));
    expect(state.shapeMore).toHaveLength(1);
    updateSelectedPattern({ texture: WOOD, rotation: 45 });
    expect(shownPatterns().map((p) => [p.texture, p.rotation])).toEqual([[WOOD, 45], [WOOD, 45], [STONE, 0]]);
    undo();
    expect(shownPatterns().map((p) => p.rotation)).toEqual([90, 0, 0]);
    deleteSelectedShape();
    expect(shownPatterns()).toHaveLength(1);
    // A click without Shift chooses one only.
    pickPattern({ x: 630, y: 70 });
    expect(state.shapeMore).toEqual([]);
  });
});
