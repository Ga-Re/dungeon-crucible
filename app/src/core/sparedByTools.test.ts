import { describe, expect, it } from 'vitest';
import { rectPolygon } from './fogModel';
import { addBuilding, cutBuildings } from './buildings';
import { cutPatterns, paintPattern } from './patterns';
import { addWater, cutWaters } from './waters';
import type { Building, Pattern, Water } from './sidecar';

/** Hidden or locked in the editor (E-110, DM 2026-12-02): the tools leave it as it is. */
describe('tools spare what is hidden or locked', () => {
  const sq = rectPolygon(0, 0, 100, 100);
  const over = rectPolygon(50, 50, 150, 150);
  it('buildings: not melted into, not cut', () => {
    const locked: Building = { id: 'b1', shape: [sq], floor: null, wall: 'w', locked: true };
    expect(addBuilding([locked], over, { floor: null, wall: 'w' }, 'b2').map((b) => b.id)).toEqual(['b1', 'b2']);
    expect(cutBuildings([locked], over)).toEqual([locked]);
  });
  it('patterns: a stroke does not melt into one, a cut leaves it', () => {
    const hidden: Pattern = { id: 'p1', texture: 't', drawLayer: 100, shape: [sq], rotation: 0, opacity: 1, outline: false, softEdge: 0, editorHidden: true };
    expect(paintPattern([hidden], over, { texture: 't', rotation: 0, opacity: 1, outline: false, softEdge: 0 }, 'p2').id).toBe('p2');
    expect(cutPatterns([hidden], over)).toEqual([hidden]);
  });
  it('water: not melted into, not cut', () => {
    const look = { shallowColor: '#111111', deepColor: '#222222', depth: 0, shore: null };
    const locked: Water = { id: 'w1', shape: [sq], ...look, locked: true };
    expect(addWater([locked], over, look, 'w2').waters.map((w) => w.id)).toEqual(['w1', 'w2']);
    expect(cutWaters([locked], over)).toEqual([locked]);
  });
});
