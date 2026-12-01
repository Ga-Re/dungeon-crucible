// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addBytesToLibrary, addFileToLibrary, addMapGround, addPackageSound, importPack, listLibrary, moveInLibrary, newMapFolder, newThingFolder, scanPack, ThumbCache } from './library';

/** Library files and the thumbnail cache (DC-040), in a temporary folder. */
let tmp = '';
let library = '';
beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-library-'));
  library = path.join(tmp, 'library');
  fs.mkdirSync(library);
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe('listLibrary', () => {
  const put = (rel: string, data: Buffer | string) => {
    fs.mkdirSync(path.dirname(path.join(library, rel)), { recursive: true });
    fs.writeFileSync(path.join(library, rel), data);
  };

  it('lists the assets, sounds and handouts at any depth with size, time and sidecar text; no sidecars, hidden files or other folders', async () => {
    put('assets/objects/furniture/oak.png', PNG);
    put('assets/objects/furniture/oak.png.dm.json', '{"kind":"asset"}');
    put('audio/ambient/wind.ogg', 'ogg');
    put('handouts/letter.png', PNG);
    put('assets/.DS_Store', 'x');
    put('assets/.hidden/x.png', PNG);
    // Neither at the top nor among the packs or creatures: not listed (E-106).
    put('old.png', PNG);
    put('packs/P/x.png', PNG);
    const list = (await listLibrary(library)).sort((a, b) => a.name.localeCompare(b.name));
    expect(list.map((e) => [e.name, e.size, e.sidecar])).toEqual([
      ['assets/objects/furniture/oak.png', PNG.length, '{"kind":"asset"}'],
      ['audio/ambient/wind.ogg', 3, null],
      ['handouts/letter.png', PNG.length, null],
    ]);
    expect(list[0]!.mtimeMs).toBeGreaterThan(0);
  });

  it('a map folder: its map.json with its text and its pictures (grounds, storey pictures, DC-152), regular files of the fixed names only; nothing inside it on its own', async () => {
    put('maps/dungeons/hall/map.json', '{"kind":"map"}');
    put('maps/dungeons/hall/eg.ground.png', PNG);
    put('maps/dungeons/hall/eg.render.webp', 'webp');
    put('maps/dungeons/hall/eg.weights.png', PNG);
    put('maps/dungeons/hall/notes/inner/map.json', '{}');
    fs.writeFileSync(path.join(tmp, 'outside.webp'), 'out');
    fs.symlinkSync(path.join(tmp, 'outside.webp'), path.join(library, 'maps/dungeons/hall/og.render.webp'));
    put('maps/tower/map.json', '{"kind":"map","name":"T"}');
    put('maps/Bad Name/map.json', '{}');
    const all = (await listLibrary(library)).sort((a, b) => a.name.localeCompare(b.name));
    // A folder named otherwise is listed only to be said, never read.
    expect(all.filter((e) => e.badName).map((e) => [e.name, e.sidecar])).toEqual([['maps/Bad Name/map.json', null]]);
    const list = all.filter((e) => !e.badName);
    expect(list.map((e) => [e.name, e.sidecar])).toEqual([['maps/dungeons/hall/map.json', '{"kind":"map"}'], ['maps/tower/map.json', '{"kind":"map","name":"T"}']]);
    expect(Object.keys(list[0]!.pictures!).sort()).toEqual(['eg.ground.png', 'eg.render.webp']);
    expect(list[0]!.pictures!['eg.render.webp']!.size).toBe(4);
  });

  it('is empty without a library folder', async () => {
    expect(await listLibrary(path.join(tmp, 'none'))).toEqual([]);
  });
});

describe('adding files', () => {
  it('copies a file where its type belongs; the same content again is not copied; a taken name gets a free one', async () => {
    const src = path.join(tmp, 'tree.png');
    fs.writeFileSync(src, PNG);
    expect(await addFileToLibrary(library, src)).toEqual({ name: 'assets/objects/tree.png', reused: false });
    expect(await addFileToLibrary(library, src)).toEqual({ name: 'assets/objects/tree.png', reused: true });
    const other = path.join(tmp, 'other', 'tree.png');
    fs.mkdirSync(path.dirname(other));
    fs.writeFileSync(other, Buffer.concat([PNG, Buffer.from([9])]));
    expect(await addFileToLibrary(library, other)).toEqual({ name: 'assets/objects/tree-2.png', reused: false });
    // A sound among the ambience, or the sound effects.
    const ogg = path.join(tmp, 'door.ogg');
    fs.writeFileSync(ogg, 'ogg');
    expect(await addFileToLibrary(library, ogg, true)).toEqual({ name: 'audio/sfx/door.ogg', reused: false });
  });

  it('finds the same content anywhere among its type, also moved into a subfolder', async () => {
    fs.mkdirSync(path.join(library, 'assets/objects/trees'), { recursive: true });
    fs.writeFileSync(path.join(library, 'assets/objects/trees/oak.png'), PNG);
    expect(await addBytesToLibrary(library, 'oak-again.png', new Uint8Array(PNG))).toEqual({ name: 'assets/objects/trees/oak.png', reused: true });
  });

  it('adds dropped bytes under their own name only, for supported types', async () => {
    expect(await addBytesToLibrary(library, 'rock.webp', new Uint8Array(PNG))).toEqual({ name: 'assets/objects/rock.webp', reused: false });
    expect(await addBytesToLibrary(library, 'rock-copy.webp', new Uint8Array(PNG))).toEqual({ name: 'assets/objects/rock.webp', reused: true });
    expect(await addBytesToLibrary(library, 'portal.webm', new Uint8Array([1, 2]))).toEqual({ name: 'assets/effects/portal.webm', reused: false });
    await expect(addBytesToLibrary(library, '../evil.png', new Uint8Array(PNG))).rejects.toThrow();
    await expect(addBytesToLibrary(library, 'notes.exe', new Uint8Array(PNG))).rejects.toThrow();
    await expect(addBytesToLibrary(library, 'x.dm.json', new Uint8Array(PNG))).rejects.toThrow();
  });
});

describe('a new map (E-106)', () => {
  it('gets a free folder of its name in its category, made at once', async () => {
    expect(await newMapFolder(library, 'dungeons', 'Krypta von Vhal')).toBe('maps/dungeons/krypta-von-vhal');
    expect(await newMapFolder(library, 'dungeons', 'Krypta von Vhal')).toBe('maps/dungeons/krypta-von-vhal-2');
    expect(await newMapFolder(library, '', '***')).toMatch(/^maps\/map/);
    await expect(newMapFolder(library, '../x', 'a')).rejects.toThrow();
    await expect(newMapFolder(library, 'Big Caves', 'a')).rejects.toThrow();
    // The sample map's folder name is never given to one of the DM's.
    expect(await newMapFolder(library, '', 'Builtin Crypt')).toBe('maps/map-builtin-crypt');
  });

  it('a map is no category: no map is made inside another', async () => {
    const krypta = await newMapFolder(library, 'dungeons', 'Krypta');
    fs.writeFileSync(path.join(library, krypta, 'map.json'), '{}');
    await expect(newMapFolder(library, 'dungeons/krypta', 'Keller')).rejects.toThrow('not a category');
    expect(fs.readdirSync(path.join(library, krypta))).toEqual(['map.json']);
  });

  it('never makes a folder through a link out of the library', async () => {
    fs.mkdirSync(path.join(tmp, 'outside'));
    fs.mkdirSync(path.join(library, 'maps'));
    fs.symlinkSync(path.join(tmp, 'outside'), path.join(library, 'maps', 'linked'));
    await expect(newMapFolder(library, 'linked', 'A')).rejects.toThrow('outside the library');
    fs.mkdirSync(path.join(library, 'assets'));
    fs.symlinkSync(path.join(tmp, 'outside'), path.join(library, 'assets', 'objects'));
    await expect(addBytesToLibrary(library, 'rock.webp', new Uint8Array(PNG))).rejects.toThrow('outside the library');
    expect(fs.readdirSync(path.join(tmp, 'outside'))).toEqual([]);
  });

  it('its own picture goes in as the storey\'s ground, never over one there', async () => {
    const folder = await newMapFolder(library, '', 'Hall');
    const src = path.join(tmp, 'Hall Map.PNG');
    fs.writeFileSync(src, PNG);
    expect(await addMapGround(library, folder, 'eg', { src })).toBe('maps/hall/eg.ground.png');
    await expect(addMapGround(library, folder, 'eg', { fileName: 'x.png', bytes: new Uint8Array(PNG) })).rejects.toThrow();
    expect(fs.readdirSync(path.join(library, folder))).toEqual(['eg.ground.png']);
    await expect(addMapGround(library, folder, 'og', { fileName: 'x.txt', bytes: new Uint8Array(1) })).rejects.toThrow();
    await expect(addMapGround(library, 'assets/objects', 'eg', { fileName: 'x.png', bytes: new Uint8Array(1) })).rejects.toThrow();
    // The storey names the file: a plain id only, never a path.
    for (const storey of ['../../../escaped', 'a/b', 'EG', '']) {
      await expect(addMapGround(library, folder, storey, { fileName: 'x.png', bytes: new Uint8Array(PNG) })).rejects.toThrow();
    }
    expect(fs.readdirSync(tmp).filter((n) => n.includes('escaped'))).toEqual([]);
  });
});

describe('moving in the library (E-107)', () => {
  const put = (rel: string, data: Buffer | string) => {
    fs.mkdirSync(path.dirname(path.join(library, rel)), { recursive: true });
    fs.writeFileSync(path.join(library, rel), data);
  };

  it('a map folder into another category, under a free name; never into itself, a map or outside the maps', async () => {
    put('maps/turm/map.json', '{}');
    put('maps/turm/eg.ground.png', PNG);
    put('maps/regions/turm/map.json', '{"other":true}');
    expect(await moveInLibrary(library, 'maps/turm', 'maps/regions')).toBe('maps/regions/turm-2');
    expect(fs.readdirSync(path.join(library, 'maps/regions/turm-2')).sort()).toEqual(['eg.ground.png', 'map.json']);
    expect(fs.existsSync(path.join(library, 'maps/turm'))).toBe(false);
    await expect(moveInLibrary(library, 'maps/regions/turm-2', 'maps/regions/turm-2/x')).rejects.toThrow();
    await expect(moveInLibrary(library, 'maps/regions/turm-2', 'maps/regions/turm')).rejects.toThrow('not a category');
    await expect(moveInLibrary(library, 'maps/regions/turm-2', 'assets/objects')).rejects.toThrow();
    await expect(moveInLibrary(library, 'maps/regions/turm-2', 'maps/../x')).rejects.toThrow();
  });

  it('a file with its sidecar into another folder of its type only', async () => {
    put('assets/objects/fass.png', PNG);
    put('assets/objects/fass.png.dm.json', '{"id":"l-1"}');
    expect(await moveInLibrary(library, 'assets/objects/fass.png', 'assets/objects/barrels')).toBe('assets/objects/barrels/fass.png');
    expect(fs.readFileSync(path.join(library, 'assets/objects/barrels/fass.png.dm.json'), 'utf8')).toBe('{"id":"l-1"}');
    expect(fs.readdirSync(path.join(library, 'assets/objects'))).toEqual(['barrels']);
    await expect(moveInLibrary(library, 'assets/objects/barrels/fass.png', 'audio/sfx')).rejects.toThrow();
    await expect(moveInLibrary(library, 'assets/objects/barrels/fass.png', 'assets/Big Folder')).rejects.toThrow();
    await expect(moveInLibrary(library, 'assets/objects/barrels/fass.png.dm.json', 'assets/x')).rejects.toThrow();
    // Only what lies at its path, of its type: no way round with `..`.
    put('maps/krypta/map.json', '{}');
    await expect(moveInLibrary(library, 'assets/../maps/krypta/map.json', 'assets/objects')).rejects.toThrow();
    expect(fs.existsSync(path.join(library, 'maps/krypta/map.json'))).toBe(true);
    // Into its own folder: stays as it is.
    expect(await moveInLibrary(library, 'assets/objects/barrels/fass.png', 'assets/objects/barrels')).toBe('assets/objects/barrels/fass.png');
  });
});

describe('the DM\'s own textures (DC-173)', () => {
  it('are listed with their sidecars; other files there are not', async () => {
    const put = (rel: string, data: Buffer | string) => {
      fs.mkdirSync(path.dirname(path.join(library, rel)), { recursive: true });
      fs.writeFileSync(path.join(library, rel), data);
    };
    put('textures/walls/stone/quader.webp', PNG);
    put('textures/walls/stone/quader.webp.dm.json', '{"id":"l-q"}');
    put('textures/walls/stone/notes.txt', 'x');
    put('textures/walls/stone/klang.ogg', 'x');
    const list = (await listLibrary(library)).filter((e) => e.name.startsWith('textures/'));
    expect(list.map((e) => [e.name, e.sidecar])).toEqual([['textures/walls/stone/quader.webp', '{"id":"l-q"}']]);
  });
});

describe('asset packages (DC-172)', () => {
  const put = (rel: string, data: Buffer | string) => {
    fs.mkdirSync(path.dirname(path.join(library, rel)), { recursive: true });
    fs.writeFileSync(path.join(library, rel), data);
  };

  it('a folder with asset.json is listed as one thing with its files; nothing inside it on its own', async () => {
    put('assets/objects/torch/asset.json', '{"kind":"asset"}');
    put('assets/objects/torch/torch.webp', PNG);
    put('assets/objects/torch/crackle.ogg', 'ogg');
    put('assets/objects/torch/notes.txt', 'x');
    put('assets/objects/torch/torch.webp.dm.json', '{}');
    put('assets/objects/torch/deeper/x.png', PNG);
    put('assets/objects/fass.png', PNG);
    const list = (await listLibrary(library)).sort((a, b) => a.name.localeCompare(b.name));
    expect(list.map((e) => e.name)).toEqual(['assets/objects/fass.png', 'assets/objects/torch/asset.json']);
    expect(list[1]!.sidecar).toBe('{"kind":"asset"}');
    expect(Object.keys(list[1]!.pictures!).sort()).toEqual(['crackle.ogg', 'torch.webp']);
  });

  it('a new package folder beside its asset, free, never inside a package', async () => {
    put('assets/objects/torch/asset.json', '{}');
    fs.mkdirSync(path.join(library, 'assets/objects/fass'), { recursive: true });
    expect(await newThingFolder(library, 'assets/objects', 'Fass')).toBe('assets/objects/fass-2');
    await expect(newThingFolder(library, 'assets/objects/torch', 'X')).rejects.toThrow('A package');
    await expect(newThingFolder(library, 'assets/Big Folder', 'X')).rejects.toThrow();
    await expect(newThingFolder(library, 'assets/../maps', 'X')).rejects.toThrow();
  });

  it('a package moves whole; a file moves into a package and out of it, never deeper or a package into one', async () => {
    put('assets/objects/torch/asset.json', '{}');
    put('assets/objects/torch/torch.webp', PNG);
    put('assets/objects/fass.png', PNG);
    put('assets/objects/fass.png.dm.json', '{"id":"l-1"}');
    expect(await moveInLibrary(library, 'assets/objects/fass.png', 'assets/objects/torch')).toBe('assets/objects/torch/fass.png');
    expect(fs.existsSync(path.join(library, 'assets/objects/torch/fass.png.dm.json'))).toBe(true);
    expect(await moveInLibrary(library, 'assets/objects/torch/fass.png', 'assets/objects')).toBe('assets/objects/fass.png');
    await expect(moveInLibrary(library, 'assets/objects/fass.png', 'assets/objects/torch/deeper')).rejects.toThrow('A package');
    expect(await moveInLibrary(library, 'assets/objects/torch', 'assets/objects/lighting')).toBe('assets/objects/lighting/torch');
    expect(fs.readdirSync(path.join(library, 'assets/objects/lighting/torch')).sort()).toEqual(['asset.json', 'torch.webp']);
    put('assets/objects/hut/asset.json', '{}');
    await expect(moveInLibrary(library, 'assets/objects/lighting/torch', 'assets/objects/hut')).rejects.toThrow('A package');
    await expect(moveInLibrary(library, 'assets/objects/lighting/torch', 'assets/objects/lighting/torch/x')).rejects.toThrow();
    await expect(moveInLibrary(library, 'assets/objects/lighting/torch/asset.json', 'assets/objects')).rejects.toThrow();
    await expect(moveInLibrary(library, 'assets/objects/lighting/torch', 'audio/sfx')).rejects.toThrow();
  });

  it('a sound of its own is copied into the package under a free name; only sounds, only into packages', async () => {
    put('assets/objects/torch/asset.json', '{}');
    put('assets/objects/torch/crackle.ogg', 'old');
    fs.writeFileSync(path.join(tmp, 'crackle.ogg'), 'new');
    expect(await addPackageSound(library, 'assets/objects/torch', path.join(tmp, 'crackle.ogg'))).toBe('crackle-2.ogg');
    expect(fs.readFileSync(path.join(library, 'assets/objects/torch/crackle-2.ogg'), 'utf8')).toBe('new');
    expect(fs.readdirSync(path.join(library, 'assets/objects/torch')).filter((n) => n.startsWith('.'))).toEqual([]);
    fs.writeFileSync(path.join(tmp, 'x.png'), PNG);
    await expect(addPackageSound(library, 'assets/objects/torch', path.join(tmp, 'x.png'))).rejects.toThrow('Not a sound');
    fs.mkdirSync(path.join(library, 'assets/objects/plain'), { recursive: true });
    await expect(addPackageSound(library, 'assets/objects/plain', path.join(tmp, 'crackle.ogg'))).rejects.toThrow();
    await expect(addPackageSound(library, 'maps/x', path.join(tmp, 'crackle.ogg'))).rejects.toThrow('Not a package');
  });
});

describe('ThumbCache', () => {
  const key = 'a'.repeat(40);
  const webp = new Uint8Array([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP'), 1, 2]);

  it('keeps thumbnails by key in its folder', async () => {
    const cache = new ThumbCache(path.join(tmp, 'thumbs'));
    expect(await cache.read(key)).toBeNull();
    await cache.write(key, webp);
    expect(Array.from((await cache.read(key))!)).toEqual(Array.from(webp));
  });

  it('refuses odd keys, non-images and large files', async () => {
    const cache = new ThumbCache(path.join(tmp, 'thumbs'));
    await expect(cache.write('../x', webp)).rejects.toThrow();
    await expect(cache.read('../../settings')).rejects.toThrow();
    await expect(cache.write(key, new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).rejects.toThrow();
    await expect(cache.write(key, new Uint8Array(600 * 1024).fill(0).map((v, i) => (i < 12 ? webp[i]! : v)))).rejects.toThrow();
  });
});

describe('pack import (DC-040b)', () => {
  let pack = '';
  beforeEach(() => {
    pack = path.join(tmp, 'Forest Pack');
    const put = (rel: string, data: Buffer | string) => {
      fs.mkdirSync(path.dirname(path.join(pack, rel)), { recursive: true });
      fs.writeFileSync(path.join(pack, rel), data);
    };
    put('Trees/Oak/oak_01.png', Buffer.concat([PNG, Buffer.from('1')]));
    put('Trees/Oak/oak_02.png', Buffer.concat([PNG, Buffer.from('2')]));
    put('Trees/readme.txt', 'x');
    put('Rocks/rock.png', Buffer.concat([PNG, Buffer.from('r')]));
    put('Rocks/rock-copy.png', Buffer.concat([PNG, Buffer.from('r')]));
    put('.hidden/x.png', PNG);
    put('top.png', Buffer.concat([PNG, Buffer.from('t')]));
    fs.symlinkSync(path.join(tmp), path.join(pack, 'escape'));
  });

  it('lists the folders with their asset files; no hidden folders, other files or links', async () => {
    const scan = await scanPack(pack);
    expect(scan.name).toBe('Forest Pack');
    expect(scan.folders).toEqual([
      { path: '', files: 1, bytes: PNG.length + 1 },
      { path: 'Rocks', files: 2, bytes: 2 * (PNG.length + 1) },
      { path: 'Trees', files: 0, bytes: 0 },
      { path: 'Trees/Oak', files: 2, bytes: 2 * (PNG.length + 1) },
    ]);
  });

  it('copies only the chosen folders, reports progress, reuses equal files', async () => {
    const progress: number[] = [];
    const out = (await importPack(pack, library, ['Rocks', 'Trees/Oak'], { onProgress: (done) => progress.push(done), cancelled: () => false })).files;
    expect(out.map((f) => [f.packPath, f.name, f.reused])).toEqual([
      ['Rocks/rock-copy.png', 'assets/objects/rock-copy.png', false],
      ['Rocks/rock.png', 'assets/objects/rock-copy.png', true],
      ['Trees/Oak/oak_01.png', 'assets/objects/oak_01.png', false],
      ['Trees/Oak/oak_02.png', 'assets/objects/oak_02.png', false],
    ]);
    expect(progress).toEqual([1, 2, 3, 4]);
    expect(fs.readdirSync(path.join(library, 'assets/objects')).sort()).toEqual(['oak_01.png', 'oak_02.png', 'rock-copy.png']);
  });

  it('stops when cancelled, leaving only whole files', async () => {
    let n = 0;
    const out = (await importPack(pack, library, ['', 'Rocks', 'Trees/Oak'], { onProgress: () => n++, cancelled: () => n >= 2 })).files;
    expect(out).toHaveLength(2);
    expect(fs.readdirSync(path.join(library, 'assets/objects')).filter((f) => f.includes('tmp'))).toEqual([]);
  });

  it('refuses folders that were not in the scan', async () => {
    await expect(importPack(pack, library, ['../'], { onProgress: () => undefined, cancelled: () => false })).rejects.toThrow();
    await expect(importPack(pack, library, ['escape'], { onProgress: () => undefined, cancelled: () => false })).rejects.toThrow();
  });
});

describe('volumes without hard links (exFAT, FAT, network shares)', () => {
  it('imports by renaming the copy instead; nothing half or hidden is left', async () => {
    const spy = vi.spyOn(fs.promises, 'link').mockRejectedValue(Object.assign(new Error('not supported'), { code: 'ENOTSUP' }));
    try {
      const src = path.join(tmp, 'tree.png');
      fs.writeFileSync(src, PNG);
      expect(await addFileToLibrary(library, src)).toEqual({ name: 'assets/objects/tree.png', reused: false });
      expect(await addBytesToLibrary(library, 'rock.webp', new Uint8Array([...PNG, 7]))).toEqual({ name: 'assets/objects/rock.webp', reused: false });
      expect(fs.readdirSync(path.join(library, 'assets/objects')).sort()).toEqual(['rock.webp', 'tree.png']);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('a pack import that fails part-way', () => {
  it('returns the files copied so far and names the one that failed', async () => {
    const pack = path.join(tmp, 'P');
    fs.mkdirSync(pack);
    fs.writeFileSync(path.join(pack, 'a.png'), Buffer.concat([PNG, Buffer.from('a')]));
    fs.writeFileSync(path.join(pack, 'b.png'), Buffer.concat([PNG, Buffer.from('b')]));
    const real = fs.promises.copyFile;
    const spy = vi.spyOn(fs.promises, 'copyFile').mockImplementation(async (from, to, mode) => {
      if (String(from).endsWith('b.png')) throw new Error('disk full');
      return real(from, to, mode);
    });
    try {
      const r = await importPack(pack, library, [''], { onProgress: () => undefined, cancelled: () => false });
      expect(r.files.map((f) => f.name)).toEqual(['assets/objects/a.png']);
      expect(r.failed).toBe('b.png');
      expect(fs.readdirSync(path.join(library, 'assets/objects'))).toEqual(['a.png']);
    } finally {
      spy.mockRestore();
    }
  });
});
