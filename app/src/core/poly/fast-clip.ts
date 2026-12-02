/**
 * Cuts and unions of polygons for what runs with every step of a dragged figure (DC-182): what is
 * seen and lit, the TV's light cut to what is seen, and what is remembered of it. Clipper2 computes on whole numbers – here
 * 1/100 map pixel – which is fast and does not trip over edges that almost coincide. Everything
 * else (the Map Forge, the DM's fog tools) stays with polyclip-ts (`polygon-clip.ts`).
 */
import { booleanOpDWithPolyTree, ClipType, FillRule, isPositiveD, PolyTreeD, type PathD, type PathsD, type PolyPathD } from 'clipper2-ts';
import type { Polygon, Ring } from './types';

/** Decimal places kept: 1/100 map pixel. */
const PRECISION = 2;

/** A ring as a path running the way asked for: outer rings one way, holes the other. */
function path(ring: Ring, positive: boolean): PathD {
  const points = ring.map(([x, y]) => ({ x, y }));
  return isPositiveD(points) === positive ? points : points.reverse();
}

/**
 * Polygons as paths. Outer rings run one way and holes the other, and only what is wound
 * positively counts (`FillRule.Positive`): a hole opens its own polygon only – another polygon
 * over it still covers it – and polygons that overlap add up to their union, as the lists of
 * areas here mean it. Holes that overlap, repeat or reach outside their polygon (a damaged fog
 * file) never add area: this decides what the TV gets, so it errs towards less.
 */
function paths(polygons: readonly Polygon[]): PathsD {
  return polygons.flatMap((p) => [path(p.outer, true), ...p.holes.map((hole) => path(hole, false))]);
}

const ring = (points: PathD | null): Ring => (points ?? []).map((p): [number, number] => [p.x, p.y]);

/** The areas under `node`: each outer ring with its holes; what lies inside a hole is an area of its own. */
function collect(node: PolyPathD, out: Polygon[]): void {
  for (let i = 0; i < node.count; i++) {
    const outer = node.child(i);
    const holes: Ring[] = [];
    for (let h = 0; h < outer.count; h++) {
      const hole = outer.child(h);
      holes.push(ring(hole.poly));
      collect(hole, out);
    }
    out.push({ outer: ring(outer.poly), holes });
  }
}

function clip(type: ClipType, a: readonly Polygon[], b: readonly Polygon[]): Polygon[] {
  const tree = new PolyTreeD();
  booleanOpDWithPolyTree(type, paths(a), paths(b), tree, FillRule.Positive, PRECISION);
  const out: Polygon[] = [];
  collect(tree, out);
  return out;
}

/** What lies in `a` and in `b` (each the union of its polygons). */
export function intersectAreas(a: readonly Polygon[], b: readonly Polygon[]): Polygon[] {
  return a.length && b.length ? clip(ClipType.Intersection, a, b) : [];
}

/** What lies in `a` or in `b`, as areas that do not overlap. */
export function uniteAreas(a: readonly Polygon[], b: readonly Polygon[]): Polygon[] {
  return a.length || b.length ? clip(ClipType.Union, a, b) : [];
}

/** What lies in `a` and not in `b`. */
export function subtractAreas(a: readonly Polygon[], b: readonly Polygon[]): Polygon[] {
  if (!a.length) return [];
  return b.length ? clip(ClipType.Difference, a, b) : clip(ClipType.Union, a, []);
}
