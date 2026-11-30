/**
 * Pictures of the texture library for drawing (ground slots, patterns – E-102): loaded once by
 * reference, kept for the session. A picture that finished loading bumps the version, so the map
 * view draws again.
 */
import { state } from './store';
import { textureUrl } from './textureLibrary';

const images = new Map<string, HTMLImageElement | 'loading' | 'failed'>();
let version = 0;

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
  };
  img.onerror = () => images.set(ref, 'failed');
  img.src = url;
  return null;
}
