// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mapDataRel, MAP_DATA_MAX_BYTES, trashPaths, writeMapData } from './mapData';

/** A map's folder (E-102, DC-146, E-106): the one narrow binary write from a page. In a temporary folder. */
let root = '';
const HALL = 'library/maps/buildings/hall/map.json';
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dc-mapdata-')));
  fs.mkdirSync(path.join(root, 'library/maps/buildings/hall'), { recursive: true });
  fs.writeFileSync(path.join(root, HALL), '{}');
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('the files of a map beside its map.json', () => {
  it('in the map folder, with fixed names only', () => {
    expect(mapDataRel(HALL, 'eg.weights.png')).toBe('library/maps/buildings/hall/eg.weights.png');
    expect(mapDataRel('library/maps/tower/map.json', 'og-1.weights2.png')).toBe('library/maps/tower/og-1.weights2.png');
    // The storey's picture made on saving (DC-152).
    expect(mapDataRel('library/maps/tower/map.json', 'eg.render.webp')).toBe('library/maps/tower/eg.render.webp');
    // A storey's cave mask (DC-155).
    expect(mapDataRel('library/maps/tower/map.json', 'eg.cave.png')).toBe('library/maps/tower/eg.cave.png');
    // Its own picture is never written this way, nor anything else.
    for (const name of ['../x.weights.png', 'eg.render.png', 'eg.render2.webp', '../eg.render.webp', 'EG.weights.png', 'eg.weights.png/x', 'eg.txt', '.weights.png', '.render.webp', 'eg.ground.png', 'map.json', 'eg.cave.webp', '../eg.cave.png', 'EG.cave.png', '.cave.png']) {
      expect(() => mapDataRel(HALL, name)).toThrow();
    }
    for (const map of ['campaigns/a/scene.json', 'library/hall.json', 'library/maps/map.json', 'library/maps/../hall/map.json', '/library/maps/hall/map.json', 'library/maps/.hidden/map.json', 'library/maps/Hall/map.json', 'library/assets/x/map.json']) {
      expect(() => mapDataRel(map, 'eg.weights.png')).toThrow();
    }
  });

  it('writes the bytes, replacing what was there', async () => {
    await writeMapData(root, HALL, 'eg.weights.png', new Uint8Array([1, 2, 3]));
    await writeMapData(root, HALL, 'eg.weights.png', new Uint8Array([4, 5]));
    expect([...fs.readFileSync(path.join(root, 'library/maps/buildings/hall/eg.weights.png'))]).toEqual([4, 5]);
    expect(fs.readdirSync(path.join(root, 'library/maps/buildings/hall')).sort()).toEqual(['eg.weights.png', 'map.json']);
  });

  it('refuses a map that is not there, too much data, and a map folder that is a link out of the library', async () => {
    await expect(writeMapData(root, 'library/maps/none/map.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow();
    await expect(writeMapData(root, HALL, 'eg.weights.png', new Uint8Array(MAP_DATA_MAX_BYTES + 1))).rejects.toThrow('too large');
    fs.mkdirSync(path.join(root, 'outside'));
    fs.writeFileSync(path.join(root, 'outside/map.json'), '{}');
    fs.symlinkSync(path.join(root, 'outside'), path.join(root, 'library/maps/linked'));
    await expect(writeMapData(root, 'library/maps/linked/map.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow('outside the library');
    expect(fs.readdirSync(path.join(root, 'outside'))).toEqual(['map.json']);
  });

  it('refuses a map file that is a link', async () => {
    fs.writeFileSync(path.join(root, 'elsewhere.json'), '{}');
    fs.mkdirSync(path.join(root, 'library/maps/l'));
    fs.symlinkSync(path.join(root, 'elsewhere.json'), path.join(root, 'library/maps/l/map.json'));
    await expect(writeMapData(root, 'library/maps/l/map.json', 'eg.weights.png', new Uint8Array(1))).rejects.toThrow('Not a map file');
  });
});

describe('what goes to the trash with a path', () => {
  it('a folder as a whole; a file with its sidecar unless told not to; a map file alone without one', () => {
    expect(trashPaths('library/maps/turm', false)).toEqual(['library/maps/turm']);
    expect(trashPaths('library/maps/turm/map.json', true)).toEqual(['library/maps/turm/map.json']);
    expect(trashPaths('library/assets/objects/oak.png', true)).toEqual(['library/assets/objects/oak.png', 'library/assets/objects/oak.png.dm.json']);
    expect(trashPaths('library/assets/objects/oak.png', false)).toEqual(['library/assets/objects/oak.png']);
  });
});
