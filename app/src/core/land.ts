/**
 * The ground of a storey in pieces (E-113): a rise drawn from the storey below – a rectangle, circle,
 * freeform shape or brush strokes. A shape meeting a piece melts into it; lowering takes away from
 * every piece it touches. Where a storey has no ground it is open: the storey below shows there,
 * darker the deeper it lies. Pure; the table window may import it (no file code – what needs the
 * storeys is in `terrainSteps.ts` and `openLook.ts`).
 */
import { sparedByTools } from './scene';
import { growAreas, intersectAreas, subtractAreas, uniteAreas } from './poly/fast-clip';
import { simplifyShape } from './waters';
import type { Polygon } from './poly/types';
import type { Land, Material } from './sidecar';

/** A drawn shape: one piece with every piece it overlaps (the topmost keeps its id, surface and flags), else a new one `id` with surface `fill`. */
export function addLand(land: readonly Land[], part: Polygon, id: string, fill?: string): Land[] {
  const touched = land.filter((c) => !sparedByTools(c) && intersectAreas(c.shape, [part]).length > 0);
  if (!touched.length) return [...land, { id, shape: simplifyShape([part]), ...(fill ? { fill } : {}) }];
  const top = touched.at(-1)!;
  const shape = simplifyShape(touched.reduce((all, c) => uniteAreas(all, c.shape), [part]));
  const gone = new Set(touched.map((c) => c.id));
  return land.flatMap((c) => (c === top ? [{ ...c, shape }] : gone.has(c.id) ? [] : [c]));
}

/** `part` taken away from every piece it touches; one with nothing left goes. Nothing touched: the same list. */
export function cutLand(land: readonly Land[], part: Polygon): readonly Land[] {
  const hit = (c: Land) => !sparedByTools(c) && intersectAreas(c.shape, [part]).length > 0;
  if (!land.some(hit)) return land;
  return land.flatMap((c) => {
    if (!hit(c)) return [c];
    const shape = simplifyShape(subtractAreas(c.shape, [part]));
    return shape.length ? [{ ...c, shape }] : [];
  });
}

/** The surfaces of `land` as materials (drawn under everything else on the storey); a piece without a surface has none. */
export function landSurfaces(land: readonly Land[]): Material[] {
  return land.flatMap((l) => (l.fill ? [{ id: `land-${l.id}`, shape: l.shape, fill: l.fill, rotation: 0, opacity: 1, softEdge: 0, edge: null, edgeWidth: 0, edgeSide: 'center' as const }] : []));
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
