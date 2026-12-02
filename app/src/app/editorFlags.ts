/**
 * Hidden and locked in the editor (DC-177, E-110, map file version 28): while the Map Forge edits the
 * map, a hidden element is not drawn there and cannot be chosen, a locked one is drawn but cannot be
 * chosen. Everywhere else – the table, the storey picture, the TV – they are as they are.
 */
import type { EditorFlags } from '../core/scene';
import { buildingsOf } from '../core/storeys';
import { editingMap, state } from './store';

export { editingMap, pickable } from './store';

/** The filtered list by list – and its length: elements are pushed onto some lists in place. */
const kept = new WeakMap<readonly object[], { length: number; out: readonly object[] }>();

/** `list` without what is hidden in the editor – while the map is edited; the same list when nothing is. */
export function shownInEditor<T extends EditorFlags>(list: readonly T[]): readonly T[] {
  if (!editingMap()) return list;
  const had = kept.get(list);
  if (had?.length === list.length) return had.out as readonly T[];
  const out = list.some((x) => x.editorHidden) ? list.filter((x) => !x.editorHidden) : list;
  kept.set(list, { length: list.length, out });
  return out;
}

let hiddenOf: { buildings: readonly object[]; out: ReadonlySet<string> } | null = null;

/** The buildings hidden while the map is edited: their floors and walls are not drawn either. */
export function hiddenBuildings(): ReadonlySet<string> {
  if (!editingMap()) return EMPTY;
  const buildings = buildingsOf(state.scene.mapAside);
  // Worked out again only when the buildings changed (it is asked every frame).
  if (hiddenOf?.buildings !== buildings) hiddenOf = { buildings, out: new Set(buildings.filter((b) => b.editorHidden).map((b) => b.id)) };
  return hiddenOf.out;
}

const EMPTY: ReadonlySet<string> = new Set();

/** The building a wall line, floor or opening of a building belongs to (`<building>~…`), if any. */
export const buildingOf = (id: string): string | null => (id.includes('~') ? id.slice(0, id.indexOf('~')) : null);

const withoutKept = new WeakMap<readonly object[], { key: string; out: readonly object[] }>();

/** `list` without what belongs to a building hidden while the map is edited (its floor, its walls). */
export function withoutHiddenBuildings<T extends { id: string }>(list: readonly T[]): readonly T[] {
  const hidden = hiddenBuildings();
  if (!hidden.size) return list;
  const key = [...hidden].sort().join('|');
  const had = withoutKept.get(list);
  if (had?.key === key) return had.out as readonly T[];
  const out = list.filter((x) => !hidden.has(buildingOf(x.id) ?? ''));
  withoutKept.set(list, { key, out });
  return out;
}
