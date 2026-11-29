import { describe, expect, it } from 'vitest';
import type { ExportArea } from './area';
import type { ExportWall } from './walls';
import { buildUvtt } from './uvtt';

/** Universal VTT (`.dd2vtt`, E-98): grid, walls, doors and windows as portals, lights – in cells from the picture's top left. */
const area: ExportArea = { x: -100, y: 0, cols: 4, rows: 3, cell: 100, pxPerCell: 140, width: 560, height: 420 };
const wall = (a: [number, number], b: [number, number], p: Partial<ExportWall> = {}): ExportWall => ({ a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, move: true, sight: 'block', light: 'block', oneWay: false, door: 'none', open: false, ...p });

describe('UVTT', () => {
  it('writes the grid, walls in cells, doors and windows as portals, and secret doors as walls', () => {
    const u = buildUvtt({
      area,
      walls: [
        wall([-100, 0], [100, 0]),
        wall([0, 100], [0, 200], { door: 'door' }),
        wall([100, 100], [200, 100], { sight: 'none', light: 'none' }),
        wall([200, 0], [200, 100], { door: 'secret' }),
        wall([0, 300], [100, 300], { oneWay: true, light: 'none' }),
        wall([0, 250], [10, 250], { move: false }),
      ],
      lights: [{ x: 0, y: 100, dimFt: 20, color: '#ffaa33' }],
      feetPerCell: 5,
      image: 'AAAA',
      bakedLighting: false,
    });
    expect(u).toMatchObject({ format: 0.3, resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 4, y: 3 }, pixels_per_grid: 140 }, image: 'AAAA' });
    expect(u.line_of_sight).toEqual([
      [{ x: 0, y: 0 }, { x: 2, y: 0 }],
      [{ x: 3, y: 0 }, { x: 3, y: 1 }],
    ]);
    // Cliffs (no one-way in UVTT) and what blocks sight only go with the objects: a VTT may make them walls or leave them.
    expect(u.objects_line_of_sight).toEqual([
      [{ x: 1, y: 3 }, { x: 2, y: 3 }],
      [{ x: 1, y: 2.5 }, { x: 1.1, y: 2.5 }],
    ]);
    expect(u.portals).toEqual([
      { position: { x: 1, y: 1.5 }, bounds: [{ x: 1, y: 1 }, { x: 1, y: 2 }], rotation: Math.PI / 2, closed: true, freestanding: false },
      { position: { x: 2.5, y: 1 }, bounds: [{ x: 2, y: 1 }, { x: 3, y: 1 }], rotation: 0, closed: false, freestanding: false },
    ]);
    expect(u.lights).toEqual([{ position: { x: 1, y: 1 }, range: 4, intensity: 1, color: 'ffffaa33', shadows: true }]);
    expect(u.environment).toEqual({ baked_lighting: false, ambient_light: 'ffffffff' });
  });
});
