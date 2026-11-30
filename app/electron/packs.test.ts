// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installStarterFiles, PackRegistry, scanPackFolder } from './packs';

/** Packs (E-102): scanning, the folders added on a device, the starter set. In a temporary folder. */
let tmp = '';
beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dc-packs-')));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const touch = (rel: string, content = 'x') => {
  const p = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
};

describe('scanning a pack', () => {
  it('lists its pictures and videos in any depth, sorted; hidden entries, links and other files are left out; brings its pack.json', async () => {
    touch('pack/Textures/Wood/planks.webp');
    touch('pack/Textures/Wood/planks.png');
    touch('pack/a.JPG');
    touch('pack/River.webm');
    touch('pack/notes.txt');
    touch('pack/.DS_Store');
    touch('pack/.hidden/x.png');
    touch('pack/pack.json', '{"name":"P"}');
    touch('outside/secret.png');
    fs.symlinkSync(path.join(tmp, 'outside'), path.join(tmp, 'pack/link'));
    const scan = await scanPackFolder(path.join(tmp, 'pack'));
    expect(scan.files).toEqual(['River.webm', 'Textures/Wood/planks.png', 'Textures/Wood/planks.webp', 'a.JPG']);
    expect(scan.manifest).toBe('{"name":"P"}');
  });

  it('a folder that is not there has nothing', async () => {
    expect(await scanPackFolder(path.join(tmp, 'none'))).toEqual({ files: [], manifest: null });
  });
});

describe('pack folders added on this device', () => {
  it('kept by real path, served only inside them, removable; survives a restart', async () => {
    touch('drive/d&d/x.png');
    fs.symlinkSync(path.join(tmp, 'drive'), path.join(tmp, 'alias'));
    const file = path.join(tmp, 'userData/packs.json');
    const reg = new PackRegistry(file);
    await reg.load();
    expect(await reg.add(path.join(tmp, 'alias/d&d'))).toBe(true);
    expect(await reg.add(path.join(tmp, 'drive/d&d/x.png'))).toBe(false);
    expect(reg.list()).toEqual([path.join(tmp, 'drive/d&d')]);
    expect(reg.allows(path.join(tmp, 'drive/d&d/x.png'))).toBe(true);
    expect(reg.allows(path.join(tmp, 'drive/other.png'))).toBe(false);
    const again = new PackRegistry(file);
    await again.load();
    expect(again.list()).toEqual(reg.list());
    await again.remove(path.join(tmp, 'drive/d&d'));
    expect(again.allows(path.join(tmp, 'drive/d&d/x.png'))).toBe(false);
  });
});

describe('the starter set', () => {
  it('writes the files the pack does not have, never over one that is there', async () => {
    const pack = path.join(tmp, 'library/packs/Grundset');
    touch('library/packs/Grundset/walls/brick.webp', 'mine');
    const data = new Uint8Array([1, 2, 3]);
    const written = await installStarterFiles(pack, [{ path: 'walls/brick.webp', data }, { path: 'terrain/temperate-grass.1.webp', data }]);
    expect(written).toEqual(['terrain/temperate-grass.1.webp']);
    expect(fs.readFileSync(path.join(pack, 'walls/brick.webp'), 'utf8')).toBe('mine');
    expect([...fs.readFileSync(path.join(pack, 'terrain/temperate-grass.1.webp'))]).toEqual([1, 2, 3]);
  });

  it('refuses anything but a starter file’s path', async () => {
    const pack = path.join(tmp, 'library/packs/Grundset');
    const data = new Uint8Array([1]);
    for (const p of ['../evil.webp', 'walls/../../evil.webp', '/abs.webp', 'walls/x.png', 'other/x.webp', 'walls/X.webp']) {
      await expect(installStarterFiles(pack, [{ path: p, data }])).rejects.toThrow();
    }
    expect(fs.existsSync(path.join(tmp, 'library/evil.webp'))).toBe(false);
  });
});
