/**
 * The way tool (DC-206, DM 2026-12-05): a click at the edge of a piece of ground – a rise standing on
 * the storey shown, or the shown storey's own ground at a drop – puts a ramp, stairs or a ladder there
 * (kind and width from the tool); Alt + click takes the one there away. One undo step each. The ways
 * are kept with their ground in the map file; a figure let go on one is offered to take it (`store.ts`).
 */
import { newId } from '../core/documents';
import type { Point } from '../core/geometry';
import { nearestOnEdge, waysOn, type Way, type WayHere, type WayKind } from '../core/ways';
import { checkpoint, emit, log, markDirty, recomputeVision, state } from './store';

export const WAY_WIDTH = { min: 0.5, max: 4 } as const;

/** Changes what the next way is. */
export function setWayOption(patch: Partial<{ kind: WayKind; width: number }>): void {
  state.wayOptions = { ...state.wayOptions, ...patch };
  emit();
}

/** The ways met on the storey shown: up onto the rises standing on it, down off its own ground. */
export function shownWays(): WayHere[] {
  const aside = state.scene.mapAside;
  if (!aside) return [];
  return waysOn(aside.storeys, aside.storeys.findIndex((s) => s.id === aside.storey), state.scene.map.grid.cellWidth);
}

/** A click of the way tool at `p` (map px); Alt: the way there taken away. */
export function wayClick(p: Point, alt: boolean): void {
  const aside = state.scene.mapAside;
  if (!aside || state.layer !== 'map') return;
  const cell = state.scene.map.grid.cellWidth;
  const at = aside.storeys.findIndex((s) => s.id === aside.storey);
  const change = (landId: string, ways: (had: readonly Way[]) => Way[]) => {
    checkpoint('tool.ways');
    state.scene = { ...state.scene, mapAside: { ...aside, storeys: aside.storeys.map((s) => (s.land?.some((l) => l.id === landId) ? { ...s, land: s.land.map((l) => (l.id === landId ? { ...l, ways: ways(l.ways ?? []) } : l)) } : s)) } };
    markDirty();
    // A ramp or stairs opens the edge for sight.
    recomputeVision();
    emit();
  };
  if (alt) {
    const hit = shownWays().find((w) => Math.hypot(w.way.x - p.x, w.way.y - p.y) < cell * 0.75);
    if (hit) change(hit.land, (had) => had.filter((w) => w.id !== hit.way.id));
    return;
  }
  // The nearest edge within a cell: of a rise standing here, or of this storey's own ground where it drops.
  const lands = [...(aside.storeys[at + 1]?.land ?? []), ...(at > 0 ? aside.storeys[at]?.land ?? [] : [])];
  let best: { land: string; x: number; y: number; dist: number } | null = null;
  for (const l of lands) {
    const edge = nearestOnEdge(l.shape, p);
    if (edge && edge.dist <= cell && (!best || edge.dist < best.dist)) best = { land: l.id, x: edge.x, y: edge.y, dist: edge.dist };
  }
  if (!best) {
    log('log.wayNoEdge');
    emit();
    return;
  }
  const taken = new Set(aside.storeys.flatMap((s) => (s.land ?? []).flatMap((l) => (l.ways ?? []).map((w) => w.id))));
  const { land, x, y } = best;
  const o = state.wayOptions;
  change(land, (had) => [...had, { id: newId('way', (id) => taken.has(id)), kind: o.kind, x, y, width: o.width }]);
}
