/**
 * Copying and pasting in the Map Forge (E-96, E-99): positions of copied things go as cells relative
 * to an anchor at a cell corner and turn in quarter turns, mirrored first; a selection is an area of
 * polygons the DM adds to or takes from. Pure.
 */
import type { Point } from './geometry';
import { difference, union } from 'polyclip-ts';
import { isInside } from './poly/fog';
import { asGeom, fromClip } from './poly/polygon-clip';
import type { Polygon } from './poly/types';

/** How a paste is turned: mirrored left–right first (`flip`), then turned clockwise. */
export interface PasteTurn {
  readonly rotation: 0 | 90 | 180 | 270;
  readonly flip: boolean;
}

/** A point given relative to the anchor (cells, y down), turned. */
export function turnCells(p: Point, t: PasteTurn): Point {
  let { x, y } = p;
  if (t.flip) x = -x;
  for (let r = 0; r < t.rotation; r += 90) [x, y] = [-y, x];
  return { x, y };
}

/**
 * A placed picture's turn and mirroring after a paste turned `t` (E-96): a mirror flips the picture
 * and turns it the other way, then the quarter turns add.
 */
export function turnPlacement(rotation: number, flip: boolean, t: PasteTurn): { rotation: number; flip: boolean } {
  const r = (t.flip ? -rotation : rotation) + t.rotation;
  return { rotation: ((r % 360) + 360) % 360, flip: t.flip ? !flip : flip };
}

/** A selection with `shape` (map px) taking its place, added to it or taken from it (Shift, Alt). */
export function combineSelection(current: readonly Polygon[], shape: readonly Polygon[], mode: 'replace' | 'add' | 'subtract'): Polygon[] {
  if (mode === 'replace' || !current.length) return mode === 'subtract' ? [] : [...shape];
  return fromClip(mode === 'add' ? union(asGeom(current), asGeom(shape)) : difference(asGeom(current), asGeom(shape)));
}

/** The pieces of segment `a`–`b` that lie inside `shape`, in their order along it. */
export function segmentPiecesIn(a: Point, b: Point, shape: readonly Polygon[]): [Point, Point][] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const cuts = [0, 1];
  for (const p of shape)
    for (const ring of [p.outer, ...p.holes])
      for (let i = 0; i < ring.length; i++) {
        const [px, py] = ring[i]!;
        const [qx, qy] = ring[(i + 1) % ring.length]!;
        const ex = qx - px;
        const ey = qy - py;
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((px - a.x) * ey - (py - a.y) * ex) / den;
        const u = ((px - a.x) * dy - (py - a.y) * dx) / den;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
  cuts.sort((p, q) => p - q);
  const at = (t: number): Point => ({ x: a.x + dx * t, y: a.y + dy * t });
  const out: [Point, Point][] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const [t0, t1] = [cuts[k]!, cuts[k + 1]!];
    if (t1 - t0 < 1e-9) continue;
    const mid = at((t0 + t1) / 2);
    if (!isInside(shape, [mid.x, mid.y])) continue;
    const last = out[out.length - 1];
    // Pieces that meet go on as one.
    if (last && Math.abs(last[1].x - at(t0).x) < 1e-9 && Math.abs(last[1].y - at(t0).y) < 1e-9) last[1] = at(t1);
    else out.push([at(t0), at(t1)]);
  }
  return out;
}
