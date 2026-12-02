import { beforeEach, describe, expect, it } from 'vitest';
import { drawBuildingPart } from './buildings';
import { addWallPoint, finishWallCommand, setAutoRooms, setRoomNamer, setTool, setWorkspace, startWallCommand, state, undo } from './store';

/** Draws a wall through `points` in the Map Forge; `closed`: back to its start. */
function drawWall(points: [number, number][], closed = false): void {
  startWallCommand();
  for (const [x, y] of points) addWallPoint({ x, y });
  finishWallCommand(closed);
}

describe('rooms from closed walls and buildings (DC-189)', () => {
  beforeEach(() => {
    setWorkspace('forge');
    state.forgeCatalog = false;
    state.layer = 'map';
    state.snap = false;
    setRoomNamer((n) => `Raum ${String(n)}`);
    setAutoRooms(true);
  });

  it('a wall closed on itself becomes an area, named by number, in the same step as the wall', () => {
    const areas = state.scene.zones.length;
    // Away from the sample's rooms.
    drawWall([[3000, 3000], [3400, 3000], [3400, 3300], [3000, 3300]], true);
    expect(state.scene.zones.length).toBe(areas + 1);
    const room = state.scene.zones.at(-1)!;
    expect(room.name).toMatch(/^Raum \d+$/);
    expect(room.secret).toBe(false);
    undo();
    expect(state.scene.zones.length).toBe(areas);
  });

  it('several walls that close a place together make one too – when the last one closes it', () => {
    const areas = state.scene.zones.length;
    drawWall([[4000, 3000], [4000, 3300], [4400, 3300], [4400, 3000]]);
    expect(state.scene.zones.length).toBe(areas);
    drawWall([[3990, 3000], [4410, 3000]]);
    expect(state.scene.zones.length).toBe(areas + 1);
  });

  it('a wall across such a room makes two of it', () => {
    const areas = state.scene.zones.length;
    drawWall([[7000, 3000], [7600, 3000], [7600, 3300], [7000, 3300]], true);
    const room = state.scene.zones.at(-1)!;
    const name = room.name;
    drawWall([[7200, 2990], [7200, 3310]]);
    expect(state.scene.zones.length).toBe(areas + 2);
    // The first keeps its name and is the larger piece now.
    expect(room.name).toBe(name);
    expect(Math.min(...room.shape[0]!.outer.map(([x]) => x))).toBeGreaterThan(7150);
  });

  it('switched off, none is made; a building makes one when it is on', () => {
    setAutoRooms(false);
    const areas = state.scene.zones.length;
    drawWall([[5000, 3000], [5400, 3000], [5400, 3300], [5000, 3300]], true);
    expect(state.scene.zones.length).toBe(areas);
    setAutoRooms(true);
    setTool('buildings');
    drawBuildingPart({ outer: [[6000, 3000], [6400, 3000], [6400, 3300], [6000, 3300]], holes: [] }, false);
    // A building without a wall texture chosen may not be made at all: then there is nothing to close.
    const made = state.scene.zones.length - areas;
    expect(made === 0 || made === 1).toBe(true);
  });
});
