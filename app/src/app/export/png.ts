/**
 * A PNG written band by band (E-98): for pictures larger than one canvas can hold (the export renders
 * them in bands). 8-bit RGBA, filter "Sub" per row, compressed with the platform's own deflate
 * (`CompressionStream`), no library. Cancelled by `signal`.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Largest IDAT chunk written. */
const IDAT_MAX = 1 << 22;

/**
 * The PNG of `width` × `height`: `band(y0, rows)` gives `rows` rows from `y0` as RGBA (unpremultiplied),
 * asked for `bandRows` rows at a time.
 */
export async function encodePng(width: number, height: number, bandRows: number, band: (y0: number, rows: number) => Promise<Uint8Array>, signal?: AbortSignal): Promise<Uint8Array> {
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  const deflate = new CompressionStream('deflate');
  const writer = deflate.writable.getWriter();
  const parts: Uint8Array[] = [];
  const reading = (async () => {
    const reader = deflate.readable.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      parts.push(value);
    }
  })();
  const stride = width * 4;
  try {
    for (let y0 = 0; y0 < height; y0 += bandRows) {
      signal?.throwIfAborted();
      const rows = Math.min(bandRows, height - y0);
      const rgba = await band(y0, rows);
      const filtered = new Uint8Array(rows * (stride + 1));
      for (let y = 0; y < rows; y++) {
        const src = y * stride;
        const dst = y * (stride + 1);
        filtered[dst] = 1;
        for (let i = 0; i < stride; i++) filtered[dst + 1 + i] = (rgba[src + i]! - (i >= 4 ? rgba[src + i - 4]! : 0)) & 255;
      }
      await writer.write(filtered);
    }
    await writer.close();
  } catch (e) {
    await writer.abort(e).catch(() => undefined);
    await reading.catch(() => undefined);
    throw e;
  }
  await reading;
  const out: Uint8Array[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header)];
  // The compressed rows in chunks of a few MB.
  let pending: Uint8Array[] = [];
  let size = 0;
  const flush = () => {
    if (!size) return;
    const data = new Uint8Array(size);
    let at = 0;
    for (const p of pending) {
      data.set(p, at);
      at += p.length;
    }
    out.push(chunk('IDAT', data));
    pending = [];
    size = 0;
  };
  for (const p of parts) {
    pending.push(p);
    size += p.length;
    if (size >= IDAT_MAX) flush();
  }
  flush();
  out.push(chunk('IEND', new Uint8Array(0)));
  const total = out.reduce((n, p) => n + p.length, 0);
  const png = new Uint8Array(total);
  let at = 0;
  for (const p of out) {
    png.set(p, at);
    at += p.length;
  }
  return png;
}

/** `png` with its print resolution (a pHYs chunk after the header): printers print it at `dpi`. */
export function withDpi(png: Uint8Array, dpi: number): Uint8Array {
  const perMetre = Math.round(dpi / 0.0254);
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, perMetre);
  view.setUint32(4, perMetre);
  data[8] = 1;
  const phys = chunk('pHYs', data);
  // Signature (8) and header chunk (25).
  const at = 33;
  const out = new Uint8Array(png.length + phys.length);
  out.set(png.subarray(0, at));
  out.set(phys, at);
  out.set(png.subarray(at), at + phys.length);
  return out;
}

/** `bytes` as base64, in pieces (a whole large picture at once overflows the call stack). */
export function base64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const piece = 0x8000 - (0x8000 % 3);
  for (let i = 0; i < bytes.length; i += piece) parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + piece))));
  return parts.join('');
}
