import { describe, expect, it } from 'vitest';
import { sameData } from './sameData';

describe('sameData', () => {
  it('tells plain data alike from data that differs anywhere', () => {
    const a = { n: 1, t: 'x', list: [[1, 2], [3, 4]], in: { on: true, none: null } };
    expect(sameData(a, structuredClone(a))).toBe(true);
    expect(sameData(a, { ...a, list: [[1, 2], [3, 5]] })).toBe(false);
    expect(sameData(a, { ...a, list: [[1, 2]] })).toBe(false);
    expect(sameData(a, { ...a, more: 1 })).toBe(false);
    expect(sameData({ ...a, more: 1 }, a)).toBe(false);
    expect(sameData([], {})).toBe(false);
    expect(sameData(null, {})).toBe(false);
    expect(sameData(0, null)).toBe(false);
    expect(sameData(NaN, NaN)).toBe(true);
  });

  it('takes a field that is not set for one left out', () => {
    expect(sameData({ a: 1, b: undefined }, { a: 1 })).toBe(true);
    expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(true);
    expect(sameData({ a: 1, b: undefined }, { a: 1, c: 2 })).toBe(false);
  });
});
