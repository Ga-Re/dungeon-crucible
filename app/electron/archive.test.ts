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
  it('reads the campaign/ + library/ layout: files at their paths among assets, sounds and handouts, files at the top (creatures)', () => {
    const p = planExtraction([f('campaign/campaign.dm.json'), f('campaign/scenes/a.scene.json'), f('library/audio/ambient/wind.ogg'), f('library/assets/objects/fass.webp'), f('library/assets/objects/fass.webp.dm.json'), f('library/ghoul.creature.json'), f('library/packs/P/x.png'), f('library/deep/x.png'), f('library/assets/.hidden/x.png'), f('.DS_Store')]);
    expect([...p.campaign.values()]).toEqual(['campaign.dm.json', 'scenes/a.scene.json']);
    expect([...p.library.values()]).toEqual(['audio/ambient/wind.ogg', 'assets/objects/fass.webp', 'assets/objects/fass.webp.dm.json', 'ghoul.creature.json']);
    // Creatures, characters and players (DC-171): their main files and pictures only.
    const things = planExtraction([f('campaign/campaign.dm.json'), f('library/creatures/monsters/ghul/creature.json'), f('library/creatures/monsters/ghul/token.webp'), f('library/creatures/monsters/ghul/notes.txt'), f('library/players/anna/player.json'), f('library/players/anna/lyra/character.json'), f('library/players/anna/lyra/portrait.png'), f('library/players/x.json')]);
    expect([...things.library.values()]).toEqual(['creatures/monsters/ghul/creature.json', 'creatures/monsters/ghul/token.webp', 'players/anna/player.json', 'players/anna/lyra/character.json', 'players/anna/lyra/portrait.png']);
  });

  it('takes a map folder\'s own files (fixed names only, E-106)', () => {
    const p = planExtraction([f('campaign/campaign.dm.json'), f('library/maps/dungeons/turm/map.json'), f('library/maps/dungeons/turm/eg.ground.webp'), f('library/maps/dungeons/turm/eg.weights.png'), f('library/maps/dungeons/turm/eg.render.webp'), f('library/maps/dungeons/turm/notes.txt'), f('library/maps/.x/map.json'), f('library/maps/Big/map.json')]);
    expect([...p.mapData.values()]).toEqual(['map.json', 'eg.ground.webp', 'eg.weights.png', 'eg.render.webp'].map((file) => ({ map: 'maps/dungeons/turm', file })));
    expect(p.library.size).toBe(0);
    // Larger than any weights file may be: left out; a picture may be large.
    expect(planExtraction([f('campaign/campaign.dm.json'), f('library/maps/turm/eg.weights.png', 200 * 1024 ** 2)]).mapData.size).toBe(0);
    expect(planExtraction([f('campaign/campaign.dm.json'), f('library/maps/turm/eg.ground.mp4', 2 * 1024 ** 3)]).mapData.size).toBe(1);
    // A map inside another map's folder is not taken.
    const nested = planExtraction([f('campaign/campaign.dm.json'), f('library/maps/a/map.json'), f('library/maps/a/b/map.json')]);
    expect([...nested.mapData.values()]).toEqual([{ map: 'maps/a', file: 'map.json' }]);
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

  const CRYPT = 'library/maps/dungeons/crypt';
  const map = (name: string, resource = 'eg.ground.webp') => JSON.stringify({ kind: 'map', name, storeys: [{ id: 'eg', ground: { media: { resource } } }] });

  function campaign(): void {
    write('campaigns/ashes/campaign.dm.json', JSON.stringify({ kind: 'campaign', name: 'Ashes of Vhal' }));
    write('campaigns/ashes/scenes/crypt.scene.json', JSON.stringify({ kind: 'scene', map: `${CRYPT}/map.json`, ambience: [{ path: 'library/audio/ambient/wind.ogg', volume: 1 }] }));
    write('campaigns/ashes/.DS_Store', 'junk');
    write(`${CRYPT}/map.json`, map('Crypt'));
    write(`${CRYPT}/eg.ground.webp`, Buffer.alloc(3000, 1));
    write('library/audio/ambient/wind.ogg', Buffer.alloc(100, 2));
  }
  const USED = ['maps/dungeons/crypt', 'audio/ambient/wind.ogg'];
  /** Another root folder, its library holding `files`. */
  function otherRoot(files: Record<string, string | Buffer>): string {
    const other = path.join(dir, 'other');
    for (const [rel, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(other, rel)), { recursive: true });
      fs.writeFileSync(path.join(other, rel), content);
    }
    fs.mkdirSync(path.join(other, 'library'), { recursive: true });
    return other;
  }

  it('exports with the files and map folders used and imports into another root: same content is not copied twice', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    expect(await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), USED, zip)).toBe(5);
    // Into the same root: the campaign gets a free folder name, the library files and the map are reused.
    const r = await importArchive(zip, root);
    expect(r.slug).toBe('ashes-of-vhal');
    expect(r.library).toEqual({ added: 0, reused: 2, renamed: 0, kept: 0 });
    expect(JSON.parse(read('campaigns/ashes-of-vhal/scenes/crypt.scene.json')).map).toBe(`${CRYPT}/map.json`);
    expect(fs.existsSync(path.join(root, 'campaigns/ashes-of-vhal/.DS_Store'))).toBe(false);
    // A second import of the same archive: another free folder name.
    expect((await importArchive(zip, root)).slug).toBe('ashes-of-vhal-2');
    expect(fs.readdirSync(root).filter((n) => n.startsWith('.import'))).toEqual([]);
    // Into an empty root: everything at its place.
    const empty = otherRoot({});
    expect((await importArchive(zip, empty)).library).toEqual({ added: 2, reused: 0, renamed: 0, kept: 0 });
    expect(fs.readdirSync(path.join(empty, CRYPT)).sort()).toEqual(['eg.ground.webp', 'map.json']);
    expect(fs.existsSync(path.join(empty, 'library/audio/ambient/wind.ogg'))).toBe(true);
  });

  it('a file or map with the same path but other content is renamed and the campaign follows it', async () => {
    campaign();
    const zip = path.join(dir, 'ashes.zip');
    await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), USED, zip);
    const other = otherRoot({ [`${CRYPT}/map.json`]: '{"theirs":true}', 'library/audio/ambient/wind.ogg': 'their wind' });
    const r = await importArchive(zip, other);
    expect(r.library).toEqual({ added: 0, reused: 0, renamed: 2, kept: 0 });
    expect(fs.readFileSync(path.join(other, `${CRYPT}/map.json`), 'utf8')).toBe('{"theirs":true}');
    expect(fs.readdirSync(path.join(other, `${CRYPT}-2`)).sort()).toEqual(['eg.ground.webp', 'map.json']);
    const scene = JSON.parse(fs.readFileSync(path.join(other, 'campaigns', r.slug, 'scenes/crypt.scene.json'), 'utf8'));
    expect(scene.map).toBe(`${CRYPT}-2/map.json`);
    expect(scene.ambience[0].path).toBe('library/audio/ambient/wind-2.ogg');
  });

  it('a map on another map\'s picture (E-32) follows that map where it is renamed; a different map of its name is renamed', async () => {
    campaign();
    const CELLAR = 'library/maps/dungeons/cellar';
    write(`${CELLAR}/map.json`, map('Cellar', `${CRYPT}/eg.ground.webp`));
    write('campaigns/ashes/scenes/cellar.scene.json', JSON.stringify({ kind: 'scene', map: `${CELLAR}/map.json` }));
    const zip = path.join(dir, 'ashes.zip');
    await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), [...USED, 'maps/dungeons/cellar'], zip);
    const other = otherRoot({ [`${CRYPT}/map.json`]: '{"theirs":true}', [`${CELLAR}/map.json`]: '{"theirs":true}' });
    const r = await importArchive(zip, other);
    expect(r.library).toMatchObject({ renamed: 2 });
    const cellar = JSON.parse(fs.readFileSync(path.join(other, `${CELLAR}-2/map.json`), 'utf8'));
    expect(cellar.storeys[0].ground.media.resource).toBe(`${CRYPT}-2/eg.ground.webp`);
    const scene = JSON.parse(fs.readFileSync(path.join(other, 'campaigns', r.slug, 'scenes/cellar.scene.json'), 'utf8'));
    expect(scene.map).toBe(`${CELLAR}-2/map.json`);
  });

  it('a map and its copy named -2 come in beside a different map of the first name: each gets its own folder', async () => {
    campaign();
    const COPY = `${CRYPT}-2`;
    write(`${COPY}/map.json`, map('Crypt by night', `${CRYPT}/eg.ground.webp`));
    write('campaigns/ashes/scenes/night.scene.json', JSON.stringify({ kind: 'scene', map: `${COPY}/map.json` }));
    const zip = path.join(dir, 'ashes.zip');
    await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), [...USED, 'maps/dungeons/crypt-2'], zip);
    const other = otherRoot({ [`${CRYPT}/map.json`]: '{"theirs":true}' });
    const r = await importArchive(zip, other);
    expect(fs.readFileSync(path.join(other, `${CRYPT}/map.json`), 'utf8')).toBe('{"theirs":true}');
    // The copy keeps its folder; the first map takes a free one, and the copy follows its picture there.
    expect(JSON.parse(fs.readFileSync(path.join(other, `${COPY}/map.json`), 'utf8')).storeys[0].ground.media.resource).toBe(`${CRYPT}-3/eg.ground.webp`);
    expect(fs.readdirSync(path.join(other, `${CRYPT}-3`)).sort()).toEqual(['eg.ground.webp', 'map.json']);
    const scene = (n: string) => JSON.parse(fs.readFileSync(path.join(other, 'campaigns', r.slug, `scenes/${n}.scene.json`), 'utf8')).map;
    expect(scene('crypt')).toBe(`${CRYPT}-3/map.json`);
    expect(scene('night')).toBe(`${COPY}/map.json`);
  });

  it('a renamed map with an id gets one of its own; references by id to it follow (E-107)', async () => {
    campaign();
    write(`${CRYPT}/map.json`, JSON.stringify({ ...JSON.parse(map('Crypt')), id: 'l-crypt' }));
    write('campaigns/ashes/scenes/crypt.scene.json', JSON.stringify({ kind: 'scene', map: { id: 'l-crypt', path: `${CRYPT}/map.json` }, ambience: [{ path: { id: 'l-wind', path: 'library/audio/ambient/wind.ogg' }, volume: 1 }] }));
    const zip = path.join(dir, 'ashes.zip');
    await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), USED, zip);
    // The library has an older version of the same map: the same id, other content.
    const other = otherRoot({ [`${CRYPT}/map.json`]: JSON.stringify({ kind: 'map', name: 'Crypt (old)', id: 'l-crypt' }) });
    const r = await importArchive(zip, other);
    const newId = JSON.parse(fs.readFileSync(path.join(other, `${CRYPT}-2/map.json`), 'utf8')).id;
    expect(newId).toMatch(/^l-/);
    expect(newId).not.toBe('l-crypt');
    expect(JSON.parse(fs.readFileSync(path.join(other, `${CRYPT}/map.json`), 'utf8')).id).toBe('l-crypt');
    const scene = JSON.parse(fs.readFileSync(path.join(other, 'campaigns', r.slug, 'scenes/crypt.scene.json'), 'utf8'));
    expect(scene.map).toEqual({ id: newId, path: `${CRYPT}-2/map.json` });
    // Not renamed: as it was.
    expect(scene.ambience[0].path).toEqual({ id: 'l-wind', path: 'library/audio/ambient/wind.ogg' });
  });

  it('a copy that comes before its renamed original follows it with the original\'s new id', async () => {
    const ORIG = 'library/maps/z-orig';
    const COPY = 'library/maps/a-copy';
    write('campaigns/ashes/campaign.dm.json', JSON.stringify({ kind: 'campaign', name: 'Ashes' }));
    write('campaigns/ashes/scenes/s.scene.json', JSON.stringify({ kind: 'scene', map: { id: 'l-copy', path: `${COPY}/map.json` } }));
    write(`${ORIG}/map.json`, JSON.stringify({ ...JSON.parse(map('Orig')), id: 'l-orig' }));
    write(`${ORIG}/eg.ground.webp`, Buffer.alloc(10, 3));
    write(`${COPY}/map.json`, JSON.stringify({ ...JSON.parse(map('Copy', { id: 'l-orig', path: `${ORIG}/eg.ground.webp` } as unknown as string)), id: 'l-copy' }));
    const zip = path.join(dir, 'ashes.zip');
    await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), ['maps/a-copy', 'maps/z-orig'], zip);
    const other = otherRoot({ [`${ORIG}/map.json`]: JSON.stringify({ kind: 'map', name: 'Theirs', id: 'l-orig' }), [`${COPY}/map.json`]: JSON.stringify({ kind: 'map', name: 'Theirs too', id: 'l-copy' }) });
    await importArchive(zip, other);
    const origId = JSON.parse(fs.readFileSync(path.join(other, `${ORIG}-2/map.json`), 'utf8')).id;
    const copy = JSON.parse(fs.readFileSync(path.join(other, `${COPY}-2/map.json`), 'utf8'));
    expect(origId).not.toBe('l-orig');
    expect(copy.storeys[0].ground.media.resource).toEqual({ id: origId, path: `${ORIG}-2/eg.ground.webp` });
  });

  it('a map\'s painted ground and storey pictures come along with its folder; files not its own stay', async () => {
    campaign();
    write(`${CRYPT}/eg.weights.png`, 'crypt paint');
    write(`${CRYPT}/eg.render.webp`, 'crypt picture');
    write(`${CRYPT}/stray.txt`, 'not ours');
    const zip = path.join(dir, 'ashes.zip');
    expect(await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), USED, zip)).toBe(7);
    const other = otherRoot({});
    await importArchive(zip, other);
    expect(fs.readdirSync(path.join(other, CRYPT)).sort()).toEqual(['eg.ground.webp', 'eg.render.webp', 'eg.weights.png', 'map.json']);
  });

  it('the same map painted differently is another map: it comes in renamed, the library keeps its own', async () => {
    campaign();
    write(`${CRYPT}/eg.weights.png`, 'new paint');
    const zip = path.join(dir, 'ashes.zip');
    await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), ['maps/dungeons/crypt'], zip);
    // Into the same root: identical, reused.
    expect((await importArchive(zip, root)).library).toMatchObject({ reused: 1, renamed: 0 });
    const other = otherRoot({ [`${CRYPT}/map.json`]: map('Crypt'), [`${CRYPT}/eg.ground.webp`]: Buffer.alloc(3000, 1), [`${CRYPT}/eg.weights.png`]: 'old paint' });
    expect((await importArchive(zip, other)).library).toMatchObject({ renamed: 1 });
    expect(fs.readFileSync(path.join(other, `${CRYPT}/eg.weights.png`), 'utf8')).toBe('old paint');
    expect(fs.readFileSync(path.join(other, `${CRYPT}-2/eg.weights.png`), 'utf8')).toBe('new paint');
  });

  it('exports nothing outside the library: no parent paths, no hidden ones', async () => {
    campaign();
    write('secret.txt', 'x');
    const zip = path.join(dir, 'ashes.zip');
    expect(await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), ['../secret.txt', '.hidden', 'maps/../../secret.txt'], zip)).toBe(2);
  });

  it('campaign-only export leaves the library out; older archives still import', async () => {
    campaign();
    const zip = path.join(dir, 'only.zip');
    expect(await writeArchive(path.join(root, 'campaigns/ashes'), path.join(root, 'library'), [], zip)).toBe(2);
    const legacy = path.join(dir, 'legacy.zip');
    const z = new yazl.ZipFile();
    z.addBuffer(Buffer.from(JSON.stringify({ kind: 'campaign', name: 'Old One' })), 'Old One/campaign.dm.json');
    z.end();
    await new Promise<void>((res) => z.outputStream.pipe(fs.createWriteStream(legacy)).on('close', () => res()));
    expect((await importArchive(legacy, root)).slug).toBe('old-one');
  });
});
