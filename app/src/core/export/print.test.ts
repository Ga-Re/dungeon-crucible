import { describe, expect, it } from 'vitest';
import { PRINT_DPI, printLayout } from './print';

/** Print as a series of pages (E-98, O-A4): 256 dpi, one cell an inch; overlap to glue, labels, an overview. */
const mm = (v: number) => Math.round((v / 25.4) * PRINT_DPI);

describe('print layout', () => {
  it('one page when the map fits, centred in the printable area', () => {
    const l = printLayout(5 * PRINT_DPI, 4 * PRINT_DPI, 'a4');
    expect(l.pages).toHaveLength(1);
    const [p] = l.pages;
    expect(l.page).toEqual({ width: mm(210), height: mm(297) });
    expect(p).toMatchObject({ label: 'A1', src: { x: 0, y: 0, width: 5 * PRINT_DPI, height: 4 * PRINT_DPI } });
    expect(p!.dst.x).toBe(Math.round((l.page.width - 5 * PRINT_DPI) / 2));
  });

  it('splits a large map into rows and columns that overlap; turns the paper if that takes fewer pages', () => {
    // 21 × 7 inches: three pages upright on A4 (194 mm printable across), two turned (281 mm); each starts where the one before ends, less the overlap.
    const l = printLayout(21 * PRINT_DPI, 7 * PRINT_DPI, 'a4');
    expect(l.landscape).toBe(true);
    expect([l.cols, l.rows]).toEqual([2, 1]);
    expect(l.cols * l.rows).toBe(l.pages.length);
    const printable = l.page.width - 2 * l.margin;
    const step = printable - l.overlap;
    expect(l.pages[1]!.src.x).toBe(step);
    expect(l.pages.map((p) => p.label)).toEqual(Array.from({ length: l.pages.length }, (_, i) => `${String.fromCharCode(65 + Math.floor(i / l.cols))}${(i % l.cols) + 1}`));
    // Together the pages cover the whole map, the last one up to its edge.
    const last = l.pages.at(-1)!;
    expect(last.src.x + last.src.width).toBe(21 * PRINT_DPI);
    expect(last.src.y + last.src.height).toBe(7 * PRINT_DPI);
    // Over several rows: 2 × 2 turned (upright would take 3 × 2).
    const big = printLayout(20 * PRINT_DPI, 15 * PRINT_DPI, 'a4');
    expect([big.landscape, big.cols, big.rows, big.pages.at(-1)!.label]).toEqual([true, 2, 2, 'B2']);
    expect(l.overlap).toBe(mm(5));
  });

  it('knows A3 and Letter', () => {
    expect(printLayout(100, 100, 'a3').page).toEqual({ width: mm(297), height: mm(420) });
    expect(printLayout(100, 100, 'letter').page).toEqual({ width: mm(215.9), height: mm(279.4) });
  });
});
