/**
 * A cliff as a height step (DC-200, E-112): the area on a cliff's upper side – inside a closed
 * cliff, or between a cliff and the map's edge where both its ends reach it. That area becomes a
 * ceiling on the cliff's storey and ground on the one above. Pure.
 */
import { areaContains } from './areas';
import { addCeiling } from './ceilings';
import type { Point } from './geometry';
import { intersectAreas, subtractAreas } from './poly/fast-clip';
import type { Polygon } from './poly/types';
import { belowCliff } from './scene';
import type { Material, Storey } from './sidecar';
import { simplifyShape } from './waters';

type Ring = [number, number][];

/** Where `p` lies along the map's edge, walked clockwise from the top left corner, and the point there. */
function onEdge(p: Point, w: number, h: number): { t: number; at: [number, number] } {
  const x = Math.max(0, Math.min(w, p.x));
  const y = Math.max(0, Math.min(h, p.y));
  const d = [y, w - x, h - y, x];
  const side = d.indexOf(Math.min(...d));
  if (side === 0) return { t: x, at: [x, 0] };
  if (side === 1) return { t: w + y, at: [w, y] };
  if (side === 2) return { t: w + h + (w - x), at: [x, h] };
  return { t: 2 * w + h + (h - y), at: [0, y] };
}

/** The map's corners passed walking its edge clockwise from `from` to `to`. */
function cornersBetween(from: number, to: number, w: number, h: number): Ring {
  const around = 2 * (w + h);
  const corners: { t: number; at: [number, number] }[] = [{ t: w, at: [w, 0] }, { t: w + h, at: [w, h] }, { t: 2 * w + h, at: [0, h] }, { t: around, at: [0, 0] }];
  const span = (((to - from) % around) + around) % around;
  return corners
    .map((c) => ({ at: c.at, d: (((c.t - from) % around) + around) % around }))
    .filter((c) => c.d > 0 && c.d < span)
    .sort((a, b) => a.d - b.d)
    .map((c) => c.at);
}

/**
 * The area on the upper side of a cliff drawn along `line` (its upper side left of the drawing
 * direction) on a map `width` × `height`. `closed`: a loop – inside it, or all around it. Open: both
 * ends must lie within `reach` of the map's edge (or beyond it). Null: neither, or no area.
 */
export function cliffPlateau(line: readonly Point[], closed: boolean, width: number, height: number, reach: number): Polygon[] | null {
  if (line.length < 2) return null;
  const map: Polygon = { outer: [[0, 0], [width, 0], [width, height], [0, height]], holes: [] };
  let ring: Ring;
  if (closed) {
    ring = line.slice(0, -1).map((p) => [p.x, p.y]);
  } else {
    const nearEdge = (p: Point) => Math.min(p.x, p.y, width - p.x, height - p.y) <= reach;
    const a = line[0]!;
    const b = line.at(-1)!;
    if (!nearEdge(a) || !nearEdge(b)) return null;
    const from = onEdge(a, width, height);
    const to = onEdge(b, width, height);
    const inside = line.slice(1, -1).map((p): [number, number] => [Math.max(0, Math.min(width, p.x)), Math.max(0, Math.min(height, p.y))]);
    ring = [from.at, ...inside, to.at, ...cornersBetween(to.t, from.t, width, height)];
  }
  if (ring.length < 3) return null;
  // Which side of the ring is the upper one: a point just left of the cliff's longest section.
  let longest = 0;
  let probe: Point | null = null;
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1]!;
    const q = line[i]!;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    if (len <= longest) continue;
    longest = len;
    // Left of the direction on a map whose y points down.
    const n = { x: (q.y - p.y) / len, y: -(q.x - p.x) / len };
    const side = { x: (p.x + q.x) / 2 + n.x * 2, y: (p.y + q.y) / 2 + n.y * 2 };
    probe = belowCliff({ x1: p.x, y1: p.y, x2: q.x, y2: q.y }, side) ? { x: (p.x + q.x) / 2 - n.x * 2, y: (p.y + q.y) / 2 - n.y * 2 } : side;
  }
  if (!probe) return null;
  const within: Polygon[] = [{ outer: ring, holes: [] }];
  const area = areaContains(within, probe) ? intersectAreas(within, [map]) : subtractAreas([map], within);
  const shape = simplifyShape(area);
  return shape.length ? shape : null;
}

/**
 * The storeys with a height step over `area`: a ceiling `ceilingId` on storey `lower` (melted into
 * those it meets) and, on the storey above it – `added` put there when it is the top one –,
 * `ground` laid over the area. The same list when `lower` is not there or nothing would be above.
 */
export function withHeightStep(storeys: readonly Storey[], lower: string, area: readonly Polygon[], ceilingId: string, ground: Material | null, added: Storey | null): Storey[] {
  const at = storeys.findIndex((s) => s.id === lower);
  if (at < 0 || (!storeys[at + 1] && !added)) return [...storeys];
  const list = storeys[at + 1] ? [...storeys] : [...storeys, added!];
  const below = list[at]!;
  const above = list[at + 1]!;
  list[at] = { ...below, roofs: area.reduce((roofs, part) => addCeiling(roofs, part, ceilingId), below.roofs) };
  if (ground) list[at + 1] = { ...above, materials: [...above.materials, ground] };
  return list;
}
