import { describe, expect, it } from 'vitest';
import { PICTURE_MAX_PIXELS, PICTURE_MAX_SIDE, pictureSize } from './mapPicture';

/** The picture made on saving (DC-152): 140 px per cell, fewer on large maps. */
describe('the size of a storey picture', () => {
  it('140 px per cell on an ordinary map, whatever the cell size in the map', () => {
    expect(pictureSize(2100, 1400, 70)).toEqual({ width: 4200, height: 2800, scale: 2 });
    expect(pictureSize(1000, 500, 50)).toMatchObject({ width: 2800, height: 1400 });
  });

  it('a large map: within 64 million pixels and WebP’s 16 383 px a side', () => {
    const big = pictureSize(200 * 70, 200 * 70, 70);
    expect(big.width * big.height).toBeLessThanOrEqual(PICTURE_MAX_PIXELS);
    expect(big.width).toBe(big.height);
    const long = pictureSize(200 * 70, 10 * 70, 70);
    expect(long.width).toBeLessThanOrEqual(PICTURE_MAX_SIDE);
    expect(long.width / long.height).toBeCloseTo(20, 1);
    // Up to about 57 × 57 cells, still the full 140.
    expect(pictureSize(57 * 70, 57 * 70, 70).scale).toBe(2);
  });
});
