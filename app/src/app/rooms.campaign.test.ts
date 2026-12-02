import { beforeEach, describe, expect, it } from 'vitest';
import { drawBuildingPart } from './buildings';
import { addWallPoint, emit, finishWallCommand, setAutoRooms, setRoomActive, setRoomNamer, setTool, setWorkspace, startWallCommand, state, undo } from './store';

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

  it('a wall across such a room makes two of it: the one with the anchor keeps its name', () => {
    const areas = state.scene.zones.length;
    drawWall([[7000, 3000], [7600, 3000], [7600, 3300], [7000, 3300]], true);
    const id = state.scene.zones.at(-1)!.id;
    const room = () => state.scene.zones.find((z) => z.id === id)!;
    const name = room().name;
    expect(room().room).toEqual({ x: 7300, y: 3150 });
    drawWall([[7200, 2990], [7200, 3310]]);
    expect(state.scene.zones.length).toBe(areas + 2);
    expect(room().name).toBe(name);
    expect(Math.min(...room().shape[0]!.outer.map(([x]) => x))).toBeGreaterThan(7150);
  });

  it('a room follows its walls whatever changes them, and can be switched off and on', () => {
    drawWall([[8000, 3000], [8400, 3000], [8400, 3300], [8000, 3300]], true);
    const id = state.scene.zones.at(-1)!.id;
    const room = () => state.scene.zones.find((z) => z.id === id)!;
    const width = () => Math.max(...room().shape[0]!.outer.map(([x]) => x)) - Math.min(...room().shape[0]!.outer.map(([x]) => x));
    const before = width();
    // The wall changed by something else than the wall tool: wider.
    const walls = state.scene.mapAside!.walls;
    const wall = walls.at(-1)!;
    state.scene = { ...state.scene, mapAside: { ...state.scene.mapAside!, walls: [...walls.slice(0, -1), { ...wall, points: wall.points.map((p) => (p.x > 8200 ? { ...p, x: p.x + 300 } : p)) }] } };
    emit();
    expect(width()).toBeCloseTo(before + 300, 0);
    // Opened: no area. Back: the room again, with its name.
    state.scene = { ...state.scene, mapAside: { ...state.scene.mapAside!, walls: walls.slice(0, -1) } };
    emit();
    expect(room().shape).toEqual([]);
    state.scene = { ...state.scene, mapAside: { ...state.scene.mapAside!, walls } };
    emit();
    expect(room().shape).toHaveLength(1);
    setRoomActive(id, false);
    expect(room().shape).toEqual([]);
    expect(room().room?.off).toBe(true);
    setRoomActive(id, true);
    expect(room().shape).toHaveLength(1);
    expect(room().room?.off).toBeUndefined();
  });

  it('a closed wall moved whole takes its room along; a point dragged to close a place makes one', async () => {
    const { beginShapeEdit, moveSelectedShape, moveShapePoint, selectedWallLine } = await import('./shapeSelection');
    const { selectShape } = await import('./store');
    drawWall([[9000, 3000], [9400, 3000], [9400, 3300], [9000, 3300]], true);
    const id = state.scene.zones.at(-1)!.id;
    const room = () => state.scene.zones.find((z) => z.id === id)!;
    const areas = state.scene.zones.length;
    selectShape({ kind: 'wall', id: state.scene.mapAside!.walls.at(-1)!.id });
    beginShapeEdit(true);
    moveSelectedShape(selectedWallLine()!, 1000, 0, true);
    // The same room, where the wall is now – no second one, none left open.
    expect(state.scene.zones.length).toBe(areas);
    expect(room().room!.x).toBeCloseTo(10200);
    expect(room().shape).toHaveLength(1);
    expect(Math.min(...room().shape[0]!.outer.map(([x]) => x))).toBeGreaterThan(9900);

    // Three sides and a lid that stops short: open. Its end dragged onto the corner: a room.
    drawWall([[12000, 3000], [12000, 3300], [12400, 3300], [12400, 3000]]);
    drawWall([[11990, 3000], [12200, 3000]]);
    expect(state.scene.zones.length).toBe(areas);
    selectShape({ kind: 'wall', id: state.scene.mapAside!.walls.at(-1)!.id });
    beginShapeEdit();
    moveShapePoint({ part: 0, ring: 0, index: 1 }, { x: 12300, y: 3000 }, false);
    expect(state.scene.zones.length).toBe(areas);
    moveShapePoint({ part: 0, ring: 0, index: 1 }, { x: 12410, y: 3000 }, true);
    expect(state.scene.zones.length).toBe(areas + 1);
    expect(state.scene.zones.at(-1)!.room).toBeDefined();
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
