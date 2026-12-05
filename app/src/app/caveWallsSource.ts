/**
 * Where the cave walls of a map's storey come from (DC-155): `cave.ts` says, the store asks – kept
 * apart so neither needs the other at load time. No imports but types.
 */
import type { Polygon } from '../core/poly/types';
import type { Scene, Wall } from '../core/scene';

/**
 * The cave's edge as walls for `scene` on map file `mapFile`: none without a cave; null while its
 * mask is not read (or cannot be) – sight must then fail closed (DC-155: nothing behind rock shown).
 */
export type CaveWallsSource = (mapFile: string, scene: Scene) => readonly Wall[] | null;

let source: CaveWallsSource = (_m, scene) => (scene.mapAside?.storeys.find((s) => s.id === scene.mapAside?.storey)?.cave ? null : []);

export function setCaveWallsSource(next: CaveWallsSource): void {
  source = next;
}

export function caveWallsFor(mapFile: string, scene: Scene): readonly Wall[] | null {
  return source(mapFile, scene);
}

/** The hollows of `scene`'s storey on `mapFile` (E-114): each piece of its cave as an area; none while unknown. */
export type CaveHollowsSource = (mapFile: string, scene: Scene) => readonly Polygon[];

const NO_HOLLOWS: readonly Polygon[] = Object.freeze([]);
let hollows: CaveHollowsSource = () => NO_HOLLOWS;

export function setCaveHollowsSource(next: CaveHollowsSource): void {
  hollows = next;
}

export function caveHollowsFor(mapFile: string, scene: Scene): readonly Polygon[] {
  return hollows(mapFile, scene);
}
