// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isMapFile, mapDirOf, mapFolderName } from '../src/platform/map-data';
import { servesAsset } from './files';
import { importMapBytes, importMapFile, listMaps, MAP_DATA_MAX_BYTES, moveGroundFile, newMapFolder, trashMap, writeMapData } from './mapData';

/** Maps as folders of the library (E-104, DC-169). In a temporary folder. */
let root = '';
const at = (...parts: string[]) => path.join(root, ...parts);
/** A map folder with a map file, as the page leaves it. */
function map(rel: string, text = '{}'): string {
  fs.mkdirSync(at(rel), { recursive: true });
  fs.writeFileSync(at(rel, 'map.json'), text);
  return `${rel}/map.json`;
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dc-maps-')));
  fs.mkdirSync(at('library'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('map files and folders by name', () => {
  it('a map file is `map.json` in a folder under library/maps, at any depth', () => {
    for (const ok of ['library/maps/Crypt/map.json', 'library/maps/dungeons/Krypta von Vhal/map.json', 'library/maps/a/b/c/Hall/map.json']) expect(isMapFile(ok)).toBe(true);
    for (const no of ['library/maps/map.json', 'library/Crypt/map.json', 'library/maps/Crypt/other.json', 'library/maps/../x/map.json', 'library/maps/.hidden/map.json', 'library/maps/a//map.json', '/library/maps/a/map.json', 'campaigns/maps/a/map.json', 'library/maps/a:b/map.json', 'library/maps/trail. /map.json']) expect(isMapFile(no)).toBe(false);
    // A folder that sorts maps is no map: a map file there would hide (and trash) every map in it.
    for (const sorting of ['dungeons', 'buildings', 'regions', 'worlds', 'arenas', 'builtin']) expect(isMapFile(`library/maps/${sorting}/map.json`)).toBe(false);
    expect(isMapFile('library/maps/builtin/crypt/map.json')).toBe(true);
    expect(mapDirOf('library/maps/dungeons/Crypt/map.json')).toBe('library/maps/dungeons/Crypt');
    expect(mapDirOf('library/crypt.png.dm.json')).toBeNull();
  });

  it('a map\'s name becomes a readable folder name every system takes', () => {
    expect(mapFolderName('Krypta von Vhal')).toBe('Krypta von Vhal');
    expect(mapFolderName('  a/b:c*?"<>|  ')).toBe('a b c');
    expect(mapFolderName('...hidden.')).toBe('hidden');
    expect(mapFolderName('///')).toBe('Map');
    expect(mapFolderName('x'.repeat(200))).toHaveLength(80);
  });
});

describe('new maps', () => {
  it('get a folder in the folder of their type, with a free name – case counts as the same', async () => {
    expect(await newMapFolder(root, 'dungeons', 'Crypt')).toBe('library/maps/dungeons/Crypt');
    expect(await newMapFolder(root, 'dungeons', 'crypt')).toBe('library/maps/dungeons/crypt 2');
    expect(await newMapFolder(root, 'regions', 'Crypt')).toBe('library/maps/regions/Crypt');
    expect(fs.statSync(at('library/maps/dungeons/crypt 2')).isDirectory()).toBe(true);
    await expect(newMapFolder(root, '../x', 'Crypt')).rejects.toThrow();
    await expect(newMapFolder(root, 'Dungeons', 'Crypt')).rejects.toThrow();
  });

  it('a picked picture becomes the ground of a new map named after it', async () => {
    const src = at('Old Mill.PNG');
    fs.writeFileSync(src, 'png');
    const r = await importMapFile(root, 'buildings', src);
    expect(r).toEqual({ dir: 'library/maps/buildings/Old Mill', file: 'eg.ground.png', name: 'Old Mill', isVideo: false });
    expect(fs.readFileSync(at(r.dir, r.file), 'utf8')).toBe('png');
    // The same picture again: a map of its own.
    expect((await importMapFile(root, 'buildings', src)).dir).toBe('library/maps/buildings/Old Mill 2');
  });

  it('a dropped video too; anything else is refused and leaves no folder', async () => {
    const r = await importMapBytes(root, 'regions', 'coast.webm', new Uint8Array([1, 2]));
    expect(r).toMatchObject({ dir: 'library/maps/regions/coast', file: 'eg.ground.webm', isVideo: true });
    for (const name of ['notes.txt', '../x.png', '.hidden.png', 'map.json']) await expect(importMapBytes(root, 'regions', name, new Uint8Array(1))).rejects.toThrow();
    expect(fs.readdirSync(at('library/maps/regions'))).toEqual(['coast']);
  });
});

describe('the maps of the library', () => {
  it('are the folders with a map file, at any depth, with their own files', async () => {
    const hall = map('library/maps/dungeons/Hall', '{"name":"Hall"}');
    const deep = map('library/maps/regions/north/Coast');
    fs.writeFileSync(at('library/maps/dungeons/Hall/eg.ground.png'), 'p');
    fs.writeFileSync(at('library/maps/dungeons/Hall/eg.weights.png'), 'w');
    fs.writeFileSync(at('library/maps/dungeons/Hall/notes.txt'), 'not the map\'s');
    // Not maps: a folder without a map file, a hidden folder, a map inside a map.
    fs.mkdirSync(at('library/maps/empty'));
    map('library/maps/.trash/Old');
    map('library/maps/dungeons/Hall/inner');
    const list = await listMaps(root);
    expect(list.map((m) => m.mapFile)).toEqual([hall, deep]);
    expect(list[0]!.text).toBe('{"name":"Hall"}');
    expect(Object.keys(list[0]!.files).sort()).toEqual(['eg.ground.png', 'eg.weights.png']);
  });

  it('a library without maps yet has none (the folder is made)', async () => {
    expect(await listMaps(root)).toEqual([]);
    expect(fs.statSync(at('library/maps')).isDirectory()).toBe(true);
  });

  it('a linked folder is not followed', async () => {
    const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dc-out-')));
    fs.writeFileSync(path.join(outside, 'map.json'), '{}');
    fs.mkdirSync(at('library/maps'), { recursive: true });
    fs.symlinkSync(outside, at('library/maps/linked'));
    expect(await listMaps(root)).toEqual([]);
    fs.rmSync(outside, { recursive: true, force: true });
  });
});

describe('the files a page writes into a map\'s folder', () => {
  it('weights and render pictures, replacing what was there', async () => {
    const hall = map('library/maps/dungeons/Hall');
    await writeMapData(root, hall, 'eg.weights.png', new Uint8Array([1, 2, 3]));
    await writeMapData(root, hall, 'eg.weights.png', new Uint8Array([4, 5]));
    await writeMapData(root, hall, 'og-1.render.webp', new Uint8Array([6]));
    expect([...fs.readFileSync(at('library/maps/dungeons/Hall/eg.weights.png'))]).toEqual([4, 5]);
    expect(fs.readdirSync(at('library/maps/dungeons/Hall')).sort()).toEqual(['eg.weights.png', 'map.json', 'og-1.render.webp']);
  });

  it('nothing else: other names, a ground picture, the map file itself', async () => {
    const hall = map('library/maps/dungeons/Hall');
    for (const name of ['../x.weights.png', 'eg.render.png', 'EG.weights.png', 'eg.weights.png/x', 'eg.txt', '.weights.png', 'map.json', 'eg.ground.png']) {
      await expect(writeMapData(root, hall, name, new Uint8Array(1))).rejects.toThrow();
    }
  });

  it('refuses what is no map, a map that is not there, too much data, and a folder that is a link out of the library', async () => {
    const hall = map('library/maps/dungeons/Hall');
    for (const file of ['campaigns/a/scene.json', 'library/hall.json', 'library/maps/map.json', 'library/maps/none/map.json']) await expect(writeMapData(root, file, 'eg.weights.png', new Uint8Array(1))).rejects.toThrow();
    await expect(writeMapData(root, hall, 'eg.weights.png', new Uint8Array(MAP_DATA_MAX_BYTES + 1))).rejects.toThrow('too large');
    const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dc-out-')));
    fs.writeFileSync(path.join(outside, 'map.json'), '{}');
    fs.symlinkSync(outside, at('library/maps/dungeons/Linked'));
    await expect(writeMapData(root, 'library/maps/dungeons/Linked/map.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow();
    expect(fs.readdirSync(outside)).toEqual(['map.json']);
    fs.rmSync(outside, { recursive: true, force: true });
  });
});

describe('a map to the trash', () => {
  it('goes with everything in its folder, under the same path', async () => {
    const hall = map('library/maps/dungeons/Hall');
    fs.writeFileSync(at('library/maps/dungeons/Hall/eg.ground.png'), 'p');
    await trashMap(root, hall);
    expect(fs.existsSync(at('library/maps/dungeons/Hall'))).toBe(false);
    const [stamp] = fs.readdirSync(at('.trash'));
    expect(fs.readdirSync(at('.trash', stamp!, 'library/maps/dungeons/Hall')).sort()).toEqual(['eg.ground.png', 'map.json']);
    await expect(trashMap(root, 'library/maps/dungeons/map.json')).rejects.toThrow();
  });

  it('its picture can move to another map first, never over a file there', async () => {
    const day = map('library/maps/dungeons/Hall');
    const night = map('library/maps/dungeons/Hall at night');
    fs.writeFileSync(at('library/maps/dungeons/Hall/eg.ground.png'), 'p');
    await expect(moveGroundFile(root, day, 'map.json', night)).rejects.toThrow();
    await moveGroundFile(root, day, 'eg.ground.png', night);
    expect(fs.readFileSync(at('library/maps/dungeons/Hall at night/eg.ground.png'), 'utf8')).toBe('p');
    fs.writeFileSync(at('library/maps/dungeons/Hall/eg.ground.png'), 'other');
    await expect(moveGroundFile(root, day, 'eg.ground.png', night)).rejects.toThrow('Already there');
  });
});

describe('what the asset protocol serves of the library (E-104)', () => {
  it('pictures, videos and sounds – never a document, nothing hidden', () => {
    for (const ok of ['maps/dungeons/Hall/eg.ground.png', 'maps/dungeons/Hall/eg.weights.png', 'barrel.webp', 'audio/ambient/wind.ogg', 'packs/Grundset/terrain/grass.webp', 'effects/fire.webm']) expect(servesAsset(ok)).toBe(true);
    for (const no of ['maps/dungeons/Hall/map.json', 'barrel.webp.dm.json', 'thorin.creature.json', 'notes.md', 'packs/Grundset.pack.json', '.hidden/x.png', 'maps/.x.png']) expect(servesAsset(no)).toBe(false);
  });

  it('of creatures and players only token and portrait pictures', () => {
    for (const ok of ['creatures/monsters/Ghoul/token.webp', 'players/Anna/Thorin/portrait.png']) expect(servesAsset(ok)).toBe(true);
    for (const no of ['creatures/monsters/Ghoul/creature.json', 'creatures/monsters/Ghoul/secret-handout.png', 'players/Anna/player.json', 'players/Anna/Thorin/sheet.webp']) expect(servesAsset(no)).toBe(false);
  });
});
