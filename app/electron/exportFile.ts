/**
 * Writing an export where the DM picks (E-98): a picture (PNG, WebP), a Universal VTT file or a zip
 * (Foundry scene, print pages). What comes from the DM window is checked before any dialog opens –
 * the kind from a fixed list, a picture by its first bytes, a UVTT as JSON, a zip's entries as
 * plain relative names – then written aside and renamed, so a failed export never leaves a broken
 * file. Where it goes is picked in a save dialog only, never inside the root folder (the caller
 * checks that).
 */
import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import yazl from 'yazl';
import { folderName } from './files';

export type ExportKind = 'png' | 'webp' | 'dd2vtt' | 'zip';

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export type CheckedExport =
  | { readonly ok: true; readonly kind: 'png' | 'webp' | 'dd2vtt'; readonly name: string; readonly ext: string; readonly data: Uint8Array }
  | { readonly ok: true; readonly kind: 'zip'; readonly name: string; readonly ext: string; readonly entries: readonly ZipEntry[] };

/** Largest export taken (bytes): well above a 4K-cells picture, below what breaks the process. */
const MAX_BYTES = 2 ** 31 - 1;
const MAX_ENTRIES = 2000;
/** A zip entry's name: plain segments, none hidden, none climbing out. */
const ENTRY = /^[\p{L}\p{N}_\- ()]+[\p{L}\p{N}_\-. ()]*(\/[\p{L}\p{N}_\- ()]+[\p{L}\p{N}_\-. ()]*)*$/u;

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
const isPng = (b: Uint8Array) => b.byteLength >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG' && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a;
const isWebp = (b: Uint8Array) => b.byteLength >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP';

/** The first and last character that is not white space. */
function jsonObject(b: Uint8Array): boolean {
  const space = (c: number) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;
  let i = 0;
  let j = b.byteLength - 1;
  while (i < b.byteLength && space(b[i]!)) i++;
  while (j > i && space(b[j]!)) j--;
  return b[i] === 0x7b && b[j] === 0x7d;
}

/** What the DM window sent, checked; `{ ok: false }` for anything else. */
export function checkExport(kind: unknown, name: unknown, payload: unknown): CheckedExport | { ok: false } {
  const no = { ok: false } as const;
  if (typeof name !== 'string') return no;
  const safe = folderName(name || 'Export');
  if (kind === 'png' || kind === 'webp' || kind === 'dd2vtt') {
    if (!(payload instanceof Uint8Array) || payload.byteLength > MAX_BYTES) return no;
    const fits = kind === 'png' ? isPng(payload) : kind === 'webp' ? isWebp(payload) : jsonObject(payload);
    return fits ? { ok: true, kind, name: safe, ext: kind, data: payload } : no;
  }
  if (kind !== 'zip' || !Array.isArray(payload) || !payload.length || payload.length > MAX_ENTRIES) return no;
  const seen = new Set<string>();
  let total = 0;
  const entries: ZipEntry[] = [];
  for (const e of payload as unknown[]) {
    if (!e || typeof e !== 'object') return no;
    const { name: n, bytes } = e as { name?: unknown; bytes?: unknown };
    if (typeof n !== 'string' || !ENTRY.test(n) || n.split('/').some((s) => s === '..' || s.startsWith('.')) || seen.has(n)) return no;
    if (!(bytes instanceof Uint8Array)) return no;
    total += bytes.byteLength;
    if (total > MAX_BYTES) return no;
    seen.add(n);
    entries.push({ name: n, bytes });
  }
  return { ok: true, kind: 'zip', name: safe, ext: 'zip', entries };
}

/** Writes a checked export to `file`: aside first, then renamed. */
export async function writeExport(e: CheckedExport, file: string): Promise<void> {
  const tmp = `${file}.part`;
  try {
    if (e.kind === 'zip') {
      const zip = new yazl.ZipFile();
      // Pictures and sounds are compressed already.
      for (const x of e.entries) zip.addBuffer(Buffer.from(x.bytes.buffer, x.bytes.byteOffset, x.bytes.byteLength), x.name, { compress: !/\.(png|webp|jpe?g|ogg|mp3|m4a|wav|webm|mp4)$/i.test(x.name) });
      zip.end();
      await pipeline(zip.outputStream, fs.createWriteStream(tmp));
    } else {
      await fs.promises.writeFile(tmp, e.data);
    }
    await fs.promises.rename(tmp, file);
  } catch (err) {
    await fs.promises.rm(tmp, { force: true });
    throw err;
  }
}
