import { describe, expect, it } from 'vitest';
import { createSampleScene } from '../sample/crypt';
import { cellCenter } from './grid';
import { restsOnCell, tokenGlideMs, TOKEN_GLIDE_MS } from './tokenGlide';

const grid = createSampleScene().map.grid;
const on = (col: number, row: number) => cellCenter(grid, { col, row });

describe('figures on the TV: dragged at once, let go with a glide (DC-181)', () => {
  it('knows a cell centre from a point in between', () => {
    expect(restsOnCell(grid, on(3, 7))).toBe(true);
    expect(restsOnCell(grid, { x: on(3, 7).x + 5, y: on(3, 7).y })).toBe(false);
  });

  it('does not glide while a figure is between cells', () => {
    const before = [{ id: 'a', ...on(1, 1) }, { id: 'b', ...on(4, 4) }];
    const after = [{ id: 'a', x: on(1, 1).x + 12.5, y: on(1, 1).y + 3 }, before[1]!];
    expect(tokenGlideMs(grid, before, after)).toBe(0);
  });

  it('glides when the figure that moved rests on a cell (snapped on letting go, or moved in one step)', () => {
    const dragged = [{ id: 'a', x: on(2, 1).x - 20, y: on(2, 1).y + 9 }];
    expect(tokenGlideMs(grid, dragged, [{ id: 'a', ...on(2, 1) }])).toBe(TOKEN_GLIDE_MS);
    expect(tokenGlideMs(grid, [{ id: 'a', ...on(1, 1) }], [{ id: 'a', ...on(5, 1) }])).toBe(TOKEN_GLIDE_MS);
  });

  it('is not held up by a figure standing off the grid that did not move, nor by a new one', () => {
    const off = { id: 'b', x: on(4, 4).x + 7, y: on(4, 4).y };
    const before = [{ id: 'a', ...on(1, 1) }, off];
    const after = [{ id: 'a', ...on(2, 1) }, off, { id: 'c', x: 13, y: 17 }];
    expect(tokenGlideMs(grid, before, after)).toBe(TOKEN_GLIDE_MS);
  });
});
