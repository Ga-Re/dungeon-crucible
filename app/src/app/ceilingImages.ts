/**
 * The pictures ceilings show (DC-200): the picture of the storey above, loaded once by its address.
 * Until it is there a ceiling is plain.
 */
import { loadImageOnce } from '../render/mapImages';

/** Pictures kept: the storey shown, a few changes back. */
const KEEP = 4;

const images = new Map<string, HTMLImageElement | 'loading' | 'failed'>();
let version = 0;

/** Changes whenever a picture finished loading. */
export function ceilingImagesVersion(): number {
  return version;
}

/** The picture at `url` once loaded (asked for the first time: loading starts, `ready` is called when done); null until then or if it failed. */
export function ceilingImage(url: string, ready: () => void): HTMLImageElement | null {
  const have = images.get(url);
  if (have && typeof have === 'object') return have;
  if (have) return null;
  images.set(url, 'loading');
  while (images.size > KEEP) images.delete(images.keys().next().value!);
  loadImageOnce(url).then(
    (img) => {
      images.set(url, img);
      version++;
      ready();
    },
    () => images.set(url, 'failed'),
  );
  return null;
}
