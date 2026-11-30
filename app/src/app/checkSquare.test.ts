import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkSquareSide } from '../core/grid';
import { parsePlayerFrame } from '../core/projection';
import { DEFAULT_TABLE } from '../core/scene';
import { finishCheckSquare, produceFrame, showCheckSquare, state } from './store';
import { readCalibration } from './tableDevice';

/** Calibrating the TV with the check square (DC-054, E-8, E-101). */
describe('the check square on the TV', () => {
  beforeEach(() => {
    localStorage.clear();
    state.scene.table = { ...state.scene.table, display: { ...DEFAULT_TABLE.display }, ppiCorrection: 1, inchesPerCell: 1 };
    state.tableOpen = true;
  });
  afterEach(() => {
    showCheckSquare(false);
    state.tableOpen = false;
    localStorage.clear();
  });

  it('only with the table window open', () => {
    state.tableOpen = false;
    showCheckSquare(true);
    expect(state.checkSquare).toBe(false);
  });

  it('while shown, the TV gets the square on black and nothing of any scene; the table validates it', () => {
    showCheckSquare(true);
    const frame = produceFrame(Date.now());
    expect(frame).toMatchObject({ checkSquarePx: 720, blackout: true, tokens: [], templates: [], assets: [] });
    expect(frame.fog.open).toEqual([]);
    expect(frame.map.imageUrl).toBeNull();
    expect(parsePlayerFrame(JSON.parse(JSON.stringify(frame)), Date.now(), -1).ok).toBe(true);
    // A broken square is refused like any broken frame: black.
    expect(parsePlayerFrame({ ...frame, seq: frame.seq + 1, checkSquarePx: -5 }, Date.now(), -1)).toEqual({ ok: false, reason: 'invalid-frame' });
    showCheckSquare(false);
    expect(produceFrame(Date.now()).checkSquarePx).toBeNull();
  });

  it('the measured side calibrates the device and ends it; a length that cannot be right changes nothing', () => {
    showCheckSquare(true);
    expect(finishCheckSquare(1, 'cm')).toBe(false);
    expect(state.checkSquare).toBe(true);
    expect(state.scene.table.ppiCorrection).toBe(1);
    expect(finishCheckSquare(24, 'cm')).toBe(true);
    expect(state.checkSquare).toBe(false);
    expect(checkSquareSide(state.scene.table.display, state.scene.table.ppiCorrection, 'cm')).toBeCloseTo(24, 6);
    expect(readCalibration(localStorage)!.ppiCorrection).toBeCloseTo(state.scene.table.ppiCorrection, 9);
  });
});
