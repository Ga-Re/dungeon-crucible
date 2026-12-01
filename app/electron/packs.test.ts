// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installStarterFiles, isPackFile, packFolderRefusal, PackRegistry, scanPackFolder } from './packs';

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
    // Only pictures and videos, nothing hidden, are served from an added folder.
    touch('drive/d&d/campaign.dm.json');
    expect(reg.allows(path.join(tmp, 'drive/d&d/campaign.dm.json'))).toBe(false);
    expect(reg.allows(path.join(tmp, 'drive/d&d/.secret/x.png'))).toBe(false);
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
    touch('library/packs/Grundset/textures/walls/brick/brick.webp', 'mine');
    const data = new Uint8Array([1, 2, 3]);
    const written = await installStarterFiles(pack, [{ path: 'textures/walls/brick/brick.webp', data }, { path: 'textures/terrain/temperate/temperate-grass.1.webp', data }]);
    expect(written).toEqual(['textures/terrain/temperate/temperate-grass.1.webp']);
    expect(fs.readFileSync(path.join(pack, 'textures/walls/brick/brick.webp'), 'utf8')).toBe('mine');
    expect([...fs.readFileSync(path.join(pack, 'textures/terrain/temperate/temperate-grass.1.webp'))]).toEqual([1, 2, 3]);
    // Written aside and linked in: no temporary file is left.
    expect(fs.readdirSync(path.join(pack, 'textures/terrain/temperate'))).toEqual(['temperate-grass.1.webp']);
  });

  it('refuses anything but a starter file’s path (by kind and subkind, DC-173)', async () => {
    const pack = path.join(tmp, 'library/packs/Grundset');
    const data = new Uint8Array([1]);
    for (const p of ['../evil.webp', 'textures/walls/../../evil.webp', 'textures/walls/x/../../../evil.webp', '/abs.webp', 'textures/walls/x/a.png', 'textures/other/x/a.webp', 'textures/walls/X/a.webp', 'walls/brick.webp']) {
      await expect(installStarterFiles(pack, [{ path: p, data }])).rejects.toThrow();
    }
    expect(fs.existsSync(path.join(tmp, 'library/evil.webp'))).toBe(false);
  });
});

describe('what may be a pack folder', () => {
  it('no drive root, nothing holding the root folder or the app data, nothing inside the root folder, a name valid everywhere', () => {
    const root = path.join(tmp, 'Docs/Dungeon Crucible');
    const appData = path.join(tmp, 'AppData/dc');
    expect(packFolderRefusal(path.parse(tmp).root, root, appData)).toBe('drive');
    expect(packFolderRefusal(path.join(tmp, 'Docs'), root, appData)).toBe('containsRoot');
    expect(packFolderRefusal(path.join(tmp, 'AppData'), root, appData)).toBe('containsAppData');
    expect(packFolderRefusal(path.join(root, 'library/x'), root, appData)).toBe('insideRoot');
    expect(packFolderRefusal(path.join(tmp, 'Packs/a:b'), root, appData)).toBe('badName');
    expect(packFolderRefusal(path.join(tmp, 'Packs/.hidden'), root, appData)).toBe('badName');
    expect(packFolderRefusal(path.join(tmp, 'Packs/d&d'), root, appData)).toBeNull();
  });

  it('pack files: pictures, videos and sounds only (DC-173), no hidden part', () => {
    expect(isPackFile('Textures/Wood/w.webp')).toBe(true);
    expect(isPackFile('a/b.MP4')).toBe(true);
    expect(isPackFile('audio/ambient/wind.ogg')).toBe(true);
    for (const p of ['notes.txt', 'campaigns/c/campaign.dm.json', 'assets/x/asset.json', '.hidden/x.png', 'a/.x.png', '../x.png', 'a/.x.ogg']) expect(isPackFile(p)).toBe(false);
  });

  it('a pack.json that is a link or too large is not read', async () => {
    touch('outside/pack.json', '{"secret":1}');
    fs.mkdirSync(path.join(tmp, 'p1'));
    fs.symlinkSync(path.join(tmp, 'outside/pack.json'), path.join(tmp, 'p1/pack.json'));
    expect((await scanPackFolder(path.join(tmp, 'p1'))).manifest).toBeNull();
    touch('p2/pack.json', 'x'.repeat(1024 * 1024 + 1));
    expect((await scanPackFolder(path.join(tmp, 'p2'))).manifest).toBeNull();
  });
});
