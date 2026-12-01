/**
 * Openings (E-102, DC-149), as Dungeondraft's portals: a door, window, secret door or hole on a wall
 * drawn as a line – `at` px along the wall's middle from its start, `width` px wide – or standing
 * free from `from` to `to`. Kind and look are chosen apart (E-102). On a wall an opening leaves a
 * gap in it: in the wall's body and in its sight line; a door, window or secret door fills the gap
 * with its own sight line (a door blocks sight while closed, a window lets it through), a hole
 * leaves it open. Pure.
 */
import type { Point } from './geometry';
import type { Polygon } from './poly/types';
import type { Wall } from './scene';
import type { Opening, WallLine } from './sidecar';
import { wallMiddle } from './wallLines';

/** An opening's width when none is set: one cell. */
export function openingWidth(o: Pick<Opening, 'width'>, cellPx: number): number {
  return o.width ?? cellPx;
}

/** The length of a polyline. */
export function lineLength(line: readonly Point[]): number {
  let n = 0;
  for (let i = 1; i < line.length; i++) n += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
  return n;
}

/** The point `s` px along a polyline (clamped to it) and the direction there (radians). */
export function pointAlong(line: readonly Point[], s: number): { p: Point; angle: number } {
  let left = Math.max(0, s);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len || i === line.length - 1) {
      const t = len === 0 ? 0 : Math.min(1, left / len);
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    left -= len;
  }
  const only = line[0] ?? { x: 0, y: 0 };
  return { p: { x: only.x, y: only.y }, angle: 0 };
}

/** The part of a polyline between `s0` and `s1` px along it. */
export function sliceLine(line: readonly Point[], s0: number, s1: number): Point[] {
  const out: Point[] = [pointAlong(line, s0).p];
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    walked += Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y);
    if (walked > s0 && walked < s1) out.push({ x: line[i]!.x, y: line[i]!.y });
  }
  out.push(pointAlong(line, s1).p);
  return out;
}

/** Where an opening on a wall lies: its span along the wall's middle, its ends, middle and direction. */
export interface OpeningFrame {
  readonly s0: number;
  readonly s1: number;
  readonly from: Point;
  readonly to: Point;
  readonly center: Point;
  readonly angle: number;
}

/** A turn sharper than this (radians) is a corner; a bent wall's many small turns are not. */
const CORNER_TURN = Math.PI / 6;

/** The stretch of a polyline between corners (or its ends) that holds the point `s` px along it. */
export function straightRun(line: readonly Point[], s: number): { start: number; end: number } {
  let start = 0;
  let walked = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    walked += Math.hypot(b.x - a.x, b.y - a.y);
    const c = line[i + 1];
    if (!c) break;
    const u = { x: b.x - a.x, y: b.y - a.y };
    const v = { x: c.x - b.x, y: c.y - b.y };
    const turn = Math.atan2(Math.abs(u.x * v.y - u.y * v.x), u.x * v.x + u.y * v.y);
    if (turn <= CORNER_TURN) continue;
    if (s < walked) return { start, end: walked };
    start = walked;
  }
  return { start, end: lineLength(line) };
}

/**
 * The frame of an opening on `wall` (its middle `middle`); free-standing ones by their ends. An
 * opening on a wall stays on the straight stretch its `at` lies on: it never reaches round a corner.
 */
export function openingFrame(o: Opening, middle: readonly Point[] | null, cellPx: number): OpeningFrame | null {
  if (o.wall !== undefined && o.at !== undefined) {
    if (!middle || middle.length < 2) return null;
    const run = straightRun(middle, o.at);
    const w = Math.min(openingWidth(o, cellPx), run.end - run.start);
    // Kept on its stretch as a whole: an opening near a corner or an end slides inward.
    const s0 = Math.max(run.start, Math.min(run.end - w, o.at - w / 2));
    const s1 = s0 + w;
    const mid = pointAlong(middle, (s0 + s1) / 2);
    return { s0, s1, from: pointAlong(middle, s0).p, to: pointAlong(middle, s1).p, center: mid.p, angle: mid.angle };
  }
  if (o.from && o.to) {
    const center = { x: (o.from.x + o.to.x) / 2, y: (o.from.y + o.to.y) / 2 };
    const len = Math.hypot(o.to.x - o.from.x, o.to.y - o.from.y);
    return { s0: 0, s1: len, from: { ...o.from }, to: { ...o.to }, center, angle: Math.atan2(o.to.y - o.from.y, o.to.x - o.from.x) };
  }
  return null;
}

/** The sight line an opening puts into its gap: none for a hole. */
function openingSight(o: Opening, f: OpeningFrame, open: boolean): Wall | null {
  if (o.kind === 'hole') return null;
  return { id: o.id, kind: o.kind, x1: f.from.x, y1: f.from.y, x2: f.to.x, y2: f.to.y, ...(o.kind === 'window' ? {} : { open }) };
}

/**
 * The sight walls of wall lines and openings: each wall's middle less its openings' spans, one
 * segment per section; each opening's own sight line (`isOpen` says whether a door is open).
 */
export function sightWithOpenings(lines: readonly WallLine[], openings: readonly Opening[], thicknessPx: (line: WallLine) => number, cellPx: number, isOpen: (o: Opening) => boolean): Wall[] {
  const out: Wall[] = [];
  const onWall = new Map<string, Opening[]>();
  for (const o of openings) {
    if (o.wall === undefined) continue;
    const list = onWall.get(o.wall);
    if (list) list.push(o);
    else onWall.set(o.wall, [o]);
  }
  for (const line of lines) {
    const middle = wallMiddle(line, thicknessPx(line));
    const frames = (onWall.get(line.id) ?? []).map((o) => ({ o, f: openingFrame(o, middle, cellPx) })).filter((x): x is { o: Opening; f: OpeningFrame } => x.f !== null);
    for (const { o, f } of frames) {
      const s = openingSight(o, f, isOpen(o));
      if (s) out.push(s);
    }
    if (line.sight === 'none') continue;
    // The wall between the gaps, piece by piece.
    const gaps = frames.map(({ f }) => [f.s0, f.s1] as const).sort((a, b) => a[0] - b[0]);
    const total = lineLength(middle);
    let from = 0;
    let piece = 0;
    for (const [a, b] of [...gaps, [total, total] as const]) {
      if (a > from) {
        const part = sliceLine(middle, from, a);
        for (let i = 1; i < part.length; i++) {
          const p = part[i - 1]!;
          const q = part[i]!;
          if (p.x === q.x && p.y === q.y) continue;
          out.push({ id: `${line.id}~${String(piece++)}`, kind: 'wall', x1: p.x, y1: p.y, x2: q.x, y2: q.y });
        }
      }
      from = Math.max(from, b);
    }
  }
  // Openings standing free.
  for (const o of openings) {
    if (o.wall !== undefined) continue;
    const f = openingFrame(o, null, cellPx);
    const s = f ? openingSight(o, f, isOpen(o)) : null;
    if (s) out.push(s);
  }
  return out;
}

/** What an opening cuts out of its wall's body: a box over the span, deeper than the wall. */
export function openingCut(f: OpeningFrame, thicknessPx: number): Polygon {
  const c = Math.cos(f.angle);
  const s = Math.sin(f.angle);
  const hl = (f.s1 - f.s0) / 2;
  const hd = thicknessPx;
  const corner = (u: number, v: number): [number, number] => [f.center.x + u * c - v * s, f.center.y + u * s + v * c];
  return { outer: [corner(-hl, -hd), corner(hl, -hd), corner(hl, hd), corner(-hl, hd)], holes: [] };
}

/** The wall a new opening goes on: the nearest wall within `tol` (or its body) of `p`, and how far along its middle. */
export function wallPlaceAt(lines: readonly WallLine[], p: Point, tol: number, thicknessPx: (line: WallLine) => number): { wall: WallLine; at: number } | null {
  let best: { wall: WallLine; at: number; d: number } | null = null;
  for (const line of lines) {
    const middle = wallMiddle(line, thicknessPx(line));
    const reach = Math.max(tol, thicknessPx(line) / 2);
    let walked = 0;
    for (let i = 1; i < middle.length; i++) {
      const a = middle[i - 1]!;
      const b = middle[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len)));
      const d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
      if (d <= reach && (!best || d < best.d)) best = { wall: line, at: walked + t * len, d };
      walked += len;
    }
  }
  return best ? { wall: best.wall, at: best.at } : null;
}

/**
 * Where an opening `widthPx` wide, centred `at` px along a wall's middle, goes with snapping on
 * (DC-149): its start on the nearest grid line, measured along the section it lies on – a door one
 * cell wide fills the cell under the pointer, one two cells wide sits centred on a grid corner. A
 * middle beside the grid line (a wall drawn to one side) changes nothing. `snap` puts a point on the grid.
 */
export function snapOpeningAt(middle: readonly Point[], at: number, widthPx: number, snap: (p: Point) => Point): number {
  const s0 = at - widthPx / 2;
  let walked = 0;
  for (let i = 1; i < middle.length; i++) {
    const a = middle[i - 1]!;
    const b = middle[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (s0 <= walked + len || i === middle.length - 1) {
      if (len === 0) return at;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const q = snap({ x: a.x + ux * (s0 - walked), y: a.y + uy * (s0 - walked) });
      return walked + (q.x - a.x) * ux + (q.y - a.y) * uy + widthPx / 2;
    }
    walked += len;
  }
  return at;
}

/** Where an opening's picture lies: its middle, direction (radians) and length along it. */
export interface OpeningPose {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly length: number;
}

/**
 * An opening's picture in frame `f`: closed, in its gap (turned round when flipped); an open door or
 * secret door swung a quarter turn round its hinge at the gap's start – to the left, flipped to the
 * right (DC-152: drawn live with its state). A window or hole never opens.
 */
export function openingPose(f: OpeningFrame, o: Pick<Opening, 'kind' | 'flipped'>, open: boolean): OpeningPose {
  const length = f.s1 - f.s0;
  const turn = o.flipped ? Math.PI : 0;
  if (!open || (o.kind !== 'door' && o.kind !== 'secret-door')) return { x: f.center.x, y: f.center.y, angle: f.angle + turn, length };
  const dir = f.angle + (o.flipped ? Math.PI / 2 : -Math.PI / 2);
  return { x: f.from.x + (Math.cos(dir) * length) / 2, y: f.from.y + (Math.sin(dir) * length) / 2, angle: dir + turn, length };
}

/**
 * The opening pictures the TV may draw (DC-152, DM 2026-11-30): doors and windows with a look, posed
 * as they are now; a secret door only while open (closed, the map's picture shows it as wall); holes
 * and openings without a look never. `isOpen` says whether a door is open.
 */
export function tvOpenings(lines: readonly WallLine[], openings: readonly Opening[], thicknessPx: (line: WallLine) => number, cellPx: number, isOpen: (o: Opening) => boolean): (OpeningPose & { readonly look: string })[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const out: (OpeningPose & { look: string })[] = [];
  for (const o of openings) {
    if (!o.look || o.kind === 'hole') continue;
    const open = isOpen(o);
    if (o.kind === 'secret-door' && !open) continue;
    const w = o.wall !== undefined ? byId.get(o.wall) : undefined;
    if (o.wall !== undefined && !w) continue;
    const f = openingFrame(o, w ? wallMiddle(w, thicknessPx(w)) : null, cellPx);
    if (f) out.push({ ...openingPose(f, o, open), look: o.look });
  }
  return out;
}

/**
 * What the TV cuts out of the storey picture (DC-152, DM 2026-11-30): the gap of each open secret
 * door. The picture shows a secret door as wall; open, its gap must show – it reveals no more than
 * the open door itself. Just the wall's body there (half its thickness each side, and a pixel).
 */
export function pictureCuts(lines: readonly WallLine[], openings: readonly Opening[], thicknessPx: (line: WallLine) => number, cellPx: number, isOpen: (o: Opening) => boolean): Polygon[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const out: Polygon[] = [];
  for (const o of openings) {
    if (o.kind !== 'secret-door' || o.wall === undefined || !isOpen(o)) continue;
    const w = byId.get(o.wall);
    if (!w?.style) continue;
    const thick = thicknessPx(w);
    const f = openingFrame(o, wallMiddle(w, thick), cellPx);
    if (f) out.push(openingCut(f, thick / 2 + 1));
  }
  return out;
}
