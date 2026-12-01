/**
 * Duplicating a map (E-32, DC-118): a copy is its own map file `library/<name>.map.json` on the
 * same picture. "Only the map" takes the picture, grid, type, tags and landscape (and the fog's
 * look and the map's sound); "with everything" also walls, areas, lights, sound sources, assets,
 * points and the start fog – all under new ids – and every storey with what lies on it (E-102),
 * openings following their walls' new ids. Pure.
 */
import { slugId } from './documents';
import { DEFAULT_GRID } from './grid';
import { MAP_VERSION, type MapAside, type MapSidecar, type Storey } from './sidecar';
import { groundOf, withGround } from './storeys';

/** A free map file for `name` in the (flat) library. */
export function mapFileFor(name: string, taken: ReadonlySet<string>): string {
  const base = slugId(name, 'map');
  let p = `library/${base}.map.json`;
  for (let i = 2; taken.has(p); i++) p = `library/${base}-${i}.map.json`;
  return p;
}

/** A map's size in cells when built without a picture (DC-163). */
export const BUILT_MAP_CELLS = { min: 1, max: 200, width: 30, height: 20 } as const;

/**
 * A map built without a picture (E-102, DC-163), as Dungeondraft's new map: `cols` × `rows` cells
 * of the default grid, its ground's slots set (the first fills the ground), nothing on it.
 */
export function builtMap(name: string, cols: number, rows: number, slots: readonly string[]): MapSidecar {
  const cells = (n: number) => (Number.isFinite(n) ? Math.max(BUILT_MAP_CELLS.min, Math.min(BUILT_MAP_CELLS.max, Math.round(n))) : BUILT_MAP_CELLS.min);
  const grid = { ...DEFAULT_GRID };
  return {
    kind: 'map', schemaVersion: MAP_VERSION, name, resource: '', isVideo: false,
    widthPx: cells(cols) * grid.cellWidth, heightPx: cells(rows) * grid.cellHeight,
    tags: [], biome: '', mapType: 'dungeon', fogBiome: 'nebel', fogStrength: 1, grid,
    walls: [], zones: [], pois: [], assets: [], lights: [], sounds: [], ambient: 'dark',
    aside: withGround(undefined, { slots: [...slots], blend: 'organic' }),
  };
}

/** A copy of `map` named `name`; `fresh(prefix)` gives a new id (random, never one in use). */
export function duplicateMap(map: MapSidecar, name: string, withContent: boolean, fresh: (prefix: string) => string): MapSidecar {
  const copy = structuredClone(map);
  copy.name = name;
  if (!withContent) {
    // Only the picture: one empty storey, nothing built on it. A map built without a picture keeps
    // its ground's slots (its biome), as its picture.
    const { startFog: _f, aside, ...rest } = copy;
    const ground = rest.resource ? null : groundOf(aside);
    return { ...rest, walls: [], zones: [], lights: [], sounds: [], assets: [], pois: [], ...(ground ? { aside: withGround(undefined, ground) } : {}) };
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
        { ...s, patterns: renew(s.patterns, 'pattern'), buildings: renew(s.buildings, 'building'), waters: renew(s.waters, 'water') }
      : {
          ...s,
          patterns: renew(s.patterns, 'pattern'),
          buildings: renew(s.buildings, 'building'),
          waters: renew(s.waters, 'water'),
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
  // Openings follow their walls, once every id is new – a building's wall `<building>~<n>` its building.
  const newWall = (wall: string): string | undefined => {
    if (ids.has(wall)) return ids.get(wall);
    const [owner, ring] = wall.split('~');
    return owner && ring !== undefined && ids.has(owner) ? `${ids.get(owner)!}~${ring}` : undefined;
  };
  const follow = <T extends { wall?: string | undefined }>(o: T): T => {
    const to = o.wall ? newWall(o.wall) : undefined;
    return to ? { ...o, wall: to } : o;
  };
  return { ...renewed, openings: renewed.openings.map(follow), storeys: renewed.storeys.map((s) => ({ ...s, openings: s.openings.map(follow) })) };
}
