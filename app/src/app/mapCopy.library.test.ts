import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi, LibraryEntry } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { mapToFile, readMapFile } from '../core/storeys';
import { MAP_VERSION, type MapSidecar } from '../core/sidecar';
import { mediaFromFile, mediaInFile } from '../platform/map-data';
import { categoryFolder, createBuiltMap, duplicateLibraryMap, importDroppedMaps, importLibraryMap, mapCategories, refreshLibraryMaps, trashBlocked, trashLibraryMap, updateLibraryMap } from './library';
import { state } from './store';
import { pathsText } from './libraryIndex';

// Reading a picture's size needs a real browser: a fixed size here.
vi.mock('./campaign', async (original) => ({
  ...(await original<typeof import('./campaign')>()),
  freshMapSidecar: async (resource: string, name?: string) => ({ ...hall, name: name ?? resource.split('/').slice(-2, -1)[0]!, resource, tags: [], walls: [], zones: [], pois: [], assets: [], lights: [], sounds: [], biome: '', mapType: 'dungeon', fogBiome: 'nebel', fogStrength: 1, isVideo: false, ambient: 'dark' }),
}));

const HALL = 'library/maps/buildings/hall/map.json';

/** A map file as the app reads it (E-102: the file has storeys, the app works on the flat form). */
function flatOf(text: string, mapFile: string): MapSidecar {
  const r = readMapFile(pathsText(text), (stored) => mediaFromFile(stored, mapFile));
  if (!r.ok) throw new Error(r.errors.join());
  return r.value;
}

/** The library's map folders (E-106), files kept in memory. */
let files: Map<string, string>;
const hall = {
  kind: 'map', schemaVersion: MAP_VERSION, name: 'Hall', resource: 'library/maps/buildings/hall/eg.ground.png', isVideo: false, widthPx: 700, heightPx: 490, grid: DEFAULT_GRID,
  tags: ['inn'], mapType: 'building',
  walls: [{ id: 'w1', kind: 'wall', x1: 0, y1: 0, x2: 70, y2: 0 }],
};

/** A free folder for `name` in `category`, made at once (as the main process does). */
function newFolder(category: string, name: string): string {
  const base = `library/maps/${category ? `${category}/` : ''}${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
  for (let i = 1; ; i++) {
    const folder = i === 1 ? base : `${base}-${i}`;
    if (![...files.keys()].some((k) => k.startsWith(`${folder}/`))) {
      files.set(`${folder}/.keep`, '');
      return folder;
    }
  }
}

beforeEach(() => {
  files = new Map([
    ['library/maps/buildings/hall/eg.ground.png', ''],
    [HALL, JSON.stringify(mapToFile(hall as unknown as MapSidecar, (r) => mediaInFile(r, HALL)))],
  ]);
  const entries = (): LibraryEntry[] => [...files.keys()].filter((k) => k.startsWith('library/maps/') && k.endsWith('/map.json')).map((k) => {
    const dir = k.slice(0, -'map.json'.length);
    const pictures = Object.fromEntries([...files.keys()].filter((f) => f.startsWith(dir) && /\.(render\.webp|ground\.\w+)$/.test(f) && !f.slice(dir.length).includes('/')).map((f) => [f.slice(dir.length), { size: 1, mtimeMs: 1 }]));
    return { name: k.slice('library/'.length), size: 1, mtimeMs: 1, sidecar: files.get(k)!, pictures };
  });
  const api: Partial<DcApi> = {
    listLibrary: async () => entries(),
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`) && !k.slice(dir.length + 1).includes('/')),
    absolutePath: async (rel: string) => `/root/${rel}`,
    createMapFolder: async (category: string, name: string) => newFolder(category, name),
    writeMapData: async (map: string, name: string, bytes: Uint8Array) => void files.set(`${map.slice(0, -'/map.json'.length)}/${name}`, new TextDecoder().decode(bytes)),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.campaign = null;
});
afterEach(() => {
  delete window.dc;
});

describe('maps as folders (E-106)', () => {
  it('the catalog reads each map folder, its category from its folders; the own picture is stored by its name alone', async () => {
    await refreshLibraryMaps();
    expect(state.libraryMaps.map((m) => [m.mapFile, m.category, m.resource, m.copy])).toEqual([[HALL, 'buildings', 'library/maps/buildings/hall/eg.ground.png', false]]);
    expect(JSON.parse(files.get(HALL)!).storeys[0].ground.media.resource).toBe('eg.ground.png');
    expect(mapCategories(['dungeons'])).toEqual(['buildings', 'dungeons']);
  });

  it('a category as typed becomes folder names', () => {
    expect(categoryFolder('  Höhlen / Nordmark ')).toBe('hohlen/nordmark');
    expect(categoryFolder('../..')).toBe('');
    expect(categoryFolder('')).toBe('');
  });
});

describe('map copies', () => {
  it('a copy is its own map folder on the same picture, which stays in the first map\'s folder; "only the map" leaves the walls out', async () => {
    await refreshLibraryMaps();
    const file = await duplicateLibraryMap(HALL, 'Hall (copy)', false);
    expect(file).toBe('library/maps/buildings/hall-copy/map.json');
    const copy = flatOf(files.get(file!)!, file!);
    expect(copy).toMatchObject({ kind: 'map', name: 'Hall (copy)', resource: 'library/maps/buildings/hall/eg.ground.png', tags: ['inn'], walls: [] });
    // Referred to by the first map's id (E-107), its path the fallback: it is another map's picture.
    const hallId = JSON.parse(files.get(HALL)!).id;
    expect(hallId).toMatch(/^l-/);
    expect(JSON.parse(files.get(file!)!).storeys[0].ground.media.resource).toEqual({ id: hallId, path: 'library/maps/buildings/hall/eg.ground.png' });
    expect(state.libraryMaps.map((m) => [m.name, m.copy])).toEqual([['Hall', false], ['Hall (copy)', true]]);
    expect(state.mapSelected).toBe(file);
    // "With everything": the walls too, under new ids; into another category.
    const two = await duplicateLibraryMap(HALL, 'Hall 2', true, 'dungeons');
    expect(two).toBe('library/maps/dungeons/hall-2/map.json');
    const all = flatOf(files.get(two!)!, two!);
    expect(all.walls).toHaveLength(1);
    expect(all.walls[0]!.id).not.toBe('w1');
    // The first map cannot go to the trash while copies lie on its picture; a copy no scene uses can.
    const original = state.libraryMaps.find((m) => !m.copy)!;
    expect(trashBlocked(original, [])).toBe('pictureShared');
    expect(trashBlocked(state.libraryMaps.find((m) => m.copy)!, [])).toBeNull();
    expect(trashBlocked(state.libraryMaps.find((m) => m.copy)!, [{ campaign: 'C', scene: 'S' }])).toBe('copyUsed');
    // A copy's catalog data are changed in its own file.
    await updateLibraryMap('library/maps/buildings/hall-copy/map.json', { name: 'Cellar' });
    expect(flatOf(files.get('library/maps/buildings/hall-copy/map.json')!, file!).name).toBe('Cellar');
    expect(flatOf(files.get(HALL)!, HALL).name).toBe('Hall');
  });

  it('to the trash goes the whole map folder', async () => {
    const trashed: string[] = [];
    window.dc!.trash = async (rel: string) => void trashed.push(rel);
    await refreshLibraryMaps();
    await trashLibraryMap(HALL);
    expect(trashed).toEqual(['library/maps/buildings/hall']);
  });
});

describe('new maps in the catalog (E-100, E-106)', () => {
  it('a picture loaded becomes a map folder in the category chosen and is picked in the catalog, without a campaign', async () => {
    const asked: string[] = [];
    window.dc!.importMapGround = async (category: string) => {
      asked.push(category);
      const folder = newFolder(category, 'Cave');
      files.set(`${folder}/eg.ground.png`, '');
      return { relPath: `${folder}/eg.ground.png`, absPath: `/root/${folder}/eg.ground.png`, reused: false };
    };
    expect(await importLibraryMap('dungeons')).toBe('library/maps/dungeons/cave/map.json');
    expect(asked).toEqual(['dungeons']);
    expect(state.libraryMaps.find((m) => m.name === 'cave')).toMatchObject({ category: 'dungeons', copy: false });
    expect(JSON.parse(files.get('library/maps/dungeons/cave/map.json')!).storeys[0].ground.media.resource).toBe('eg.ground.png');
    expect(state.mapSelected).toBe('library/maps/dungeons/cave/map.json');
    window.dc!.importMapGround = async () => null;
    expect(await importLibraryMap('')).toBeNull();
  });

  it('subtype and biome are kept in the map file, an emptied one leaves it', async () => {
    await refreshLibraryMaps();
    await updateLibraryMap(HALL, { subtype: 'Taverne', mapBiome: 'city' });
    expect(flatOf(files.get(HALL)!, HALL)).toMatchObject({ subtype: 'Taverne', mapBiome: 'city' });
    expect(state.libraryMaps[0]).toMatchObject({ subtype: 'Taverne', mapBiome: 'city' });
    await updateLibraryMap(HALL, { subtype: '' });
    expect(flatOf(files.get(HALL)!, HALL)).not.toHaveProperty('subtype');
  });
});

describe('maps dropped from the Finder or Explorer (E-100)', () => {
  it('pictures and videos become map folders from their bytes, the last one picked; other files are left out and said so', async () => {
    const sent: string[] = [];
    window.dc!.importDroppedMapGround = async (folder: string, storey: string, name: string) => {
      sent.push(name);
      const rel = `${folder}/${storey}.ground.${name.split('.').pop()!}`;
      files.set(rel, '');
      return { relPath: rel, absPath: `/root/${rel}`, reused: false };
    };
    const file = (name: string) => new File([new Uint8Array([1, 2, 3])], name);
    expect(await importDroppedMaps([file('hoehle.png'), file('notes.txt'), file('river.webm')], '')).toBe('library/maps/river/map.json');
    expect(sent).toEqual(['hoehle.png', 'river.webm']);
    expect(state.libraryMaps.map((m) => m.name)).toEqual(expect.arrayContaining(['hoehle', 'river']));
    expect(state.mapSelected).toBe('library/maps/river/map.json');
    expect(files.has('library/maps/hoehle/map.json')).toBe(true);
    expect(state.log.some((l) => l.key === 'log.notAMapFile')).toBe(true);
  });
});

describe('a map file the catalog cannot read', () => {
  it('of an earlier development version (E-103) or broken: left out, never replaced; nothing goes to the trash meanwhile', async () => {
    files.set('library/maps/alt/map.json', JSON.stringify({ kind: 'map', schemaVersion: MAP_VERSION - 1, name: 'Alt' }));
    files.set('library/maps/kaputt/map.json', '{ not json');
    await refreshLibraryMaps();
    expect(state.libraryMaps.map((m) => m.name)).toEqual(['Hall']);
    expect(trashBlocked(state.libraryMaps[0]!, [])).toBe('pictureShared');
    expect(files.get('library/maps/kaputt/map.json')).toBe('{ not json');
  });
});

describe('a new empty map (DC-163)', () => {
  it('is its own map folder without a picture, with the biome’s first slots; the catalog lists and picks it', async () => {
    await refreshLibraryMaps();
    const logged = state.log.length;
    const file = await createBuiltMap('Wachturm', 12, 8, 'winter');
    expect(file).toBe('library/maps/wachturm/map.json');
    const doc = JSON.parse(files.get(file!)!);
    expect(doc.storeys[0].ground).toEqual({ slots: ['winter-snow', 'winter-ground', 'winter-gravel', 'winter-rock'].map((n) => `pack:Grundset/textures/terrain/winter/${n}.webp`), blend: 'organic' });
    expect(doc.storeys[0].ground.media).toBeUndefined();
    expect(state.libraryMaps.find((m) => m.mapFile === file)).toMatchObject({ name: 'Wachturm', resource: '', copy: false, widthPx: 840, heightPx: 560 });
    expect(state.mapSelected).toBe(file);
    expect(state.log.slice(logged).some((l) => l.key === 'log.mapUnreadable')).toBe(false);
    // A second one of the same name gets a folder of its own; one in a category goes there.
    expect(await createBuiltMap('Wachturm', 5, 5, 'dungeon')).toBe('library/maps/wachturm-2/map.json');
    expect(await createBuiltMap('Wachturm', 5, 5, 'dungeon', 'regions/nordmark')).toBe('library/maps/regions/nordmark/wachturm/map.json');
    expect(await createBuiltMap('  ', 5, 5, 'dungeon')).toBeNull();
    // A map's folder is no category: said, nothing made.
    expect(await createBuiltMap('Keller', 5, 5, 'dungeon', 'wachturm')).toBeNull();
    expect(state.log.find((l) => l.key === 'log.categoryIsMap')).toMatchObject({ params: { category: 'wachturm', name: 'Wachturm' } });
  });

  it('"with everything" copies the painted ground; "only the map" does not', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const rel = decodeURIComponent(url.slice('dc-asset://file/'.length)).slice('/root/'.length);
      const text = files.get(rel);
      return text === undefined ? { ok: false, status: 403 } : { ok: true, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    });
    files.set('library/maps/buildings/hall/eg.weights.png', 'paint');
    await refreshLibraryMaps();
    const all = await duplicateLibraryMap(HALL, 'Hall 2', true);
    expect(all).toBe('library/maps/buildings/hall-2/map.json');
    expect(files.get('library/maps/buildings/hall-2/eg.weights.png')).toBe('paint');
    // The picture stays where it is: no copy of it.
    expect(files.has('library/maps/buildings/hall-2/eg.ground.png')).toBe(false);
    await duplicateLibraryMap(HALL, 'Hall 3', false);
    expect(files.has('library/maps/buildings/hall-3/eg.weights.png')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('painted ground that cannot be read: the copy is made all the same, and the log says why it has none', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 403 }));
    files.set('library/maps/buildings/hall/eg.weights.png', 'paint');
    await refreshLibraryMaps();
    expect(await duplicateLibraryMap(HALL, 'Hall 4', true)).toBe('library/maps/buildings/hall-4/map.json');
    expect(state.log.some((l) => l.key === 'log.mapDataCopyFailed')).toBe(true);
    vi.unstubAllGlobals();
  });

  it('"only the map" of a built map keeps its ground’s slots', async () => {
    await refreshLibraryMaps();
    const file = await createBuiltMap('Sumpfhütte', 5, 5, 'swamp');
    const copy = await duplicateLibraryMap(file!, 'Sumpfhütte 2', false);
    expect(JSON.parse(files.get(copy!)!).storeys[0].ground.slots[0]).toBe('pack:Grundset/textures/terrain/swamp/swamp-grass.webp');
  });
});
