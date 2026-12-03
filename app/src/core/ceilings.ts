/**
 * Ceilings (DC-200): a roof that shows what is built on the storey above – a plateau over a cave, an
 * overhang, a bridge. Drawn as water is; a shape meeting a ceiling melts into it, Alt takes away from
 * every ceiling it touches. Pure.
 */
import { sparedByTools } from './scene';
import { intersectAreas, subtractAreas, uniteAreas } from './poly/fast-clip';
import { simplifyShape } from './waters';
import type { Polygon } from './poly/types';
import type { Roof } from './sidecar';

const meets = (r: Roof, part: Polygon) => !!r.ceiling && !!r.shape && !sparedByTools(r) && intersectAreas(r.shape, [part]).length > 0;

/** A drawn shape: one ceiling with every ceiling it overlaps (the topmost keeps its id and flags), else a new one `id`. */
export function addCeiling(roofs: readonly Roof[], part: Polygon, id: string): Roof[] {
  const touched = roofs.filter((r) => meets(r, part));
  if (!touched.length) return [...roofs, { id, shape: simplifyShape([part]), form: 'flat', texture: null, overhang: 0, ridge: 0, ceiling: true }];
  const top = touched.at(-1)!;
  const shape = simplifyShape(touched.reduce((all, r) => uniteAreas(all, r.shape!), [part]));
  const gone = new Set(touched.map((r) => r.id));
  return roofs.flatMap((r) => (r === top ? [{ ...r, shape }] : gone.has(r.id) ? [] : [r]));
}

/** Alt: `part` taken away from every ceiling it touches; one with nothing left goes. Nothing touched: the same list. */
export function cutCeilings(roofs: readonly Roof[], part: Polygon): readonly Roof[] {
  if (!roofs.some((r) => meets(r, part))) return roofs;
  return roofs.flatMap((r) => {
    if (!meets(r, part)) return [r];
    const shape = simplifyShape(subtractAreas(r.shape!, [part]));
    return shape.length ? [{ ...r, shape }] : [];
  });
}
