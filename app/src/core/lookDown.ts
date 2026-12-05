/**
 * Looking over an edge (DM 2026-12-05): a figure on higher ground sees down to the storeys below, but
 * the edge it looks over hides what lies close under it – the nearer the figure stands to the edge,
 * the nearer to the foot of the cliff it sees, straight down from the edge itself. The same line of
 * sight, the other way round, says whether a figure up there is seen from below: only one standing
 * near enough to the edge. And what was explored below counts on the storeys above, where one sees
 * down to it. Pure; nothing here reads a file.
 */
import { visibilityPolygon, type Point, type Segment } from './geometry';
import { isInside } from './poly/fog';
import { intersectAreas, subtractAreas } from './poly/fast-clip';
import type { LevelFog, Polygon, Ring } from './poly/types';

/** The height of a figure's eyes over the ground it stands on, in feet. */
export const EYE_FT = 5;

/** A storey seen from above: where one sees down to it, and how far below the viewer's ground it lies. */
export interface Drop {
  readonly storey: string;
  readonly through: readonly Polygon[];
  readonly depthFt: number;
}

/** What a viewer on a storey looks down over. */
export interface Brink {
  /** The storey's ground and buildings (map px); a list means their union. */
  readonly solid: readonly Polygon[];
  /** The storeys below, the nearest first. */
  readonly drops: readonly Drop[];
  /** A figure this near to an edge leans over it and looks straight down (map px): half a cell. */
  readonly nearPx: number;
  /** Edges are followed in steps of this length (map px). */
  readonly stepPx: number;
}

interface Box { x0: number; y0: number; x1: number; y1: number }

function boxOf(areas: readonly Polygon[]): Box | null {
  let box: Box | null = null;
  for (const p of areas) {
    for (const [x, y] of p.outer) {
      if (!box) box = { x0: x, y0: y, x1: x, y1: y };
      else {
        if (x < box.x0) box.x0 = x;
        if (x > box.x1) box.x1 = x;
        if (y < box.y0) box.y0 = y;
        if (y > box.y1) box.y1 = y;
      }
    }
  }
  return box;
}

/** Twice the area of `ring`, signed by the way it runs. */
function turn(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum;
}

/**
 * What the edges of `solid` hide from a viewer at `from` standing on it, of ground `factor` times as
 * far from the eye as the edge is high over it (`(depth + eye) / eye`): behind each piece of edge, a
 * strip that grows with the viewer's distance from that piece – none within `nearPx`. Only pieces
 * the viewer looks over from the inside, and only strips reaching into `within`. The strips overlap
 * each other and the ground: a list meaning their union, to be cut to where one looks down.
 */
export function hiddenBehindEdges(from: Point, solid: readonly Polygon[], factor: number, nearPx: number, stepPx: number, within: Box): Polygon[] {
  const out: Polygon[] = [];
  const beyond = (x: number, y: number): [number, number] => {
    const s = Math.hypot(x - from.x, y - from.y);
    const more = s > nearPx ? ((factor - 1) * (s - nearPx)) / s : 0;
    return [x + (x - from.x) * more, y + (y - from.y) * more];
  };
  const edges = (ring: Ring, inside: number) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      // The viewer on the ground's side of this edge: it looks over it.
      const side = (b[0] - a[0]) * (from.y - a[1]) - (b[1] - a[1]) * (from.x - a[0]);
      if (side * inside <= 0) continue;
      // Close to the viewer the strip's depth changes fast along the edge: finer pieces there.
      const mx = Math.max(Math.min(a[0], b[0]), Math.min(Math.max(a[0], b[0]), from.x));
      const my = Math.max(Math.min(a[1], b[1]), Math.min(Math.max(a[1], b[1]), from.y));
      // (By the edge's box: never farther than the edge itself.)
      const close = Math.hypot(mx - from.x, my - from.y) < stepPx * 3;
      const pieces = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (close ? stepPx / 4 : stepPx)));
      for (let k = 0; k < pieces; k++) {
        const p: [number, number] = [a[0] + ((b[0] - a[0]) * k) / pieces, a[1] + ((b[1] - a[1]) * k) / pieces];
        const q: [number, number] = [a[0] + ((b[0] - a[0]) * (k + 1)) / pieces, a[1] + ((b[1] - a[1]) * (k + 1)) / pieces];
        const p2 = beyond(p[0], p[1]);
        const q2 = beyond(q[0], q[1]);
        if (Math.max(p[0], q[0], p2[0], q2[0]) < within.x0 || Math.min(p[0], q[0], p2[0], q2[0]) > within.x1 || Math.max(p[1], q[1], p2[1], q2[1]) < within.y0 || Math.min(p[1], q[1], p2[1], q2[1]) > within.y1) continue;
        // A strip of no width (the viewer at the edge) hides nothing.
        if (Math.hypot(p2[0] - p[0], p2[1] - p[1]) < 0.01 && Math.hypot(q2[0] - q[0], q2[1] - q[1]) < 0.01) continue;
        out.push({ outer: [p, q, q2, p2], holes: [] });
      }
    }
  };
  for (const part of solid) {
    const way = Math.sign(turn(part.outer));
    edges(part.outer, way);
    // A hole's ring runs round what is open: the ground lies outside it.
    for (const hole of part.holes) edges(hole, -Math.sign(turn(hole)));
  }
  return out;
}

/** By the sight of a viewer: what is left of it over the edges, for as long as the brink is the same. */
const overEdges = new WeakMap<readonly Polygon[], { brink: Brink; x: number; y: number; sight: Polygon[] }>();

/**
 * `sight` of a viewer at `from` without what the edges it looks over hide on the storeys below. A
 * viewer not standing on the storey's ground (put over a pit by the DM) sees as before. A failure of
 * the clipping library: nothing seen where one looks down – less, never more.
 */
export function sightOverEdges(sight: Polygon[], from: Point, brink: Brink): Polygon[] {
  if (!sight.length || !brink.drops.length) return sight;
  const had = overEdges.get(sight);
  if (had && had.brink === brink && had.x === from.x && had.y === from.y) return had.sight;
  let out = sight;
  if (isInside(brink.solid, [from.x, from.y])) {
    const seen = boxOf(sight)!;
    try {
      const hidden: Polygon[] = [];
      for (const drop of brink.drops) {
        const open = boxOf(drop.through);
        if (!open) break;
        const within = { x0: Math.max(seen.x0, open.x0), y0: Math.max(seen.y0, open.y0), x1: Math.min(seen.x1, open.x1), y1: Math.min(seen.y1, open.y1) };
        if (within.x0 > within.x1 || within.y0 > within.y1) continue;
        const strips = hiddenBehindEdges(from, brink.solid, (drop.depthFt + EYE_FT) / EYE_FT, brink.nearPx, brink.stepPx, within);
        if (strips.length) hidden.push(...intersectAreas(strips, drop.through));
      }
      if (hidden.length) out = subtractAreas(sight, hidden);
    } catch {
      out = subtractAreas(sight, brink.drops[0]!.through);
    }
  }
  overEdges.set(sight, { brink, x: from.x, y: from.y, sight: out });
  return out;
}

/** By the ground of a storey: its edges as segments. */
const edgesOf = new WeakMap<readonly Polygon[], Segment[]>();
function edgeSegments(solid: readonly Polygon[]): Segment[] {
  let made = edgesOf.get(solid);
  if (!made) {
    made = solid.flatMap((p) => [p.outer, ...p.holes]).flatMap((ring) => ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      return { x1: a[0], y1: a[1], x2: b[0], y2: b[1] };
    }));
    edgesOf.set(solid, made);
  }
  return made;
}

/** By the sight of a viewer: what is left of it in the hollow it stands in. */
const inTheOpen = new WeakMap<readonly Polygon[], { brink: Brink; x: number; y: number; sight: Polygon[] }>();

/**
 * `sight` of a viewer at `from` standing where the storey is open – down in a hollow or a pit, on the
 * storey below: the edges round it are cliffs over it, it sees nothing beyond them (DM 2026-12-05).
 * A viewer on the storey's ground sees as before. A failure of the clipping library: nothing.
 */
export function sightInTheOpen(sight: Polygon[], from: Point, brink: Brink): Polygon[] {
  if (!sight.length || isInside(brink.solid, [from.x, from.y])) return sight;
  const had = inTheOpen.get(sight);
  if (had && had.brink === brink && had.x === from.x && had.y === from.y) return had.sight;
  const seen = boxOf(sight)!;
  const reach = Math.max(Math.hypot(seen.x0 - from.x, seen.y0 - from.y), Math.hypot(seen.x1 - from.x, seen.y0 - from.y), Math.hypot(seen.x0 - from.x, seen.y1 - from.y), Math.hypot(seen.x1 - from.x, seen.y1 - from.y));
  let out: Polygon[] = [];
  try {
    const outline = visibilityPolygon(from, reach, edgeSegments(brink.solid));
    if (outline.length >= 3) out = intersectAreas(sight, [{ outer: outline.map((p): [number, number] => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]), holes: [] }]);
  } catch {
    out = [];
  }
  inTheOpen.set(sight, { brink, x: from.x, y: from.y, sight: out });
  return out;
}

/**
 * Whether a viewer at `from`, on the ground below, sees a figure at `at` standing on `solid`,
 * `riseFt` higher: the line from eye to head has to pass over the edge – where the line last enters the
 * high ground. Seen: that point of the edge (the caller checks that the viewer sees as far as that);
 * null: hidden behind the edge, or `at` not reached over an edge at all.
 */
export function seenOnHigh(from: Point, at: Point, solid: readonly Polygon[], riseFt: number, nearPx: number): Point | null {
  let last = -1;
  const dx = at.x - from.x;
  const dy = at.y - from.y;
  const cross = (ring: Ring) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const ex = b[0] - a[0];
      const ey = b[1] - a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((a[0] - from.x) * ey - (a[1] - from.y) * ex) / den;
      const u = ((a[0] - from.x) * dy - (a[1] - from.y) * dx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t > last) last = t;
    }
  };
  for (const part of solid) {
    cross(part.outer);
    part.holes.forEach(cross);
  }
  if (last < 0) return null;
  const length = Math.hypot(dx, dy);
  const below = last * length;
  const above = Math.max(0, (1 - last) * length - nearPx);
  // A step no higher than the eyes hides nobody.
  if (riseFt > EYE_FT && above * (riseFt - EYE_FT) > below * EYE_FT) return null;
  return { x: from.x + dx * last, y: from.y + dy * last };
}

/** `areas` within `through`, worked out once for as long as both are the lists they are. */
const cuts = new WeakMap<readonly Polygon[], WeakMap<readonly Polygon[], Polygon[]>>();
function within(areas: readonly Polygon[], through: readonly Polygon[]): Polygon[] {
  if (!areas.length || !through.length) return [];
  let by = cuts.get(through);
  if (!by) cuts.set(through, (by = new WeakMap()));
  let cut = by.get(areas);
  if (!cut) {
    try {
      cut = intersectAreas(areas, through);
    } catch {
      cut = [];
    }
    by.set(areas, cut);
  }
  return cut;
}

const withBelow = new WeakMap<LevelFog, { deps: readonly unknown[]; fog: LevelFog }>();

/**
 * The fog of a storey with what is explored on the storeys below (DM 2026-12-05): where one sees down
 * to a storey, what is revealed there is revealed and what is remembered there is remembered. Never
 * stored – each storey keeps its own fog. The same object while nothing it follows from changed.
 */
export function fogWithBelow(own: LevelFog, lower: readonly { fog: LevelFog | undefined; through: readonly Polygon[] }[]): LevelFog {
  const parts = lower.filter((l): l is { fog: LevelFog; through: readonly Polygon[] } => !!l.fog && l.through.length > 0 && l.fog.revealed.length + l.fog.remembered.length > 0);
  if (!parts.length) return own;
  const deps = parts.flatMap((l) => [l.fog.revealed, l.fog.remembered, l.through]);
  const had = withBelow.get(own);
  if (had && had.deps.length === deps.length && had.deps.every((d, i) => d === deps[i])) return had.fog;
  const revealed = parts.flatMap((l) => within(l.fog.revealed, l.through));
  const remembered = parts.flatMap((l) => within(l.fog.remembered, l.through));
  const fog = revealed.length || remembered.length ? { ...own, revealed: revealed.length ? [...own.revealed, ...revealed] : own.revealed, remembered: remembered.length ? [...own.remembered, ...remembered] : own.remembered } : own;
  withBelow.set(own, { deps, fog });
  return fog;
}
