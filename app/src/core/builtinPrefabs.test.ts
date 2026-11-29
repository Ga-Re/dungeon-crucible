import { describe, expect, it } from 'vitest';
import { BUILTIN_PREFABS, builtinPrefab } from './builtinPrefabs';
import { parsePrefab } from './prefab';
import { builtinObjectOf } from './build/rules/assets';

/** The shipped prefabs (E-96): valid files of built-in objects, sparse, their ground only where they lie. */
describe('shipped prefabs', () => {
  it('each is a valid prefab file of built-in objects inside its outline', () => {
    for (const which of BUILTIN_PREFABS) {
      const p = builtinPrefab(which, which);
      const r = parsePrefab(JSON.stringify(p));
      expect(r.ok, which).toBe(true);
      const size = Math.max(...p.outline[0]!.map(([x]) => x));
      for (const a of p.assets) {
        expect(builtinObjectOf(a.assetPath), `${which}: ${a.assetPath}`).not.toBeNull();
        expect(a.x).toBeGreaterThan(0);
        expect(a.x).toBeLessThan(size);
      }
      // Sparse on purpose (the DM's look): a few things each.
      expect(p.assets.length).toBeLessThanOrEqual(7);
      // Their ground: only the ground channels, so steps and height stay as they are where it lies.
      if (p.raster) expect(p.raster.channels).toEqual(['ground1Class', 'ground1Weight']);
    }
  });

  it('the same every time (ids, places, ground)', () => {
    expect(JSON.stringify(builtinPrefab('camp', 'Camp'))).toBe(JSON.stringify(builtinPrefab('camp', 'Camp')));
  });
});
