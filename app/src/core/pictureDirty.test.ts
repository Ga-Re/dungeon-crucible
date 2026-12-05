import { describe, expect, it } from 'vitest';
import { dirtyTiles, pictureDirty, type PictureParts } from './pictureDirty';

const rect = (x: number, y: number, w: number, h: number) => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], holes: [] });
const pattern = (id: string, x: number, y: number) => ({ id, texture: 't', shape: [rect(x, y, 100, 100)] });
const wall = (id: string, x: number, y: number) => ({ id, style: 's', points: [{ x, y }, { x: x + 200, y }] });
const parts = (more: Partial<PictureParts> = {}): PictureParts => ({ base: 'b', lists: [[pattern('p1', 0, 0), pattern('p2', 5000, 5000)], [wall('w1', 1000, 1000)], []], rasters: [null], margin: 50, mapWidth: 8000, mapHeight: 8000, ...more });

describe('what of a storey picture is painted again (DC-152)', () => {
  it('nothing changed: nothing', () => {
    const a = parts();
    expect(pictureDirty(a, { ...a })).toEqual([]);
    // Equal elements that are other objects count as unchanged too.
    expect(pictureDirty(a, parts())).toEqual([]);
  });

  it('an element added, changed or gone: where it was and is, with the margin', () => {
    const a = parts();
    expect(pictureDirty(a, parts({ lists: [[...a.lists[0]!, pattern('p3', 2000, 3000)], a.lists[1]!, []] }))).toEqual([{ x: 1950, y: 2950, width: 200, height: 200 }]);
    const moved = pictureDirty(a, parts({ lists: [[pattern('p1', 300, 0), a.lists[0]![1]!], a.lists[1]!, []] }));
    expect(moved).toEqual([{ x: 250, y: -50, width: 200, height: 200 }, { x: -50, y: -50, width: 200, height: 200 }]);
    expect(pictureDirty(a, parts({ lists: [[a.lists[0]![0]!], a.lists[1]!, []] }))).toEqual([{ x: 4950, y: 4950, width: 200, height: 200 }]);
  });

  it('an opening in a wall lies where its wall lies; one that cannot be placed means everything', () => {
    const a = parts();
    const door = { id: 'o1', kind: 'door', wall: 'w1', at: 50 };
    expect(pictureDirty(a, parts({ lists: [a.lists[0]!, a.lists[1]!, [door]] }))).toEqual([{ x: 950, y: 950, width: 300, height: 100 }]);
    const lost = { ...door, wall: 'gone' };
    expect(pictureDirty(a, parts({ lists: [a.lists[0]!, a.lists[1]!, [lost]] }))).toBe('all');
  });

  it('a bent wall bulges beyond its points', () => {
    const a = parts();
    const bent = { id: 'w2', style: 's', points: [{ x: 2000, y: 2000, bend: 0.5 }, { x: 2200, y: 2000 }] };
    expect(pictureDirty(a, parts({ lists: [a.lists[0]!, [...a.lists[1]!, bent], []] }))).toEqual([{ x: 1850, y: 1850, width: 500, height: 300 }]);
  });

  it('the base, the size or the order of what stayed changed: everything', () => {
    const a = parts();
    expect(pictureDirty(a, parts({ base: 'c' }))).toBe('all');
    expect(pictureDirty(a, parts({ mapWidth: 9000 }))).toBe('all');
    expect(pictureDirty(a, parts({ lists: [[a.lists[0]![1]!, a.lists[0]![0]!], a.lists[1]!, []] }))).toBe('all');
  });

  it('a raster: the texels that differ, a texel more each side; another size: everything', () => {
    const data = (at: number[]) => {
      const d = new Uint8Array(80 * 80 * 4);
      for (const i of at) d[i] = 9;
      return d;
    };
    const raster = (at: number[]) => ({ width: 80, height: 80, channels: 4, data: data(at) });
    const a = parts({ rasters: [raster([])] });
    expect(pictureDirty(a, parts({ rasters: [raster([])] }))).toEqual([]);
    // Texel (10, 20), one of its four values: 100 map px a texel.
    expect(pictureDirty(a, parts({ rasters: [raster([(20 * 80 + 10) * 4 + 2])] }))).toEqual([{ x: 850, y: 1850, width: 400, height: 400 }]);
    expect(pictureDirty(a, parts({ rasters: [{ ...raster([]), width: 40, height: 160 }] }))).toBe('all');
    expect(pictureDirty(a, parts({ rasters: [null] }))).toBe('all');
  });
});

describe('the tiles a change touches', () => {
  it('those the boxes lie in, each once, row by row; outside the picture: none', () => {
    expect(dirtyTiles([{ x: 900, y: 100, width: 300, height: 100 }], 1, 2500, 2000, 1024)).toEqual([{ x: 0, y: 0 }, { x: 1024, y: 0 }]);
    expect(dirtyTiles([{ x: 100, y: 100, width: 10, height: 10 }, { x: 150, y: 150, width: 10, height: 10 }], 2, 2500, 2000, 1024)).toEqual([{ x: 0, y: 0 }]);
    expect(dirtyTiles([{ x: 2400, y: 1900, width: 500, height: 500 }], 1, 2500, 2000, 1024)).toEqual([{ x: 2048, y: 1024 }]);
    expect(dirtyTiles([], 1, 2500, 2000, 1024)).toEqual([]);
  });
});
