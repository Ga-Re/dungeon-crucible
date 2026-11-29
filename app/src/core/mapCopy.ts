/**
 * Duplicating a map (E-32, DC-118): a copy is its own map file `library/<name>.map.json` on the
 * same picture. "Only the map" takes the picture, grid, type, tags and landscape (and the fog's
 * look and the map's sound); "with everything" also walls, areas, lights, sound sources, assets,
 * prefabs, points and the start fog – all under new ids. Pure.
 */
import { slugId } from './documents';
import type { MapSidecar } from './sidecar';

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
    const { startFog: _f, prefabs: _pf, ...rest } = copy;
    return { ...rest, walls: [], zones: [], lights: [], sounds: [], assets: [], pois: [] };
  }
  const renew = <T extends { id: string }>(xs: T[], prefix: string) => xs.map((x) => ({ ...x, id: fresh(prefix) }));
  copy.zones = renew(copy.zones, 'area');
  copy.walls = renew(copy.walls, 'wall');
  copy.lights = renew(copy.lights, 'light');
  copy.sounds = renew(copy.sounds, 'sound');
  copy.assets = renew(copy.assets, 'asset');
  copy.pois = renew(copy.pois, 'poi');
  if (copy.prefabs) copy.prefabs = renew(copy.prefabs, 'prefab');
  return copy;
}
