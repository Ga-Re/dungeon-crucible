import { describe, expect, it } from 'vitest';
import { RULE_SETS } from './index';
import { SCATTER_ASSETS } from './assets';

/** The rules that come with the app (E-94): valid, and each finds its pictures. */
describe('the shipped rules', () => {
  it('Gemäßigt loads, its rule ids are its biome\'s, each rule finds at least one picture', () => {
    const set = RULE_SETS.get('temperate')!;
    expect(set.rules.length).toBeGreaterThan(5);
    for (const r of set.rules) {
      expect(r.id.startsWith('temperate.')).toBe(true);
      expect(SCATTER_ASSETS.some((a) => r.assets.tags.every((t) => a.tags.includes(t))), r.id).toBe(true);
    }
    expect(new Set(SCATTER_ASSETS.map((a) => a.id)).size).toBe(SCATTER_ASSETS.length);
  });
});
