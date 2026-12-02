import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { withFavourite, withRecent, RECENT_TEXTURES } from '../core/librarySettings';
import { state } from './store';
import { askTexture, libraryTextures, loadLibrarySettings, pickTexture, setFavouriteTexture } from './textureChoice';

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
    expect(saved).toMatchObject({ kind: 'library', schemaVersion: 1, textures: { favourites: ['pack:Grundset/patterns/wood.webp'], recent: ['pack:Grundset/patterns/stone.webp'] } });
    // No field asking: a click does nothing.
    state.textureTarget = null;
    pickTexture('pack:Grundset/patterns/other.webp');
    expect(got).toBe('pack:Grundset/patterns/stone.webp');
  });
});
