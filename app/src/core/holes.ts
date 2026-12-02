/**
 * Holes in a storey (DC-160, E-109): where nothing is built on it – its picture see-through –, the TV
 * shows the storey below, and figures standing there below. A storey's picture, scaled down, as a
 * mask of where it is see-through. Pure.
 */

/** A storey picture's opacity, one byte a pixel, stretched over the map. */
export interface HoleMask {
  readonly width: number;
  readonly height: number;
  readonly alpha: Uint8Array | Uint8ClampedArray;
}

/** Below this opacity a pixel counts as a hole. */
const SEE_THROUGH = 128;

/** Whether `p` lies on one of `assets` (centred, `rotation` degrees): above, a placed asset counts as built (DC-179). */
export function onAsset(assets: readonly { x: number; y: number; width: number; height: number; rotation: number }[], p: { x: number; y: number }): boolean {
  return assets.some((a) => {
    const r = (-a.rotation * Math.PI) / 180;
    const dx = p.x - a.x;
    const dy = p.y - a.y;
    const lx = dx * Math.cos(r) - dy * Math.sin(r);
    const ly = dx * Math.sin(r) + dy * Math.cos(r);
    return Math.abs(lx) <= a.width / 2 && Math.abs(ly) <= a.height / 2;
  });
}

/** Whether `p` (map px; the map `mapW` × `mapH`) lies in a hole of `mask`; off the map: no. */
export function inHole(mask: HoleMask, mapW: number, mapH: number, p: { x: number; y: number }): boolean {
  if (!(mapW > 0 && mapH > 0) || p.x < 0 || p.y < 0 || p.x >= mapW || p.y >= mapH) return false;
  const x = Math.min(mask.width - 1, Math.floor((p.x / mapW) * mask.width));
  const y = Math.min(mask.height - 1, Math.floor((p.y / mapH) * mask.height));
  return (mask.alpha[y * mask.width + x] ?? 255) < SEE_THROUGH;
}
