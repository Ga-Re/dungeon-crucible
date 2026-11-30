import { describe, expect, it } from 'vitest';
import { artOf, globMatches, packEntries, presetRules, preferWebp, textureRef, type PackSettings } from './packs';

/** Packs of the texture library (E-102, docs/KARTENEDITOR-DATEIEN.md §4). */
const none: PackSettings = { rules: [], files: {} };

describe('which kind a picture is', () => {
  it('its own setting first, then the first matching rule, then a kind folder in its path, else an asset', () => {
    const settings: PackSettings = { rules: [{ folder: '**/Textures/**', art: 'patterns' }, { folder: '**/Misc_Paths/**', art: 'paths' }], files: { 'A/Textures/Roof/r1.webp': { art: 'terrain' } } };
    expect(artOf('A/Textures/Roof/r1.webp', settings)).toBe('terrain');
    expect(artOf('A/Textures/Wood/w1.webp', settings)).toBe('patterns');
    expect(artOf('Effects/Misc_Paths/rope.webp', settings)).toBe('paths');
    expect(artOf('mine/walls/brick.png', none)).toBe('walls');
    expect(artOf('mine/Walls/brick.png', none)).toBe('asset');
    // Path strips in folders named like Dungeondraft's packs do (DC-156): Cliff_Top_Paths, Under_Cliff_Paths.
    expect(artOf('TestBilder/Cliff_Top_Paths/Cliff_Top_Stone_A1.webp', none)).toBe('paths');
    expect(artOf('Under_Cliff_Paths/u1.webp', none)).toBe('paths');
    expect(artOf('Pathways/p.webp', none)).toBe('asset');
    expect(artOf('Furniture/chair.webp', settings)).toBe('asset');
    // A setting may make a picture an asset again.
    expect(artOf('walls/x.webp', { rules: [], files: { 'walls/x.webp': { art: 'asset' } } })).toBe('asset');
  });

  it('globs: ** any folders, * within one name', () => {
    expect(globMatches('**/Textures/**', 'a/b/Textures/c/d.webp')).toBe(true);
    expect(globMatches('**/Textures/**', 'Textures/d.webp')).toBe(true);
    expect(globMatches('Textures/*.webp', 'Textures/d.webp')).toBe(true);
    expect(globMatches('Textures/*.webp', 'Textures/x/d.webp')).toBe(false);
    expect(globMatches('**/Textures/**', 'a/MyTextures/d.webp')).toBe(false);
    // A pack's own rules may hold any text: `?` is one character, nothing breaks.
    expect(globMatches('?', 'a')).toBe(true);
    expect(globMatches('Wh?t/**', 'Wt/x.webp')).toBe(false);
    expect(globMatches('Wh?t/**', 'What/x.webp')).toBe(true);
  });
});

describe('a pack’s pictures', () => {
  it('a picture as WebP and as PNG or JPG: only the WebP', () => {
    expect(preferWebp(['a/x.png', 'a/x.webp', 'a/y.jpg', 'b/x.png', 'c/z.JPG', 'c/z.webp'])).toEqual(['a/x.webp', 'a/y.jpg', 'b/x.png', 'c/z.webp']);
  });

  it('a pack in the order of Forgotten Adventures gets its rules offered', () => {
    expect(presetRules(['FA_Assets_Webp/!Core_Settlements/Textures/Wood/w.webp'])).toEqual([
      { folder: '**/Textures/**', art: 'patterns' },
      { folder: '**/Misc_Paths/**', art: 'paths' },
      { folder: '**/Shadow_Paths/**', art: 'paths' },
    ]);
    expect(presetRules(['walls/brick.webp'])).toEqual([]);
  });

  it('entries: textures with their reference `pack:<name>/<path>`, assets left out; the preset applies while the pack has no rules', () => {
    const files = ['FA_Assets_Webp/Textures/Wood/w.webp', 'FA_Assets_Webp/Textures/Wood/w.png', 'FA_Assets_Webp/Furniture/chair.webp', 'FA_Assets_Webp/!Effects/Misc_Paths/rope.webp'];
    const entries = packEntries('Core', files, none);
    expect(entries).toEqual([
      { ref: 'pack:Core/FA_Assets_Webp/!Effects/Misc_Paths/rope.webp', pack: 'Core', path: 'FA_Assets_Webp/!Effects/Misc_Paths/rope.webp', name: 'rope', art: 'paths' },
      { ref: 'pack:Core/FA_Assets_Webp/Textures/Wood/w.webp', pack: 'Core', path: 'FA_Assets_Webp/Textures/Wood/w.webp', name: 'w', art: 'patterns' },
    ]);
    expect(textureRef('Grundset', 'walls/brick.webp')).toBe('pack:Grundset/walls/brick.webp');
  });
});
