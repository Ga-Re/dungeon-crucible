import { describe, expect, it } from 'vitest';
import { cellSizeIn, inchesPerCellFrom } from './grid';

describe('the size of a cell on the table, in centimetres or inches (DC-054)', () => {
  it('shows the stored inches in the unit chosen', () => {
    expect(cellSizeIn(1, 'in')).toBe(1);
    expect(cellSizeIn(1, 'cm')).toBe(2.54);
    expect(cellSizeIn(2 / 2.54, 'cm')).toBe(2);
  });

  it('reads what is typed, with a comma or a point', () => {
    expect(inchesPerCellFrom('1.5', 'in')).toBe(1.5);
    expect(inchesPerCellFrom(' 2 ', 'cm')).toBeCloseTo(0.7874, 4);
    expect(inchesPerCellFrom('2,5', 'cm')).toBeCloseTo(2.5 / 2.54, 6);
  });

  it('takes nothing that is no size, or one far too small or large', () => {
    for (const text of ['', 'abc', '0', '-2', '1e9', '1e1', '0x10', '2 cm', '1.2.3']) expect(inchesPerCellFrom(text, 'cm')).toBeNull();
    expect(inchesPerCellFrom('0.1', 'in')).toBeNull();
    // The ends the settings name: half a centimetre and 0.2 inches are taken.
    expect(inchesPerCellFrom('0,5', 'cm')).not.toBeNull();
    expect(inchesPerCellFrom('0.4', 'cm')).toBeNull();
    expect(inchesPerCellFrom('0.2', 'in')).not.toBeNull();
    expect(inchesPerCellFrom('.5', 'in')).toBe(0.5);
    expect(inchesPerCellFrom('40', 'cm')).toBeNull();
    expect(inchesPerCellFrom('30', 'cm')).not.toBeNull();
  });

  it('gives back the size typed when it is shown again', () => {
    for (const cm of ['2', '2.5', '3.2']) expect(cellSizeIn(inchesPerCellFrom(cm, 'cm')!, 'cm')).toBe(Number(cm));
  });
});
