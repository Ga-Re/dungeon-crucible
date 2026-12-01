import { describe, expect, it } from 'vitest';
import { SELECT_KINDS, selectable, setWorkspace, state, toggleSelectKind } from './store';

/** The select tool's filter in the Map Forge (DC-150), as Dungeondraft's selection filter. */
describe('what the select tool may choose', () => {
  it('everything at first; a kind switched off is passed over in the Map Forge only', () => {
    setWorkspace('forge');
    expect(SELECT_KINDS.every((k) => selectable(k))).toBe(true);
    toggleSelectKind('walls');
    expect(selectable('walls')).toBe(false);
    expect(selectable('assets')).toBe(true);
    setWorkspace('play');
    expect(selectable('walls')).toBe(true);
    toggleSelectKind('walls');
    expect(state.selectKinds.walls).toBe(true);
  });
});
