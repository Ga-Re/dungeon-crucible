import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { mapToFile, readMapFile } from '../core/storeys';
import { MAP_VERSION, type MapSidecar } from '../core/sidecar';
import { createBuiltMap, duplicateLibraryMap, importDroppedMaps, importLibraryMap, refreshLibraryMaps, trashBlocked, updateLibraryMap } from './library';
import { state } from './store';

// Reading a picture's size needs a real browser: a fixed size here.
vi.mock('./campaign', async (original) => ({
  ...(await original<typeof import('./campaign')>()),
  freshMapSidecar: async (resource: string) => ({ ...hall, name: resource.split('/').pop()!.replace(/\.[^.]+$/, ''), resource, tags: [], walls: [], zones: [], pois: [], assets: [], lights: [], sounds: [], biome: '', mapType: 'dungeon', fogBiome: 'nebel', fogStrength: 1, isVideo: false, ambient: 'dark' }),
}));

/** A map file as the app reads it (E-102: the file has storeys, the app works on the flat form). */
function flatOf(text: string): MapSidecar {
  const r = readMapFile(text);
  if (!r.ok) throw new Error(r.errors.join());
  return r.value;
}

/** Map copies in the library (E-32, DC-118), files kept in memory. */
let files: Map<string, string>;
const hall = {
  kind: 'map', schemaVersion: MAP_VERSION, name: 'Hall', resource: 'library/hall.png', isVideo: false, widthPx: 700, heightPx: 490, grid: DEFAULT_GRID,
  tags: ['inn'], mapType: 'building',
  walls: [{ id: 'w1', kind: 'wall', x1: 0, y1: 0, x2: 70, y2: 0 }],
};

beforeEach(() => {
  files = new Map([
    ['library/hall.png', ''],
    ['library/hall.png.dm.json', JSON.stringify(mapToFile(hall as unknown as MapSidecar))],
  ]);
  const entries = (): LibraryEntry[] => [...files.keys()].filter((k) => k.startsWith('library/') && !k.endsWith('.dm.json')).map((k) => ({ name: k.slice(8), size: 1, mtimeMs: 1, sidecar: files.get(`${k}.dm.json`) ?? null }));
  const api: Partial<DcApi> = {
    listLibrary: async () => entries(),
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`)),
    absolutePath: async (rel: string) => `/root/${rel}`,
    writeMapData: async (map: string, name: string, bytes: Uint8Array) => void files.set(`${map.slice(0, -5)}.data/${name}`, new TextDecoder().decode(bytes)),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.campaign = null;
});
afterEach(() => {
  delete window.dc;
});

describe('map copies', () => {
  it('a copy is its own map file on the same picture; "only the map" leaves the walls out; the catalog lists both', async () => {
    await refreshLibraryMaps();
    expect(state.libraryMaps.map((m) => m.mapFile)).toEqual(['library/hall.png.dm.json']);
    const file = await duplicateLibraryMap('library/hall.png.dm.json', 'Hall (copy)', false);
    expect(file).toBe('library/hall-copy.map.json');
    const copy = flatOf(files.get(file!)!);
    expect(copy).toMatchObject({ kind: 'map', name: 'Hall (copy)', resource: 'library/hall.png', tags: ['inn'], walls: [] });
    expect(state.libraryMaps.map((m) => [m.name, m.mapFile, m.copy])).toEqual([['Hall', 'library/hall.png.dm.json', false], ['Hall (copy)', 'library/hall-copy.map.json', true]]);
    expect(state.mapSelected).toBe(file);
    // "With everything": the walls too, under new ids.
    const all = flatOf(files.get((await duplicateLibraryMap('library/hall.png.dm.json', 'Hall 2', true))!)!);
    expect(all.walls).toHaveLength(1);
    expect(all.walls[0]!.id).not.toBe('w1');
    // The original picture cannot go to the trash while copies use it; a copy no scene uses can.
    const original = state.libraryMaps.find((m) => !m.copy)!;
    expect(trashBlocked(original, [])).toBe('pictureShared');
    expect(trashBlocked(state.libraryMaps.find((m) => m.copy)!, [])).toBeNull();
    // A copy's catalog data are changed in its own file.
    await updateLibraryMap('library/hall-copy.map.json', { name: 'Cellar' });
    expect(flatOf(files.get('library/hall-copy.map.json')!).name).toBe('Cellar');
    expect(flatOf(files.get('library/hall.png.dm.json')!).name).toBe('Hall');
  });
});

describe('new maps in the catalog (E-100)', () => {
  it('a map file loaded goes into the library and is picked in the catalog, without a campaign', async () => {
    window.dc!.importToLibrary = async () => {
      files.set('library/cave.png', '');
      return { relPath: 'library/cave.png', absPath: '/root/library/cave.png', reused: false };
    };
    expect(await importLibraryMap()).toBe('library/cave.png.dm.json');
    expect(state.libraryMaps.map((m) => m.name)).toContain('cave');
    // Its map file is there at once: its type, tags, subtype and biome can be set right away.
    expect(state.libraryMaps.find((m) => m.name === 'cave')!.hasSidecar).toBe(true);
    expect(flatOf(files.get('library/cave.png.dm.json')!)).toMatchObject({ kind: 'map', resource: 'library/cave.png' });
    expect(state.mapSelected).toBe('library/cave.png.dm.json');
    window.dc!.importToLibrary = async () => null;
    expect(await importLibraryMap()).toBeNull();
  });

  it('subtype and biome are kept in the map file, an emptied one leaves it', async () => {
    await refreshLibraryMaps();
    await updateLibraryMap('library/hall.png.dm.json', { subtype: 'Taverne', mapBiome: 'city' });
    expect(flatOf(files.get('library/hall.png.dm.json')!)).toMatchObject({ subtype: 'Taverne', mapBiome: 'city' });
    expect(state.libraryMaps[0]).toMatchObject({ subtype: 'Taverne', mapBiome: 'city' });
    await updateLibraryMap('library/hall.png.dm.json', { subtype: '' });
    expect(flatOf(files.get('library/hall.png.dm.json')!)).not.toHaveProperty('subtype');
  });
});

describe('maps dropped from the Finder or Explorer (E-100)', () => {
  it('pictures and videos go into the library as bytes, the last one picked; other files are left out and said so', async () => {
    const sent: string[] = [];
    window.dc!.importDropped = async (name: string) => {
      sent.push(name);
      files.set(`library/${name}`, '');
      return { relPath: `library/${name}`, absPath: `/root/library/${name}`, reused: false };
    };
    const file = (name: string) => new File([new Uint8Array([1, 2, 3])], name);
    expect(await importDroppedMaps([file('hoehle.png'), file('notes.txt'), file('river.webm')])).toBe('library/river.webm.dm.json');
    expect(sent).toEqual(['hoehle.png', 'river.webm']);
    expect(state.libraryMaps.map((m) => m.name)).toEqual(expect.arrayContaining(['hoehle', 'river']));
    expect(state.mapSelected).toBe('library/river.webm.dm.json');
    expect(files.has('library/hoehle.png.dm.json') && files.has('library/river.webm.dm.json')).toBe(true);
    expect(state.log.some((l) => l.key === 'log.notAMapFile')).toBe(true);
  });
});

describe('a picture without its map file yet (loaded by an older version)', () => {
  it('gets one when its catalog data are first changed', async () => {
    files.set('library/old.png', '');
    await refreshLibraryMaps();
    expect(state.libraryMaps.find((m) => m.name === 'old')!.hasSidecar).toBe(false);
    expect(await updateLibraryMap('library/old.png.dm.json', { mapType: 'region', subtype: 'Nordmark' })).toBe(true);
    expect(flatOf(files.get('library/old.png.dm.json')!)).toMatchObject({ kind: 'map', mapType: 'region', subtype: 'Nordmark' });
  });
});

describe('a map file of an earlier development version (E-103)', () => {
  it('counts as none: setting catalog data makes a new one, the old goes to the trash first; a broken one is never replaced', async () => {
    const trashed: string[] = [];
    window.dc!.trash = async (rel: string) => void trashed.push(rel);
    files.set('library/alt.png', '');
    files.set('library/alt.png.dm.json', JSON.stringify({ kind: 'map', schemaVersion: MAP_VERSION - 1, name: 'Alt' }));
    files.set('library/kaputt.png', '');
    files.set('library/kaputt.png.dm.json', '{ not json');
    await refreshLibraryMaps();
    expect(state.libraryMaps.find((m) => m.name === 'alt')!.hasSidecar).toBe(false);
    expect(await updateLibraryMap('library/alt.png.dm.json', { mapType: 'region' })).toBe(true);
    expect(trashed).toEqual(['library/alt.png.dm.json']);
    expect(flatOf(files.get('library/alt.png.dm.json')!)).toMatchObject({ kind: 'map', mapType: 'region' });
    expect(state.libraryMaps.find((m) => m.name === 'kaputt')!.hasSidecar).toBe(true);
    expect(await updateLibraryMap('library/kaputt.png.dm.json', { mapType: 'region' })).toBe(false);
    expect(files.get('library/kaputt.png.dm.json')).toBe('{ not json');
  });
});

describe('a new empty map (DC-163)', () => {
  it('is its own map file without a picture, with the biome’s first slots; the catalog lists and picks it', async () => {
    await refreshLibraryMaps();
    const file = await createBuiltMap('Wachturm', 12, 8, 'winter');
    expect(file).toBe('library/wachturm.map.json');
    const doc = JSON.parse(files.get(file!)!);
    expect(doc.storeys[0].ground).toEqual({ slots: ['winter-snow', 'winter-ground', 'winter-gravel', 'winter-rock'].map((n) => `pack:Grundset/terrain/${n}.webp`), blend: 'organic' });
    expect(doc.storeys[0].ground.media).toBeUndefined();
    expect(state.libraryMaps.find((m) => m.mapFile === file)).toMatchObject({ name: 'Wachturm', resource: '', copy: true, widthPx: 840, heightPx: 560 });
    expect(state.mapSelected).toBe(file);
    expect(state.log.some((l) => l.key === 'log.mapUnreadable')).toBe(false);
    // A second one of the same name gets a file of its own.
    expect(await createBuiltMap('Wachturm', 5, 5, 'dungeon')).toBe('library/wachturm-2.map.json');
    expect(await createBuiltMap('  ', 5, 5, 'dungeon')).toBeNull();
  });

  it('a name whose map went to the trash but left its painted ground is not taken again', async () => {
    files.set('library/turm.map.data/eg.weights.png', 'old paint');
    await refreshLibraryMaps();
    expect(await createBuiltMap('Turm', 5, 5, 'swamp')).toBe('library/turm-2.map.json');
  });

  it('"with everything" copies the painted ground; "only the map" does not', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const rel = decodeURIComponent(url.slice('dc-asset://file/'.length)).slice('/root/'.length);
      const text = files.get(rel);
      return text === undefined ? { ok: false, status: 403 } : { ok: true, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    });
    files.set('library/hall.png.dm.data/eg.weights.png', 'paint');
    files.set('library/hall.png.dm.data/notes.txt', 'not ours');
    await refreshLibraryMaps();
    const all = await duplicateLibraryMap('library/hall.png.dm.json', 'Hall 2', true);
    expect(files.get('library/hall-2.map.data/eg.weights.png')).toBe('paint');
    expect(files.has('library/hall-2.map.data/notes.txt')).toBe(false);
    expect(all).toBe('library/hall-2.map.json');
    await duplicateLibraryMap('library/hall.png.dm.json', 'Hall 3', false);
    expect([...files.keys()].some((k) => k.startsWith('library/hall-3.map.data/'))).toBe(false);
    vi.unstubAllGlobals();
  });

  it('painted ground that cannot be read: the copy is made all the same, and the log says why it has none', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 403 }));
    files.set('library/hall.png.dm.data/eg.weights.png', 'paint');
    await refreshLibraryMaps();
    expect(await duplicateLibraryMap('library/hall.png.dm.json', 'Hall 4', true)).toBe('library/hall-4.map.json');
    expect(state.log.some((l) => l.key === 'log.mapDataCopyFailed')).toBe(true);
    expect(state.mapSelected).toBe('library/hall-4.map.json');
    vi.unstubAllGlobals();
  });

  it('"only the map" of a built map keeps its ground’s slots', async () => {
    await refreshLibraryMaps();
    const file = await createBuiltMap('Sumpfhütte', 5, 5, 'swamp');
    const copy = await duplicateLibraryMap(file!, 'Sumpfhütte 2', false);
    expect(JSON.parse(files.get(copy!)!).storeys[0].ground.slots[0]).toBe('pack:Grundset/terrain/swamp-grass.webp');
  });
});
