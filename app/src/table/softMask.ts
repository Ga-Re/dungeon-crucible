/**
 * The soft edge of an underground's footprint (E-62, A.8) as a CSS mask: drawn once per outline and
 * turn into a small picture – blurred, white inside – which every move of the camera only places
 * and scales. Before, a blurred SVG was rasterised again for every frame at the view's full size,
 * which cost the TV a fifth of its frames in 4K. Shared by the TV and the DM window.
 */
import type { Polygon } from '../core/poly/types';

/** The picture's longer side at most (px): the edge is soft anyway. */
const MAX_SIDE = 1024;

export interface MaskCamera {
  readonly centerX: number;
  readonly centerY: number;
  readonly zoom: number;
  /** Degrees, a multiple of 90. */
  readonly rotation: number;
}

export interface MaskStyle {
  readonly image: string;
  readonly position: string;
  readonly size: string;
}

export interface SoftMask {
  /**
   * The mask for `polys` (map px) with an edge `edge` map px wide, placed by `cam` on a view of
   * `view` (CSS px). Null until its first picture is made (the caller cuts hard meanwhile); while a
   * new outline's picture is made, the last one stays.
   */
  style(polys: readonly Polygon[], edge: number, cam: MaskCamera, view: { width: number; height: number }): MaskStyle | null;
  dispose(): void;
}

interface Picture {
  readonly url: string;
  /** Its top left corner and size in the turned map's frame (map px). */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function createSoftMask(doc: Document = document): SoftMask {
  let key = '';
  let shown: Picture | null = null;
  let disposed = false;

  const make = (polys: readonly Polygon[], edge: number, rotation: number, forKey: string) => {
    const a = (rotation * Math.PI) / 180;
    const cos = Math.round(Math.cos(a));
    const sin = Math.round(Math.sin(a));
    // The outline turned as the camera turns it, and its box with room for the blur.
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const p of polys)
      for (const [x, y] of p.outer) {
        const tx = cos * x - sin * y;
        const ty = sin * x + cos * y;
        x0 = Math.min(x0, tx);
        y0 = Math.min(y0, ty);
        x1 = Math.max(x1, tx);
        y1 = Math.max(y1, ty);
      }
    if (!Number.isFinite(x0)) return;
    const pad = edge * 2;
    const box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
    const s = Math.min(1, MAX_SIDE / Math.max(box.w, box.h));
    const canvas = doc.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(box.w * s));
    canvas.height = Math.max(1, Math.ceil(box.h * s));
    const g = canvas.getContext('2d');
    if (!g) return;
    g.setTransform(s * cos, s * sin, -s * sin, s * cos, -box.x * s, -box.y * s);
    g.filter = `blur(${Math.max(0.5, (edge * s) / 2).toFixed(2)}px)`;
    g.fillStyle = '#fff';
    g.beginPath();
    for (const p of polys)
      for (const ring of [p.outer, ...p.holes]) {
        ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      }
    g.fill('evenodd');
    canvas.toBlob((blob) => {
      // Too late: another outline came, or the view went.
      if (!blob || disposed || forKey !== key) return;
      if (shown) URL.revokeObjectURL(shown.url);
      shown = { url: URL.createObjectURL(blob), ...box };
    });
  };

  return {
    style(polys, edge, cam, view) {
      const next = JSON.stringify([polys, Math.round(edge * 100), cam.rotation]);
      if (next !== key) {
        key = next;
        make(polys, edge, cam.rotation, next);
      }
      if (!shown) return null;
      // Where the picture's corner lands: screen = turn(p − centre) · zoom + view / 2.
      const a = (cam.rotation * Math.PI) / 180;
      const cos = Math.round(Math.cos(a));
      const sin = Math.round(Math.sin(a));
      const cx = cos * cam.centerX - sin * cam.centerY;
      const cy = sin * cam.centerX + cos * cam.centerY;
      const left = (shown.x - cx) * cam.zoom + view.width / 2;
      const top = (shown.y - cy) * cam.zoom + view.height / 2;
      return { image: `url("${shown.url}")`, position: `${left.toFixed(1)}px ${top.toFixed(1)}px`, size: `${(shown.w * cam.zoom).toFixed(1)}px ${(shown.h * cam.zoom).toFixed(1)}px` };
    },
    dispose() {
      disposed = true;
      if (shown) URL.revokeObjectURL(shown.url);
      shown = null;
    },
  };
}

/** Applies `mask` to `el` (none: removed): no repeat, placed and sized as it says. */
export function applyMask(el: HTMLElement, mask: MaskStyle | null): void {
  el.style.maskImage = mask?.image ?? '';
  el.style.maskPosition = mask?.position ?? '';
  el.style.maskSize = mask?.size ?? '';
  el.style.maskRepeat = mask ? 'no-repeat' : '';
}
