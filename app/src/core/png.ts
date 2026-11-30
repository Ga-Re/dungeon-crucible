/**
 * PNG of straight (not premultiplied) 8-bit RGBA, for the ground's weights (E-102, DC-146): each
 * channel is a slot of its own, so a canvas – which premultiplies and loses the colour where alpha
 * is 0 – cannot write or read them. Compression is injected (zlib, as `CompressionStream('deflate')`
 * gives it): pure.
 */

export type Zlib = (data: Uint8Array) => Promise<Uint8Array>;

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/** Larger pictures are refused before anything is unpacked (64 megapixels, 256 MB of RGBA). */
export const PNG_MAX_PIXELS = 64 * 1024 * 1024;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array, start: number, end: number): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = crcTable[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

/** The picture as PNG; each row filtered with "Sub" (weights change slowly along a row). */
export async function encodePng(image: RgbaImage, deflate: Zlib): Promise<Uint8Array> {
  const { width, height, data } = image;
  if (data.length !== width * height * 4) throw new Error('PNG: data does not match the size');
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    const src = y * stride;
    raw[row] = 1;
    for (let i = 0; i < stride; i++) raw[row + 1 + i] = (data[src + i]! - (i >= 4 ? data[src + i - 4]! : 0)) & 0xff;
  }
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const parts = [new Uint8Array(SIGNATURE), chunk('IHDR', header), chunk('IDAT', await deflate(raw)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * The pixels of a PNG of 8-bit RGBA without interlacing (what `encodePng` writes, and what image
 * programs write for RGBA); anything else, damaged or too large is an error.
 */
export async function decodePng(bytes: Uint8Array, inflate: Zlib): Promise<RgbaImage> {
  if (bytes.length < 8 || SIGNATURE.some((b, i) => bytes[i] !== b)) throw new Error('PNG: not a PNG');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  const idat: Uint8Array[] = [];
  let at = 8;
  let ended = false;
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at);
    const end = at + 8 + length;
    if (end + 4 > bytes.length) throw new Error('PNG: cut off');
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (view.getUint32(end) !== crc32(bytes, at + 4, end)) throw new Error(`PNG: damaged ${type}`);
    const data = bytes.subarray(at + 8, end);
    if (type === 'IHDR') {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      const [depth, colour, , , interlace] = data.subarray(8);
      if (depth !== 8 || colour !== 6 || interlace !== 0) throw new Error('PNG: only 8-bit RGBA without interlacing');
      if (width < 1 || height < 1 || width * height > PNG_MAX_PIXELS) throw new Error('PNG: size not allowed');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') {
      ended = true;
      break;
    }
    at = end + 4;
  }
  if (!width || !ended) throw new Error('PNG: incomplete');
  const packed = new Uint8Array(idat.reduce((n, d) => n + d.length, 0));
  let p = 0;
  for (const d of idat) {
    packed.set(d, p);
    p += d.length;
  }
  const raw = await inflate(packed);
  const stride = width * 4;
  if (raw.length < (stride + 1) * height) throw new Error('PNG: too little data');
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? out[dst + i - 4]! : 0;
      const b = y > 0 ? out[dst - stride + i]! : 0;
      const c = i >= 4 && y > 0 ? out[dst - stride + i - 4]! : 0;
      const x = raw[src + i]!;
      const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : -1;
      if (pred < 0) throw new Error('PNG: unknown filter');
      out[dst + i] = (x + pred) & 0xff;
    }
  }
  return { width, height, data: out };
}
