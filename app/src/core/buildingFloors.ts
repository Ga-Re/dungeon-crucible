/**
 * A building's floors (DC-201, E-112): building entries on neighbouring storeys that share a mark
 * (`group`) are one building. A floor added above or below takes the outline and look of the one it
 * is added to; the roof goes up with the top floor. Seen from a floor below, the building is
 * covered by its roof – or, without one, by the floor above as a ceiling – until a player character
 * stands in it. Pure; only types of the file code.
 */
import type { Building, Roof, Storey } from './sidecar';

type Floors = Pick<Storey, 'id' | 'buildings' | 'roofs'>;

/** The floors of building `group`, lowest first: the storey each lies on and its entry there. */
export function floorsOf<S extends Floors>(storeys: readonly S[], group: string): { storey: S; building: Building }[] {
  return storeys.flatMap((storey) => storey.buildings.filter((b) => b.group === group).slice(0, 1).map((building) => ({ storey, building })));
}

/**
 * `storeys` with a floor of building `buildingId` (on storey `at`) on the storey above (`dir` 1) or
 * below (-1): a copy `ids.building` of its outline and look, both marked `ids.group` unless the
 * building has a mark already. No storey there: `added` is put on top or at the bottom. A floor
 * that is there already is only named. Going up, the building's roof goes to the new floor.
 * Null: no such building.
 */
export function withFloor(storeys: readonly Storey[], at: string, buildingId: string, dir: 1 | -1, ids: { group: string; building: string }, added: Storey): { storeys: Storey[]; storey: string; building: string } | null {
  const i = storeys.findIndex((s) => s.id === at);
  const from = storeys[i]?.buildings.find((b) => b.id === buildingId);
  if (i < 0 || !from) return null;
  const group = from.group ?? ids.group;
  const marked: Building = { ...from, group };
  let list = storeys.map((s, k) => (k === i ? { ...s, buildings: s.buildings.map((b) => (b.id === buildingId ? marked : b)) } : s));
  let j = i + dir;
  if (j < 0) {
    list = [added, ...list];
    j = 0;
  } else if (j >= list.length) list = [...list, added];
  const here = j === 0 && dir === -1 && list.length > storeys.length ? 1 : i;
  const target = list[j]!;
  const there = target.buildings.find((b) => b.group === group);
  if (there) return { storeys: list, storey: target.id, building: there.id };
  // The copy is a floor of its own: not hidden or locked because the other is.
  const { editorHidden: _hidden, locked: _locked, ...look } = marked;
  const floor: Building = { ...look, id: ids.building };
  const roofs = dir === 1 ? list[here]!.roofs.filter((r) => r.building === buildingId) : [];
  list[j] = { ...target, buildings: [...target.buildings, floor], roofs: [...target.roofs, ...roofs.map((r) => ({ ...r, building: floor.id }))] };
  if (roofs.length) list[here] = { ...list[here]!, roofs: list[here]!.roofs.filter((r) => r.building !== buildingId) };
  return { storeys: list, storey: target.id, building: floor.id };
}

/**
 * What covers the buildings of storey `index` that go on above it: the roof of each one's top floor,
 * over that floor's outline – or, without a roof, the floor above as a ceiling. They are not in the
 * file: worked out from the floors.
 */
export function coverRoofs(storeys: readonly Floors[], index: number): Roof[] {
  const here = storeys[index];
  if (!here) return [];
  return here.buildings.flatMap((b): Roof[] => {
    if (!b.group) return [];
    let top: { storey: Floors; building: Building } | null = null;
    for (let k = index + 1; k < storeys.length; k++) {
      const next = storeys[k]!.buildings.find((x) => x.group === b.group);
      if (!next) break;
      top = { storey: storeys[k]!, building: next };
    }
    if (!top) return [];
    const id = `cover-${b.id}`;
    const roof = top.storey.roofs.find((r) => r.building === top.building.id);
    if (roof) {
      const { building: _on, ...look } = roof;
      return [{ ...look, id, shape: top.building.shape }];
    }
    const above = storeys[index + 1]!.buildings.find((x) => x.group === b.group)!;
    return [{ id, shape: above.shape, form: 'flat', texture: null, overhang: 0, ridge: 0, ceiling: true }];
  });
}
