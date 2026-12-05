import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { MapFileSchema } from '../core/sidecar';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { historySteps, sightWalls, state, undo } from './store';
import { drawBuildingPart, setBuildingOption, shownBuildings, shownFloors } from './buildings';
import { placeOpening } from './openings';
import { shownWallLines } from './walls';
import {
  beginShapeEdit, deleteSelectedShape, frameOf, moveSelectedShape, moveShapePoint, pickBuilding, selectedBuilding, shapePointAt, updateSelectedBuilding,
} from './shapeSelection';

/** The building tool (E-102, DC-154): an outline with a floor and centred walls, drawn into the storey shown. */
let files: Map<string, string>;
const MAP = 'library/maps/halle/map.json';
const STONE = 'pack:Grundset/patterns/floor-stone.webp';
const WOOD = 'pack:Grundset/patterns/floor-wood.webp';
const BRICK = 'pack:Grundset/walls/brick.webp';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Halle', widthPx: 1400, heightPx: 700, grid: DEFAULT_GRID,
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
    { ref: BRICK, pack: 'Grundset', path: 'walls/brick.webp', name: 'brick', art: 'walls' },
  ] };
  state.buildingOptions = { shape: 'rect', floor: null, wall: null, thickness: 0.25, rounded: false, shadow: true, height: 0, floorRotation: 0, floorColor: null, wallColor: null };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

async function openMap() {
  await newCampaign('C', false);
  await openMapTab(MAP);
}

const openings = () => state.scene.mapAside?.openings ?? [];
/** A sight wall crossing the vertical line x between y0 and y1. */
const blocksAt = (x: number, y0: number, y1: number) => sightWalls(state.scene).some((w) => w.kind === 'wall' && Math.min(w.x1, w.x2) <= x && Math.max(w.x1, w.x2) >= x && Math.min(w.y1, w.y2) >= y0 && Math.max(w.y1, w.y2) <= y1);

describe('drawing buildings', () => {
  it('a shape: a building with the library’s first floor and wall, walls blocking sight – one step, saved in the storey', async () => {
    await openMap();
    drawBuildingPart(rectPolygon(140, 140, 420, 420), false);
    expect(shownBuildings()).toHaveLength(1);
    expect(shownBuildings()[0]).toMatchObject({ floor: STONE, wall: BRICK, thickness: 70 / 4, shadow: true });
    expect(shownFloors().map((f) => f.texture)).toEqual([STONE]);
    expect(shownWallLines().map((w) => w.id)).toEqual([`${shownBuildings()[0]!.id}~0`]);
    // Its top wall blocks sight.
    expect(blocksAt(280, 139, 141)).toBe(true);
    undo();
    expect(shownBuildings()).toHaveLength(0);
    expect(blocksAt(280, 139, 141)).toBe(false);
    drawBuildingPart(rectPolygon(140, 140, 420, 420), false);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].buildings).toHaveLength(1);
  });

  it('over one or along its edge it melts into it, which takes the look drawn last; apart, a building of its own; Alt cuts out', async () => {
    await openMap();
    drawBuildingPart(rectPolygon(0, 0, 280, 280), false);
    drawBuildingPart(rectPolygon(210, 70, 490, 210), false);
    expect(shownBuildings()).toHaveLength(1);
    setBuildingOption({ floor: WOOD });
    expect(state.tool).toBe('buildings');
    drawBuildingPart(rectPolygon(490, 0, 700, 280), false);
    expect(shownBuildings()).toHaveLength(1);
    expect(shownBuildings()[0]!.floor).toBe(WOOD);
    expect(shownWallLines()).toHaveLength(1);
    drawBuildingPart(rectPolygon(840, 0, 1000, 280), false);
    expect(shownBuildings()).toHaveLength(2);
    // A courtyard: a second wall ring.
    drawBuildingPart(rectPolygon(70, 70, 140, 140), true);
    expect(shownWallLines().filter((w) => w.id.startsWith(shownBuildings()[0]!.id))).toHaveLength(2);
    // Cutting nothing is no step.
    const steps = state.canUndo;
    drawBuildingPart(rectPolygon(1000, 500, 1100, 600), true);
    expect(state.canUndo).toBe(steps);
  });

  it('only a floor, or only walls; with neither in the library, nothing and a message', async () => {
    await openMap();
    setBuildingOption({ wall: 'none' });
    drawBuildingPart(rectPolygon(0, 0, 140, 140), false);
    expect(shownWallLines()).toHaveLength(0);
    expect(shownFloors()).toHaveLength(1);
    setBuildingOption({ wall: null, floor: 'none' });
    drawBuildingPart(rectPolygon(700, 0, 840, 140), false);
    expect(shownFloors()).toHaveLength(1);
    expect(shownWallLines()).toHaveLength(1);
    state.textures = { ...state.textures, entries: [] };
    setBuildingOption({ floor: null });
    drawBuildingPart(rectPolygon(0, 350, 140, 490), false);
    expect(shownBuildings()).toHaveLength(2);
    expect(state.log[0]?.key).toBe('log.buildingNoLook');
  });
});

describe('a building’s walls take doors and windows', () => {
  it('an opening on its wall leaves a gap; the wall cut away or the building deleted, it goes too', async () => {
    await openMap();
    drawBuildingPart(rectPolygon(140, 140, 420, 420), false);
    // Snapping on: the door fills the cell clicked, 280–350.
    expect(placeOpening({ x: 315, y: 142 }, 8)).toBe(true);
    const o = openings()[0]!;
    expect(o.wall).toBe(`${shownBuildings()[0]!.id}~0`);
    expect(frameOf(o)).not.toBeNull();
    expect(blocksAt(315, 139, 141)).toBe(false);
    // Saved, the map file reads again with it.
    await saveCampaign(true);
    const file = MapFileSchema.parse(JSON.parse(files.get(MAP)!));
    expect(file.storeys[0]!.openings[0]!.wall).toBe(o.wall);
    // A courtyard cut out, an annex melted on: the door stays where it was (its ring may start anew).
    const where = () => frameOf(openings()[0]!)!.center;
    const before = where();
    drawBuildingPart(rectPolygon(210, 210, 350, 350), true);
    drawBuildingPart(rectPolygon(0, 280, 160, 350), false);
    expect(openings()).toHaveLength(1);
    expect(where().x).toBeCloseTo(before.x, 0);
    expect(where().y).toBeCloseTo(before.y, 0);
    // Moved whole, it moves along.
    pickBuilding({ x: 280, y: 142 }, 4, true);
    beginShapeEdit(true);
    moveSelectedShape(selectedBuilding()!, 70, 0, true);
    expect(where().x).toBeCloseTo(before.x + 70, 0);
    undo();
    // The wall it is on melted into the inside: it goes.
    drawBuildingPart(rectPolygon(140, 0, 420, 160), false);
    expect(openings()).toHaveLength(0);
    undo();
    expect(openings()).toHaveLength(1);
    pickBuilding({ x: 160, y: 160 }, 4, false);
    deleteSelectedShape();
    expect(shownBuildings()).toHaveLength(0);
    expect(openings()).toHaveLength(0);
    undo();
    expect(openings()).toHaveLength(1);
  });
});

describe('editing a building with "Auswählen"', () => {
  it('chosen on its walls or floor; a corner dragged and the whole moved are one step each', async () => {
    await openMap();
    drawBuildingPart(rectPolygon(140, 140, 420, 420), false);
    expect(pickBuilding({ x: 280, y: 600 }, 4, false)).toBe(false);
    expect(pickBuilding({ x: 280, y: 300 }, 4, true)).toBe(false);
    expect(pickBuilding({ x: 280, y: 143 }, 4, true)).toBe(true);
    expect(pickBuilding({ x: 280, y: 300 }, 4, false)).toBe(true);
    const at = shapePointAt({ x: 420, y: 420 }, 4)!;
    expect(at).not.toBeNull();
    beginShapeEdit();
    moveShapePoint(at, { x: 490, y: 490 }, false);
    moveShapePoint(at, { x: 560, y: 560 }, true);
    expect(selectedBuilding()!.shape[0]!.outer.some(([x, y]) => x === 560 && y === 560)).toBe(true);
    expect(shownWallLines()[0]!.points.some((p) => p.x === 560 && p.y === 560)).toBe(true);
    const base = selectedBuilding()!;
    beginShapeEdit(true);
    moveSelectedShape(base, 70, 0, true);
    expect(selectedBuilding()!.shape[0]!.outer.some(([x, y]) => x === 630 && y === 560)).toBe(true);
    undo();
    undo();
    expect(selectedBuilding()!.shape[0]!.outer.some(([x, y]) => x === 420 && y === 420)).toBe(true);
  });

  it('its look changed in the Properties: walls taken away keep the floor; floor and walls both gone is refused', async () => {
    await openMap();
    drawBuildingPart(rectPolygon(140, 140, 420, 420), false);
    pickBuilding({ x: 280, y: 300 }, 4, false);
    updateSelectedBuilding({ floor: WOOD, floorRotation: 90, wallColor: '#884422' });
    expect(selectedBuilding()).toMatchObject({ floor: WOOD, floorRotation: 90, wallColor: '#884422' });
    updateSelectedBuilding({ wall: null });
    expect(shownWallLines()).toHaveLength(0);
    expect(blocksAt(280, 139, 141)).toBe(false);
    const steps = historySteps().done.length;
    updateSelectedBuilding({ floor: null });
    expect(selectedBuilding()!.floor).toBe(WOOD);
    // Refused: no step.
    expect(historySteps().done.length).toBe(steps);
    updateSelectedBuilding({ wallColor: null });
    expect(selectedBuilding()!.wallColor).toBeUndefined();
  });
});
