import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { decodePng } from '../core/png';
import { dugAt } from '../core/cave';
import { MAP_VERSION } from '../core/sidecar';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { recomputeVision, setTool, shownTerrainKey, sightWalls, state, undo } from './store';
import { caveWallsFor } from './caveWallsSource';
import { applyCaveBiome, beginCaveStroke, caveEdgeShapes, digCave, digCaveShape, endCaveStroke, removeCave, setCaveLook, shownCave, shownCaveLook, shownCaveRings } from './cave';
import { loadShownCave } from './caveFiles';
import { caveEntry, clearCaves } from './caveState';
import { inflate } from './terrainFiles';

/** The cave tool (DC-155, E-108): its look in the storey, its mask as PNG beside the map file, undo per stroke. */
let files: Map<string, string>;
let data: Map<string, Uint8Array>;
const MAP = 'library/maps/hoehle/map.json';
const CAVE = 'library/maps/hoehle/eg.cave.png';

beforeEach(() => {
  clearCaves();
  files = new Map([[MAP, JSON.stringify({ kind: 'map', schemaVersion: 30, name: 'Höhle', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storeys: [{ id: 'eg', name: 'Erdgeschoss' }] })]]);
  data = new Map();
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys(), ...data.keys()].filter((k) => k.startsWith(`${dir}/`)),
    createCampaign: async (name: string) => name.toLowerCase(),
    absolutePath: async (rel: string) => `/root/${rel}`,
    writeMapData: async (map: string, name: string, bytes: Uint8Array) => void data.set(`${map.slice(0, -'/map.json'.length)}/${name}`, bytes),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  vi.stubGlobal('fetch', async (url: string) => {
    const rel = decodeURIComponent(url.slice('dc-asset://file/'.length)).slice('/root/'.length);
    const bytes = data.get(rel);
    return bytes ? { ok: true, arrayBuffer: async () => bytes.slice().buffer } : { ok: false, status: 403 };
  });
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
  vi.unstubAllGlobals();
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
  await loadShownCave();
  setTool('cave');
}

const mask = () => caveEntry(shownTerrainKey())!.mask;
/** The mask texel under map px (x, y): 70 px a cell, 8 texels a cell. */
const dugAtPx = (x: number, y: number) => dugAt(mask(), Math.floor((x * 8) / 70), Math.floor((y * 8) / 70));

describe('digging a cave', () => {
  it('a stroke digs where it goes and gives the storey its cave; undone, both are gone', async () => {
    await openMap();
    expect(shownCave()).toBeUndefined();
    expect(shownCaveLook()).toBeNull();
    state.caveOptions = { shape: 'brush', size: 2, fill: false };
    const s = beginCaveStroke(false)!;
    expect(digCave(s, { x: 100, y: 350 }, { x: 600, y: 350 })).toBe(true);
    endCaveStroke(s);
    expect(dugAtPx(350, 350)).toBe(255);
    expect(dugAtPx(350, 100)).toBe(0);
    expect(shownCave()).toMatchObject({ rock: 'all', rockColor: '#2b2723' });
    expect(shownCaveLook()).toMatchObject({ rockAll: true, width: 700 });
    undo();
    expect(dugAtPx(350, 350)).toBe(0);
    expect(shownCave()).toBeUndefined();
  });

  it('Alt fills back; a shape digs at once; the look changes in one step per field', async () => {
    await openMap();
    digCaveShape({ outer: [[70, 70], [280, 70], [280, 280], [70, 280]], holes: [] }, false);
    expect(dugAtPx(175, 175)).toBe(255);
    state.caveOptions = { shape: 'brush', size: 1, fill: false };
    const s = beginCaveStroke(true)!;
    digCave(s, { x: 175, y: 175 }, { x: 175, y: 175 });
    endCaveStroke(s);
    expect(dugAtPx(175, 175)).toBe(0);
    expect(dugAtPx(100, 100)).toBe(255);
    setCaveLook({ rock: 'band', bandCells: 2 });
    setCaveLook({ rockColor: '#101010' });
    setCaveLook({ rockColor: '#202020' });
    expect(shownCave()).toMatchObject({ rock: 'band', bandCells: 2, rockColor: '#202020' });
    // The band is worked out for the look: rock right outside the dug square, none far off.
    const look = shownCaveLook()!;
    expect(look.rockAll).toBe(false);
    const g = (x: number, y: number) => look.mask.data[(y * look.mask.width + x) * 4 + 1]!;
    expect(g(34, 20)).toBe(255);
    expect(g(70, 70)).toBe(0);
    undo();
    expect(shownCave()!.rockColor).toBe('#2b2723');
  });

  it('saved: the look in the storey, the mask as a grey PNG beside it; read again as it was; removed, nothing dug', async () => {
    await openMap();
    digCaveShape({ outer: [[140, 140], [560, 140], [560, 560], [140, 560]], holes: [] }, false);
    await saveCampaign(true);
    const file = JSON.parse(files.get(MAP)!);
    expect(file.schemaVersion).toBe(MAP_VERSION);
    expect(file.storeys[0].cave).toMatchObject({ rock: 'all' });
    const png = await decodePng(data.get(CAVE)!, inflate);
    expect([png.width, png.height]).toEqual([80, 80]);
    expect(png.data[(40 * 80 + 40) * 4]).toBe(255);
    await closeCampaign();
    clearCaves();
    await openMap();
    expect(dugAtPx(350, 350)).toBe(255);
    removeCave();
    expect(shownCave()).toBeUndefined();
    expect(dugAtPx(350, 350)).toBe(0);
  });

  it('a biome sets the rock and the floor; the edge is a ring round what is dug, its strip drawn once a texture is chosen', async () => {
    await openMap();
    digCaveShape({ outer: [[140, 140], [560, 140], [560, 560], [140, 560]], holes: [] }, false);
    applyCaveBiome('winter');
    expect(shownCave()).toMatchObject({ rockColor: '#a9b0b8', rockTexture: 'pack:Grundset/textures/patterns/cliff-faces/cliff-face-scree.webp', floorTexture: 'pack:Grundset/textures/terrain/winter/winter-snow.webp' });
    const rings = shownCaveRings();
    expect(rings).toHaveLength(1);
    expect(rings[0]!.closed).toBe(true);
    for (const p of rings[0]!.points) expect(p.x > 120 && p.x < 580 && p.y > 120 && p.y < 580).toBe(true);
    expect(caveEdgeShapes()).toEqual([]);
    setCaveLook({ edgeTexture: 'pack:Grundset/textures/paths/trails/track.webp', edgeWidth: 20 });
    const shapes = caveEdgeShapes();
    expect(shapes).toHaveLength(1);
    // Asked again with nothing changed: the same shapes (the map view compares them).
    expect(caveEdgeShapes()).toBe(shapes);
  });

  it('its edge blocks sight as walls do; undone or removed, no more', async () => {
    await openMap();
    expect(state.scene.caveWalls ?? []).toEqual([]);
    digCaveShape({ outer: [[140, 140], [560, 140], [560, 560], [140, 560]], holes: [] }, false);
    const walls = state.scene.caveWalls ?? [];
    expect(walls.length).toBeGreaterThanOrEqual(4);
    expect(sightWalls(state.scene).filter((w) => w.id.startsWith('cave~'))).toHaveLength(walls.length);
    // A wall along the top of the dug square.
    expect(walls.some((w) => Math.abs(w.y1 - 140) < 6 && Math.abs(w.y2 - 140) < 6 && Math.abs(w.x2 - w.x1) > 200)).toBe(true);
    undo();
    expect(state.scene.caveWalls ?? []).toEqual([]);
    digCaveShape({ outer: [[140, 140], [560, 140], [560, 560], [140, 560]], holes: [] }, false);
    removeCave();
    expect(sightWalls(state.scene).some((w) => w.id.startsWith('cave~'))).toBe(false);
  });

  it('while its mask is not read, sight fails closed: nothing seen, nothing remembered', async () => {
    const file = JSON.parse(files.get(MAP)!);
    file.storeys[0].cave = { rock: 'all' };
    files.set(MAP, JSON.stringify(file));
    await newCampaign('C', false);
    await openMapTab(MAP);
    clearCaves();
    const remembered = JSON.stringify(state.scene.fog.remembered);
    expect(caveWallsFor(MAP, state.scene)).toBeNull();
    recomputeVision();
    expect(state.visible).toEqual([]);
    expect(JSON.stringify(state.scene.fog.remembered)).toBe(remembered);
    // Once read, its walls are there.
    await loadShownCave();
    expect(caveWallsFor(MAP, state.scene)).toEqual([]);
  });
});

describe("a piece of the cave chosen as a shape (DC-192)", () => {
  const square = (x: number, y: number, size: number) => ({ outer: [[x, y], [x + size, y], [x + size, y + size], [x, y + size]] as [number, number][], holes: [] });

  it('is lifted by its edge, moved whole and point by point, deleted, and undone step by step', async () => {
    const { beginShapeEdit, deleteSelectedShape, moveSelectedShape, moveShapePoint, pickCaveEdge, selectedCavePiece, shapePointAt } = await import('./shapeSelection');
    await openMap();
    digCaveShape(square(140, 140, 140), false);
    digCaveShape(square(420, 420, 140), false);
    setTool('select');
    // Not on an edge: nothing; on the first room's edge: that piece, with points.
    expect(pickCaveEdge({ x: 210, y: 210 }, 6)).toBe(false);
    expect(pickCaveEdge({ x: 140, y: 210 }, 6)).toBe(true);
    expect(state.shapeSelection).toEqual({ kind: 'cave', id: 'cave' });
    const piece = selectedCavePiece()!;
    expect(piece.shape).toHaveLength(1);
    expect(dugAtPx(210, 210)).toBe(255);
    // Moved whole by two cells to the right: dug there, rock where it was; the other piece untouched.
    beginShapeEdit(true);
    moveSelectedShape(selectedCavePiece()!, 280, 0, true);
    expect(dugAtPx(490, 210)).toBe(255);
    expect(dugAtPx(210, 210)).toBe(0);
    expect(dugAtPx(490, 490)).toBe(255);
    // A corner dragged out: dug as far as it went.
    const corner = shapePointAt({ x: 560, y: 280 }, 12)!;
    expect(corner).not.toBeNull();
    expect(dugAtPx(590, 310)).toBe(0);
    beginShapeEdit();
    moveShapePoint(corner, { x: 620, y: 340 }, true);
    expect(dugAtPx(590, 310)).toBe(255);
    // Deleted: rock again; the step before it comes back with undo, then the move is undone too.
    deleteSelectedShape();
    expect(dugAtPx(490, 210)).toBe(0);
    expect(dugAtPx(490, 490)).toBe(255);
    undo();
    expect(dugAtPx(490, 210)).toBe(255);
    undo();
    undo();
    expect(dugAtPx(210, 210)).toBe(255);
    expect(dugAtPx(490, 210)).toBe(0);
    // After an undo the piece is let go: it is chosen anew to work on.
    expect(selectedCavePiece()).toBeNull();
  });

  it('takes the rock left standing in it along as holes', async () => {
    const { beginShapeEdit, moveSelectedShape, pickCaveEdge, selectedCavePiece } = await import('./shapeSelection');
    await openMap();
    digCaveShape(square(140, 140, 280), false);
    digCaveShape(square(245, 245, 70), true);
    expect(dugAtPx(280, 280)).toBe(0);
    setTool('select');
    // Chosen by the edge of the rock inside: the place round it, the rock a hole of it.
    expect(pickCaveEdge({ x: 245, y: 280 }, 6)).toBe(true);
    expect(selectedCavePiece()!.shape[0]!.holes).toHaveLength(1);
    beginShapeEdit(true);
    moveSelectedShape(selectedCavePiece()!, 140, 140, true);
    expect(dugAtPx(160, 160)).toBe(0);
    expect(dugAtPx(300, 300)).toBe(255);
    expect(dugAtPx(420, 420)).toBe(0);
    expect(dugAtPx(540, 540)).toBe(255);
  });

  it('a piece that reaches the map\'s border is chosen too, and moved off it', async () => {
    const { beginShapeEdit, moveSelectedShape, pickCaveEdge, selectedCavePiece } = await import('./shapeSelection');
    await openMap();
    // Dug across the left border of the 700 px map.
    digCaveShape(square(-70, 280, 210), false);
    expect(dugAtPx(20, 350)).toBe(255);
    setTool('select');
    expect(pickCaveEdge({ x: 140, y: 350 }, 6)).toBe(true);
    beginShapeEdit(true);
    moveSelectedShape(selectedCavePiece()!, 280, 0, true);
    expect(dugAtPx(20, 350)).toBe(0);
    expect(dugAtPx(350, 350)).toBe(255);
    // Its edge that lay on the border is an edge of the piece now.
    expect(dugAtPx(250, 350)).toBe(0);
  });
});

describe('what is built into the rock (DC-195)', () => {
  it('a room in the rock reads as dug where the cave is drawn and seen – the stored mask stays as it is', async () => {
    const { addWallPoint, finishWallCommand, setAutoRooms, startWallCommand } = await import('./store');
    await openMap();
    // A cave on the left, so the storey has rock everywhere else.
    digCaveShape({ outer: [[70, 70], [210, 70], [210, 210], [70, 210]], holes: [] }, false);
    setAutoRooms(true);
    state.snap = false;
    startWallCommand();
    for (const [x, y] of [[350, 350], [560, 350], [560, 560], [350, 560]] as const) addWallPoint({ x, y });
    finishWallCommand(true);
    expect(state.scene.zones.some((z) => z.room)).toBe(true);
    // Stored: rock in the room. Drawn: dug there, and calm round it; rock still between cave and room.
    expect(dugAtPx(455, 455)).toBe(0);
    const look = shownCaveLook()!;
    const at = (x: number, y: number, channel: number) => look.mask.data[(Math.floor((y * 8) / 70) * look.mask.width + Math.floor((x * 8) / 70)) * 4 + channel]!;
    expect(look.mask).not.toBe(mask());
    expect(at(455, 455, 0)).toBe(255);
    expect(at(455, 455, 2)).toBe(255);
    expect(at(280, 280, 0)).toBe(0);
    expect(at(140, 140, 0)).toBe(255);
    expect(at(140, 140, 2)).toBe(0);
    // Sight: the room's inside is no rock – the cave's walls run round the cave and round the room, none across it.
    const walls = caveWallsFor(MAP, state.scene)!;
    expect(walls.length).toBeGreaterThan(0);
    expect(walls.every((w) => !(w.x1 > 380 && w.x1 < 530 && w.y1 > 380 && w.y1 < 530))).toBe(true);
    // Nothing of it is written: the file's mask is the stored one.
    await saveCampaign();
    const png = await decodePng(data.get(CAVE)!, inflate);
    expect(png.data[(Math.floor((455 * 8) / 70) * png.width + Math.floor((455 * 8) / 70)) * 4]).toBe(0);
  });
});


describe('rock under the storey above (DC-205)', () => {
  const RISE = { id: 'l1', shape: [{ outer: [[140, 140], [420, 140], [420, 560], [140, 560]], holes: [] }] };
  const at = (x: number, y: number, channel: number) => {
    const look = shownCaveLook()!;
    return look.mask.data[(Math.floor((y * 8) / 70) * look.mask.width + Math.floor((x * 8) / 70)) * 4 + channel]!;
  };

  it('the rock of a rise is black; rises with their own rock are drawn apart, each with its outline\u2019s look – the cave keeps its own (DM 2026-12-04)', async () => {
    const OTHER = { id: 'l2', shape: [{ outer: [[490, 140], [630, 140], [630, 280], [490, 280]], holes: [] }], rockColor: '#ff0000', roughness: 0.9, shadow: 0.5, darken: 0.2 };
    files.set(MAP, JSON.stringify({ kind: 'map', schemaVersion: 30, name: 'Höhle', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storeys: [{ id: 'eg', name: 'Erdgeschoss' }, { id: 'p1', name: 'Plateau', land: [RISE, OTHER] }] }));
    await openMap();
    expect(shownCave()).toMatchObject({ rock: 'under', rockColor: '#000000' });
    const look = shownCaveLook()!;
    // The first rise: the storey's rock (black), its outline as rough as the cave's, no shadow outward.
    expect(look.rock).toEqual([0, 0, 0]);
    expect(look.outline).toEqual({ roughness: shownCave()!.roughness, shadow: 0, rim: 0 });
    // The other one by itself: its colour, its own roughness – the dug edge stays the cave's.
    expect(look.more).toHaveLength(1);
    const other = look.more![0]!;
    expect(other.rock).toEqual([1, 0, 0]);
    expect(other.outline).toEqual({ roughness: 0.9, shadow: 0.5, rim: 0.2 });
    expect(other.roughness).toBe(shownCave()!.roughness);
    // Each part's mask holds its own rises' rock only (G).
    const g = (m: { width: number; data: Uint8ClampedArray }, x: number, y: number) => m.data[(Math.floor((y * 8) / 70) * m.width + Math.floor((x * 8) / 70)) * 4 + 1]!;
    expect(g(look.mask, 175, 175)).toBe(255);
    expect(g(look.mask, 560, 210)).toBe(0);
    expect(g(other.mask, 560, 210)).toBe(255);
    expect(g(other.mask, 175, 175)).toBe(0);
  });

  it('under a rise: the first dig makes the rise rock, a tunnel out of it ends open, nothing is dug beyond', async () => {
    files.set(MAP, JSON.stringify({ kind: 'map', schemaVersion: 30, name: 'Höhle', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storeys: [{ id: 'eg', name: 'Erdgeschoss' }, { id: 'p1', name: 'Plateau', land: [RISE] }] }));
    await openMap();
    // A tunnel from inside the rise out over its right edge (x = 420).
    digCaveShape({ outer: [[210, 300], [560, 300], [560, 400], [210, 400]], holes: [] }, false);
    expect(shownCave()).toMatchObject({ rock: 'under' });
    expect(shownCaveLook()).toMatchObject({ rockAll: false });
    // Rock (G) under the rise only; dug (R) inside it only; open (A) beyond it for the shadows of walls.
    expect(at(175, 175, 1)).toBe(255);
    expect(at(600, 175, 1)).toBe(0);
    expect(at(300, 350, 0)).toBe(255);
    expect(at(500, 350, 0)).toBe(0);
    expect(at(600, 175, 3)).toBe(255);
    expect(at(175, 175, 3)).toBe(0);
    // Stored too: nothing dug where no rock stands.
    expect(dugAtPx(500, 350)).toBe(0);
    expect(dugAtPx(300, 350)).toBe(255);
    // Sight: walls along the tunnel, none across its mouth and none round the rise.
    const all = state.scene.caveWalls ?? [];
    const walls = all.filter((w) => w.kind === 'wall');
    expect(walls.some((w) => Math.abs(w.y1 - 300) < 8 && Math.abs(w.y2 - 300) < 8)).toBe(true);
    expect(walls.some((w) => Math.min(w.x1, w.x2) > 400)).toBe(false);
    expect(walls.some((w) => Math.abs(w.y1 - 140) < 8 && Math.abs(w.y2 - 140) < 8)).toBe(false);
    // The rise's own edge is a cliff from below (DC-206) – open where the tunnel comes out.
    const edge = all.filter((w) => w.kind === 'cliff' && w.x1 === 420 && w.x2 === 420);
    expect(edge.length).toBeGreaterThan(2);
    expect(edge.some((w) => (w.y1 + w.y2) / 2 > 320 && (w.y1 + w.y2) / 2 < 380)).toBe(false);
    expect(sightWalls(state.scene).filter((w) => w.kind === 'cliff')).toHaveLength(all.filter((w) => w.kind === 'cliff').length);
    // The edge strip's rings end at the mouth instead of closing across it.
    expect(shownCaveRings().every((r) => !r.closed)).toBe(true);
  });

  it('under a storey with ground everywhere (a basement): rock everywhere; on the top storey as before', async () => {
    files.set(MAP, JSON.stringify({ kind: 'map', schemaVersion: 30, name: 'Höhle', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storey: 'ug', storeys: [{ id: 'ug', name: 'Keller' }, { id: 'eg', name: 'Erdgeschoss' }] }));
    await openMap();
    expect(state.scene.mapAside?.storey).toBe('ug');
    digCaveShape({ outer: [[140, 140], [560, 140], [560, 560], [140, 560]], holes: [] }, false);
    expect(shownCave()).toMatchObject({ rock: 'under' });
    expect(at(35, 35, 1)).toBe(255);
    expect(at(350, 350, 0)).toBe(255);
    expect(shownCaveRings().some((r) => r.closed)).toBe(true);
    expect((state.scene.caveWalls ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it('the panel\'s switch fills back without Alt', async () => {
    const { setCaveOption } = await import('./cave');
    await openMap();
    setCaveOption({ fill: true });
    expect(state.caveOptions).toMatchObject({ fill: true, shape: 'brush' });
    setCaveOption({ shape: 'rect' });
    expect(state.caveOptions.fill).toBe(true);
    setCaveOption({ fill: false });
  });

  it('along a wall drawn on the storey the rock\'s edge is calm', async () => {
    const { addWallPoint, finishWallCommand, startWallCommand } = await import('./store');
    await openMap();
    digCaveShape({ outer: [[70, 70], [350, 70], [350, 350], [70, 350]], holes: [] }, false);
    state.snap = false;
    startWallCommand();
    for (const [x, y] of [[350, 420], [350, 630]] as const) addWallPoint({ x, y });
    finishWallCommand(false);
    expect(at(350, 525, 2)).toBe(255);
    expect(at(600, 525, 2)).toBe(0);
    // Neither dug nor open there: a wall is no room.
    expect(at(350, 525, 0)).toBe(0);
  });

  it('rock stands under a rise before anything is dug; digging beside it is no step', async () => {
    files.set(MAP, JSON.stringify({ kind: 'map', schemaVersion: 30, name: 'Höhle', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storeys: [{ id: 'eg', name: 'Erdgeschoss' }, { id: 'p1', name: 'Plateau', land: [RISE] }] }));
    await openMap();
    expect(shownCave()).toMatchObject({ rock: 'under' });
    expect(state.scene.mapAside?.storeys[0]?.cave).toBeUndefined();
    expect(at(175, 175, 1)).toBe(255);
    expect(at(600, 175, 1)).toBe(0);
    // Beside the rise: nothing shows, nothing to undo, no look stored.
    digCaveShape({ outer: [[490, 70], [630, 70], [630, 130], [490, 130]], holes: [] }, false);
    state.caveOptions = { shape: 'brush', size: 1, fill: false };
    const s = beginCaveStroke(false)!;
    digCave(s, { x: 600, y: 600 }, { x: 640, y: 640 });
    endCaveStroke(s);
    expect(state.canUndo).toBe(false);
    expect(state.scene.mapAside?.storeys[0]?.cave).toBeUndefined();
    // Into the rise: a step, and the look is the storey's own from then on.
    digCaveShape({ outer: [[210, 300], [350, 300], [350, 400], [210, 400]], holes: [] }, false);
    expect(state.canUndo).toBe(true);
    expect(state.scene.mapAside?.storeys[0]?.cave).toMatchObject({ rock: 'under' });
  });

  it('from the storey above, what is dug below shows as outlines', async () => {
    const { caveBelowOutlines } = await import('./cave');
    const { showStorey } = await import('./storeys');
    files.set(MAP, JSON.stringify({ kind: 'map', schemaVersion: 30, name: 'Höhle', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID, storeys: [{ id: 'eg', name: 'Erdgeschoss' }, { id: 'p1', name: 'Plateau', land: [RISE] }] }));
    await openMap();
    expect(caveBelowOutlines()).toEqual([]);
    digCaveShape({ outer: [[210, 300], [350, 300], [350, 400], [210, 400]], holes: [] }, false);
    await showStorey('p1');
    const shapes = caveBelowOutlines();
    expect(shapes).toHaveLength(1);
    const xs = shapes[0]!.outer.map(([x]) => x);
    expect(Math.min(...xs)).toBeGreaterThan(195);
    expect(Math.max(...xs)).toBeLessThan(365);
    expect(caveBelowOutlines()).toBe(shapes);
  });
});
