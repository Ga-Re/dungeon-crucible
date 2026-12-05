/**
 * Ways up and down an edge (DC-206, DM 2026-12-05): a ramp, stairs or a ladder is a piece of the edge
 * of a piece of ground – a point on its outline, a kind and a width. It belongs to that ground: who is
 * let go on it is offered to go to the storey at its other side. A ramp and stairs open the edge for
 * sight (one looks up and down them); a ladder does not. Pure.
 */
import { areaContains } from './areas';
import type { Point } from './geometry';
import type { Polygon } from './poly/types';

export const WAY_KINDS = ['ramp', 'stairs', 'ladder'] as const;
export type WayKind = (typeof WAY_KINDS)[number];

/** A way at an edge: where (map px, on the outline of its ground), what, and how wide in cells. */
export interface Way {
  readonly id: string;
  readonly kind: WayKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** Whether one sees up and down a way: over a ramp and stairs, not past a ladder. */
export const opensSight = (w: Pick<Way, 'kind'>): boolean => w.kind !== 'ladder';

/** The point of the outline of `shape` nearest to `p`, how far it is, and the direction pointing out of the shape there. */
export function nearestOnEdge(shape: readonly Polygon[], p: Point): { x: number; y: number; dist: number; nx: number; ny: number } | null {
  let best: { x: number; y: number; dist: number; ex: number; ey: number } | null = null;
  for (const part of shape) {
    for (const ring of [part.outer, ...part.holes]) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        const ex = b[0] - a[0];
        const ey = b[1] - a[1];
        const len2 = ex * ex + ey * ey;
        if (!len2) continue;
        const t = Math.max(0, Math.min(1, ((p.x - a[0]) * ex + (p.y - a[1]) * ey) / len2));
        const x = a[0] + ex * t;
        const y = a[1] + ey * t;
        const dist = Math.hypot(p.x - x, p.y - y);
        if (!best || dist < best.dist) best = { x, y, dist, ex, ey };
      }
    }
  }
  if (!best) return null;
  const len = Math.hypot(best.ex, best.ey);
  let nx = -best.ey / len;
  let ny = best.ex / len;
  // One of the two normals points into the shape: the other one out.
  if (areaContains(shape, { x: best.x + nx, y: best.y + ny })) {
    nx = -nx;
    ny = -ny;
  }
  return { x: best.x, y: best.y, dist: best.dist, nx, ny };
}

/** What of a storey the ways need: its pieces of ground with theirs. */
interface WayLevel {
  readonly id: string;
  readonly land?: readonly { readonly id: string; readonly shape: readonly Polygon[]; readonly ways?: readonly Way[] | undefined }[] | undefined;
}

/** A way as it is met on a storey: where it leads and where a figure taking it comes to stand. */
export interface WayHere {
  readonly way: Way;
  readonly land: string;
  /** The storey at its other side. */
  readonly to: string;
  readonly up: boolean;
  readonly landing: Point;
}

/**
 * The ways met on storey `index`: those of the ground above it (up, onto that ground) and those of its
 * own ground (down, off it) – the lowest storey has none down. A way whose ground no longer has an edge
 * within a cell of it (the ground was changed) is left out. A figure lands three quarters of a cell
 * beyond the edge.
 */
export function waysOn(storeys: readonly WayLevel[], index: number, cellPx: number): WayHere[] {
  const out: WayHere[] = [];
  const add = (level: WayLevel | undefined, to: WayLevel | undefined, up: boolean) => {
    if (!level?.land || !to) return;
    for (const l of level.land) {
      for (const way of l.ways ?? []) {
        const edge = nearestOnEdge(l.shape, way);
        if (!edge || edge.dist > cellPx) continue;
        const d = (up ? -0.75 : 0.75) * cellPx;
        out.push({ way, land: l.id, to: to.id, up, landing: { x: edge.x + edge.nx * d, y: edge.y + edge.ny * d } });
      }
    }
  };
  add(storeys[index + 1], storeys[index + 1], true);
  if (index > 0) add(storeys[index], storeys[index - 1], false);
  return out;
}
