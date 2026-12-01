/**
 * Thumbnails for the Asset Vault (E-27) and the map catalog: made here from the library file (an
 * image, or a frame of a video) on a canvas – a map with the picture of what is built on it over it
 * (DC-152) – kept by the main process in this device's cache (app data folder) under a key from the
 * files' absolute paths, sizes and times – a changed file gets a new one. Sounds have none.
 */
import { kindFromFile } from '../core/assets';
import { absolutePath, assetUrl, readThumb, writeThumb } from '../platform/bridge';
import { mediaPath, mediaUrl } from './textureLibrary';

const MAX_PX = 256;
/** Thumbnails made at the same time (decoding large images is heavy). */
const PARALLEL = 3;

const made = new Map<string, Promise<string | null>>();
const waiting: (() => void)[] = [];
let running = 0;

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= PARALLEL) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

async function keyOf(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return [...hash.slice(0, 20)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Draws `source` (w × h) scaled down to fit MAX_PX – `over` stretched over it – and returns it as WebP. */
async function toWebp(source: CanvasImageSource | null, w: number, h: number, over: CanvasImageSource | null = null): Promise<Uint8Array | null> {
  if (!w || !h) return null;
  const scale = Math.min(1, MAX_PX / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const g = canvas.getContext('2d');
  if (source) g?.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (over) g?.drawImage(over, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.82));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  return img;
}

async function render(url: string, video: boolean, over: HTMLImageElement | null = null): Promise<Uint8Array | null> {
  if (!video) {
    const img = await loadImage(url);
    return toWebp(img, img.naturalWidth, img.naturalHeight, over);
  }
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous';
  v.muted = true;
  v.preload = 'auto';
  v.src = url;
  try {
    await withTimeout(new Promise<void>((ok, fail) => {
      v.onloadeddata = () => ok();
      v.onerror = () => fail(new Error('video'));
    }));
    // A frame a little in: the first is often black.
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
    await withTimeout(new Promise<void>((ok) => (v.onseeked = () => ok())));
    return await toWebp(v, v.videoWidth, v.videoHeight, over);
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}

/** A video that never loads must not hold a slot for good. */
function withTimeout<T>(p: Promise<T>, ms = 10_000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, fail) => setTimeout(() => fail(new Error('timeout')), ms))]);
}

/** An object URL of the thumbnail of a library file, or null (sounds, unreadable files). */
export function thumbnailUrl(relPath: string, size: number, mtimeMs: number): Promise<string | null> {
  const kind = kindFromFile(relPath);
  if (kind !== 'prop' && kind !== 'effect') return Promise.resolve(null);
  return cached(`${relPath}|${size}|${mtimeMs}`, async () => `${await mediaPath(relPath)}|${size}|${mtimeMs}`, async () => render(await mediaUrl(relPath), kind === 'effect'));
}

/** A file of the library and its size and time. */
interface Stamped {
  readonly rel: string;
  readonly size: number;
  readonly mtimeMs: number;
}

/**
 * The thumbnail of a map (DC-152): its picture or video with the picture of what is built on it
 * over it; a map built without a picture shows that alone; without either, null.
 */
export function mapThumbnailUrl(m: { resource: string; isVideo: boolean; size: number; mtimeMs: number; picture: Stamped | null }): Promise<string | null> {
  if (!m.picture) return m.resource ? thumbnailUrl(m.resource, m.size, m.mtimeMs) : Promise.resolve(null);
  const pic = m.picture;
  const stamp = (rel: string, size: number, mtimeMs: number) => `${rel}|${size}|${mtimeMs}`;
  return cached(
    `map|${stamp(m.resource, m.size, m.mtimeMs)}|${stamp(pic.rel, pic.size, pic.mtimeMs)}`,
    async () => `${m.resource ? stamp(await absolutePath(m.resource), m.size, m.mtimeMs) : ''}|${stamp(await absolutePath(pic.rel), pic.size, pic.mtimeMs)}`,
    async () => {
      const over = await loadImage(await assetUrl(await absolutePath(pic.rel)));
      return m.resource ? render(await assetUrl(await absolutePath(m.resource)), m.isVideo, over) : toWebp(null, over.naturalWidth, over.naturalHeight, over);
    },
  );
}

/** The thumbnail `id` from this device's cache (under the hash of `keyText`), or made by `make` and kept there. */
function cached(id: string, keyText: () => Promise<string>, make: () => Promise<Uint8Array | null>): Promise<string | null> {
  let p = made.get(id);
  if (!p) {
    p = slot(async () => {
      try {
        const key = await keyOf(await keyText());
        let bytes = await readThumb(key);
        if (!bytes) {
          bytes = await make();
          // Not cached is no loss: it is made again next time.
          if (bytes) await writeThumb(key, bytes).catch(() => undefined);
        }
        return bytes ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/webp' })) : null;
      } catch {
        // Not remembered: the next time the card is shown it is tried again.
        made.delete(id);
        return null;
      }
    });
    made.set(id, p);
  }
  return p;
}
