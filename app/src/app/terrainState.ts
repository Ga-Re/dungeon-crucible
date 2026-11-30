/**
 * The painted ground's weights of the maps open (E-102, DC-146), by map file and storey – kept out
 * of the app state, which goes into undo steps as JSON: the weights are large and binary. Every
 * stroke paints on a fresh copy, so a weights object an undo step points to never changes again.
 */
import type { TerrainWeights } from '../core/terrain';

export interface TerrainEntry {
  weights: TerrainWeights;
  /** Changes with every dab (the renderer uploads the weights again). */
  revision: number;
  /** What the files hold: unchanged weights are not written again. */
  saved: { weights: TerrainWeights; revision: number } | null;
  /** Its slots 5–8 have a file (written again, also once they are empty). */
  upperFile: boolean;
}

const entries = new Map<string, TerrainEntry>();
/** Weights whose file could not be read: never written over. */
const unreadable = new Set<string>();
let revisions = 0;
let version = 0;

export const terrainKey = (mapFile: string, storey: string) => `${mapFile}#${storey}`;

export function nextTerrainRevision(): number {
  return ++revisions;
}

/** Changes whenever any weights or their pictures change (the map view draws again). */
export function terrainVersion(): number {
  return version;
}

export function touchTerrain(): void {
  version++;
}

export function terrainEntry(key: string): TerrainEntry | undefined {
  return entries.get(key);
}

export function setTerrainEntry(key: string, entry: TerrainEntry): void {
  entries.set(key, entry);
  version++;
}

/** The entries of a map file's storeys (saving). */
export function terrainEntriesOf(mapFile: string): [storey: string, entry: TerrainEntry][] {
  const prefix = `${mapFile}#`;
  return [...entries].filter(([k]) => k.startsWith(prefix)).map(([k, e]) => [k.slice(prefix.length), e]);
}

export function isTerrainDirty(e: TerrainEntry): boolean {
  return !e.saved || e.saved.weights !== e.weights || e.saved.revision !== e.revision;
}

/** What an undo step keeps of the ground: the weights shown then (never changed afterwards). */
export interface TerrainSnap {
  readonly key: string;
  readonly weights: TerrainWeights;
  readonly revision: number;
}

export function snapTerrain(key: string): TerrainSnap | undefined {
  const e = entries.get(key);
  return e ? { key, weights: e.weights, revision: e.revision } : undefined;
}

/** Back to a step's weights; a step from before the weights were read changes nothing. */
export function restoreTerrain(snap: TerrainSnap | undefined): void {
  if (!snap) return;
  const e = entries.get(snap.key);
  if (!e) return;
  e.weights = snap.weights;
  e.revision = snap.revision;
  version++;
}

export function markTerrainUnreadable(key: string): void {
  unreadable.add(key);
}

export function isTerrainUnreadable(key: string): boolean {
  return unreadable.has(key);
}

const mapOfKey = (key: string) => key.slice(0, key.lastIndexOf('#'));

/** Forgets the weights of maps no longer open (closed unsaved: read again from the files next time). */
export function forgetTerrainExcept(open: ReadonlySet<string>): void {
  for (const key of [...entries.keys(), ...unreadable]) {
    if (open.has(mapOfKey(key))) continue;
    entries.delete(key);
    unreadable.delete(key);
  }
  version++;
}

/** Forgets everything (the campaign closes, tests). */
export function clearTerrain(): void {
  entries.clear();
  unreadable.clear();
  version++;
}
