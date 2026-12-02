import { describe, expect, it } from 'vitest';
import { selectLight, selectShape, selectSound, selectZone, state } from './store';

/** E-110: the Properties show only what is chosen – one kind of selection at a time. */
describe('one kind of selection at a time (E-110)', () => {
  it('choosing a shape ends a chosen light, sound, area or walls; choosing a light ends the shape', () => {
    state.selectedWallIds = ['w1'];
    selectLight('l1');
    expect(state.selectedWallIds).toEqual([]);
    selectShape({ kind: 'pattern', id: 'p1' });
    expect(state.selectedLightId).toBeNull();
    expect(state.shapeSelection).toEqual({ kind: 'pattern', id: 'p1' });
    selectSound('s1');
    expect(state.shapeSelection).toBeNull();
    selectZone('z1');
    expect(state.selectedSoundId).toBeNull();
    // An area chosen with "Auswählen" keeps its area.
    selectShape({ kind: 'zone', id: 'z1' });
    expect(state.selectedZoneId).toBe('z1');
    selectLight('l1');
    expect([state.selectedZoneId, state.shapeSelection]).toEqual([null, null]);
  });
});
