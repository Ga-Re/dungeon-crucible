/**
 * Cutouts (DC-199): areas of a storey that are open, drawn as water is – a rectangle, circle, freeform
 * shape or brush strokes. Nothing of the storey is drawn in a cutout: the storey below shows there,
 * darker the deeper it lies, and what stands there is seen from above. A shape meeting a cutout
 * melts into it; Alt takes away from every cutout it touches. Pure; the table window may import it
 * (no file code – what needs the storeys is in `cutoutLook.ts`).
 */
import { sparedByTools } from './scene';
import { growAreas, intersectAreas, subtractAreas, uniteAreas } from './poly/fast-clip';
import { simplifyShape } from './waters';
import type { Polygon } from './poly/types';
import type { Cutout } from './sidecar';

/** A drawn shape: one cutout with every cutout it overlaps (the topmost keeps its id and flags), else a new one `id`. */
export function addCutout(cutouts: readonly Cutout[], part: Polygon, id: string): Cutout[] {
  const touched = cutouts.filter((c) => !sparedByTools(c) && intersectAreas(c.shape, [part]).length > 0);
  if (!touched.length) return [...cutouts, { id, shape: simplifyShape([part]) }];
  const top = touched.at(-1)!;
  const shape = simplifyShape(touched.reduce((all, c) => uniteAreas(all, c.shape), [part]));
  const gone = new Set(touched.map((c) => c.id));
  return cutouts.flatMap((c) => (c === top ? [{ ...c, shape }] : gone.has(c.id) ? [] : [c]));
}

/** Alt: `part` closed again in every cutout it touches; one with nothing left goes. Nothing touched: the same list. */
export function closeCutouts(cutouts: readonly Cutout[], part: Polygon): readonly Cutout[] {
  const hit = (c: Cutout) => !sparedByTools(c) && intersectAreas(c.shape, [part]).length > 0;
  if (!cutouts.some(hit)) return cutouts;
  return cutouts.flatMap((c) => {
    if (!hit(c)) return [c];
    const shape = simplifyShape(subtractAreas(c.shape, [part]));
    return shape.length ? [{ ...c, shape }] : [];
  });
}

/** Everything open on a storey: its cutouts as areas. */
export function cutoutAreas(cutouts: readonly Cutout[]): Polygon[] {
  return cutouts.flatMap((c) => c.shape);
}

/**
 * How dark the storey below shows through a cutout `depthFt` feet deep (0 … 1 of black): a little
 * at once, so "below" reads, then more with every foot, never black.
 */
export function depthShade(depthFt: number): number {
  return Math.min(0.65, 0.12 + Math.max(0, depthFt) * 0.012);
}

/** How wide the shadow of a cutout's edge falls on the storey below, in map px: with the depth, a cell and a half at most. */
export function rimShadow(depthFt: number, cellPx: number, feetPerCell: number): number {
  const cells = Math.max(0, depthFt) / Math.max(1, feetPerCell);
  return Math.min(1.5, 0.25 + cells * 0.3) * cellPx;
}

/**
 * The shadow of a cutout's edge as bands inside `areas`: band `i` of `steps` reaches `rimPx · i / steps`
 * in from the edge. Filled one over the other with a little black each, they are darkest at the edge
 * and fade inward. A band that cannot be worked out is left out.
 */
export function rimBands(areas: readonly Polygon[], rimPx: number, steps: number): Polygon[][] {
  if (!(rimPx > 0) || !areas.length) return [];
  const out: Polygon[][] = [];
  for (let i = 1; i <= steps; i++) {
    try {
      out.push(subtractAreas(areas, growAreas(areas, (-rimPx * i) / steps)));
    } catch {
      // Clipping noise: this band is missing, the others still shade.
    }
  }
  return out;
}
