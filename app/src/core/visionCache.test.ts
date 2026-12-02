import { describe, expect, it } from 'vitest';
import { createSampleScene } from '../sample/crypt';
import { updateVision } from './vision';

/** A scene with fresh lists: nothing computed for another test's scene is found. */
const scene = () => structuredClone(createSampleScene());

describe('sight of viewers that did not move (DC-182)', () => {
  it('is kept while another one moves, and is what a fresh computation gives', () => {
    const s = scene();
    const before = updateVision(s);
    const moved = s.tokens.find((t) => t.kind === 'pc')!;
    moved.x += 12;
    const after = updateVision(s);
    for (const v of after) {
      const old = before.find((b) => b.tokenId === v.tokenId)!;
      if (v.tokenId === moved.id) expect(v.sight).not.toBe(old.sight);
      else expect(v.sight).toBe(old.sight);
    }
    const fresh = updateVision({ ...s, walls: [...s.walls] });
    expect(after).toEqual(fresh);
  });

  it('is computed again when a door opens or a light changes', () => {
    const s = scene();
    const before = updateVision(s);
    const door = s.walls.find((w) => w.kind === 'door')!;
    door.open = !door.open;
    const doorChanged = updateVision(s);
    expect(doorChanged.every((v, i) => v.sight !== before[i]!.sight)).toBe(true);
    const light = s.lights.find((l) => l.on)!;
    light.x += 10;
    const lightChanged = updateVision(s);
    expect(lightChanged.every((v, i) => v.sight !== doorChanged[i]!.sight)).toBe(true);
  });
});
