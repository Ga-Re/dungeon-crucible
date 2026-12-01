import { describe, expect, it } from 'vitest';
import { buildIndex, holderOf, libraryPathsIn, pathsToRefs, refOf, refsToPaths, resolveRef, type LibraryIndex } from './refs';

/** References into the library by id (E-107, DC-170). */
const index = (pairs: [string, string][]): LibraryIndex => ({ byId: new Map(pairs), byPath: new Map(pairs.map(([id, p]) => [p, id])) });

describe('references in a file', () => {
  const scene = {
    kind: 'scene', map: 'library/maps/krypta/map.json',
    ambience: [{ path: 'library/audio/ambient/wind.ogg', volume: 1 }, { path: 'builtin:rain', volume: 1 }],
    assets: [{ id: 'p1', assetPath: 'library/assets/objects/fass.png', x: 1 }],
    added: { eg: { sounds: [{ id: 's1', sound: 'library/audio/sfx/door.ogg' }] } },
    overrides: { s2: { sound: 'library/audio/ambient/fire.ogg' } },
    tokens: [{ id: 't', name: 'Map path is no reference', path: 'library/not/a/ref' }],
  };
  const idx = index([['m-krypta', 'library/maps/krypta/map.json'], ['a-fass', 'library/assets/objects/fass.png'], ['a-wind', 'library/audio/ambient/wind.ogg']]);

  it('written: paths whose thing has an id become references; others, built-in and pack ones stay', () => {
    const out = pathsToRefs(scene, (p) => refOf(p, idx)) as typeof scene & Record<string, unknown>;
    expect(out.map).toEqual({ id: 'm-krypta', path: 'library/maps/krypta/map.json' });
    expect(out.ambience).toEqual([{ path: { id: 'a-wind', path: 'library/audio/ambient/wind.ogg' }, volume: 1 }, { path: 'builtin:rain', volume: 1 }]);
    expect(out.assets[0]).toEqual({ id: 'p1', assetPath: { id: 'a-fass', path: 'library/assets/objects/fass.png' }, x: 1 });
    // No id yet: the path stays.
    expect(out.added.eg.sounds[0]!.sound).toBe('library/audio/sfx/door.ogg');
    // The input is left as it was.
    expect(scene.map).toBe('library/maps/krypta/map.json');
  });

  it('read: a reference is found by its id where its thing lies now, by its path where the id is unknown', () => {
    const written = pathsToRefs(scene, (p) => refOf(p, idx));
    const moved = index([['m-krypta', 'library/maps/dungeons/krypta/map.json'], ['a-fass', 'library/assets/objects/barrels/fass.png']]);
    const back = refsToPaths(written, (r) => resolveRef(r, moved)) as typeof scene;
    expect(back.map).toBe('library/maps/dungeons/krypta/map.json');
    expect(back.assets[0]!.assetPath).toBe('library/assets/objects/barrels/fass.png');
    expect(back.ambience[0]!.path).toBe('library/audio/ambient/wind.ogg');
  });

  it('lists every library path a document refers to', () => {
    expect(libraryPathsIn(scene).sort()).toEqual(['library/assets/objects/fass.png', 'library/audio/ambient/fire.ogg', 'library/audio/ambient/wind.ogg', 'library/audio/sfx/door.ogg', 'library/maps/krypta/map.json']);
  });

  it('a picture in another map\'s folder refers to that map and follows it', () => {
    expect(holderOf('library/maps/krypta/eg.ground.webp')).toBe('library/maps/krypta/map.json');
    expect(holderOf('library/assets/objects/fass.png')).toBe('library/assets/objects/fass.png');
    const ref = refOf('library/maps/krypta/eg.ground.webp', idx)!;
    expect(ref).toEqual({ id: 'm-krypta', path: 'library/maps/krypta/eg.ground.webp' });
    expect(resolveRef(ref, index([['m-krypta', 'library/maps/alt/krypta/map.json']]))).toBe('library/maps/alt/krypta/eg.ground.webp');
  });
});

describe('references to the DM\'s own textures (DC-173)', () => {
  it('ground slots, pattern, wall, building and crust textures of the library are references; packs stay as they are', () => {
    const T = 'library/textures/walls/stone/quader.webp';
    const doc = { ground: { slots: [T, 'pack:Grundset/textures/terrain/temperate/grass.webp'] }, walls: [{ style: T }], patterns: [{ texture: T }], buildings: [{ floor: T, wall: 'pack:P/w.webp' }], waters: [{ crust: T }], openings: [{ look: T }] };
    const out = pathsToRefs(doc, (p) => (p === T ? { id: 'l-q', path: p } : null)) as typeof doc;
    const ref = { id: 'l-q', path: T };
    expect(out).toEqual({ ground: { slots: [ref, 'pack:Grundset/textures/terrain/temperate/grass.webp'] }, walls: [{ style: ref }], patterns: [{ texture: ref }], buildings: [{ floor: ref, wall: 'pack:P/w.webp' }], waters: [{ crust: ref }], openings: [{ look: ref }] });
    expect(refsToPaths(out, (r) => r.path.replace('stone', 'moved'))).toEqual(JSON.parse(JSON.stringify(doc).replaceAll('stone', 'moved')));
    expect(libraryPathsIn(doc)).toEqual([T]);
  });
});

describe('the index', () => {
  it('an id two things carry stays with the older; the other is to get a new one', () => {
    const { index: i, duplicates } = buildIndex([
      { path: 'library/maps/krypta-kopie/map.json', id: 'm-1', mtimeMs: 20 },
      { path: 'library/maps/krypta/map.json', id: 'm-1', mtimeMs: 10 },
      { path: 'library/assets/objects/fass.png', id: 'a-1', mtimeMs: 5 },
    ]);
    expect(i.byId.get('m-1')).toBe('library/maps/krypta/map.json');
    expect(duplicates.map((d) => d.path)).toEqual(['library/maps/krypta-kopie/map.json']);
  });

  it('…unless the previous index had it with the newer: that one was referred to', () => {
    const previous = index([['m-1', 'library/maps/krypta-neu/map.json']]);
    const { index: i, duplicates } = buildIndex([
      { path: 'library/maps/krypta/map.json', id: 'm-1', mtimeMs: 10 },
      { path: 'library/maps/krypta-neu/map.json', id: 'm-1', mtimeMs: 20 },
    ], previous);
    expect(i.byId.get('m-1')).toBe('library/maps/krypta-neu/map.json');
    expect(duplicates.map((d) => d.path)).toEqual(['library/maps/krypta/map.json']);
  });
});
