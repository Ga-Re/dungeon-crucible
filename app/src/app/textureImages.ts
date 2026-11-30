/**
 * Pictures of the texture library for drawing (ground slots, patterns – E-102): loaded once by
 * reference, kept for the session. A picture that finished loading bumps the version, so the map
 * view draws again.
 */
import { state } from './store';
import { textureUrl } from './textureLibrary';

const images = new Map<string, HTMLImageElement | 'loading' | 'failed'>();
let version = 0;
/** Those waiting for a picture to finish (DC-152: the storey picture is painted once all are there). */
const waiting = new Map<string, ((img: HTMLImageElement | null) => void)[]>();

function settle(ref: string, img: HTMLImageElement | null): void {
  for (const done of waiting.get(ref) ?? []) done(img);
  waiting.delete(ref);
}

/** Changes whenever a picture finished loading. */
export function textureImagesVersion(): number {
  return version;
}

/** The picture of texture `ref` once loaded (asked for the first time: loading starts); null until then or if it has none. */
export function textureImage(ref: string): HTMLImageElement | null {
  const have = images.get(ref);
  if (have instanceof HTMLImageElement) return have;
  if (have) return null;
  const entry = state.textures.entries.find((x) => x.ref === ref);
  const url = entry ? textureUrl(entry) : null;
  // Not in the library (yet): asked again once the library has loaded.
  if (!url) return null;
  images.set(ref, 'loading');
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    images.set(ref, img);
    version++;
    settle(ref, img);
  };
  img.onerror = () => {
    images.set(ref, 'failed');
    settle(ref, null);
  };
  img.src = url;
  return null;
}

/** The picture of texture `ref`, once it has loaded; null if it has none or could not be loaded. */
export function loadTextureImage(ref: string): Promise<HTMLImageElement | null> {
  const now = textureImage(ref);
  if (now) return Promise.resolve(now);
  if (images.get(ref) !== 'loading') return Promise.resolve(null);
  return new Promise((done) => waiting.set(ref, [...(waiting.get(ref) ?? []), done]));
}
