import { describe, expect, it } from 'vitest';
import { initiativeOrder, nextTurn, state } from './store';

/** The store starts with the sample crypt as a map and a scene on it (browser mode). */
describe('passing the turn (DC-167)', () => {
  it('goes through the order and starts a new round after the last', () => {
    const n = initiativeOrder().length;
    expect(n).toBeGreaterThan(1);
    state.turn = 0;
    state.round = 1;
    for (let i = 0; i < n - 1; i++) nextTurn();
    expect([state.round, state.turn]).toEqual([1, n - 1]);
    nextTurn();
    expect([state.round, state.turn]).toEqual([2, 0]);
  });

  it('does nothing with nobody on the map', () => {
    const tokens = state.scene.tokens;
    state.scene = { ...state.scene, tokens: [] };
    state.turn = 0;
    state.round = 3;
    const dirty = state.dirty;
    expect(() => nextTurn()).not.toThrow();
    expect([state.round, state.turn, state.dirty]).toEqual([3, 0, dirty]);
    state.scene = { ...state.scene, tokens };
  });
});
