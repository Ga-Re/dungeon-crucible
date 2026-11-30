/**
 * A storey's picture made on saving (E-102, DC-152): what is built on it – ground, patterns, walls –
 * drawn at 140 px per cell, transparent where nothing is built. A large map gets fewer pixels per
 * cell (DM 2026-11-30): at most 64 million pixels and 16 383 px a side (WebP's limit). Pure.
 */

/** Pixels per grid cell in the picture, as far as the limits allow. */
export const PICTURE_PX_PER_CELL = 140;
/** WebP's largest side. */
export const PICTURE_MAX_SIDE = 16383;
/** At most this many pixels: painting a picture needs four bytes for each, at once. */
export const PICTURE_MAX_PIXELS = 64_000_000;

/** The picture's size for a map of `widthPx` × `heightPx` with cells of `cellPx`, and its pixels per map pixel. */
export function pictureSize(widthPx: number, heightPx: number, cellPx: number): { width: number; height: number; scale: number } {
  const w = Math.max(1, widthPx);
  const h = Math.max(1, heightPx);
  const scale = Math.min(PICTURE_PX_PER_CELL / cellPx, PICTURE_MAX_SIDE / Math.max(w, h), Math.sqrt(PICTURE_MAX_PIXELS / (w * h)));
  return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)), scale };
}
