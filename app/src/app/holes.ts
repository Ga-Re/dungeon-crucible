/**
 * The hole masks of storey pictures (DC-160): a picture loaded once by its address, scaled down and
 * read for its opacity. Until it is read there are no holes (nothing from below goes to the TV).
 */
import type { HoleMask } from '../core/holes';
import { loadImageOnce } from '../render/mapImages';

/** The mask's longer side in pixels: about a quarter cell on a large map is fine enough for figures. */
const MASK_SIDE = 512;
/** Masks kept: the TV's storey and those seen down through it (E-114), a few changes back. */
const KEEP = 8;

const masks = new Map<string, HoleMask | 'loading' | 'failed'>();

function read(img: HTMLImageElement): HoleMask {
  const scale = Math.min(1, MASK_SIDE / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('No 2D context for a hole mask.');
  g.drawImage(img, 0, 0, width, height);
  const rgba = g.getImageData(0, 0, width, height).data;
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
  return { width, height, alpha };
}

/** The hole mask of the picture at `url` once read (asked for the first time: reading starts); null until then or if it failed. */
export function holeMask(url: string, ready: () => void): HoleMask | null {
  const have = masks.get(url);
  if (have && typeof have === 'object') return have;
  if (have) return null;
  masks.set(url, 'loading');
  while (masks.size > KEEP) masks.delete(masks.keys().next().value!);
  loadImageOnce(url).then(
    (img) => {
      try {
        masks.set(url, read(img));
        ready();
      } catch {
        masks.set(url, 'failed');
      }
    },
    () => masks.set(url, 'failed'),
  );
  return null;
}
