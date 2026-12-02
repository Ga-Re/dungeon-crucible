import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { withFavourite, withRecent, RECENT_TEXTURES } from '../core/librarySettings';
import { state } from './store';
import { askTexture, libraryTextures, loadLibrarySettings, materialPresets, pickTexture, removeMaterialPreset, saveMaterialPreset, setFavouriteTexture } from './textureChoice';

/** The texture window and its fields (DC-176, E-110). */
let files: Map<string, string>;
beforeEach(() => {
  files = new Map();
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: `/root-${Math.random()}`, suggested: '/root' };
  state.textureTarget = null;
});
afterEach(() => {
  delete window.dc;
});

describe('chosen last and favourites (DC-176)', () => {
  it('the one chosen now comes first, each once, at most so many; a favourite on and off', () => {
    expect(withRecent(['b', 'a', 'c'], 'a')).toEqual(['a', 'b', 'c']);
    expect(withRecent(Array.from({ length: RECENT_TEXTURES }, (_, i) => `t${i}`), 'new')).toHaveLength(RECENT_TEXTURES);
    expect(withFavourite(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(withFavourite(['a', 'b'], 'a', false)).toEqual(['b']);
  });

  it('a field asks; a texture clicked goes into it and is chosen last; both kept in the root folder', async () => {
    let got: string | null = 'old';
    askTexture({ key: 'tool:patterns', label: 'patterns.texture', art: 'patterns', value: 'old', set: (r) => (got = r) });
    await loadLibrarySettings();
    pickTexture('pack:Grundset/patterns/stone.webp');
    expect(got).toBe('pack:Grundset/patterns/stone.webp');
    expect(state.textureTarget?.value).toBe('pack:Grundset/patterns/stone.webp');
    setFavouriteTexture('pack:Grundset/patterns/wood.webp', true);
    await new Promise((r) => setTimeout(r, 0));
    expect(libraryTextures()).toEqual({ favourites: ['pack:Grundset/patterns/wood.webp'], recent: ['pack:Grundset/patterns/stone.webp'] });
    const saved = JSON.parse(files.get('library/library.json')!);
    expect(saved).toMatchObject({ kind: 'library', schemaVersion: 2, textures: { favourites: ['pack:Grundset/patterns/wood.webp'], recent: ['pack:Grundset/patterns/stone.webp'] } });
    // No field asking: a click does nothing.
    state.textureTarget = null;
    pickTexture('pack:Grundset/patterns/other.webp');
    expect(got).toBe('pack:Grundset/patterns/stone.webp');
  });
});

describe('material presets (DC-161)', () => {
  it('kept by name in the root folder, replaced under the same name, taken away', async () => {
    await loadLibrarySettings();
    const look = { fill: 'pack:p/dirt.webp', rotation: 0, color: null, opacity: 1, softEdge: 0.25, edge: null, edgeWidth: 0, edgeSide: 'center' as const };
    saveMaterialPreset({ name: 'Schlamm', ...look });
    saveMaterialPreset({ name: 'Moos', ...look, color: '#336633' });
    saveMaterialPreset({ name: 'Schlamm', ...look, opacity: 0.5 });
    await new Promise((r) => setTimeout(r, 0));
    expect(materialPresets().map((p) => [p.name, p.opacity])).toEqual([['Moos', 1], ['Schlamm', 0.5]]);
    removeMaterialPreset('Moos');
    await new Promise((r) => setTimeout(r, 0));
    expect(JSON.parse(files.get('library/library.json')!).materials.map((p: { name: string }) => p.name)).toEqual(['Schlamm']);
  });

  it('a file of an earlier version is replaced on the next change', async () => {
    files.set('library/library.json', JSON.stringify({ kind: 'library', schemaVersion: 1, textures: { favourites: ['x'], recent: [] } }));
    await loadLibrarySettings();
    setFavouriteTexture('pack:p/a.webp', true);
    await new Promise((r) => setTimeout(r, 0));
    expect(JSON.parse(files.get('library/library.json')!).schemaVersion).toBe(2);
  });

  it('a newer app’s file or a broken one is left alone – also after another root folder had one of an earlier version', async () => {
    for (const text of ['{ broken', JSON.stringify({ kind: 'library', schemaVersion: 3, textures: { favourites: [], recent: [] } })]) {
      state.root = { root: `/root-${Math.random()}`, suggested: '/root' };
      files.set('library/library.json', JSON.stringify({ kind: 'library', schemaVersion: 1, textures: { favourites: [], recent: [] } }));
      await loadLibrarySettings();
      // Another root folder, its file not readable by this app.
      state.root = { root: `/root-${Math.random()}`, suggested: '/root' };
      files.set('library/library.json', text);
      await loadLibrarySettings();
      setFavouriteTexture('pack:p/a.webp', true);
      saveMaterialPreset({ name: 'Schlamm', fill: 'pack:p/dirt.webp', rotation: 0, color: null, opacity: 1, softEdge: 0, edge: null, edgeWidth: 0, edgeSide: 'center' });
      await new Promise((r) => setTimeout(r, 0));
      expect(files.get('library/library.json')).toBe(text);
    }
  });
});
