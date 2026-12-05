import { describe, expect, it } from 'vitest';
import { gridWindow } from './gridWindow';

const box = { count: 1000, width: 1000, height: 600, scrollTop: 0, minCell: 120, gap: 8, extra: 24, overscan: 1 };

describe('gridWindow', () => {
  it('fits as many columns as the width takes and makes the cards share it', () => {
    const w = gridWindow(box);
    // 7 × 120 + 6 × 8 = 888 fit, 8 × 120 + 7 × 8 = 1016 do not.
    expect(w.columns).toBe(7);
    // (1000 − 48) / 7 = 136 wide, plus the name line.
    expect(w.rowHeight).toBe(160);
  });

  it('draws the rows in view and those round them only, the rest as space of the same height', () => {
    const top = gridWindow(box);
    // 600 px of rows 168 px apart: four in view, one more below.
    expect([top.first, top.last, top.before]).toEqual([0, 35, 0]);
    const rows = Math.ceil(1000 / 7);
    expect(top.after).toBe((rows - 5) * 168);
    const far = gridWindow({ ...box, scrollTop: 168 * 50 });
    expect([far.first, far.last]).toEqual([49 * 7, 55 * 7]);
    // Whatever is scrolled to, the list is as high as all its rows.
    for (const w of [top, far]) expect(w.before + ((w.last - w.first) / 7) * 168 + w.after).toBe(rows * 168);
  });

  it('ends with the last card, also in a row that is not full, and scrolled past the end', () => {
    const end = gridWindow({ ...box, count: 30, scrollTop: 99999 });
    expect(end.last).toBe(30);
    expect(end.after).toBe(0);
    expect(end.first).toBeLessThanOrEqual(30);
  });

  it('draws nothing of an empty list and one column in a box narrower than a card', () => {
    expect(gridWindow({ ...box, count: 0 })).toMatchObject({ first: 0, last: 0, before: 0, after: 0 });
    expect(gridWindow({ ...box, width: 50 }).columns).toBe(1);
  });
});
