/**
 * Where the cave's walls of the map shown come from (DC-155): `cave.ts` says, the store asks – kept
 * apart so neither needs the other at load time. No imports but the wall's type.
 */
import type { Wall } from '../core/scene';

let source: () => readonly Wall[] = () => [];

export function setCaveWallsSource(next: () => readonly Wall[]): void {
  source = next;
}

/** The cave's edge as walls for the map shown (none until the cave tool's module is there). */
export function caveWallsNow(): readonly Wall[] {
  return source();
}
