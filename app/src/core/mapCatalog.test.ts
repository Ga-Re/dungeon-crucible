import { describe, expect, it } from 'vitest';
import { countsOf, filterMaps, MAP_BIOMES, subtypesOf, type CatalogMap } from './mapCatalog';

/** The map catalog (E-32, DC-117, E-100). */
const maps: CatalogMap[] = [
  { resource: 'library/crypt.png', name: 'Crypt', tags: ['undead'], region: 'Mountains', mapType: 'dungeon', subtype: 'Tomb', mapBiome: 'mountains', used: true, category: 'dungeons' },
  { resource: 'library/inn.png', name: 'Inn', tags: ['town', 'Undead'], region: '', mapType: 'building', subtype: '', mapBiome: '', used: false, category: '' },
  { resource: 'library/coast.webm', name: 'Coast', tags: ['town'], region: 'mountains', mapType: 'region', subtype: 'Sword Coast', mapBiome: 'Kelp forest', used: false, category: 'regions/sword-coast' },
  { resource: 'library/vale.png', name: 'Vale', tags: [], region: '', mapType: 'region', subtype: 'sword coast', mapBiome: 'forest', used: false, category: 'regions' },
];
const names = (xs: CatalogMap[]) => xs.map((m) => m.name);

describe('map catalog', () => {
  it('filters by type, tags (all of them), landscape and use, any case', () => {
    expect(names(filterMaps(maps, { types: ['dungeon', 'region'] }))).toEqual(['Crypt', 'Coast', 'Vale']);
    expect(names(filterMaps(maps, { tags: ['UNDEAD'] }))).toEqual(['Crypt', 'Inn']);
    expect(names(filterMaps(maps, { tags: ['undead', 'town'] }))).toEqual(['Inn']);
    expect(names(filterMaps(maps, { region: 'Mountains' }))).toEqual(['Crypt', 'Coast']);
    expect(names(filterMaps(maps, { used: 'unused' }))).toEqual(['Inn', 'Coast', 'Vale']);
    expect(names(filterMaps(maps, { used: 'used', tags: ['undead'] }))).toEqual(['Crypt']);
  });

  it('filters by category: the one chosen and those below it (E-106)', () => {
    expect(names(filterMaps(maps, { category: 'regions' }))).toEqual(['Coast', 'Vale']);
    expect(names(filterMaps(maps, { category: 'regions/sword-coast' }))).toEqual(['Coast']);
    expect(names(filterMaps(maps, { category: 'region' }))).toEqual([]);
  });

  it('filters by subtype and biome (a built-in key or the DM\'s own text), any case (E-100)', () => {
    expect(names(filterMaps(maps, { subtype: 'Sword Coast' }))).toEqual(['Coast', 'Vale']);
    expect(names(filterMaps(maps, { biome: 'forest' }))).toEqual(['Vale']);
    expect(names(filterMaps(maps, { biome: 'kelp FOREST' }))).toEqual(['Coast']);
  });

  it('the subtypes on offer: those of the types chosen, one spelling each', () => {
    expect(subtypesOf(maps, ['region'])).toEqual([{ value: 'Sword Coast', n: 2 }]);
    expect(subtypesOf(maps, [])).toEqual([{ value: 'Sword Coast', n: 2 }, { value: 'Tomb', n: 1 }]);
  });

  it('the text: every word somewhere, also the translated type, subtype and biome', () => {
    expect(names(filterMaps(maps, { query: 'gebäude' }, (t) => (t === 'building' ? 'Gebäude' : t)))).toEqual(['Inn']);
    expect(names(filterMaps(maps, { query: 'mount co' }))).toEqual(['Coast']);
    expect(names(filterMaps(maps, { query: 'wald' }, undefined, (b) => (b === 'forest' ? 'Wald' : b)))).toEqual(['Vale']);
    expect(names(filterMaps(maps, { query: 'tomb' }))).toEqual(['Crypt']);
  });

  it('counts values for the Browser, one spelling each; the built-in biomes are keys', () => {
    expect(countsOf(['Mountains', 'mountains', '', 'Coast'])).toEqual([{ value: 'Coast', n: 1 }, { value: 'Mountains', n: 2 }]);
    expect(MAP_BIOMES).toContain('forest');
    expect(MAP_BIOMES.every((b) => b === b.toLowerCase())).toBe(true);
  });
});
