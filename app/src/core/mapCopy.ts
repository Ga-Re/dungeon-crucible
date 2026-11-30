/**
 * Duplicating a map (E-32, DC-118): a copy is its own map file `library/<name>.map.json` on the
 * same picture. "Only the map" takes the picture, grid, type, tags and landscape (and the fog's
 * look and the map's sound); "with everything" also walls, areas, lights, sound sources, assets,
 * points and the start fog – all under new ids – and every storey with what lies on it (E-102),
 * openings following their walls' new ids. Pure.
 */
import { slugId } from './documents';
import type { MapAside, MapSidecar, Storey } from './sidecar';

/** A free map file for `name` in the (flat) library. */
export function mapFileFor(name: string, taken: ReadonlySet<string>): string {
  const base = slugId(name, 'map');
  let p = `library/${base}.map.json`;
  for (let i = 2; taken.has(p); i++) p = `library/${base}-${i}.map.json`;
  return p;
}

/** A copy of `map` named `name`; `fresh(prefix)` gives a new id (random, never one in use). */
export function duplicateMap(map: MapSidecar, name: string, withContent: boolean, fresh: (prefix: string) => string): MapSidecar {
  const copy = structuredClone(map);
  copy.name = name;
  if (!withContent) {
    // Only the picture: one empty storey, nothing built on it.
    const { startFog: _f, aside: _a, ...rest } = copy;
    return { ...rest, walls: [], zones: [], lights: [], sounds: [], assets: [], pois: [] };
  }
  // Old id → new id, so an opening finds its wall again.
  const ids = new Map<string, string>();
  const renew = <T extends { id: string }>(xs: readonly T[], prefix: string): T[] =>
    xs.map((x) => {
      const id = fresh(prefix);
      ids.set(x.id, id);
      return { ...x, id };
    });
  copy.zones = renew(copy.zones, 'area');
  copy.walls = renew(copy.walls, 'wall');
  copy.lights = renew(copy.lights, 'light');
  copy.sounds = renew(copy.sounds, 'sound');
  copy.assets = renew(copy.assets, 'asset');
  copy.pois = renew(copy.pois, 'poi');
  if (copy.aside) copy.aside = renewAside(copy.aside, renew, ids);
  return copy;
}

/** The parts kept aside under new ids: the shown storey's patterns and the rest of every other storey. */
function renewAside(aside: MapAside, renew: <T extends { id: string }>(xs: readonly T[], prefix: string) => T[], ids: Map<string, string>): MapAside {
  const storey = (s: Storey): Storey =>
    s.id === aside.storey
      ? // Its lists come from the flat form; only its patterns lie here alone.
        { ...s, patterns: renew(s.patterns, 'pattern') }
      : {
          ...s,
          patterns: renew(s.patterns, 'pattern'),
          walls: renew(s.walls, 'wall'),
          openings: renew(s.openings, 'opening'),
          paths: renew(s.paths, 'path'),
          zones: renew(s.zones, 'area'),
          pois: renew(s.pois, 'poi'),
          lights: renew(s.lights, 'light'),
          sounds: renew(s.sounds, 'sound'),
          assets: renew(s.assets, 'asset'),
        };
  const renewed = { ...aside, storeys: aside.storeys.map(storey), walls: renew(aside.walls, 'wall'), openings: renew(aside.openings, 'opening'), paths: renew(aside.paths, 'path') };
  // Openings follow their walls, once every id is new.
  const follow = <T extends { wall?: string | undefined }>(o: T): T => (o.wall && ids.has(o.wall) ? { ...o, wall: ids.get(o.wall)! } : o);
  return { ...renewed, openings: renewed.openings.map(follow), storeys: renewed.storeys.map((s) => ({ ...s, openings: s.openings.map(follow) })) };
}
