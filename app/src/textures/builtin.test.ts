import { describe, expect, it } from 'vitest';
import { BUILTIN_TEXTURES, TEXTURE_KINDS, listTextures } from './builtin';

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
    const list = listTextures({ './walls/brick.webp': 'a', './walls/brick.2.webp': 'c', './walls/brick.1.webp': 'b', './walls/lone.3.webp': 'x', './stuff/odd.webp': 'y' });
    expect(list).toEqual([{ ref: 'builtin:textures/walls/brick', kind: 'walls', name: 'brick', url: 'a', variants: ['b', 'c'] }]);
  });
});
