import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi, MapFolder, MapImport } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { mapToFile, readMapFile } from '../core/storeys';
import { MAP_VERSION, MapSidecarSchema, type MapSidecar } from '../core/sidecar';
import { isMapOwnFile, mapFolderName } from '../platform/map-data';
import { createBuiltMap, duplicateLibraryMap, importDroppedMaps, importLibraryMap, refreshLibraryMaps, trashBlocked, trashLibraryMap, updateLibraryMap } from './library';
import { forgetDoc } from './campaign';
import { forgetMaps } from './mapIndex';
import { state } from './store';

// Reading a picture's size needs a real browser: a fixed size here.
vi.mock('./campaign', async (original) => {
  const real = await original<typeof import('./campaign')>();
  return {
    ...real,
    writeImportedMap: async (f: MapImport) => {
      const mapFile = `${f.dir}/map.json`;
      await real.writeDoc(mapFile, MapSidecarSchema, {
        kind: 'map', schemaVersion: MAP_VERSION, name: f.name, resource: `file:${f.file}`, isVideo: f.isVideo, widthPx: 700, heightPx: 490, grid: { ...DEFAULT_GRID },
        tags: [], biome: '', mapType: 'dungeon', fogBiome: 'nebel', fogStrength: 1, walls: [], zones: [], pois: [], assets: [], lights: [], sounds: [], ambient: 'dark',
      } satisfies MapSidecar);
      return mapFile;
    },
  };
});

/** A map file as the app reads it (E-102: the file has storeys, the app works on the flat form). */
function flatOf(text: string): MapSidecar {
  const r = readMapFile(text);
  if (!r.ok) throw new Error(r.errors.join());
  return r.value;
}

/** Maps as folders of the library (E-104, DC-169), files kept in memory. */
let files: Map<string, string>;
const HALL = 'library/maps/buildings/Hall/map.json';
const hall = {
  kind: 'map', schemaVersion: MAP_VERSION, id: 'map-hall', name: 'Hall', resource: 'file:eg.ground.png', isVideo: false, widthPx: 700, heightPx: 490, grid: DEFAULT_GRID,
  tags: ['inn'], mapType: 'building',
  walls: [{ id: 'w1', kind: 'wall', x1: 0, y1: 0, x2: 70, y2: 0 }],
};

/** The map folders in `files`, as the main process lists them. */
function folders(): MapFolder[] {
  return [...files.keys()].filter((k) => k.endsWith('/map.json')).sort().map((mapFile) => {
    const dir = mapFile.slice(0, -'/map.json'.length);
    const own = [...files.keys()].filter((k) => k.startsWith(`${dir}/`) && isMapOwnFile(k.slice(dir.length + 1)));
    return { mapFile, text: files.get(mapFile)!, mtimeMs: 1, files: Object.fromEntries(own.map((k) => [k.slice(dir.length + 1), { size: 1, mtimeMs: 1 }])) };
  });
}
/** Folders made but still empty. */
let made: Set<string>;
/** Maps moved to the trash, and what each named as its picture when it went. */
let trashed: string[];
const beforeTrash = new Map<string, unknown>();
const beforeTrashId = new Map<string, string | undefined>();
/** Files written so far (what the app remembers of them is dropped between tests). */
const known = new Set<string>([]);
function newFolder(typeFolder: string, name: string): string {
  const parent = `library/maps/${typeFolder}`;
  const taken = new Set([...files.keys(), ...[...made].map((d) => `${d}/`)].filter((k) => k.startsWith(`${parent}/`)).map((k) => k.slice(parent.length + 1).split('/')[0]!.toLowerCase()));
  const base = mapFolderName(name);
  let free = base;
  for (let i = 2; taken.has(free.toLowerCase()); i++) free = `${base} ${String(i)}`;
  made.add(`${parent}/${free}`);
  return `${parent}/${free}`;
}
function put(typeFolder: string, fileName: string): MapImport {
  const ext = fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase();
  const name = fileName.slice(0, fileName.lastIndexOf('.'));
  const dir = newFolder(typeFolder, name);
  files.set(`${dir}/eg.ground.${ext}`, 'picture');
  return { dir, file: `eg.ground.${ext}`, name, isVideo: ext === 'mp4' || ext === 'webm' };
}

beforeEach(() => {
  files = new Map([
    ['library/maps/buildings/Hall/eg.ground.png', 'picture'],
    [HALL, JSON.stringify(mapToFile(hall as unknown as MapSidecar))],
  ]);
  made = new Set();
  trashed = [];
  beforeTrash.clear();
  forgetMaps();
  const api: Partial<DcApi> = {
    listMaps: async () => folders(),
    newMapFolder: async (typeFolder: string, name: string) => newFolder(typeFolder, name),
    importMap: async (typeFolder: string) => put(typeFolder, 'cave.webp'),
    importDroppedMap: async (typeFolder: string, fileName: string) => put(typeFolder, fileName),
    moveGroundFile: async (from: string, name: string, to: string) => {
      const src = `${from.slice(0, -'/map.json'.length)}/${name}`;
      files.set(`${to.slice(0, -'/map.json'.length)}/${name}`, files.get(src)!);
      files.delete(src);
    },
    trashMap: async (mapFile: string) => {
      beforeTrash.set(mapFile, media(mapFile));
      beforeTrashId.set(mapFile, flatOf(files.get(mapFile)!).id);
      const dir = mapFile.slice(0, -'/map.json'.length);
      for (const k of [...files.keys()]) if (k.startsWith(`${dir}/`)) files.delete(k);
      made.delete(dir);
      trashed.push(mapFile);
    },
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => {
      known.add(rel);
      files.set(rel, content);
    },
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`)),
    absolutePath: async (rel: string) => `/root/${rel}`,
    writeMapData: async (map: string, name: string, bytes: Uint8Array) => void files.set(`${map.slice(0, -'/map.json'.length)}/${name}`, new TextDecoder().decode(bytes)),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.campaign = null;
  // Every test starts with its own files: nothing is known of the files of the test before.
  for (const rel of known) forgetDoc(rel);
  known.clear();
  state.libraryMaps = [];
  state.log = [];
});
afterEach(() => {
  delete window.dc;
});

const media = (mapFile: string) => JSON.parse(files.get(mapFile)!).storeys[0].ground.media as unknown;

describe('several maps on one picture', () => {
  it('a copy is a map of its own, in its own folder, that takes the picture from the map it was copied from; the catalog lists both', async () => {
    await refreshLibraryMaps();
    expect(state.libraryMaps.map((m) => [m.mapFile, m.resource, m.copy])).toEqual([[HALL, 'library/maps/buildings/Hall/eg.ground.png', false]]);
    const file = await duplicateLibraryMap(HALL, 'Hall (copy)', false);
    expect(file).toBe('library/maps/buildings/Hall (copy)/map.json');
    // No picture of its own: it names the hall's by the hall's id.
    expect(media(file!)).toEqual({ map: 'map-hall', file: 'eg.ground.png', isVideo: false });
    expect(files.has('library/maps/buildings/Hall (copy)/eg.ground.png')).toBe(false);
    const copy = flatOf(files.get(file!)!);
    expect(copy).toMatchObject({ kind: 'map', name: 'Hall (copy)', tags: ['inn'], walls: [] });
    expect(copy.id).toBeDefined();
    expect(copy.id).not.toBe('map-hall');
    expect(state.libraryMaps.map((m) => [m.name, m.resource, m.copy])).toEqual([['Hall', 'library/maps/buildings/Hall/eg.ground.png', false], ['Hall (copy)', 'library/maps/buildings/Hall/eg.ground.png', true]]);
    expect(state.mapSelected).toBe(file);
    // "With everything": the walls too, under new ids.
    const all = flatOf(files.get((await duplicateLibraryMap(HALL, 'Hall 2', true))!)!);
    expect(all.walls).toHaveLength(1);
    expect(all.walls[0]!.id).not.toBe('w1');
    // A copy of a copy still takes the picture from the map that has it.
    const third = await duplicateLibraryMap(file!, 'Hall 3', false);
    expect(media(third!)).toEqual({ map: 'map-hall', file: 'eg.ground.png', isVideo: false });
    // A copy's catalog data are changed in its own file.
    await updateLibraryMap(file!, { name: 'Cellar' });
    expect(flatOf(files.get(file!)!).name).toBe('Cellar');
    expect(flatOf(files.get(HALL)!).name).toBe('Hall');
  });

  it('a map whose file has no id yet gets one when it is copied, so the copy can name it', async () => {
    const { id: _id, ...plain } = hall;
    files.set(HALL, JSON.stringify(mapToFile(plain as unknown as MapSidecar)));
    await refreshLibraryMaps();
    const file = await duplicateLibraryMap(HALL, 'Hall 2', false);
    const id = flatOf(files.get(HALL)!).id;
    expect(id).toBeDefined();
    expect(media(file!)).toMatchObject({ map: id, file: 'eg.ground.png' });
  });

  it('the map with the picture goes to the trash: the picture moves to the first map that uses it, the others take it from there', async () => {
    await refreshLibraryMaps();
    const night = (await duplicateLibraryMap(HALL, 'Hall at night', false))!;
    const ruin = (await duplicateLibraryMap(HALL, 'Hall in ruins', false))!;
    await trashLibraryMap(HALL);
    expect(trashed).toEqual([HALL]);
    expect(files.get('library/maps/buildings/Hall at night/eg.ground.png')).toBe('picture');
    expect(media(night)).toEqual({ file: 'eg.ground.png', isVideo: false });
    expect(media(ruin)).toEqual({ map: flatOf(files.get(night)!).id, file: 'eg.ground.png', isVideo: false });
    // Restored from the trash, the hall finds its picture with the map that has it now.
    expect(beforeTrash.get(HALL)).toEqual({ map: flatOf(files.get(night)!).id, file: 'eg.ground.png', isVideo: false });
    expect(state.libraryMaps.map((m) => [m.name, m.resource, m.copy])).toEqual([
      ['Hall at night', 'library/maps/buildings/Hall at night/eg.ground.png', false],
      ['Hall in ruins', 'library/maps/buildings/Hall at night/eg.ground.png', true],
    ]);
  });

  it('the heir cannot be told: the picture goes back and the map stays', async () => {
    await refreshLibraryMaps();
    const night = (await duplicateLibraryMap(HALL, 'Hall at night', false))!;
    const write = window.dc!.writeText;
    window.dc!.writeText = async (rel: string, content: string) => {
      if (rel === night) throw new Error('disk full');
      return write(rel, content);
    };
    await expect(trashLibraryMap(HALL)).rejects.toThrow();
    expect(trashed).toEqual([]);
    expect(files.get('library/maps/buildings/Hall/eg.ground.png')).toBe('picture');
    expect(files.has('library/maps/buildings/Hall at night/eg.ground.png')).toBe(false);
    expect(media(HALL)).toEqual({ file: 'eg.ground.png', isVideo: false });
  });

  it('a map file this app cannot read takes its picture from the map: the map stays', async () => {
    files.set('library/maps/buildings/Newer/map.json', JSON.stringify({ kind: 'map', schemaVersion: MAP_VERSION + 1, name: 'Newer', storeys: [{ id: 'eg', ground: { media: { map: 'map-hall', file: 'eg.ground.png' } } }] }));
    await refreshLibraryMaps();
    const original = state.libraryMaps.find((m) => m.mapFile === HALL)!;
    expect(trashBlocked(original, [])).toBe('pictureShared');
    await trashLibraryMap(HALL);
    expect(trashed).toEqual([]);
  });

  it('a map keeps its id whatever document is saved to its file', async () => {
    const { writeDoc } = await import('./campaign');
    await refreshLibraryMaps();
    await updateLibraryMap(HALL, { name: 'Great hall' });
    const { id: _id, ...withoutId } = flatOf(files.get(HALL)!);
    await writeDoc(HALL, MapSidecarSchema, { ...withoutId, name: 'Hall again' });
    expect(flatOf(files.get(HALL)!)).toMatchObject({ id: 'map-hall', name: 'Hall again' });
  });

  it('a map scenes use cannot go to the trash; a copy nobody uses goes alone', async () => {
    await refreshLibraryMaps();
    const copy = (await duplicateLibraryMap(HALL, 'Hall 2', false))!;
    const original = state.libraryMaps.find((m) => m.mapFile === HALL)!;
    expect(trashBlocked(original, [{ campaign: 'C', scene: 'S' }])).toBe('copyUsed');
    expect(trashBlocked(original, [])).toBeNull();
    await trashLibraryMap(copy);
    expect(trashed).toEqual([copy]);
    // A new map in the folder left free is a new map: nothing of the old one, not its id.
    const again = (await duplicateLibraryMap(HALL, 'Hall 2', false))!;
    expect(again).toBe(copy);
    expect(flatOf(files.get(again)!).id).not.toBe(beforeTrashId.get(copy));
    await trashLibraryMap(again);
    expect(files.get('library/maps/buildings/Hall/eg.ground.png')).toBe('picture');
    expect(state.libraryMaps.map((m) => m.mapFile)).toEqual([HALL]);
  });
});

describe('a picture or video becomes a map', () => {
  it('picked: a new folder with the picture and its map file, picked in the catalog, without a campaign', async () => {
    await refreshLibraryMaps();
    const file = await importLibraryMap();
    expect(file).toBe('library/maps/dungeons/cave/map.json');
    expect(media(file!)).toEqual({ file: 'eg.ground.webp', isVideo: false });
    expect(state.mapSelected).toBe(file);
    expect(state.libraryMaps.find((m) => m.mapFile === file)).toMatchObject({ name: 'cave', resource: 'library/maps/dungeons/cave/eg.ground.webp', copy: false });
    // The same picture again: a map of its own.
    expect(await importLibraryMap()).toBe('library/maps/dungeons/cave 2/map.json');
  });

  it('dropped: each as its bytes, the last one picked; other files are left out and said so', async () => {
    await refreshLibraryMaps();
    const file = (name: string) => new File([new Uint8Array([1])], name);
    const last = await importDroppedMaps([file('coast.png'), file('notes.txt'), file('river.webm')]);
    expect(last).toBe('library/maps/dungeons/river/map.json');
    expect(media(last!)).toEqual({ file: 'eg.ground.webm', isVideo: true });
    expect(state.libraryMaps.map((m) => m.name).sort()).toEqual(['Hall', 'coast', 'river']);
    expect(state.log.filter((l) => l.key === 'log.notAMapFile').map((l) => l.params)).toEqual([{ file: 'notes.txt' }]);
    expect(state.mapSelected).toBe(last);
  });
});

describe('catalog data', () => {
  it('subtype and biome are kept in the map file, an emptied one leaves it', async () => {
    await refreshLibraryMaps();
    await updateLibraryMap(HALL, { subtype: 'Tavern', mapBiome: 'city' });
    expect(JSON.parse(files.get(HALL)!)).toMatchObject({ subtype: 'Tavern', mapBiome: 'city' });
    await updateLibraryMap(HALL, { subtype: '' });
    expect('subtype' in JSON.parse(files.get(HALL)!)).toBe(false);
  });

  it('a map file that cannot be read is said and left out – and never written over', async () => {
    files.set('library/maps/dungeons/Broken/map.json', '{ not json');
    files.set('library/maps/dungeons/Old/map.json', JSON.stringify({ kind: 'map', schemaVersion: MAP_VERSION - 1, name: 'Old' }));
    await refreshLibraryMaps();
    expect(state.libraryMaps.map((m) => m.name)).toEqual(['Hall']);
    expect(state.log.map((l) => l.key).sort()).toEqual(['log.mapUnreadable', 'log.olderFile']);
    expect(await updateLibraryMap('library/maps/dungeons/Broken/map.json', { name: 'New' })).toBe(false);
    expect(files.get('library/maps/dungeons/Broken/map.json')).toBe('{ not json');
  });
});

describe('a map built without a picture (DC-163)', () => {
  it('is a folder with its map file in the folder of its type, with the biome’s first slots; the catalog lists and picks it', async () => {
    await refreshLibraryMaps();
    const file = await createBuiltMap('Wachturm', 12, 8, 'winter');
    expect(file).toBe('library/maps/dungeons/Wachturm/map.json');
    const doc = JSON.parse(files.get(file!)!);
    expect(doc.storeys[0].ground).toEqual({ slots: ['winter-snow', 'winter-ground', 'winter-gravel', 'winter-rock'].map((n) => `pack:Grundset/terrain/${n}.webp`), blend: 'organic' });
    expect(typeof doc.id).toBe('string');
    expect(state.libraryMaps.find((m) => m.mapFile === file)).toMatchObject({ name: 'Wachturm', resource: '', copy: false, widthPx: 840, heightPx: 560 });
    expect(state.mapSelected).toBe(file);
    expect(state.log.some((l) => l.key === 'log.mapUnreadable')).toBe(false);
    // A second one of the same name gets a folder of its own – also when only the case differs.
    expect(await createBuiltMap('wachturm', 5, 5, 'dungeon')).toBe('library/maps/dungeons/wachturm 2/map.json');
    expect(await createBuiltMap('  ', 5, 5, 'dungeon')).toBeNull();
  });

  it('"with everything" copies the painted ground and the storey picture; "only the map" does not', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const rel = decodeURIComponent(url.slice('dc-asset://file/'.length)).slice('/root/'.length);
      const text = files.get(rel);
      return text === undefined ? { ok: false, status: 403 } : { ok: true, arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    });
    files.set('library/maps/buildings/Hall/eg.weights.png', 'paint');
    files.set('library/maps/buildings/Hall/notes.txt', 'not ours');
    await refreshLibraryMaps();
    const all = await duplicateLibraryMap(HALL, 'Hall 2', true);
    expect(all).toBe('library/maps/buildings/Hall 2/map.json');
    expect(files.get('library/maps/buildings/Hall 2/eg.weights.png')).toBe('paint');
    // Not the map's own files: other files of the folder, and the picture (it is taken from the hall).
    expect([...files.keys()].filter((k) => k.startsWith('library/maps/buildings/Hall 2/')).sort()).toEqual(['library/maps/buildings/Hall 2/eg.weights.png', 'library/maps/buildings/Hall 2/map.json']);
    await duplicateLibraryMap(HALL, 'Hall 3', false);
    expect([...files.keys()].filter((k) => k.startsWith('library/maps/buildings/Hall 3/'))).toEqual(['library/maps/buildings/Hall 3/map.json']);
    vi.unstubAllGlobals();
  });

  it('painted ground that cannot be read: the copy is made all the same, and the log says why it has none', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 403 }));
    files.set('library/maps/buildings/Hall/eg.weights.png', 'paint');
    await refreshLibraryMaps();
    expect(await duplicateLibraryMap(HALL, 'Hall 4', true)).toBe('library/maps/buildings/Hall 4/map.json');
    expect(state.log.some((l) => l.key === 'log.mapDataCopyFailed')).toBe(true);
    expect(state.mapSelected).toBe('library/maps/buildings/Hall 4/map.json');
    vi.unstubAllGlobals();
  });

  it('"only the map" of a built map keeps its ground’s slots', async () => {
    await refreshLibraryMaps();
    const file = await createBuiltMap('Sumpfhütte', 5, 5, 'swamp');
    const copy = await duplicateLibraryMap(file!, 'Sumpfhütte 2', false);
    expect(JSON.parse(files.get(copy!)!).storeys[0].ground.slots[0]).toBe('pack:Grundset/terrain/swamp-grass.webp');
  });
});
