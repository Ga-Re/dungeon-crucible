import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from './grid';
import { placementFits, placementFootprints, placementGrounds, placementShadow, placementSounds, placementTint, withGroundDiscs, type SiteFacts } from './assetEffects';
import { blockKeyOf, localPoint, newBlock, pointAt, type RasterBlock } from './build/terrain/block';
import { classId } from './build/terrain/groundTool';

/** What placed assets bring with Asset-Sidecar v4 (E-96). Cells of 100 px from 0, 0. */
const grid = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 };
const place = (id: string, x: number, y: number, rotation = 0, scale = 1) => ({ id, assetPath: 'library/fire.png', x, y, rotation, scale });
// A campfire two cells wide: scatter keeps off a cell round its middle, earth lies 1.5 cells round it.
const fire = { sizeCells: { w: 2, h: 2 }, footprint: { x: 1, y: 1, r: 1 }, terrain: { ground: 'earth' as const, x: 1, y: 1, r: 1.5 }, sound: { sound: 'builtin:fire', radiusFt: 20, volume: 0.6, fade: true }, shadow: { heightFt: 10 }, tint: { hue: [-10, 10] as [number, number], value: [-0.1, 0.1] as [number, number] } };
const info = { 'library/fire.png': fire };

describe('footprint and ground', () => {
  it('a footprint and a ground circle on the map, turned and scaled with the placement', () => {
    expect(placementFootprints([place('a', 500, 500)], info, grid)).toEqual([{ x: 500, y: 500, r: 100 }]);
    // Off-centre: the circle sits a cell right of the middle; turned 90° it sits a cell below.
    const off = { 'library/fire.png': { ...fire, footprint: { x: 2, y: 1, r: 0.5 } } };
    const [p] = placementFootprints([place('a', 500, 500, 90, 2)], off, grid);
    expect(Math.round(p!.x)).toBe(500);
    expect(Math.round(p!.y)).toBe(700);
    expect(p!.r).toBe(100);
    expect(placementGrounds([place('a', 500, 500)], info, grid)).toEqual([{ x: 500, y: 500, r: 150, ground: 'earth' }]);
    expect(placementFootprints([place('a', 0, 0)], { 'library/fire.png': { sizeCells: { w: 1, h: 1 } } }, grid)).toEqual([]);
    // Mirrored (E-96): a circle right of the middle lies left of it.
    const [m] = placementFootprints([{ ...place('a', 500, 500), flip: true }], off, grid);
    expect(Math.round(m!.x)).toBe(400);
  });

  it('the ground goes into the blocks shown: full in the middle, fading out to the edge, other blocks untouched', () => {
    const other = newBlock();
    const blocks = new Map<string, RasterBlock>([['0_0', newBlock()], ['5_5', other]]);
    // Earth round cell (5, 5) – support point (20, 20) – 1.5 cells wide.
    const out = withGroundDiscs(blocks, [{ x: 500, y: 500, r: 150, ground: 'earth' }], grid);
    const at = (px: number, py: number, ch: 'ground1Class' | 'ground1Weight') => {
      const l = localPoint(px, py);
      return pointAt(out.get(blockKeyOf(px, py))!, ch, l.x, l.y);
    };
    expect(at(20, 20, 'ground1Class')).toBe(classId('earth'));
    expect(at(20, 20, 'ground1Weight')).toBe(255);
    // 1.25 cells off: fading; 2 cells off: nothing.
    expect(at(25, 20, 'ground1Weight')).toBeGreaterThan(0);
    expect(at(25, 20, 'ground1Weight')).toBeLessThan(255);
    expect(at(28, 20, 'ground1Weight')).toBe(0);
    expect(out.get('5_5')).toBe(other);
    // Nothing to lay: the same map.
    expect(withGroundDiscs(blocks, [], grid)).toBe(blocks);
  });

  it('a class painted there before stays as the second where the circle fades', () => {
    const l = localPoint(25, 20);
    const b = newBlock();
    b.planes.ground1Class[l.y * 128 + l.x] = classId('moss');
    b.planes.ground1Weight[l.y * 128 + l.x] = 200;
    const out = withGroundDiscs(new Map([['0_0', b]]), [{ x: 500, y: 500, r: 150, ground: 'earth' }], grid).get('0_0')!;
    expect(pointAt(out, 'ground1Class', l.x, l.y)).toBe(classId('earth'));
    expect(pointAt(out, 'ground2Class', l.x, l.y)).toBe(classId('moss'));
    expect(pointAt(out, 'ground2Weight', l.x, l.y)).toBeLessThanOrEqual(255 - pointAt(out, 'ground1Weight', l.x, l.y));
    // The block given is not changed.
    expect(pointAt(b, 'ground1Class', l.x, l.y)).toBe(classId('moss'));
  });
});

describe('sound, shadow and tint', () => {
  it('a placed asset with a sound is a sound source at its middle, by the placement id', () => {
    expect(placementSounds([{ ...place('a', 300, 400), layer: 'l1', storey: 's1' }], info)).toEqual([{ id: 'a:sound', sound: 'builtin:fire', x: 300, y: 400, radiusFt: 20, volume: 0.6, fade: true, layer: 'l1', storey: 's1' }]);
  });

  it('the shadow falls away from the light, longer for higher things; none without a height', () => {
    const s = placementShadow(fire, 1, grid, 0)!;
    expect(s.dx).toBeGreaterThan(0);
    expect(Math.abs(s.dy)).toBeLessThan(1e-9);
    const higher = placementShadow({ shadow: { heightFt: 40 } }, 1, grid, 0)!;
    expect(higher.dx).toBeGreaterThan(s.dx);
    expect(placementShadow({}, 1, grid, 0)).toBeNull();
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

describe('where an asset may stand', () => {
  const dry: SiteFacts = { water: false, shore: false, cliffTop: false, cliffFoot: false, wall: false, biome: 'temperate', ground: 'grass', slope: 0 };
  it('placeOn: one of the places named', () => {
    expect(placementFits({}, dry)).toBe(true);
    expect(placementFits({ placeOn: ['ground'] }, dry)).toBe(true);
    expect(placementFits({ placeOn: ['ground'] }, { ...dry, water: true })).toBe(false);
    expect(placementFits({ placeOn: ['water'] }, { ...dry, water: true })).toBe(true);
    expect(placementFits({ placeOn: ['shore'] }, dry)).toBe(false);
    expect(placementFits({ placeOn: ['shore', 'cliffTop'] }, { ...dry, cliffTop: true })).toBe(true);
    expect(placementFits({ placeOn: ['wall'] }, { ...dry, wall: true })).toBe(true);
  });

  it('requires: biome, ground and level ground', () => {
    expect(placementFits({ requires: { biomes: ['desert'] } }, dry)).toBe(false);
    expect(placementFits({ requires: { biomes: ['desert', 'temperate'] } }, dry)).toBe(true);
    expect(placementFits({ requires: { grounds: ['earth'] } }, dry)).toBe(false);
    expect(placementFits({ requires: { flat: true } }, { ...dry, slope: 0.6 })).toBe(false);
    expect(placementFits({ requires: { flat: true } }, { ...dry, slope: 0.1 })).toBe(true);
  });
});
