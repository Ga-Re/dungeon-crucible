import { describe, expect, it } from 'vitest';
import { roomArea } from './roomFill';
import { ringArea } from './poly/shapes';

const box = (x0: number, y0: number, x1: number, y1: number) => [
  { x1: x0, y1: y0, x2: x1, y2: y0 }, { x1, y1: y0, x2: x1, y2: y1 }, { x1, y1, x2: x0, y2: y1 }, { x1: x0, y1, x2: x0, y2: y0 },
];

describe('a room closed by walls (DC-161)', () => {
  it('is filled up to its walls', () => {
    const area = roomArea(box(100, 100, 300, 200), 500, 400, { x: 150, y: 150 }, 10)!;
    const total = area.reduce((n, p) => n + ringArea(p.outer), 0);
    // 200 × 100 inside; up to the walls' middles give or take a cell.
    expect(total).toBeGreaterThan(190 * 90);
    expect(total).toBeLessThan(220 * 120);
  });
  it('none where the flood runs out to the border, or from on a wall', () => {
    const open = box(100, 100, 300, 200).slice(0, 3);
    expect(roomArea(open, 500, 400, { x: 150, y: 150 }, 10)).toBeNull();
    expect(roomArea(box(100, 100, 300, 200), 500, 400, { x: 100, y: 150 }, 10)).toBeNull();
    expect(roomArea([], 500, 400, { x: 150, y: 150 }, 10)).toBeNull();
  });
  it('walled along the map\u2019s right and bottom border, it is closed', () => {
    expect(roomArea(box(300, 200, 500, 400), 500, 400, { x: 400, y: 300 }, 10)).not.toBeNull();
  });
});
