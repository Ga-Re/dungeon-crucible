import { describe, expect, it } from 'vitest';
import { starterTerrainRef, TERRAIN_BIOMES } from '../core/terrain';
import { DEFAULT_LOOKS } from '../app/openings';
import { state } from '../app/store';
import { BUILTIN_TEXTURES, STARTER_FILES, STARTER_MOVED, TEXTURE_KINDS, listTextures } from './builtin';

/** The starter set of textures (E-102, DC-153). */
describe('built-in textures', () => {
  it('every kind has textures; the biome sets are complete for the ground', () => {
    for (const kind of TEXTURE_KINDS) expect(BUILTIN_TEXTURES.some((t) => t.kind === kind)).toBe(true);
    const refs = new Set(BUILTIN_TEXTURES.map((t) => t.ref));
    for (const biome of ['temperate', 'desert', 'swamp', 'winter', 'dungeon']) expect(refs.has(`builtin:textures/terrain/${biome}-ground`)).toBe(true);
    expect(refs.has('builtin:textures/walls/dungeon-stone')).toBe(true);
    expect(refs.has('builtin:textures/openings/door-wood')).toBe(true);
  });

  it('variants belong to their base; files outside the kinds are left out', () => {
    const list = listTextures({ './walls/brick/brick.webp': 'a', './walls/brick/brick.2.webp': 'c', './walls/brick/brick.1.webp': 'b', './walls/brick/lone.3.webp': 'x', './stuff/x/odd.webp': 'y', './walls/flat.webp': 'z' });
    expect(list).toEqual([{ ref: 'builtin:textures/walls/brick', kind: 'walls', name: 'brick', url: 'a', variants: ['b', 'c'] }]);
  });

  it('the starter set is laid out by kind and subkind; the first set\'s paths lead to the new ones', () => {
    expect(STARTER_FILES.every((f) => /^textures\/[a-z]+\/[a-z-]+\/[a-z0-9.-]+\.webp$/.test(f.path))).toBe(true);
    expect(STARTER_MOVED.get('walls/brick.webp')).toBe('textures/walls/brick/brick.webp');
    expect(STARTER_MOVED.get('walls/wood.2.webp')).toBe('textures/walls/wood/wood.2.webp');
    expect(STARTER_MOVED.get('terrain/grass.webp')).toBe('textures/terrain/temperate/grass.webp');
  });

  it('every texture of the biome sets is a file of the starter set', () => {
    const paths = new Set(STARTER_FILES.map((f) => `pack:Grundset/${f.path}`));
    for (const names of Object.values(TERRAIN_BIOMES)) for (const n of names) expect(paths.has(starterTerrainRef(n))).toBe(true);
  });

  it('the default looks of doors and windows are files of the starter set', () => {
    const paths = new Set(STARTER_FILES.map((f) => `pack:Grundset/${f.path}`));
    for (const ref of Object.values(DEFAULT_LOOKS)) if (ref) expect(paths.has(ref)).toBe(true);
    expect(paths.has(state.openingOptions.look!)).toBe(true);
  });
});
