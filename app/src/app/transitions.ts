/**
 * The transition tool (DC-160, E-109): a pair of points on two storeys leading to each other (stairs,
 * a ladder, a trapdoor). A click sets the first end on the storey shown; once another storey is shown,
 * a click there sets the other end and the pair is made (one undo step). Alt + click takes a pair away.
 * Only the DM sees them; a figure let go on one is offered to take it (`store.ts`).
 */
import { newId } from '../core/documents';
import type { Point } from '../core/geometry';
import { transitionsOf, withoutTransition, withTransitionPair } from '../core/storeys';
import { checkpoint, emit, markDirty, snapPoint, state } from './store';

/** Every transition id of the map (new ones never take one). */
function takenIds(): Set<string> {
  return new Set((state.scene.mapAside?.storeys ?? []).flatMap((s) => (s.transitions ?? []).map((t) => t.id)));
}

/** A click of the transition tool at `p` (map px); Alt: the pair there taken away. */
export function transitionClick(p: Point, alt: boolean): void {
  const aside = state.scene.mapAside;
  if (!aside || state.layer !== 'map') return;
  const shown = aside.storey;
  const cell = state.scene.map.grid.cellWidth;
  if (alt) {
    const hit = transitionsOf(aside).find((t) => Math.hypot(t.x - p.x, t.y - p.y) < cell * 0.5);
    if (!hit) return;
    checkpoint('tool.transitions');
    state.scene = { ...state.scene, mapAside: withoutTransition(aside, hit.id) };
    markDirty();
    emit();
    return;
  }
  const q = state.snap ? snapPoint(p) : p;
  const d = state.transitionDraft;
  // The first end (again, on the same storey: moved).
  if (!d || d.storey === shown) {
    state.transitionDraft = { storey: shown, x: q.x, y: q.y };
    emit();
    return;
  }
  const taken = takenIds();
  const a = newId('tr', (x) => taken.has(x));
  taken.add(a);
  const b = newId('tr', (x) => taken.has(x));
  checkpoint('tool.transitions');
  state.scene = { ...state.scene, mapAside: withTransitionPair(aside, d.storey, { id: a, x: d.x, y: d.y }, shown, { id: b, x: q.x, y: q.y }) };
  state.transitionDraft = null;
  markDirty();
  emit();
}

/** The first end dropped (Esc, or the tool put away). */
export function cancelTransition(): void {
  if (!state.transitionDraft) return;
  state.transitionDraft = null;
  emit();
}
