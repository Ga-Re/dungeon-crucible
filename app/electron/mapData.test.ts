// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mapDataRel, MAP_DATA_MAX_BYTES, trashPaths, writeMapData } from './mapData';

/** A map's data folder (E-102, DC-146): the one narrow binary write from a page. In a temporary folder. */
let root = '';
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dc-mapdata-')));
  fs.mkdirSync(path.join(root, 'library'));
  fs.writeFileSync(path.join(root, 'library', 'hall.png.dm.json'), '{}');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('the data folder of a map', () => {
  it('next to the map file, with fixed names only', () => {
    expect(mapDataRel('library/hall.png.dm.json', 'eg.weights.png')).toBe('library/hall.png.dm.data/eg.weights.png');
    expect(mapDataRel('library/tower.map.json', 'og-1.weights2.png')).toBe('library/tower.map.data/og-1.weights2.png');
    // The storey's picture made on saving (DC-152).
    expect(mapDataRel('library/tower.map.json', 'eg.render.webp')).toBe('library/tower.map.data/eg.render.webp');
    for (const name of ['../x.weights.png', 'eg.render.png', 'eg.render2.webp', '../eg.render.webp', 'EG.weights.png', 'eg.weights.png/x', 'eg.txt', '.weights.png', '.render.webp']) {
      expect(() => mapDataRel('library/hall.png.dm.json', name)).toThrow();
    }
    for (const map of ['campaigns/a/scene.json', 'library/sub/hall.json', 'library/../hall.json', '/library/hall.json', 'library/hall.png', 'library/.hidden.json']) {
      expect(() => mapDataRel(map, 'eg.weights.png')).toThrow();
    }
  });

  it('writes the bytes, replacing what was there', async () => {
    await writeMapData(root, 'library/hall.png.dm.json', 'eg.weights.png', new Uint8Array([1, 2, 3]));
    await writeMapData(root, 'library/hall.png.dm.json', 'eg.weights.png', new Uint8Array([4, 5]));
    expect([...fs.readFileSync(path.join(root, 'library/hall.png.dm.data/eg.weights.png'))]).toEqual([4, 5]);
    expect(fs.readdirSync(path.join(root, 'library/hall.png.dm.data'))).toEqual(['eg.weights.png']);
  });

  it('refuses a map that is not there, too much data, and a data folder that is a link out of the library', async () => {
    await expect(writeMapData(root, 'library/none.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow();
    await expect(writeMapData(root, 'library/hall.png.dm.json', 'eg.weights.png', new Uint8Array(MAP_DATA_MAX_BYTES + 1))).rejects.toThrow('too large');
    fs.mkdirSync(path.join(root, 'outside'));
    fs.symlinkSync(path.join(root, 'outside'), path.join(root, 'library/hall.png.dm.data'));
    await expect(writeMapData(root, 'library/hall.png.dm.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow('outside the library');
    expect(fs.readdirSync(path.join(root, 'outside'))).toEqual([]);
  });

  it('refuses a map file that is a link', async () => {
    fs.writeFileSync(path.join(root, 'elsewhere.json'), '{}');
    fs.symlinkSync(path.join(root, 'elsewhere.json'), path.join(root, 'library/linked.json'));
    await expect(writeMapData(root, 'library/linked.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow('Not a map file');
  });
});

describe('what goes to the trash with a file', () => {
  it('a map file with its data folder; a picture with its sidecar and the sidecar\'s data folder', () => {
    expect(trashPaths('library/turm.map.json', false)).toEqual(['library/turm.map.json', 'library/turm.map.data']);
    expect(trashPaths('library/hall.png', true)).toEqual(['library/hall.png', 'library/hall.png.dm.json', 'library/hall.png.dm.data']);
    expect(trashPaths('library/hall.png', false)).toEqual(['library/hall.png']);
    // Not a map file of the library: no data folder.
    expect(trashPaths('campaigns/c/scenes/a.scene.json', false)).toEqual(['campaigns/c/scenes/a.scene.json']);
  });
});
