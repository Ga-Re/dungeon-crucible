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
import type { DrawnMaterial } from './materials';
import type { Land } from './sidecar';

/** How a piece of ground looks: its surface and its edge. */
export type LandLook = Pick<Land, 'fill' | 'rim' | 'rimTexture' | 'rimWidth' | 'rimSight' | 'rockTexture' | 'rockColor' | 'roughness' | 'shadow' | 'darken'>;

/** Whether the edge of `l` blocks sight from below (DC-206): a cliff and a wall do, unless set otherwise. */
export function rimBlocks(l: LandLook): boolean {
  return l.rimSight ?? ((l.rim ?? 'cliff') === 'cliff' || l.rim === 'wall');
}

/** A drawn shape: one piece with every piece it overlaps (the topmost keeps its id, look and flags), else a new one `id` with `look`. */
export function addLand(land: readonly Land[], part: Polygon, id: string, look: LandLook = {}): Land[] {
  const touched = land.filter((c) => !sparedByTools(c) && intersectAreas(c.shape, [part]).length > 0);
  if (!touched.length) return [...land, { id, shape: simplifyShape([part]), ...look }];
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

/**
 * The surfaces and edge strips of `land` as materials (drawn under everything else on the storey): the
 * strip runs along the inside of the outline, so it lies on the piece – also when the storey below
 * shows the piece from under it. A piece with neither has none; one with a strip only has an empty
 * `fill` (nothing is filled).
 */
export function landSurfaces(land: readonly Land[], cellPx: number): DrawnMaterial[] {
  return land.flatMap((l) => {
    const strip = stripOf(l, cellPx);
    if (!l.fill && !strip) return [];
    return [{ id: `land-${l.id}`, shape: l.shape, fill: l.fill ?? '', rotation: 0, opacity: 1, softEdge: 0, edge: null, edgeWidth: 0, edgeSide: 'inside' as const, ...strip }];
  });
}

/**
 * The edge strip of a piece of ground as a material's; null: none (no edge, or none chosen). It reaches
 * a third of its width out over the outline (DM 2026-12-05: along a rough outline bare ground showed
 * between strip and edge) – the same on the storey the piece stands on and on its own.
 */
function stripOf(l: Land, cellPx: number): Pick<DrawnMaterial, 'edge' | 'edgeWidth' | 'edgeReach'> | null {
  if (l.rim === 'none' || !l.rimTexture) return null;
  const width = l.rimWidth ?? cellPx / 2;
  return { edge: l.rimTexture, edgeWidth: width, edgeReach: width / 3 };
}

/**
 * The edge strips of `rises` as they show on the storey they stand on (DM 2026-12-04): the same strip
 * as on the rise's own storey, on its rock – nothing filled, its surface belongs to the storey above.
 * Not where a cave is dug out of the rise (DM 2026-12-05: its mouth is open).
 */
export function riseEdges(rises: readonly Land[], cellPx: number): DrawnMaterial[] {
  return rises.flatMap((l) => {
    const strip = stripOf(l, cellPx);
    return strip ? [{ id: `rise-${l.id}`, shape: l.shape, fill: '', rotation: 0, opacity: 1, softEdge: 0, edgeSide: 'inside' as const, ...strip, edgeSkipsDug: true }] : [];
  });
}

/** How wide the shadow of a cutout's edge falls on the storey below, in map px: with the depth, a cell and a half at most. */
export function rimShadow(depthFt: number, cellPx: number, feetPerCell: number): number {
  const cells = Math.max(0, depthFt) / Math.max(1, feetPerCell);
  return Math.min(1.5, 0.25 + cells * 0.3) * cellPx;
}

/**
 * The shadow of a cutout's edge as bands inside `areas`: band `i` of `steps` reaches `rimPx · i / steps`
 * in from the edge. Filled one over the other with a little black each, they are darkest at the edge
 * and fade inward – each as far from the edge everywhere (rounded: along a rough outline sharp corners
 * threw spikes of shadow, DM 2026-12-05). A band that cannot be worked out is left out.
 */
export function rimBands(areas: readonly Polygon[], rimPx: number, steps: number): Polygon[][] {
  if (!(rimPx > 0) || !areas.length) return [];
  const out: Polygon[][] = [];
  for (let i = 1; i <= steps; i++) {
    try {
      out.push(subtractAreas(areas, growAreas(areas, (-rimPx * i) / steps, true)));
    } catch {
      // Clipping noise: this band is missing, the others still shade.
    }
  }
  return out;
}
