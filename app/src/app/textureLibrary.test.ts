import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DcApi, TexturePack } from '../platform/desktop-api';
import { STARTER_FILES } from '../textures/builtin';
import { state } from './store';
import { STARTER_PACK } from '../core/packs';
import { addPack, ensureStarterPack, ownTextures, refreshTextures, setTextureArt, textureUrl } from './textureLibrary';

/** The texture library (E-102, DC-144), files and packs kept in memory. */
let files: Map<string, string>;
let packs: TexturePack[];
let scans: Record<string, string[]>;
let installed: { path: string; data: Uint8Array }[][];

beforeEach(() => {
  files = new Map();
  installed = [];
  packs = [
    { name: STARTER_PACK, dir: '/root/library/packs/Grundset', external: false, present: true },
    { name: 'd&d', dir: '/Volumes/Platte/d&d', external: true, present: true },
    { name: 'weg', dir: '/Volumes/Weg/pack', external: true, present: false },
  ];
  scans = {
    '/root/library/packs/Grundset': ['walls/brick.webp', 'terrain/temperate-grass.webp', 'terrain/temperate-grass.1.webp'],
    '/Volumes/Platte/d&d': ['FA_Assets_Webp/Textures/Wood/planks.webp', 'FA_Assets_Webp/Textures/Wood/planks.png', 'FA_Assets_Webp/Furniture/chair.webp'],
  };
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listTexturePacks: async () => packs,
    scanTexturePack: async (dir: string) => ({ files: scans[dir] ?? [], manifest: null }),
    installStarterPack: async (f) => {
      installed.push(f);
      return f.map((x) => x.path);
    },
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  vi.stubGlobal('fetch', async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([7]).buffer }));
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(() => {
  delete window.dc;
  vi.unstubAllGlobals();
});

const settings = () => JSON.parse(files.get('library/packs/Grundset.pack.json')!);

describe('the starter set (pack "Grundset")', () => {
  it('on first start every file goes into the pack and is noted; the next start sends nothing', async () => {
    await ensureStarterPack();
    expect(installed.flat().map((f) => f.path).sort()).toEqual(STARTER_FILES.map((f) => f.path).sort());
    expect(settings()).toMatchObject({ kind: 'pack', origin: { source: 'Dungeon Crucible' } });
    expect(settings().installed).toHaveLength(STARTER_FILES.length);
    installed = [];
    await ensureStarterPack();
    expect(installed).toEqual([]);
  });

  it('settings there but unreadable: nothing is put there (deletions would come back); a failed download is no texture', async () => {
    files.set('library/packs/Grundset.pack.json', '{ broken');
    await ensureStarterPack();
    expect(installed).toEqual([]);
    files.delete('library/packs/Grundset.pack.json');
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) }));
    await ensureStarterPack();
    expect(installed).toEqual([]);
    expect(files.has('library/packs/Grundset.pack.json')).toBe(false);
    expect(state.log[0]).toMatchObject({ key: 'log.starterPackFailed' });
  });

  it('a file the pack had once is not put there again (the DM may have deleted it); a new one of a newer app is', async () => {
    const all = STARTER_FILES.map((f) => f.path);
    files.set('library/packs/Grundset.pack.json', JSON.stringify({ kind: 'pack', schemaVersion: 1, installed: all.slice(1) }));
    await ensureStarterPack();
    expect(installed.flat().map((f) => f.path)).toEqual([all[0]]);
  });

  it('old files left behind by a move that stopped go to the trash; an unreadable folder moves nothing', async () => {
    const trashed: string[] = [];
    const all = STARTER_FILES.map((f) => f.path);
    files.set('library/packs/Grundset.pack.json', JSON.stringify({ kind: 'pack', schemaVersion: 1, installed: all }));
    Object.assign(window.dc!, {
      listFiles: async (dir: string) => (dir === 'library/packs/Grundset/walls' ? ['library/packs/Grundset/walls/brick.webp'] : []),
      trash: async (rel: string) => void trashed.push(rel),
    });
    await ensureStarterPack();
    expect(trashed).toEqual(['library/packs/Grundset/walls/brick.webp']);
    expect(installed).toEqual([]);
    files.set('library/packs/Grundset.pack.json', JSON.stringify({ kind: 'pack', schemaVersion: 1, installed: ['walls/brick.webp'] }));
    Object.assign(window.dc!, { listFiles: async () => { throw new Error('denied'); } });
    await ensureStarterPack();
    expect(installed).toEqual([]);
    expect(JSON.parse(files.get('library/packs/Grundset.pack.json')!).installed).toEqual(['walls/brick.webp']);
  });

  it('the first set (by kind only) moves to the new layout: put there anew, the old file to the trash; one the DM deleted stays away', async () => {
    const trashed: string[] = [];
    Object.assign(window.dc!, {
      listFiles: async (dir: string) => (dir === 'library/packs/Grundset/walls' ? ['library/packs/Grundset/walls/brick.webp'] : []),
      trash: async (rel: string) => void trashed.push(rel),
    });
    const all = STARTER_FILES.map((f) => f.path);
    files.set('library/packs/Grundset.pack.json', JSON.stringify({ kind: 'pack', schemaVersion: 1, installed: [...all.filter((p) => !/\/(brick|wood)(\.\d)?\.webp$/.test(p) || !p.includes('/walls/')), 'walls/brick.webp', 'walls/wood.webp'], files: { 'walls/brick.webp': { art: 'patterns' } } }));
    await ensureStarterPack();
    const sent = installed.flat().map((f) => f.path);
    // brick was there: put anew where it belongs now; wood was deleted: not again. Their variants are new files.
    expect(sent).toContain('textures/walls/brick/brick.webp');
    expect(sent).not.toContain('textures/walls/wood/wood.webp');
    expect(trashed).toEqual(['library/packs/Grundset/walls/brick.webp']);
    expect(settings().installed).not.toContain('walls/brick.webp');
    expect(settings().files).toEqual({ 'textures/walls/brick/brick.webp': { art: 'patterns' } });
  });
});

describe('the packs', () => {
  it('textures of every pack there, by kind; Forgotten Adventures by its rules, WebP only, assets left out', async () => {
    await refreshTextures();
    expect(state.textures.packs.map((p) => p.name)).toEqual(['Grundset', 'd&d', 'weg']);
    expect(state.textures.entries.map((e) => [e.ref, e.art])).toEqual([
      ['pack:Grundset/terrain/temperate-grass.1.webp', 'terrain'],
      ['pack:Grundset/terrain/temperate-grass.webp', 'terrain'],
      ['pack:Grundset/walls/brick.webp', 'walls'],
      ['pack:d&d/FA_Assets_Webp/Textures/Wood/planks.webp', 'patterns'],
    ]);
    expect(textureUrl(state.textures.entries[3]!)).toBe(`dc-asset://file/${encodeURIComponent('/Volumes/Platte/d&d/FA_Assets_Webp/Textures/Wood/planks.webp')}`);
  });

  it('the DM changes a picture’s kind: kept in the pack’s settings in the root folder, an asset leaves the textures', async () => {
    await refreshTextures();
    await setTextureArt({ pack: 'd&d', path: 'FA_Assets_Webp/Textures/Wood/planks.webp' }, 'walls');
    expect(JSON.parse(files.get('library/packs/d&d.pack.json')!)).toMatchObject({ kind: 'pack', files: { 'FA_Assets_Webp/Textures/Wood/planks.webp': { art: 'walls' } } });
    expect(state.textures.entries.find((e) => e.pack === 'd&d')!.art).toBe('walls');
    await setTextureArt({ pack: 'd&d', path: 'FA_Assets_Webp/Textures/Wood/planks.webp' }, 'asset');
    expect(state.textures.entries.some((e) => e.pack === 'd&d')).toBe(false);
  });

  it('changing a kind keeps the rules the pack brings in its pack.json', async () => {
    scans['/Volumes/Platte/d&d'] = ['Mine/Floors/a.webp', 'Mine/Floors/b.webp'];
    const manifest = JSON.stringify({ kind: 'pack', schemaVersion: 1, rules: [{ folder: 'Mine/Floors/**', art: 'patterns' }] });
    window.dc!.scanTexturePack = async (dir: string) => ({ files: scans[dir] ?? [], manifest: dir === '/Volumes/Platte/d&d' ? manifest : null });
    await refreshTextures();
    await setTextureArt({ pack: 'd&d', path: 'Mine/Floors/a.webp' }, 'walls');
    expect(JSON.parse(files.get('library/packs/d&d.pack.json')!)).toMatchObject({ rules: [{ folder: 'Mine/Floors/**', art: 'patterns' }], files: { 'Mine/Floors/a.webp': { art: 'walls' } } });
    expect(state.textures.entries.filter((e) => e.pack === 'd&d').map((e) => [e.name, e.art])).toEqual([['a', 'walls'], ['b', 'patterns']]);
  });

  it('a folder refused when adding: the log says why', async () => {
    window.dc!.addTexturePack = async () => 'containsRoot';
    await addPack();
    expect(state.log[0]).toMatchObject({ key: 'log.packRefusedRoot' });
  });
});

describe('the DM\'s own textures (DC-173)', () => {
  it('by kind and subkind from their folders, referred to by their paths, loaded from the library', async () => {
    const own = ownTextures(['library/textures/walls/stone/quader.webp', 'library/textures/walls/stone/quader.png', 'library/assets/objects/x.png', 'library/textures/odd/y.webp']);
    expect(own).toEqual([{ ref: 'library/textures/walls/stone/quader.webp', pack: '', path: 'library/textures/walls/stone/quader.webp', name: 'quader', art: 'walls', subkind: 'stone' }]);
    expect(textureUrl(own[0]!)).toMatch(/^dc-asset:\/\/file\/.*%2Froot%2Flibrary%2Ftextures%2Fwalls%2Fstone%2Fquader\.webp$/);
    Object.assign(window.dc!, { listLibrary: async () => [{ name: 'textures/paths/cliffs/rand.webp', size: 1, mtimeMs: 1, sidecar: null }] });
    await refreshTextures();
    expect(state.textures.entries.find((e) => !e.pack)).toMatchObject({ ref: 'library/textures/paths/cliffs/rand.webp', art: 'paths', subkind: 'cliffs' });
  });
});
