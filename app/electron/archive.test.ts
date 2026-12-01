import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import yazl from 'yazl';
import { ARCHIVE_LIMITS, ArchiveError, importArchive, planExtraction, writeArchive, type ArchiveEntryInfo } from './archive';

const f = (fileName: string, uncompressedSize = 10, mode = 0o100644): ArchiveEntryInfo => ({ fileName, uncompressedSize, mode });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof ArchiveError ? e.code : String(e);
  }
  return 'ok';
};

describe('planExtraction', () => {
  it('reads the campaign/ + library/ layout; library files are flat', () => {
    const p = planExtraction([f('campaign/campaign.dm.json'), f('campaign/scenes/a.scene.json'), f('library/krypta.webp'), f('library/krypta.webp.dm.json'), f('library/deep/x.png'), f('.DS_Store')]);
    expect([...p.campaign.values()]).toEqual(['campaign.dm.json', 'scenes/a.scene.json']);
    expect([...p.library.values()]).toEqual(['krypta.webp', 'krypta.webp.dm.json']);
  });

  it('takes maps as their folders (E-104): the map file and the map\'s own files, at any depth – nothing else, and no folder without a map file', () => {
    const p = planExtraction([
      f('campaign/campaign.dm.json'), f('library/maps/dungeons/Crypt/map.json'), f('library/maps/dungeons/Crypt/eg.ground.webp'), f('library/maps/dungeons/Crypt/eg.weights.png'),
      f('library/maps/dungeons/Crypt/og.render.webp'), f('library/maps/regions/north/Coast/map.json'),
      // Left out: other files of a map's folder, a folder without a map file, hidden folders, other folders of the library.
      f('library/maps/dungeons/Crypt/notes.txt'), f('library/maps/dungeons/Crypt/eg.render.png'), f('library/maps/dungeons/Loose/eg.ground.png'), f('library/maps/.x/Crypt/map.json'), f('library/deep/x.png'),
    ]);
    expect([...p.maps.values()].map((m) => `${m.dir}/${m.file}`)).toEqual([
      'library/maps/dungeons/Crypt/map.json', 'library/maps/dungeons/Crypt/eg.ground.webp', 'library/maps/dungeons/Crypt/eg.weights.png', 'library/maps/dungeons/Crypt/og.render.webp',
      'library/maps/regions/north/Coast/map.json',
    ]);
    expect(p.library.size).toBe(0);
  });

  it('reads older archives (campaign at the top or in one folder) as campaign-only', () => {
    expect([...planExtraction([f('campaign.dm.json'), f('maps/a.webp')]).campaign.values()]).toEqual(['campaign.dm.json', 'maps/a.webp']);
    const nested = planExtraction([f('Ashes/campaign.dm.json'), f('Ashes/notes.md')]);
    expect([...nested.campaign.values()]).toEqual(['campaign.dm.json', 'notes.md']);
    expect(nested.library.size).toBe(0);
  });

  it('refuses archives without a campaign, unsafe paths, links, and oversize archives', () => {
    expect(code(() => planExtraction([f('notes.md')]))).toBe('notCampaign');
    expect(code(() => planExtraction([f('A/campaign.dm.json'), f('B/x.md')]))).toBe('notCampaign');
    for (const bad of ['../evil.sh', 'campaign/../../evil', '/etc/passwd', 'C:\\Windows\\x', 'library\\..\\..\\x']) {
      expect(code(() => planExtraction([f('campaign/campaign.dm.json'), f(bad)]))).toBe('unsafe');
    }
    expect(code(() => planExtraction([f('campaign/campaign.dm.json'), f('campaign/link', 10, 0o120777)]))).toBe('unsafe');
    expect(code(() => planExtraction([f('campaign/campaign.dm.json'), f('library/big.mp4', ARCHIVE_LIMITS.maxBytes)]))).toBe('tooLarge');
    expect(code(() => planExtraction(Array.from({ length: ARCHIVE_LIMITS.maxEntries + 1 }, (_, i) => f(`x/${i}`))))).toBe('tooLarge');
  });
});

describe('writeArchive / importArchive', () => {
  let dir: string;
  let root: string;
  beforeEach(async () => {
    dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dc-archive-'));
    root = path.join(dir, 'root');
    await fs.promises.mkdir(path.join(root, 'library'), { recursive: true });
    await fs.promises.mkdir(path.join(root, 'campaigns'), { recursive: true });
  });
  afterEach(async () => {
    await fs.promises.rm(dir, { recursive: true, force: true });
  });

  const write = (rel: string, content: string | Buffer) => {
    const file = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  const read = (rel: string) => fs.readFileSync(path.join(root, ...rel.split('/')), 'utf8');

  const CRYPT = 'library/maps/dungeons/Crypt';
  const mapFile = (extra: object = {}) => JSON.stringify({ kind: 'map', id: 'map-crypt', name: 'Crypt', storeys: [{ id: 'eg', ground: { media: { file: 'eg.ground.webp' } } }], ...extra });
  function campaign(): void {
    write('campaigns/ashes/campaign.dm.json', JSON.stringify({ kind: 'campaign', name: 'Ashes of Vhal' }));
    write('campaigns/ashes/scenes/crypt.scene.json', JSON.stringify({ kind: 'scene', mapSidecar: `${CRYPT}/map.json`, ambience: [{ path: 'library/wind.ogg', volume: 1 }] }));
    write('campaigns/ashes/.DS_Store', 'junk');
    write(`${CRYPT}/map.json`, mapFile());
    write(`${CRYPT}/eg.ground.webp`, Buffer.alloc(3000, 1));
    write(`${CRYPT}/eg.weights.png`, 'paint');
    write(`${CRYPT}/notes.txt`, 'not the map\'s');
    write('library/wind.ogg', Buffer.alloc(100, 2));
    write('library/wind.ogg.dm.json', JSON.stringify({ kind: 'asset', name: 'Wind' }));
  }
  const exportAll = async (zip: string, files = [`${CRYPT}/map.json`, 'library/wind.ogg']) => writeArchive(path.join(root, 'campaigns/ashes'), root, files, zip);
  /** Another root folder to import into. */
  function otherRoot(): { root: string; write: (rel: string, content: string | Buffer) => void; read: (rel: string) => string; list: (rel: string) => string[] } {
    const other = path.join(dir, 'other');
    fs.mkdirSync(path.join(other, 'library'), { recursive: true });
    const at = (rel: string) => path.join(other, ...rel.split('/'));
    return {
      root: other,
      write: (rel, content) => {
        fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
        fs.writeFileSync(at(rel), content);
      },
      read: (rel) => fs.readFileSync(at(rel), 'utf8'),
      list: (rel) => fs.readdirSync(at(rel)).sort(),
    };
  }

  it('exports with the maps and library files a campaign uses and imports into another root: same content is not copied twice', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    // The campaign's two files, the map's three (not the notes), the sound with its sidecar.
    expect(await exportAll(zip)).toBe(7);
    // Into the same root: the campaign gets a free folder name, the map and the sound are reused.
    const r = await importArchive(zip, root);
    expect(r.slug).toBe('ashes-of-vhal');
    expect(r.library).toEqual({ added: 0, reused: 2, renamed: 0, kept: 0 });
    expect(JSON.parse(read('campaigns/ashes-of-vhal/scenes/crypt.scene.json')).mapSidecar).toBe(`${CRYPT}/map.json`);
    expect(fs.existsSync(path.join(root, 'campaigns/ashes-of-vhal/.DS_Store'))).toBe(false);
    // A second import of the same archive: another free folder name.
    expect((await importArchive(zip, root)).slug).toBe('ashes-of-vhal-2');
    expect(fs.readdirSync(root).filter((n) => n.startsWith('.import'))).toEqual([]);
    // Into an empty root: the map comes as its folder, with its own files only.
    const o = otherRoot();
    expect((await importArchive(zip, o.root)).library).toEqual({ added: 2, reused: 0, renamed: 0, kept: 0 });
    expect(o.list(CRYPT)).toEqual(['eg.ground.webp', 'eg.weights.png', 'map.json']);
    expect(o.read(`${CRYPT}/eg.weights.png`)).toBe('paint');
    expect(o.list('library').filter((n) => n !== 'maps')).toEqual(['wind.ogg', 'wind.ogg.dm.json']);
  });

  it('a library file with the same name but other content is renamed and the campaign follows it', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    await exportAll(zip);
    const o = otherRoot();
    o.write('library/wind.ogg', Buffer.alloc(10, 9));
    o.write('library/wind.ogg.dm.json', '{"theirs":true}');
    const r = await importArchive(zip, o.root);
    expect(r.library).toEqual({ added: 1, reused: 0, renamed: 1, kept: 0 });
    expect(o.list('library').filter((n) => n !== 'maps')).toEqual(['wind-2.ogg', 'wind-2.ogg.dm.json', 'wind.ogg', 'wind.ogg.dm.json']);
    expect(o.read('library/wind.ogg.dm.json')).toBe('{"theirs":true}');
    const scene = JSON.parse(o.read(`campaigns/${r.slug}/scenes/crypt.scene.json`));
    expect(scene.ambience[0].path).toBe('library/wind-2.ogg');
    expect(scene.mapSidecar).toBe(`${CRYPT}/map.json`);
  });

  it('a map folder of the same name but other content: the map comes in under a free name with a new id, the library keeps its own, the campaign follows', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    await exportAll(zip);
    const o = otherRoot();
    // Their own Crypt: the same map edited elsewhere (same id), painted differently.
    o.write(`${CRYPT}/map.json`, mapFile({ name: 'Their crypt' }));
    o.write(`${CRYPT}/eg.weights.png`, 'their paint');
    const r = await importArchive(zip, o.root);
    expect(r.library).toMatchObject({ added: 1, renamed: 1 });
    expect(JSON.parse(o.read(`${CRYPT}/map.json`))).toMatchObject({ id: 'map-crypt', name: 'Their crypt' });
    expect(o.read(`${CRYPT}/eg.weights.png`)).toBe('their paint');
    const come = JSON.parse(o.read(`${CRYPT} 2/map.json`));
    expect(come.name).toBe('Crypt');
    expect(come.id).toMatch(/^map-[a-f0-9]{8}$/);
    expect(o.read(`${CRYPT} 2/eg.weights.png`)).toBe('paint');
    expect(JSON.parse(o.read(`campaigns/${r.slug}/scenes/crypt.scene.json`)).mapSidecar).toBe(`${CRYPT} 2/map.json`);
  });

  it('several maps on one picture: the map the picture lies with comes along, and a new id of it is followed', async () => {
    campaign();
    const NIGHT = 'library/maps/dungeons/Crypt at night';
    write(`${NIGHT}/map.json`, JSON.stringify({ kind: 'map', id: 'map-night', name: 'Night', storeys: [{ id: 'eg', ground: { media: { map: 'map-crypt', file: 'eg.ground.webp' } } }] }));
    const zip = path.join(dir, 'ashes.zip');
    await exportAll(zip, [`${NIGHT}/map.json`, `${CRYPT}/map.json`]);
    const o = otherRoot();
    o.write(`${CRYPT}/map.json`, mapFile({ name: 'Their crypt' }));
    await importArchive(zip, o.root);
    const crypt = JSON.parse(o.read(`${CRYPT} 2/map.json`));
    expect(JSON.parse(o.read(`${NIGHT}/map.json`)).storeys[0].ground.media).toEqual({ map: crypt.id, file: 'eg.ground.webp' });
    // Its own id stays; their crypt is untouched.
    expect(JSON.parse(o.read(`${NIGHT}/map.json`)).id).toBe('map-night');
    expect(JSON.parse(o.read(`${CRYPT}/map.json`)).id).toBe('map-crypt');
  });

  it('a map the library has in another folder (same id, same content) is that map: not copied, the campaign follows', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    await exportAll(zip);
    const o = otherRoot();
    const MOVED = 'library/maps/regions/old/Crypt of Vhal';
    for (const name of ['map.json', 'eg.ground.webp', 'eg.weights.png']) o.write(`${MOVED}/${name}`, fs.readFileSync(path.join(root, ...CRYPT.split('/'), name)));
    const r = await importArchive(zip, o.root);
    expect(r.library).toMatchObject({ reused: 1 });
    expect(fs.existsSync(path.join(o.root, ...CRYPT.split('/')))).toBe(false);
    expect(JSON.parse(o.read(`campaigns/${r.slug}/scenes/crypt.scene.json`)).mapSidecar).toBe(`${MOVED}/map.json`);
  });

  it('a map folder reached through a link is not packed', async () => {
    campaign();
    const outside = path.join(dir, 'outside');
    fs.mkdirSync(path.join(outside, 'Secret'), { recursive: true });
    fs.writeFileSync(path.join(outside, 'Secret', 'map.json'), '{"secret":true}');
    fs.symlinkSync(outside, path.join(root, 'library/maps/linked'));
    const zip = path.join(dir, 'ashes.zip');
    // Only the campaign's two files: nothing of the linked folder.
    expect(await exportAll(zip, ['library/maps/linked/Secret/map.json'])).toBe(2);
  });

  it('nothing is put through a linked folder out of the root', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    await exportAll(zip);
    const o = otherRoot();
    const outside = path.join(dir, 'outside');
    fs.mkdirSync(outside);
    fs.mkdirSync(path.join(o.root, 'library/maps'), { recursive: true });
    fs.symlinkSync(outside, path.join(o.root, 'library/maps/dungeons'));
    await expect(importArchive(zip, o.root)).rejects.toThrow();
    expect(fs.readdirSync(outside)).toEqual([]);
  });

  it('campaign-only export leaves the library out; older archives still import', async () => {
    campaign();
    const zip = path.join(dir, 'only.zip');
    expect(await writeArchive(path.join(root, 'campaigns/ashes'), root, [], zip)).toBe(2);
    const legacy = path.join(dir, 'legacy.zip');
    const z = new yazl.ZipFile();
    z.addBuffer(Buffer.from(JSON.stringify({ kind: 'campaign', name: 'Old One' })), 'Old One/campaign.dm.json');
    z.end();
    await new Promise<void>((res) => z.outputStream.pipe(fs.createWriteStream(legacy)).on('close', () => res()));
    expect((await importArchive(legacy, root)).slug).toBe('old-one');
  });
});
