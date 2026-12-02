import { describe, expect, it } from 'vitest';
import { builtinMapFile } from '../core/persistence';
import { latestMap, state } from './store';

/**
 * At app start the view shows the sample crypt built in code (its own file: `builtin-crypt`). It is
 * no open document: a scene on that map opened next reads the file – its storeys, materials … –
 * not the sample's code-built copy (alone in this file: it needs the store as the app starts).
 */
describe('the sample shown at start', () => {
  it('is not taken for the newest state of its map file', () => {
    expect(state.mapFile).toBe(builtinMapFile('builtin:crypt'));
    expect(state.mapDoc).not.toBeNull();
    expect(latestMap(builtinMapFile('builtin:crypt'))).toBeNull();
  });
});
