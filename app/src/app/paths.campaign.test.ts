import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { addWallPoint, continueWallAt, finishWallCommand, mergeWallAt, setPathOption, setTool, sightWalls, startPathCommand, startWallCommand, state, undo } from './store';
import { draftPathShapes } from './paths';
import { addShapePoint, beginShapeEdit, deleteSelectedShape, moveSelectedShape, moveShapePoint, pickPathLine, removeShapePoint, selectedPathLine, shapeEdgeAt, shapePointAt, updateSelectedPath } from './shapeSelection';

/** The path tool (DC-156): drawn as walls are, with its options; cliffs block sight from below. */
let files: Map<string, string>;
const MAP = 'library/maps/halle/map.json';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 28, name: 'Halle', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID,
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
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
  state.textures = { ...state.textures, entries: [{ ref: 'pack:Pfade/Cliff_Top_Paths/top.webp', pack: 'Pfade', path: 'Cliff_Top_Paths/top.webp', name: 'top', art: 'paths' }] };
}

const paths = () => state.scene.mapAside?.paths ?? [];

describe('drawing paths', () => {
  it('points, then done: a path with the options and the first path texture – one step to undo', async () => {
    await openMap();
    setPathOption({ width: 2, smooth: 0.3, end: 'fade', order: 'under' });
    expect(state.tool).toBe('paths');
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 350, y: 350 });
    addWallPoint({ x: 350, y: 0 });
    finishWallCommand();
    expect(paths()).toHaveLength(1);
    expect(paths()[0]).toMatchObject({ kind: 'path', texture: 'pack:Pfade/Cliff_Top_Paths/top.webp', width: 140, smooth: 0.3, end: 'fade', order: 'under' });
    expect(paths()[0]!.start).toBeUndefined();
    // The tool stays, ready for the next; no wall was drawn.
    expect(state.wallCommand?.target).toBe('path');
    expect(state.scene.mapAside?.walls ?? []).toHaveLength(0);
    undo();
    expect(paths()).toHaveLength(0);
  });

  it('continued from its start, a path keeps its direction (a cliff\u2019s high side stays where it was)', async () => {
    await openMap();
    setPathOption({ kind: 'cliff' });
    addWallPoint({ x: 100, y: 350 });
    addWallPoint({ x: 400, y: 350 });
    finishWallCommand();
    startPathCommand();
    expect(continueWallAt({ x: 100, y: 350 }, 5)).toBe(true);
    addWallPoint({ x: 0, y: 350 });
    finishWallCommand();
    expect(paths()).toHaveLength(1);
    expect(paths()[0]!.points.map((p) => p.x)).toEqual([0, 100, 400]);
  });

  it('a cliff blocks sight from below; another tool ends the drawing and keeps what was drawn', async () => {
    await openMap();
    setPathOption({ kind: 'cliff', smooth: 0 });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 700, y: 350 });
    setTool('select');
    expect(paths()).toHaveLength(1);
    expect(sightWalls(state.scene).some((w) => w.kind === 'cliff' && w.id.startsWith(paths()[0]!.id))).toBe(true);
  });

  it('its last point dragged onto its first closes it (DM 2026-12-02)', async () => {
    await openMap();
    setPathOption({ kind: 'path', width: 1, smooth: 0 });
    for (const q of [{ x: 0, y: 0 }, { x: 700, y: 0 }, { x: 700, y: 700 }, { x: 140, y: 560 }]) addWallPoint(q);
    finishWallCommand();
    setTool('select');
    expect(pickPathLine({ x: 350, y: 0 }, 5)).toBe(true);
    const at = shapePointAt({ x: 140, y: 560 }, 5)!;
    beginShapeEdit();
    moveShapePoint(at, { x: 3, y: 2 }, true);
    expect(selectedPathLine()).toMatchObject({ closed: true, points: [{ x: 0, y: 0 }, { x: 700, y: 0 }, { x: 700, y: 700 }] });
  });

  it('chosen with "Auswählen": its points dragged, added, removed; moved whole; width, smoothing and ends changed; deleted – each one step', async () => {
    await openMap();
    setPathOption({ kind: 'path', width: 1, smooth: 0 });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 700, y: 350 });
    finishWallCommand();
    setTool('select');
    // Anywhere on its strip (half a cell each side).
    expect(pickPathLine({ x: 350, y: 380 }, 5)).toBe(true);
    const at = shapePointAt({ x: 700, y: 350 }, 5)!;
    beginShapeEdit();
    moveShapePoint(at, { x: 700, y: 140 }, true);
    expect(selectedPathLine()!.points[1]).toMatchObject({ x: 700, y: 140 });
    const edge = shapeEdgeAt({ x: 350, y: 245 }, 5)!;
    addShapePoint(edge.at, edge.point);
    expect(selectedPathLine()!.points).toHaveLength(3);
    removeShapePoint(shapePointAt(edge.point, 5)!);
    expect(selectedPathLine()!.points).toHaveLength(2);
    const base = selectedPathLine()!;
    beginShapeEdit(true);
    moveSelectedShape(base, 0, 70, true);
    expect(selectedPathLine()!.points[0]).toMatchObject({ x: 0, y: 420 });
    updateSelectedPath({ width: 140, smooth: 0.4, end: 'grow' });
    expect(selectedPathLine()).toMatchObject({ width: 140, smooth: 0.4, end: 'grow' });
    updateSelectedPath({ end: 'hard' });
    expect(selectedPathLine()!.end).toBeUndefined();
    deleteSelectedShape();
    expect(paths()).toHaveLength(0);
    undo();
    expect(paths()).toHaveLength(1);
  });

  it('switching between walls and paths mid-drawing keeps what was drawn as what it was drawn as', async () => {
    await openMap();
    startWallCommand();
    addWallPoint({ x: 0, y: 100 });
    addWallPoint({ x: 300, y: 100 });
    startPathCommand();
    expect(state.scene.mapAside?.walls).toHaveLength(1);
    expect(state.wallCommand).toMatchObject({ target: 'path', points: [] });
    addWallPoint({ x: 0, y: 300 });
    addWallPoint({ x: 300, y: 300 });
    startWallCommand();
    expect(paths()).toHaveLength(1);
    expect(state.wallCommand?.target).toBe('wall');
  });

  it('Ctrl on another path\u2019s end joins it on: one path', async () => {
    await openMap();
    setPathOption({ kind: 'path' });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 200, y: 350 });
    finishWallCommand();
    addWallPoint({ x: 400, y: 350 });
    addWallPoint({ x: 600, y: 350 });
    finishWallCommand();
    expect(continueWallAt({ x: 200, y: 350 }, 5)).toBe(true);
    expect(mergeWallAt({ x: 400, y: 350 }, 5)).toBe(true);
    expect(paths()).toHaveLength(1);
    expect(paths()[0]!.points.map((p) => p.x)).toEqual([0, 200, 400, 600]);
  });

  it('without a path texture in the library no path is drawn (it could not be seen)', async () => {
    await openMap();
    state.textures = { ...state.textures, entries: [] };
    setPathOption({ texture: null });
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 200, y: 350 });
    finishWallCommand();
    expect(paths()).toHaveLength(0);
    expect(state.log[0]!.key).toBe('log.pathNoTexture');
  });

  it('ended on its first point, a path closes (as in Dungeondraft): a loop, rounded where it closed, not continued at its ends', async () => {
    await openMap();
    setPathOption({ kind: 'path', smooth: 1 });
    addWallPoint({ x: 100, y: 100 });
    addWallPoint({ x: 500, y: 100 });
    addWallPoint({ x: 500, y: 500 });
    // A click near the first point closes it.
    addWallPoint({ x: 100, y: 102 }, 5);
    expect(paths()).toHaveLength(1);
    expect(paths()[0]).toMatchObject({ closed: true });
    expect(paths()[0]!.points).toHaveLength(3);
    // Its first point is no longer an end to go on from.
    expect(continueWallAt({ x: 100, y: 100 }, 5)).toBe(false);
  });

  it('seen while drawn: the draft up to the pointer with its look; on its first point, closed; a path continued is not drawn twice', async () => {
    await openMap();
    setPathOption({ kind: 'path', width: 1, smooth: 0, start: 'hard', end: 'hard' });
    expect(draftPathShapes({ x: 0, y: 0 }, 5)).toBeNull();
    addWallPoint({ x: 0, y: 350 });
    addWallPoint({ x: 350, y: 350 });
    addWallPoint({ x: 350, y: 0 });
    const open = draftPathShapes({ x: 600, y: 0 }, 5)!;
    expect(open).toHaveLength(1);
    // Three points drawn and the pointer: four points, two edge vertices each.
    expect(open[0]!.strip.positions).toHaveLength(16);
    const closed = draftPathShapes({ x: 2, y: 349 }, 5)!;
    // Closed: back to where it began (the loop's first point once more).
    expect(closed[0]!.strip.positions.slice(-4)).toEqual(closed[0]!.strip.positions.slice(0, 4));
    finishWallCommand();
    expect(continueWallAt({ x: 350, y: 0 }, 5)).toBe(true);
    addWallPoint({ x: 600, y: 0 });
    expect(draftPathShapes({ x: 600, y: 300 }, 5)).toHaveLength(1);
  });
});
