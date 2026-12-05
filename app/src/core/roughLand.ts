/**
 * The ground of the storeys as it is drawn (DM 2026-12-04): the outline of every piece of ground – a
 * rise, the ground round a pit – made rough by the noise that makes a cave's edge rough, so that it
 * looks the same on the storey it stands on (its rock), on its own storey (its surface and edge strip)
 * and wherever it shows from above or below. The file keeps the outline as drawn; that one is worked
 * on, and sight follows it. Pure.
 */
import { CAVE_TEXELS_PER_CELL } from './cave';
import { roughOutline } from './caveEdge';
import { areaContains } from './areas';
import { subtractAreas } from './poly/fast-clip';
import { ringArea } from './poly/shapes';
import type { Polygon } from './poly/types';
import type { Land, Storey } from './sidecar';
import { wholeGround } from './terrainSteps';

/** How rough the outline of a piece of ground is when it says nothing itself. */
export const LAND_ROUGHNESS = 0.3;

type MapSize = { readonly widthPx: number; readonly heightPx: number };

/**
 * `shape` with its outline rough (`roughness` 0…1; 0: as it is) on a map of `size` with cells of
 * `cellPx`. Rings worked out in texels of the cave's mask, then sorted into outlines and their holes.
 */
export function roughShape(shape: readonly Polygon[], roughness: number, size: MapSize, cellPx: number): Polygon[] {
  if (!(roughness > 0) || !shape.length) return [...shape];
  // Ground all over the map: only its pits are worked out – the map without them, rough (the same
  // outline from the other side; 384 ms → a pit's few ms on a map of 200 × 200 cells).
  const map = [{ outer: [[0, 0], [size.widthPx, 0], [size.widthPx, size.heightPx], [0, size.heightPx]] as [number, number][], holes: [] }];
  if (wholeGround({ id: '', shape: [...shape] }, size.widthPx, size.heightPx)) {
    const pits = subtractAreas(map, shape);
    return pits.length ? subtractAreas(map, roughRings(pits, roughness, size, cellPx)) : [...shape];
  }
  return roughRings(shape, roughness, size, cellPx);
}

function roughRings(shape: readonly Polygon[], roughness: number, size: MapSize, cellPx: number): Polygon[] {
  const k = cellPx / CAVE_TEXELS_PER_CELL;
  const rings = roughOutline(shape.map((p) => [p.outer, ...p.holes].map((ring) => ring.map(([x, y]) => ({ x: x / k, y: y / k })))), roughness, size.widthPx / k, size.heightPx / k)
    .map((ring) => ring.map((p) => [onBorder(p.x * k, size.widthPx, k), onBorder(p.y * k, size.heightPx, k)] as [number, number]))
    .filter((ring) => ring.length >= 3)
    .sort((a, b) => ringArea(b) - ringArea(a));
  // The largest first: a ring inside an outline (and in none of its holes) is a hole of it, else an outline of its own.
  const out: Polygon[] = [];
  for (const ring of rings) {
    const at = { x: ring[0]![0], y: ring[0]![1] };
    const host = out.find((p) => areaContains([{ outer: p.outer, holes: [] }], at) && !p.holes.some((hole) => areaContains([{ outer: hole, holes: [] }], at)));
    if (host) host.holes.push(ring);
    else out.push({ outer: ring, holes: [] });
  }
  return out;
}

/**
 * `v` (0…`max`, map px) put onto the map's border when it lies within a texel and a half of it: ground
 * that reaches the border reaches it exactly (the traced outline is a texel off at most; no sliver stays open).
 */
const onBorder = (v: number, max: number, texel: number) => (v < 1.5 * texel ? 0 : v > max - 1.5 * texel ? max : v);

const roughDone = new WeakMap<Land, { key: string; land: Land }>();
/** By a storey's pieces of ground: the list as drawn – the same one whatever else of the storey changes. */
const landsDone = new WeakMap<readonly Land[], { key: string; land: readonly Land[] }>();
const storeyDone = new WeakMap<Storey, { land: readonly Land[]; storey: Storey }>();
const listDone = new WeakMap<readonly Storey[], { key: string; list: readonly Storey[] }>();

/** `l` as it is drawn: its outline rough. The same object while `l`, the map's size and its cells are. */
export function drawnLand(l: Land, size: MapSize, cellPx: number): Land {
  const key = `${size.widthPx}x${size.heightPx}|${cellPx}`;
  const had = roughDone.get(l);
  if (had?.key === key) return had.land;
  let land = l;
  try {
    const shape = roughShape(l.shape, l.roughness ?? LAND_ROUGHNESS, size, cellPx);
    // Nothing left of it (a speck): as drawn.
    if (shape.length) land = { ...l, shape };
  } catch {
    // The outline could not be worked out: as drawn.
  }
  roughDone.set(l, { key, land });
  return land;
}

/** `storeys` as they are drawn: every piece of ground with its rough outline. The same list, and the same storeys, while nothing changed. */
export function drawnStoreys(storeys: readonly Storey[], size: MapSize, cellPx: number): readonly Storey[] {
  const key = `${size.widthPx}x${size.heightPx}|${cellPx}`;
  const had = listDone.get(storeys);
  if (had?.key === key) return had.list;
  const list = storeys.map((s) => {
    if (!s.land?.length) return s;
    let lands = landsDone.get(s.land);
    if (lands?.key !== key) landsDone.set(s.land, (lands = { key, land: s.land.map((l) => drawnLand(l, size, cellPx)) }));
    const done = storeyDone.get(s);
    if (done?.land === lands.land) return done.storey;
    // Its other fields as they are: only where its ground lies is drawn differently.
    const storey: Storey = { ...s, land: lands.land as Land[] };
    storeyDone.set(s, { land: lands.land, storey });
    return storey;
  });
  listDone.set(storeys, { key, list });
  return list;
}
