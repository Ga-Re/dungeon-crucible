// The fog masks from the graphics card (DC-182) against what they have to be: the same polygons
// softened, mixed and scaled down by the plain functions the tests cover (`softFogAlpha`,
// `spreadMix`, `shrink`). Part of the benchmark, as it needs a real graphics card: run on the
// device, it shows that its driver computes the fog the app promises.
import 'pixi.js/unsafe-eval';
import { Texture, WebGLRenderer } from 'pixi.js';
import type { Polygon } from '../core/poly/types';
import { sampleOrder, shrink, spreadMix, DURATION_SHARES, type Grid } from '../render/pixi/fog-spread';
import { createMaskMaker, maskSize, paintRevealed, type GpuMask } from '../render/pixi/gpu-mask';
import { softFogAlpha } from '../render/pixi/soft-mask';

/** Rounding may differ by this much (of 255); more is a wrong mask. */
const TOLERANCE = 2;
const MAP = { width: 3840, height: 2160 };

const circle = (cx: number, cy: number, r: number, corners = 40): [number, number][] =>
  Array.from({ length: corners }, (_, i) => [cx + Math.cos((i / corners) * 2 * Math.PI) * r, cy + Math.sin((i / corners) * 2 * Math.PI) * r]);

/** Rooms, a hole, overlapping areas and one at the map's edge. */
const AREAS: Polygon[] = [
  { outer: [[200, 300], [1500, 250], [1700, 1400], [300, 1500]], holes: [circle(900, 800, 200)] },
  { outer: circle(2800, 1000, 600), holes: [] },
  { outer: [[1400, 900], [3000, 950], [2950, 1100], [1420, 1080]], holes: [] },
  { outer: [[3700, 2000], [3840, 2000], [3840, 2160], [3700, 2160]], holes: [] },
];

/** The largest difference, and how many texels that must be fully fogged are not (not one may be). */
function compare(got: Uint8Array, want: Uint8Array): { max: number; opened: number } {
  let max = 0;
  let opened = 0;
  for (let i = 0; i < want.length; i++) {
    const g = got[i] ?? 0;
    const w = want[i] ?? 0;
    max = Math.max(max, Math.abs(g - w));
    if (w === 255 && g !== 255) opened++;
  }
  return { max, opened };
}

/** One line for the report: the masks match, or which do not. */
export async function checkMasks(): Promise<string> {
  const renderer = new WebGLRenderer();
  const canvas = document.createElement('canvas');
  try {
    await renderer.init({ canvas, width: 16, height: 16, antialias: false });
    const maker = createMaskMaker(renderer);
    const { width, height, texel } = maskSize(MAP);
    /** A texel stays revealed only if it and the eight round it are (beyond the border counts as it is at the border). */
    const shrunk = (open: Uint8Array): Uint8Array => {
      const out = new Uint8Array(open.length);
      const at = (x: number, y: number) => open[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ?? 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          let all = 255;
          for (let dy = -1; dy <= 1 && all; dy++) for (let dx = -1; dx <= 1 && all; dx++) all = at(x + dx, y + dy);
          out[y * width + x] = all;
        }
      }
      return out;
    };
    // What the mask has to be (DC-184): the area as the graphics card fills it, shrunk by a texel,
    // then softened as `softFogAlpha` says.
    const reference = (areas: readonly Polygon[], edge: number): Uint8Array => {
      const open = shrunk(maker.painted(areas, MAP).data);
      return edge > 0 ? softFogAlpha({ width, height, data: open }, Math.max(2, Math.round(edge / texel))) : open.map((v) => 255 - v);
    };
    /** Texels the exact painting (2D canvas) covers only partly or not at all: fully fogged in every mask. */
    const mustFog = (areas: readonly Polygon[]): Uint8Array => {
      const pixels = paintRevealed(areas, width, height, texel).getContext('2d')?.getImageData(0, 0, width, height).data;
      if (!pixels) throw new Error('No 2D canvas.');
      const fog = new Uint8Array(width * height);
      for (let i = 0; i < fog.length; i++) fog[i] = pixels[i * 4] === 255 ? 0 : 255;
      return fog;
    };
    const read = (mask: GpuMask): Uint8Array => {
      const { pixels } = renderer.extract.pixels({ target: mask.texture });
      const alpha = new Uint8Array(mask.width * mask.height);
      for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3] ?? 0;
      return alpha;
    };
    const wrong: string[] = [];
    let worst = 0;
    const note = (name: string, got: Uint8Array, want: Uint8Array) => {
      const { max, opened } = compare(got, want);
      worst = Math.max(worst, max);
      if (max > TOLERANCE || opened > 0) wrong.push(`${name} (off by up to ${max}, ${opened} fogged texels not fully fogged)`);
    };
    for (const edge of [0, 35, 140]) {
      const mask = maker.soft(AREAS, MAP, edge);
      const got = read(mask);
      note(edge ? `soft edge ${edge} px` : 'hard edge', got, reference(AREAS, edge));
      // And never less fog than the exact painting asks for.
      const exact = mustFog(AREAS);
      const opened = compare(got, exact).opened;
      if (opened > 0) wrong.push(`${edge ? `soft edge ${edge} px` : 'hard edge'}: ${opened} texels the exact painting hides are not fully fogged`);
      mask.texture.destroy(true);
    }
    const from = maker.soft(AREAS.slice(0, 2), MAP, 35);
    const to = maker.soft(AREAS, MAP, 35);
    const copied = maker.copy(to);
    note('copy', read(copied), read(to));
    const order: Grid = { width: 4, height: 2, data: new Uint8Array([0, 60, 120, 180, 255, 200, 100, 30]) };
    const orderCanvas = document.createElement('canvas');
    orderCanvas.width = order.width;
    orderCanvas.height = order.height;
    const context = orderCanvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas.');
    const image = context.createImageData(order.width, order.height);
    order.data.forEach((value, i) => (image.data[i * 4 + 3] = value));
    context.putImageData(image, 0, 0);
    const orderTexture = Texture.from(orderCanvas, true);
    orderTexture.source.scaleMode = 'nearest';
    const mixed = maker.mixed({ from: from.texture, to: to.texture, order: orderTexture, shares: DURATION_SHARES }, 0.5, to);
    note('fade', read(mixed), spreadMix(read(from), read(to), sampleOrder(order, width, height), 0.5, DURATION_SHARES));
    const factor = 4;
    // A mean: full fog may come out one step lower by rounding, so only the difference counts.
    worst = Math.max(worst, compare(maker.coarse(to, factor).data, shrink({ width, height, data: read(to) }, factor).data).max);
    if (worst > TOLERANCE) wrong.push(`scaled down (off by up to ${worst})`);
    for (const mask of [from, to, copied, mixed]) mask.texture.destroy(true);
    orderTexture.destroy(true);
    maker.destroy();
    return wrong.length ? `WRONG – ${wrong.join('; ')}` : `match the reference (largest difference ${worst} of 255, every fogged texel fully fogged)`;
  } catch (error) {
    return `could not be checked (${String(error)})`;
  } finally {
    renderer.destroy();
  }
}
