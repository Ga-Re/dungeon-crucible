import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, newSceneOnMap, openMapTab, saveCampaign } from './campaign';
import {
  beginTerrainStroke, moveTerrainStroke, openingMarks, ownTerrainShown, orphanedRoomEntries, placeOpening, produceFrame, revealRoomAt, roomsOf, selectRoom, selectedRoomNow, setTvScene, setWorkspace,
  startOpeningCommand, startTerrainCommand, state, terrainShape, toggleOpening, undo, updateOpeningCommand, updateSelectedRoom, updateTerrainCommand,
} from './store';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { rectPolygon } from '../core/fogModel';
import { isInside } from '../core/poly/fog';

/** Rooms in the Map Forge and in play (E-92, DC-129d): found, named, floored, revealed. */
let files: Map<string, string>;
const MAP = 'library/crypt.map.json';

beforeEach(() => {
  files = new Map();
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
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

const at = (x: number, y: number) => ({ x: x * 70, y: y * 70 });

/** A map with rock ground and a hall carved from (2, 4) to (14, 6). */
async function crypt() {
  const doc = { ...mapSidecarFromScene(createSampleScene(), DRAWN_RESOURCE, 'map'), name: 'Crypt', walls: [], zones: [], rockGround: true };
  files.set(MAP, JSON.stringify(doc));
  await newCampaign('C', false);
  await openMapTab(MAP);
  startTerrainCommand('room');
  updateTerrainCommand({ roomShape: 'rect', rockStyle: 'built' });
  beginTerrainStroke(at(2, 4));
  moveTerrainStroke(at(14, 6), { straight: false, invert: false }, true);
}
const rooms = () => roomsOf(state.scene, ownTerrainShown()).rooms;

/** A door (or `kind`) across the hall at x = 8. */
function door(kind: 'door' | 'breach' = 'door') {
  startOpeningCommand();
  updateOpeningCommand({ kind });
  placeOpening(at(8, 5));
  return state.scene.map.intent!.openings!.at(-1)!.id;
}

describe('rooms (E-92)', () => {
  it('the hall is one room; a closed door parts it, opened it joins again', async () => {
    await crypt();
    expect(rooms()).toHaveLength(1);
    expect(rooms()[0]!.areaCells).toBeCloseTo(24);
    const id = door();
    expect(rooms()).toHaveLength(2);
    toggleOpening(id);
    expect(rooms()).toHaveLength(1);
  });

  it('a name and a floor stay with the room by its anchor; the floor is drawn, boards along its longer side; undo takes it back', async () => {
    await crypt();
    selectRoom(at(4, 5));
    expect(selectedRoomNow()).not.toBeNull();
    updateSelectedRoom({ name: 'Hall', floor: 'wood' });
    expect(state.scene.map.intent?.rooms).toEqual([expect.objectContaining({ name: 'Hall', floor: 'wood', x: at(4, 5).x, y: at(4, 5).y })]);
    expect(terrainShape()?.floors).toEqual([expect.objectContaining({ kind: 'wood', along: 'x' })]);
    // Parted by a door, the part with the anchor keeps it.
    door();
    expect(terrainShape()?.floors?.[0]!.polygons[0]!.outer.every(([x]) => x <= 8 * 70 + 1)).toBe(true);
    undo();
    undo();
    expect(state.scene.map.intent?.rooms ?? []).toEqual([]);
    expect(terrainShape()?.floors).toBeUndefined();
  });

  it('an entry whose anchor lies in rock is orphaned', async () => {
    await crypt();
    selectRoom(at(4, 5));
    updateSelectedRoom({ name: 'Hall' });
    expect(orphanedRoomEntries()).toEqual([]);
    // Filled up again.
    startTerrainCommand('room');
    updateTerrainCommand({ roomShape: 'rect', rockStyle: 'built' });
    beginTerrainStroke(at(2, 4));
    moveTerrainStroke(at(14, 6), { straight: false, invert: true }, true);
    expect(orphanedRoomEntries()).toHaveLength(1);
  });

  it('"Raum aufdecken" reveals the room found where no area is; the TV gets its floor only where explored', async () => {
    await crypt();
    selectRoom(at(4, 5));
    updateSelectedRoom({ floor: 'flagstone' });
    door();
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    state.scene.fog = { revealed: [], remembered: [] };
    expect(produceFrame(1).map.floors).toEqual([]);
    expect(revealRoomAt(at(4, 5))).toBe(true);
    expect(isInside(state.scene.fog.revealed, [4 * 70, 5 * 70])).toBe(true);
    expect(isInside(state.scene.fog.revealed, [12 * 70, 5 * 70])).toBe(false);
    const floors = produceFrame(2).map.floors;
    expect(floors).toHaveLength(1);
    expect(floors[0]).toMatchObject({ kind: 'flagstone' });
    expect(revealRoomAt(at(30, 30))).toBe(false);
  });

  it('a breach is marked as difficult ground a cell to either side, for the DM only', async () => {
    await crypt();
    door('breach');
    const mark = openingMarks().find((m) => m.rough);
    expect(mark?.rough).toHaveLength(4);
    // Across the hall's run (the breach stands across it): a cell to either side.
    const xs = mark!.rough!.map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(140, -1);
    state.scene.fog = { revealed: [rectPolygon(0, 0, 20 * 70, 10 * 70)], remembered: [] };
    expect(JSON.stringify(produceFrame(1))).not.toContain('rough');
  });
});
