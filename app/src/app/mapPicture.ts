/**
 * The storey picture made on saving (E-102, DC-152): what is built on the storey shown – ground,
 * patterns, walls – painted into `<map>.data/<storey>.render.webp`, so the TV can show it over the
 * map's own picture or video. It is painted again only when what it shows changed (DM 2026-11-30:
 * on every save with a change); a storey with nothing built gets none, unless it had one before
 * (then it is painted empty, so an old one never shows what is gone). Doors and windows are not
 * in it (the TV draws them live), and a secret door is wall there.
 */
import { pictureSize } from '../core/mapPicture';
import type { TerrainWeights } from '../core/terrain';
import { assetUrlFor } from '../platform/asset-url';
import { absolutePath, isDesktop, listFiles, writeMapData } from '../platform/bridge';
import { mapDataDirOf, renderFileOf } from '../platform/map-data';
import type { PictureInput } from '../render/pixi/map-picture';
import { shapesOfPatterns, shownPatterns } from './patterns';
import { emit, log, shownTerrainKey, state } from './store';
import { shownGround, shownTerrainLook } from './terrain';
import { terrainEntry } from './terrainState';
import { loadTextureImage } from './textureImages';
import { pictureWallGroups, shownOpenings, shownWallLines } from './walls';

/** Paints a picture: its WebP bytes. Set by the map view, which has the GPU; none set: no picture is made. */
export type PicturePainter = (input: PictureInput) => Promise<Uint8Array>;

let painter: PicturePainter | null = null;

export function setPicturePainter(next: PicturePainter | null): void {
  painter = next;
}

/** What each storey's picture shows (by `mapFile#storey`), as written or found when the map opened. */
const painted = new Map<string, string>();
/** Pictures written in this session, counted: the TV loads a picture again when its number changes. */
const versions = new Map<string, number>();
/** How long a picture waits for its textures to load. */
const TEXTURE_WAIT_MS = 15_000;
/** Pictures are painted one after another. */
let queue: Promise<void> = Promise.resolve();

/** How often the picture of `key` (`mapFile#storey`) was written in this session. */
export function pictureVersion(key: string): number {
  return versions.get(key) ?? 0;
}

/** Whether each storey's picture is there, and its address: found once, then known from writing it. */
const files = new Map<string, { exists: boolean; url: string | null } | 'looking'>();

function knowFile(key: string, exists: boolean): void {
  const had = files.get(key);
  if (had && had !== 'looking' && had.url) files.set(key, { exists, url: had.url });
  else void findFile(key, exists);
}

async function findFile(key: string, exists?: boolean): Promise<void> {
  files.set(key, 'looking');
  const mapFile = key.slice(0, key.lastIndexOf('#'));
  const rel = `${mapDataDirOf(mapFile) ?? `${mapFile}.data`}/${renderFileOf(key.slice(key.lastIndexOf('#') + 1))}`;
  try {
    const there = exists ?? (await listFiles(rel.slice(0, rel.lastIndexOf('/')))).includes(rel);
    files.set(key, { exists: there, url: assetUrlFor(await absolutePath(rel)) });
  } catch {
    files.set(key, { exists: false, url: null });
  }
  emit();
}

/**
 * The address of the picture of `key` for the TV (DC-152), as of version `version` (a new version
 * is loaded again); null while not known yet or when the storey has none.
 */
export function pictureUrl(key: string, version: number): string | null {
  if (!key.includes('#') || !isDesktop()) return null;
  const f = files.get(key);
  if (!f) void findFile(key);
  if (!f || f === 'looking' || !f.exists || !f.url) return null;
  return `${f.url}?v=${String(version)}`;
}

/** What the picture of the storey shown would show: changed, it is painted again. */
function contentKey(): string {
  const m = state.scene.map;
  const g = shownGround();
  const terrain = terrainEntry(shownTerrainKey());
  return JSON.stringify([
    m.widthPx, m.heightPx, m.grid.cellWidth, g.slots, g.blend, terrain?.revision ?? null,
    shownPatterns(),
    shownWallLines().filter((w) => w.style),
    // Only the gaps: doors and windows are drawn live, a secret door is wall.
    shownOpenings().filter((o) => o.wall !== undefined && o.kind !== 'secret-door').map((o) => [o.id, o.wall, o.at, o.width]),
  ]);
}

const anyWeight = (w: TerrainWeights) => w.a.some((x) => x > 0) || w.b.some((x) => x > 0);

/** Whether anything is built on the storey shown. */
function hasBuilt(): boolean {
  const terrain = terrainEntry(shownTerrainKey());
  return shownPatterns().length > 0 || shownWallLines().some((w) => w.style) || (!!terrain && anyWeight(terrain.weights));
}

/**
 * The storey shown has opened and its ground is read: `exists` says whether its picture is there.
 * There, it is taken as up to date; missing while something is built, it is painted now.
 */
export function notePicture(key: string, exists: boolean): void {
  if (key !== shownTerrainKey()) return;
  knowFile(key, exists);
  if (exists) painted.set(key, contentKey());
  else if (hasBuilt()) void saveMapPicture(state.mapFile);
}

/** Paints the picture of the storey shown of `mapFile` if what it shows changed (after the map is saved). */
export function saveMapPicture(mapFile: string): Promise<void> {
  queue = queue.then(() => paint(mapFile));
  return queue;
}

async function paint(mapFile: string): Promise<void> {
  const key = shownTerrainKey();
  // Only the map shown, once its ground is read (else the picture would lack it).
  if (!painter || mapFile !== state.mapFile || !mapFile.endsWith('.json') || !terrainEntry(key)) return;
  const content = contentKey();
  if (painted.get(key) === content || (!painted.has(key) && !hasBuilt())) return;
  const g = shownGround();
  const refs = [...g.slots, ...shownPatterns().map((p) => p.texture), ...shownWallLines().flatMap((w) => (w.style ? [w.style] : []))];
  // A picture that never finishes must not hold up every picture after it: painted without it.
  await Promise.race([Promise.all(refs.map(loadTextureImage)), new Promise((done) => setTimeout(done, TEXTURE_WAIT_MS))]);
  // Another map shown meanwhile: painted when it shows again.
  if (mapFile !== state.mapFile || shownTerrainKey() !== key) return;
  const m = state.scene.map;
  const input: PictureInput = {
    ...pictureSize(m.widthPx, m.heightPx, m.grid.cellWidth),
    terrain: shownTerrainLook(),
    patterns: shapesOfPatterns(shownPatterns()),
    walls: pictureWallGroups(),
  };
  const shows = contentKey();
  const storey = key.slice(key.lastIndexOf('#') + 1);
  try {
    const bytes = await painter(input);
    await writeMapData(mapFile, renderFileOf(storey), bytes);
    versions.set(key, pictureVersion(key) + 1);
    knowFile(key, true);
  } catch (e) {
    log('log.pictureFailed', { name: m.name, error: String(e) });
  }
  // Failed too: tried again when the map changes, not on every save.
  painted.set(key, shows);
  emit();
}
