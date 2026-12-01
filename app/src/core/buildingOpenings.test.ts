import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { partFromDrag } from './areas';
import { addBuilding, buildingWallLines, cutBuildings, type BuildingLook } from './buildings';
import { keepBuildingOpenings } from './buildingOpenings';
import { openingFrame, wallPlaceAt } from './openings';
import type { Building, Opening } from './sidecar';
import { wallMiddle, wallThickness } from './wallLines';

/**
 * Doors on a building's walls (DC-154 review): the rings of an outline are numbered and start anew
 * when it changes, so a door is found again where it was on the map – not by its ring and distance.
 */
const CELL = 70;
const look: BuildingLook = { floor: 'pack:Grundset/patterns/wood.webp', wall: 'pack:Grundset/walls/brick.webp' };
const door = (wall: string, at: number): Opening => ({ id: 'o1', kind: 'door', look: null, wall, at, width: 40 });

/** Where a door is on the map. */
function at(o: Opening, buildings: readonly Building[]) {
  const line = buildings.flatMap(buildingWallLines).find((l) => l.id === o.wall);
  const f = line ? openingFrame(o, wallMiddle(line, wallThickness(line, CELL)), CELL) : null;
  return f ? { x: Math.round(f.center.x), y: Math.round(f.center.y) } : null;
}

/** A door put on a building wall at `p` (as the Openings tool does), and where it is. */
function placed(buildings: readonly Building[], p: { x: number; y: number }) {
  const spot = wallPlaceAt(buildings.flatMap(buildingWallLines), p, 8, (l) => wallThickness(l, CELL))!;
  const o = door(spot.wall.id, spot.at);
  return { o, where: at(o, buildings)! };
}

describe('doors on building walls stay where they are', () => {
  it('a courtyard cut into one part renumbers the rings after it: the door on the other part stays on its wall', () => {
    let before = addBuilding([], rectPolygon(0, 0, 280, 280), look, 'b1');
    before = cutBuildings(before, rectPolygon(130, -10, 150, 290));
    const { o, where } = placed(before, { x: 280, y: 140 });
    const after = cutBuildings(before, rectPolygon(30, 30, 100, 100));
    const [kept] = keepBuildingOpenings([o], before, after, CELL);
    expect(kept).toBeDefined();
    expect(at(kept!, after)).toEqual(where);
  });

  it('a cut that moves where a ring starts: the door does not jump', () => {
    const ellipse = partFromDrag('ellipse', { x: 0, y: 0 }, { x: 280, y: 280 }, null)!;
    const before = addBuilding([], ellipse, look, 'b1');
    const { o, where } = placed(before, { x: 140, y: 280 });
    const after = cutBuildings(before, rectPolygon(240, 120, 300, 160));
    const [kept] = keepBuildingOpenings([o], before, after, CELL);
    expect(at(kept!, after)).toEqual(where);
  });

  it('melted into another building, a door on a wall that is still outside stays (on the building melted into)', () => {
    let before = addBuilding([], rectPolygon(0, 0, 280, 280), look, 'b1');
    before = addBuilding(before, rectPolygon(500, 0, 780, 280), { ...look, wall: 'pack:Grundset/walls/stone.webp' }, 'b2');
    const { o, where } = placed(before, { x: 140, y: 0 });
    // An annex melted onto its left side: its rings start anew.
    const after = addBuilding(before, rectPolygon(-140, 140, 20, 200), look, 'b3');
    expect(after.map((b) => b.id)).toEqual(['b1', 'b2']);
    const [kept] = keepBuildingOpenings([o], before, after, CELL);
    expect(kept!.wall!.startsWith('b1~')).toBe(true);
    expect(at(kept!, after)).toEqual(where);
  });

  it('a door whose wall is now inside the building, or gone, goes; doors on drawn walls are left alone', () => {
    const before = addBuilding([], rectPolygon(0, 0, 280, 280), look, 'b1');
    const right = placed(before, { x: 280, y: 140 });
    const after = addBuilding(before, rectPolygon(200, 0, 480, 280), look, 'b9');
    const drawn: Opening = { id: 'o2', kind: 'window', look: null, wall: 'w1', at: 10 };
    expect(keepBuildingOpenings([right.o, drawn], before, after, CELL)).toEqual([drawn]);
    expect(keepBuildingOpenings([right.o], before, [], CELL)).toEqual([]);
  });
});
