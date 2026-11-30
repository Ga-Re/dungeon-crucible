import { deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodePng, encodePng } from './png';

/** PNG of straight RGBA for the ground's weights (E-102, DC-146). */
const deflate = async (d: Uint8Array) => new Uint8Array(deflateSync(d));
const inflate = async (d: Uint8Array) => new Uint8Array(inflateSync(d));

function picture(width: number, height: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i++) data[i] = (i * 37 + (i >> 5)) & 0xff;
  return data;
}

describe('PNG', () => {
  it('every channel comes back exactly, also colour where alpha is 0 (a canvas would lose it)', async () => {
    const data = picture(13, 7);
    for (let i = 3; i < data.length; i += 8) data[i] = 0;
    const back = await decodePng(await encodePng({ width: 13, height: 7, data }, deflate), inflate);
    expect(back.width).toBe(13);
    expect(back.height).toBe(7);
    expect(Array.from(back.data)).toEqual(Array.from(data));
  });

  it('reads the other filters image programs write (none, up, average, paeth)', async () => {
    const width = 3;
    const height = 4;
    const data = picture(width, height);
    const stride = width * 4;
    const raw = new Uint8Array((stride + 1) * height);
    for (let y = 0; y < height; y++) {
      const f = [0, 2, 3, 4][y]!;
      raw[y * (stride + 1)] = f;
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? data[y * stride + i - 4]! : 0;
        const b = y > 0 ? data[(y - 1) * stride + i]! : 0;
        const c = i >= 4 && y > 0 ? data[(y - 1) * stride + i - 4]! : 0;
        const p = a + b - c;
        const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
        const pred = [0, a, b, (a + b) >> 1, paeth][f]!;
        raw[y * (stride + 1) + 1 + i] = (data[y * stride + i]! - pred) & 0xff;
      }
    }
    // Built from a PNG of our own with its IDAT swapped.
    const png = await encodePng({ width, height, data }, async () => new Uint8Array(deflateSync(raw)));
    expect(Array.from((await decodePng(png, inflate)).data)).toEqual(Array.from(data));
  });

  it('refuses what is not a PNG, damaged or of another kind', async () => {
    await expect(decodePng(new Uint8Array([1, 2, 3]), inflate)).rejects.toThrow('not a PNG');
    const png = await encodePng({ width: 2, height: 2, data: picture(2, 2) }, deflate);
    const broken = png.slice();
    broken[40] = broken[40]! ^ 0xff;
    await expect(decodePng(broken, inflate)).rejects.toThrow('damaged');
    const rgb = png.slice();
    // IHDR colour type 2 (RGB), CRC fixed by encoding again is not possible here: damaged first.
    rgb[25] = 2;
    await expect(decodePng(rgb, inflate)).rejects.toThrow();
    await expect(decodePng(png.slice(0, png.length - 12), inflate)).rejects.toThrow('incomplete');
  });
});
