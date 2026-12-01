import { describe, expect, it } from 'vitest';
import { placementSounds, placementTint } from './assetEffects';

/** What placed assets bring with Asset-Sidecar v4 (E-96, E-99): sound and tint. */
const place = (id: string, x: number, y: number, rotation = 0, scale = 1) => ({ id, assetPath: 'library/fire.png', x, y, rotation, scale });
const fire = { sound: { sound: 'builtin:fire', radiusFt: 20, volume: 0.6, fade: true }, tint: { hue: [-10, 10] as [number, number], value: [-0.1, 0.1] as [number, number] } };
const info = { 'library/fire.png': fire };

describe('sound and tint', () => {
  it('a placed asset with a sound is a sound source at its middle, by the placement id', () => {
    expect(placementSounds([place('a', 300, 400)], info)).toEqual([{ id: 'a:sound', sound: 'builtin:fire', x: 300, y: 400, radiusFt: 20, volume: 0.6, fade: true }]);
  });

  it('each placement gets its own tint within the range, the same every time', () => {
    const a = placementTint('a', fire.tint)!;
    expect(placementTint('a', fire.tint)).toEqual(a);
    expect(a.hue).toBeGreaterThanOrEqual(-10);
    expect(a.hue).toBeLessThanOrEqual(10);
    expect(a.value).toBeGreaterThanOrEqual(-0.1);
    expect(a.value).toBeLessThanOrEqual(0.1);
    // A few steps only (five hues, three values): placements share their pictures (one texture per step on the GPU).
    const ids = Array.from({ length: 200 }, (_, i) => `asset-${i}`);
    const hues = new Set(ids.map((id) => placementTint(id, fire.tint)!.hue));
    const tints = new Set(ids.map((id) => JSON.stringify(placementTint(id, fire.tint))));
    expect([...hues].sort((x, y) => x - y)).toEqual([-10, -5, 0, 5, 10]);
    expect(tints.size).toBe(15);
    expect(placementTint('a', undefined)).toBeNull();
  });
});

describe('a placement\'s own sound (DC-172)', () => {
  it('its own volume and reach over the asset\'s; none here: no sound', () => {
    const info = { 'a.png': { sound: { sound: 'library/audio/sfx/fire.ogg', radiusFt: 20, volume: 0.5, fade: true } } };
    const at = { id: 'p', assetPath: 'a.png', x: 0, y: 0 };
    expect(placementSounds([{ ...at, overrides: { sound: { volume: 0.9 } } }], info)[0]).toMatchObject({ volume: 0.9, radiusFt: 20 });
    expect(placementSounds([{ ...at, overrides: { sound: null } }], info)).toEqual([]);
  });
});
