import { describe, expect, it } from 'vitest';
import { ringArea } from './poly/shapes';
import { rectPolygon } from './fogModel';
import type { Building } from './sidecar';
import { addBuilding, buildingFloor, buildingWallLines, cutBuildings, type BuildingLook } from './buildings';

/** Buildings (E-102, DC-154): an outline with a floor and walls, as Dungeondraft's building tool. */
const look: BuildingLook = { floor: 'pack:Grundset/patterns/wood.webp', wall: 'pack:Grundset/walls/brick.webp' };
const area = (b: Building) => b.shape.reduce((n, p) => n + Math.abs(ringArea(p.outer)) - p.holes.reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0);

describe('drawing buildings', () => {
  it('a shape is a new building; overlapping one, they melt into one (DM 2026-11-30)', () => {
    const one = addBuilding([], rectPolygon(0, 0, 280, 280), look, 'b1');
    expect(one).toHaveLength(1);
    const two = addBuilding(one, rectPolygon(210, 70, 420, 210), look, 'b2');
    expect(two).toHaveLength(1);
    expect(two[0]!.id).toBe('b1');
    expect(area(two[0]!)).toBeCloseTo(280 * 280 + 140 * 140, 0);
    expect(buildingWallLines(two[0]!)).toHaveLength(1);
  });

  it('only sharing an edge, they melt too – no wall between them; touching at a corner they do not (DM 2026-12-01)', () => {
    let rooms = addBuilding([], rectPolygon(0, 0, 280, 280), look, 'b1');
    rooms = addBuilding(rooms, rectPolygon(280, 70, 420, 210), look, 'b2');
    rooms = addBuilding(rooms, rectPolygon(420, 0, 700, 280), look, 'b3');
    expect(rooms.map((b) => b.id)).toEqual(['b1']);
    expect(rooms[0]!.shape).toHaveLength(1);
    expect(buildingWallLines(rooms[0]!)).toHaveLength(1);
    expect(addBuilding(rooms, rectPolygon(700, 280, 840, 420), look, 'b4')).toHaveLength(2);
  });

  it('another look melts as well: the building takes the look drawn last (DM 2026-12-01)', () => {
    const one = addBuilding([], rectPolygon(0, 0, 280, 280), { ...look, floorColor: '#884422' }, 'b1');
    const stone = { ...look, wall: 'pack:Grundset/walls/stone.webp' };
    const melted = addBuilding(one, rectPolygon(210, 70, 420, 210), stone, 'b2');
    expect(melted).toHaveLength(1);
    expect(melted[0]).toEqual({ id: 'b1', shape: melted[0]!.shape, ...stone });
    // Apart: a building of its own.
    expect(addBuilding(one, rectPolygon(490, 0, 700, 210), stone, 'b3')).toHaveLength(2);
  });

  it('Alt cuts out of every building it touches; one left empty goes', () => {
    const one = addBuilding([], rectPolygon(0, 0, 280, 280), look, 'b1');
    expect(area(cutBuildings(one, rectPolygon(0, 0, 140, 280))[0]!)).toBeCloseTo(140 * 280, 0);
    expect(cutBuildings(one, rectPolygon(-10, -10, 300, 300))).toEqual([]);
  });
});

describe('what a building is made of', () => {
  it('its walls: a closed wall line on every edge of its outline, centred, blocking sight; none without a wall style', () => {
    const b = addBuilding([], rectPolygon(0, 0, 280, 280), { ...look, thickness: 20 }, 'b1')[0]!;
    const walls = buildingWallLines(b);
    expect(walls).toHaveLength(1);
    expect(walls[0]).toMatchObject({ id: 'b1~0', style: look.wall, thickness: 20, closed: true, sight: 'block' });
    expect(walls[0]!.align).toBeUndefined();
    expect(walls[0]!.points).toHaveLength(4);
    // A courtyard cut out: its edge is a wall too.
    const ring = cutBuildings([b], rectPolygon(70, 70, 210, 210))[0]!;
    expect(buildingWallLines(ring).map((w) => w.id)).toEqual(['b1~0', 'b1~1']);
    expect(buildingWallLines({ ...b, wall: null })).toEqual([]);
  });

  it('its floor: the whole outline with its texture; none without a floor texture', () => {
    const b = addBuilding([], rectPolygon(0, 0, 280, 280), { ...look, floorRotation: 90 }, 'b1')[0]!;
    expect(buildingFloor(b)).toMatchObject({ id: 'b1~floor', texture: look.floor, rotation: 90, shape: b.shape, opacity: 1 });
    expect(buildingFloor({ ...b, floor: null })).toBeNull();
  });
});
