/**
 * Cuts and unions of polygons for what runs with every step of a dragged figure (DC-182): what is
 * seen and lit, the TV's light cut to what is seen, and what is remembered of it. Clipper2 computes on whole numbers – here
 * 1/100 map pixel – which is fast and does not trip over edges that almost coincide. Everything
 * else (the Map Forge, the DM's fog tools) stays with polyclip-ts (`polygon-clip.ts`).
 */
import { booleanOpDWithPolyTree, ClipType, EndType, FillRule, inflatePathsD, isPositiveD, JoinType, PolyTreeD, type PathD, type PathsD, type PolyPathD } from 'clipper2-ts';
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

/**
 * `polygons` as areas without holes that cover the same: a polygon with holes is cut along a line
 * through its first hole until none is left. For drawing – cutting a polygon with holes into
 * triangles goes wrong where a hole touches the outline (a wall that closes a room), and a wedge
 * shows across it; a polygon without holes has no such case. The pieces meet exactly along the cuts.
 */
export function withoutHoles(polygons: readonly Polygon[]): Polygon[] {
  const out: Polygon[] = [];
  const todo = [...polygons];
  // Every cut opens at least one hole; the limit is for input that is not what it should be.
  for (let rounds = 0; todo.length && rounds < 10_000; rounds++) {
    const p = todo.pop()!;
    const hole = p.holes[0];
    if (!hole) {
      out.push(p);
      continue;
    }
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, y] of p.outer) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    let h0 = Infinity;
    let h1 = -Infinity;
    for (const [, y] of hole) {
      h0 = Math.min(h0, y);
      h1 = Math.max(h1, y);
    }
    const cut = (h0 + h1) / 2;
    const upper: Polygon = { outer: [[x0 - 1, y0 - 1], [x1 + 1, y0 - 1], [x1 + 1, cut], [x0 - 1, cut]], holes: [] };
    const lower: Polygon = { outer: [[x0 - 1, cut], [x1 + 1, cut], [x1 + 1, y1 + 1], [x0 - 1, y1 + 1]], holes: [] };
    const pieces = [...clip(ClipType.Intersection, [p], [upper]), ...clip(ClipType.Intersection, [p], [lower])];
    // A cut that changed nothing (a hole without height): drawn as it is rather than cut for ever.
    if (pieces.some((q) => q.holes.length >= p.holes.length && pieces.length <= 2)) out.push(...pieces.map((q) => ({ outer: q.outer, holes: [] })));
    else todo.push(...pieces);
  }
  return out;
}

/**
 * `polygons` grown by `delta` map pixels all round (corners kept sharp); shrunk with a negative one.
 * `round`: corners rounded instead – every point of the new outline as far from the old one, which a
 * shadow along a jagged outline needs (sharp corners throw spikes there).
 */
export function growAreas(polygons: readonly Polygon[], delta: number, round = false): Polygon[] {
  if (!polygons.length || delta === 0) return [...polygons];
  const grown = inflatePathsD(paths(polygons), delta, round ? JoinType.Round : JoinType.Miter, EndType.Polygon, 2, PRECISION, round ? Math.max(0.5, Math.abs(delta) / 16) : 0);
  // Tidied into areas with their holes.
  const tree = new PolyTreeD();
  booleanOpDWithPolyTree(ClipType.Union, grown, [], tree, FillRule.NonZero, PRECISION);
  const out: Polygon[] = [];
  collect(tree, out);
  return out;
}
