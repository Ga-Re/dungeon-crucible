/**
 * The cave masks of the maps open (DC-155, E-108), by map file and storey – kept out of the app state
 * like the painted ground's weights (`terrainState.ts`): every stroke digs on a fresh copy, so a mask
 * an undo step points to never changes again.
 */
import type { CaveMask } from '../core/cave';

export interface CaveEntry {
  mask: CaveMask;
  /** Changes with every dab (the renderer uploads the mask again). */
  revision: number;
  /** What the file holds: an unchanged mask is not written again. */
  saved: { mask: CaveMask; revision: number } | null;
}

const entries = new Map<string, CaveEntry>();
/** Masks whose file could not be read: never written over. */
const unreadable = new Set<string>();
let revisions = 0;
let version = 0;

export function nextCaveRevision(): number {
  return ++revisions;
}

/** Changes whenever any mask changes (the map view draws again). */
export function caveVersion(): number {
  return version;
}

export function touchCave(): void {
  version++;
}

export function caveEntry(key: string): CaveEntry | undefined {
  return entries.get(key);
}

export function setCaveEntry(key: string, entry: CaveEntry): void {
  entries.set(key, entry);
  version++;
}

/** The entries of a map file's storeys (saving). */
export function caveEntriesOf(mapFile: string): [storey: string, entry: CaveEntry][] {
  const prefix = `${mapFile}#`;
  return [...entries].filter(([k]) => k.startsWith(prefix)).map(([k, e]) => [k.slice(prefix.length), e]);
}

export function isCaveDirty(e: CaveEntry): boolean {
  return !e.saved || e.saved.mask !== e.mask || e.saved.revision !== e.revision;
}

/** What an undo step keeps of the cave: the mask shown then (never changed afterwards). */
export interface CaveSnap {
  readonly key: string;
  readonly mask: CaveMask;
  readonly revision: number;
}

export function snapCave(key: string): CaveSnap | undefined {
  const e = entries.get(key);
  return e ? { key, mask: e.mask, revision: e.revision } : undefined;
}

/** Back to a step's mask; a step from before the mask was read changes nothing. */
export function restoreCave(snap: CaveSnap | undefined): void {
  if (!snap) return;
  const e = entries.get(snap.key);
  if (!e) return;
  e.mask = snap.mask;
  e.revision = snap.revision;
  version++;
}

export function markCaveUnreadable(key: string): void {
  unreadable.add(key);
}

export function isCaveUnreadable(key: string): boolean {
  return unreadable.has(key);
}

const mapOfKey = (key: string) => key.slice(0, key.lastIndexOf('#'));

/** Forgets the masks of maps no longer open. */
export function forgetCavesExcept(open: ReadonlySet<string>): void {
  for (const key of [...entries.keys(), ...unreadable]) {
    if (open.has(mapOfKey(key))) continue;
    entries.delete(key);
    unreadable.delete(key);
  }
  version++;
}

/** Forgets everything (the campaign closes, tests). */
export function clearCaves(): void {
  entries.clear();
  unreadable.clear();
  version++;
}
