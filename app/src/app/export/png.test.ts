import { describe, expect, it } from 'vitest';
import { inflateSync } from 'node:zlib';
import { base64, crc32, encodePng, withDpi } from './png';

/** A PNG written band by band (E-98): for pictures larger than a canvas holds. */
function chunks(png: Uint8Array): { type: string; data: Uint8Array; crcOk: boolean }[] {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out = [];
  for (let at = 8; at < png.length; ) {
    const len = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const data = png.subarray(at + 8, at + 8 + len);
    out.push({ type, data, crcOk: view.getUint32(at + 8 + len) === crc32(png.subarray(at + 4, at + 8 + len)) });
    at += 12 + len;
  }
  return out;
}

describe('PNG', () => {
  it('writes signature, header, the rows in bands and the end, each chunk with its checksum', async () => {
    const width = 3;
    const height = 5;
    const pixel = (x: number, y: number) => [x * 80, y * 50, 7, 255 - x];
    const png = await encodePng(width, height, 2, async (y0, rows) => {
      const band = new Uint8Array(width * rows * 4);
      for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) band.set(pixel(x, y0 + y), (y * width + x) * 4);
      return band;
    });
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const cs = chunks(png);
    expect(cs.map((c) => c.type)).toEqual(['IHDR', ...cs.slice(1, -1).map(() => 'IDAT'), 'IEND']);
    expect(cs.every((c) => c.crcOk)).toBe(true);
    const ihdr = new DataView(cs[0]!.data.buffer, cs[0]!.data.byteOffset);
    expect([ihdr.getUint32(0), ihdr.getUint32(4), cs[0]!.data[8], cs[0]!.data[9]]).toEqual([3, 5, 8, 6]);
    // Unfiltered back: filter "Sub" per row.
    const raw = inflateSync(Buffer.concat(cs.filter((c) => c.type === 'IDAT').map((c) => c.data)));
    expect(raw.length).toBe(height * (1 + width * 4));
    for (let y = 0; y < height; y++) {
      const row = raw.subarray(y * (1 + width * 4));
      expect(row[0]).toBe(1);
      const px: number[] = [];
      for (let i = 0; i < width * 4; i++) px.push((row[1 + i]! + (i >= 4 ? px[i - 4]! : 0)) & 255);
      expect(px).toEqual(Array.from({ length: width }, (_, x) => pixel(x, y)).flat());
    }
  });

  it('stops when cancelled', async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(encodePng(2, 2, 1, async () => new Uint8Array(8), stop.signal)).rejects.toThrow();
  });
});

describe('print resolution and base64', () => {
  it('writes the dots per inch into a PNG, right after its header', async () => {
    const png = await encodePng(1, 1, 1, async () => new Uint8Array([1, 2, 3, 4]));
    const cs = chunks(withDpi(png, 256));
    expect(cs.map((c) => c.type)).toEqual(['IHDR', 'pHYs', ...cs.slice(2, -1).map(() => 'IDAT'), 'IEND']);
    expect(cs.every((c) => c.crcOk)).toBe(true);
    const phys = new DataView(cs[1]!.data.buffer, cs[1]!.data.byteOffset);
    // 256 dpi = 10 079 px per metre.
    expect([phys.getUint32(0), phys.getUint32(4), cs[1]!.data[8]]).toEqual([10079, 10079, 1]);
  });

  it('base64 of any size, as the platform writes it', () => {
    const bytes = new Uint8Array(100_003).map((_, i) => (i * 7) & 255);
    expect(base64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});
