/**
 * The storey picture made on saving (E-102, DC-152): what is built on the storey shown – ground,
 * patterns, building floors, paths, walls – painted into `<map>.data/<storey>.render.webp`, so the TV can show it over the
 * map's own picture or video. It is painted again only when what it shows changed (DM 2026-11-30:
 * on every save with a change); a storey with nothing built gets none, unless it had one before
 * (then it is painted empty, so an old one never shows what is gone). Doors and windows are not
 * in it (the TV draws them live), and a secret door is wall there.
 *
 * What to paint is taken when the save asks for it (a tab closed meanwhile still gets its picture);
 * the map the TV shows is not painted while its changes wait for the DM (E-30) – it is when they go
 * to the TV. A picture that failed is painted again on the next save.
 *
 * A large picture takes seconds to paint, and every change is saved soon after: so only the tiles a
 * change touches are painted again (`core/pictureDirty.ts`) onto the picture the painter kept, and a
 * state that a newer one waits behind is not painted at all.
 */
import { pictureSize } from '../core/mapPicture';
import { pictureDirty, type DirtyRect, type PictureParts, type PictureRaster } from '../core/pictureDirty';
import type { Opening, PathLine, Pattern, WallLine, Water } from '../core/sidecar';
import type { TerrainWeights } from '../core/terrain';
import { assetUrlFor } from '../platform/asset-url';
import { absolutePath, isDesktop, listFiles, listLibrary, writeMapData } from '../platform/bridge';
import { mapDataDirOf, renderFileOf } from '../platform/map-data';
import type { PictureInput } from '../render/pixi/map-picture';
import type { TerrainLook } from '../render/pixi/terrain-layer';
import { shownFloors } from './buildings';
import { shapesOfPatterns, shownPatterns } from './patterns';
import { shapesOfPaths, shownPathLines } from './paths';
import { asStorey, emit, log, shownTerrainKey, state, tvMapWaits } from './store';
import { loadShownTerrain } from './terrainFiles';
import { loadShownCave } from './caveFiles';
import { shownGround, shownTerrainLook } from './terrain';
import { terrainEntry } from './terrainState';
import { loadTextureImage, textureImage } from './textureImages';
import { pictureWallGroups, shownOpenings, shownWallLines } from './walls';
import { crustShapes, shownWaters, waterShapes } from './waters';
import { materialShapes, drawnMaterials, shownDug, type DugSpots } from './materials';
import { edgeStripWidth, type DrawnMaterial } from '../core/materials';
import type { CaveLook } from '../render/pixi/cave-layer';
import { caveContentKey, caveForPicture, edgeStrips, shownCave, type CavePicture } from './cave';

/** What of a picture is to be painted. */
export interface PicturePart {
  /** Whose picture (`mapFile#storey`): the painter may keep the one it painted last for it. */
  readonly key: string;
  /** 'all', or the boxes (map px) that changed since this painter painted the picture of `key` last. */
  readonly dirty: 'all' | readonly DirtyRect[];
}

/** Paints a picture: its WebP bytes. Set by the map view, which has the GPU; none set: no picture is made. */
export type PicturePainter = (input: PictureInput, part: PicturePart) => Promise<Uint8Array>;

let painter: PicturePainter | null = null;

/** Sets the painter; the returned function takes it away again – only if it is still the one set. */
export function setPicturePainter(next: PicturePainter): () => void {
  painter = next;
  return () => {
    if (painter === next) painter = null;
  };
}

/** What each storey's picture shows (by `mapFile#storey`), as written or found when the map opened. */
const painted = new Map<string, string>();
/** What is waiting to be painted, so one change is not painted twice. */
const queued = new Map<string, string>();
/** The newest job of each storey: an older one still waiting is not painted. */
const newest = new Map<string, Job>();
/**
 * What the pictures painted last show, by storey, and who painted them: the next one of a storey is
 * compared with it. As many as the painter keeps pictures (`KEPT_PICTURES`), the oldest goes first.
 */
const last = new Map<string, { painter: PicturePainter; parts: PictureParts }>();
/** How many pictures a painter keeps to paint changes onto: the storey shown and the ones next to it (DM 2026-12-05). */
export const KEPT_PICTURES = 3;
/** Pictures written in this session, counted: the TV loads a picture again when its number changes. */
const versions = new Map<string, number>();
/** How long a picture waits for its textures to load; still loading after that, it is painted next time. */
const TEXTURE_WAIT_MS = 15_000;
/** Pictures are painted one after another. */
let queue: Promise<void> = Promise.resolve();

/** How often the picture of `key` (`mapFile#storey`) was written in this session. */
export function pictureVersion(key: string): number {
  return versions.get(key) ?? 0;
}

/** Done when every picture asked for so far is painted (before a copy or an export takes the files). */
export function pictureIdle(): Promise<void> {
  return queue;
}

/** Whether each storey's picture is there, and its address: found once, then known from writing it. */
const files = new Map<string, { exists: boolean; url: string | null } | 'looking'>();

/** A campaign closed or another root folder: what is known of pictures is known no more. */
export function forgetPictures(): void {
  painted.clear();
  queued.clear();
  newest.clear();
  last.clear();
  stepsSeen = null;
  versions.clear();
  files.clear();
}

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
  // Names, hidden and locked (E-110) are the editor's: changing them paints nothing anew.
  return JSON.stringify([
    m.widthPx, m.heightPx, m.grid.cellWidth, g.slots, g.blend, terrain?.revision ?? null,
    shownFloors(),
    shownPatterns(),
    shownWaters(),
    drawnMaterials(false),
    shownPathLines().filter((p) => p.texture),
    shownWallLines().filter((w) => w.style),
    // Only the gaps: doors and windows are drawn live, a secret door is wall.
    shownOpenings().filter((o) => o.wall !== undefined && o.kind !== 'secret-door').map((o) => [o.id, o.wall, o.at, o.width]),
    // The cave (DC-155).
    caveContentKey(),
  ], (k, v: unknown) => (k === 'name' || k === 'editorHidden' || k === 'locked' ? undefined : v));
}

const anyWeight = (w: TerrainWeights) => w.a.some((x) => x > 0) || w.b.some((x) => x > 0);

/** Whether anything is built on the storey shown. */
function hasBuilt(): boolean {
  const terrain = terrainEntry(shownTerrainKey());
  return !!shownCave() || shownFloors().length > 0 || shownPatterns().length > 0 || shownWaters().length > 0 || drawnMaterials(false).length > 0 || shownPathLines().some((p) => p.texture) || shownWallLines().some((w) => w.style) || (!!terrain && anyWeight(terrain.weights));
}

/**
 * The storey shown has opened and its ground is read: `exists` says whether its picture is there.
 * Missing while something is built, it is painted now; there but older than its map file (the app
 * ended before it was painted, or the map was changed elsewhere), it is painted again.
 */
export function notePicture(key: string, exists: boolean): void {
  if (key !== shownTerrainKey()) return;
  if (stepsSeen?.mapFile !== state.mapFile) stepsSeen = { mapFile: state.mapFile, lands: landsNow() };
  knowFile(key, exists);
  if (!exists) {
    if (hasBuilt()) void saveMapPicture(state.mapFile);
    return;
  }
  const content = contentKey();
  painted.set(key, content);
  void paintIfOld(key, content);
}

const STALE = 'old picture';

async function paintIfOld(key: string, content: string): Promise<void> {
  const mapFile = key.slice(0, key.lastIndexOf('#'));
  const name = mapFile.slice('library/'.length);
  const entry = (await listLibrary()).find((e) => e.name === name);
  const mapTime = entry?.mtimeMs;
  const picture = entry?.pictures?.[renderFileOf(key.slice(key.lastIndexOf('#') + 1))];
  if (mapTime === undefined || !picture || picture.mtimeMs >= mapTime) return;
  // Changed meanwhile: it is painted anyway. Else painted now – also empty, when nothing is built any more.
  if (painted.get(key) !== content || key !== shownTerrainKey()) return;
  painted.set(key, STALE);
  await saveMapPicture(mapFile);
}

/** A picture to paint, as the storey was when it was asked for. */
interface Job {
  readonly mapFile: string;
  readonly key: string;
  readonly name: string;
  readonly content: string;
  readonly paint: PicturePainter;
  readonly size: { width: number; height: number; scale: number };
  /** The ground without its pictures (looked up once loaded), its weights copied. */
  readonly terrain: Omit<TerrainLook, 'textures'> & { slots: readonly string[] };
  readonly patterns: readonly Pattern[];
  readonly waters: readonly Water[];
  readonly materials: readonly DrawnMaterial[];
  /** Where the storey's cave was dug then (a rise's strip is open there). */
  readonly dug: DugSpots | null;
  readonly paths: readonly PathLine[];
  readonly lines: readonly WallLine[];
  readonly openings: readonly Opening[];
  readonly cell: number;
  readonly cave: CavePicture | null;
}

/** Paints the picture of the storey shown of `mapFile` if what it shows changed (after the map is saved). */
export function saveMapPicture(mapFile: string): Promise<void> {
  enqueue(jobNow(mapFile));
  saveNeighbourPictures(mapFile);
  return queue;
}

function enqueue(job: Job | null): void {
  if (!job) return;
  newest.set(job.key, job);
  queue = queue.then(() => paint(job)).catch((e: unknown) => log('log.pictureFailed', { name: job.name, error: String(e) }));
}

/** The ground of every storey of the map shown when the pictures of the storeys next to the one shown were last looked at. */
let stepsSeen: { mapFile: string; lands: string } | null = null;

const landsNow = () => JSON.stringify((state.scene.mapAside?.storeys ?? []).map((s) => s.land ?? null));

/**
 * The pictures of the storeys next to the one shown follow the terrain's steps (DM 2026-12-05): a rise
 * drawn here is rock on the storey below and ground with an edge on the one above, a pit opens the
 * storey below – so when the ground of any storey changed, their pictures are painted too (each only
 * if what it shows changed, and only its tiles when the painter still has it). Their ground and cave
 * are read first when they were not shown yet.
 */
function saveNeighbourPictures(mapFile: string): void {
  const aside = state.scene.mapAside;
  // Held back like the picture of the storey shown (E-30): looked at again when the map goes to the TV.
  if (!painter || !aside || mapFile !== state.mapFile || !mapFile.endsWith('.json') || tvMapWaits(mapFile)) return;
  const lands = landsNow();
  const seen = stepsSeen;
  stepsSeen = { mapFile, lands };
  // A map just opened: its pictures are as its file is.
  if (!seen || seen.mapFile !== mapFile || seen.lands === lands) return;
  const at = aside.storeys.findIndex((s) => s.id === aside.storey);
  for (const storey of [aside.storeys[at - 1], aside.storeys[at + 1]]) if (storey) void paintStorey(mapFile, storey.id);
}

async function paintStorey(mapFile: string, storey: string): Promise<void> {
  try {
    await asStorey(storey, () => Promise.all([loadShownTerrain(), loadShownCave()]));
    if (mapFile !== state.mapFile) return;
    enqueue(asStorey(storey, () => jobNow(mapFile)));
  } catch (e) {
    log('log.pictureFailed', { name: state.scene.map.name, error: String(e) });
  }
}

function jobNow(mapFile: string): Job | null {
  const key = shownTerrainKey();
  const look = shownTerrainLook();
  // Only the map shown, once its ground is read (else the picture would lack it).
  if (!painter || mapFile !== state.mapFile || !mapFile.endsWith('.json') || !look) return null;
  // The TV's map with changes waiting for the DM (E-30): painted when they go to the TV.
  if (tvMapWaits(mapFile)) return null;
  // A cave whose mask is not read (or cannot be): not painted without it (its rock would show the ground).
  if (shownCave() && !caveForPicture()) return null;
  const content = contentKey();
  if (painted.get(key) === content || queued.get(key) === content || (!painted.has(key) && !hasBuilt())) return null;
  queued.set(key, content);
  const m = state.scene.map;
  const { textures: _pictures, ...ground } = look;
  return {
    mapFile, key, content, name: m.name, paint: painter,
    size: pictureSize(m.widthPx, m.heightPx, m.grid.cellWidth),
    terrain: { ...ground, weights: { ...look.weights, a: look.weights.a.slice(), b: look.weights.b.slice() }, slots: [...shownGround().slots] },
    // Floors under the pattern areas, as the map view draws them.
    patterns: [...shownFloors(), ...shownPatterns()],
    waters: shownWaters(),
    materials: drawnMaterials(false),
    dug: shownDug(),
    paths: shownPathLines(),
    lines: shownWallLines(),
    openings: shownOpenings(),
    cell: m.grid.cellWidth,
    cave: caveForPicture(),
  };
}

/** JSON without what is compared apart (rasters) or follows from it. */
const plain = (value: unknown) => JSON.stringify(value, (k, v: unknown) => (ArrayBuffer.isView(v) || k === 'revision' || k === 'edges' ? undefined : v));

const raster = (data: ArrayLike<number>, width: number, height: number): PictureRaster => ({ width, height, data, channels: Math.max(1, Math.round(data.length / Math.max(1, width * height))) });

/** What `job`'s picture shows, to be compared with the one painted before it. */
function partsOf(job: Job, input: PictureInput): PictureParts {
  const w = job.terrain.weights;
  const mask = job.cave?.look.mask;
  const over = job.cave?.look.over?.weights;
  // A cave's edge strip runs along its whole outline: any change of it moves the texture everywhere.
  const strip = job.cave?.edgeTexture ? JSON.stringify(job.cave.edges) : null;
  const reach = Math.max(0, ...input.walls.map((g) => (g.shadow ? g.shadowPx + Math.hypot(g.shadowCast?.x ?? 0, g.shadowCast?.y ?? 0) : 0)));
  const wide = Math.max(0, ...job.paths.map((p) => (p.width ?? job.cell) / 2), ...job.materials.map(edgeStripWidth));
  return {
    base: plain([job.size, job.cell, job.terrain, job.cave, strip]),
    lists: [job.patterns, job.waters, job.materials, job.paths, job.lines, job.openings],
    rasters: [raster(w.a, w.width, w.height), raster(w.b, w.width, w.height), mask ? raster(mask.data, mask.width, mask.height) : null, over ? raster(over.a, over.width, over.height) : null, over ? raster(over.b, over.width, over.height) : null],
    margin: 2 * job.cell + reach + wide + (job.cave ? job.cave.edgeWidth + job.cell : 0),
    mapWidth: job.size.width / job.size.scale,
    mapHeight: job.size.height / job.size.scale,
  };
}

async function paint(job: Job): Promise<void> {
  // A newer state of this storey waits behind this one: only that is painted.
  if (newest.get(job.key) !== job) {
    if (queued.get(job.key) === job.content) queued.delete(job.key);
    return;
  }
  try {
    const refs = [
      ...job.terrain.slots,
      ...job.patterns.map((p) => p.texture),
      ...job.paths.flatMap((p) => (p.texture ? [p.texture] : [])),
      ...job.waters.flatMap((w) => (w.crust ? [w.crust] : [])),
      ...job.materials.flatMap((m) => [m.fill, ...(m.edge ? [m.edge] : [])]),
      ...job.lines.flatMap((w) => (w.style ? [w.style] : [])),
      ...(job.cave?.floorTexture ? [job.cave.floorTexture] : []),
      ...(job.cave?.edgeTexture ? [job.cave.edgeTexture] : []),
    ];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const loaded = await Promise.race([
      Promise.all(refs.map(loadTextureImage)).then(() => true),
      new Promise<boolean>((done) => (timer = setTimeout(() => done(false), TEXTURE_WAIT_MS))),
    ]);
    clearTimeout(timer);
    // Painted without its textures it would look wrong until the next change: tried again then.
    if (!loaded) throw new Error('textures still loading');
    const { slots, ...ground } = job.terrain;
    const input: PictureInput = {
      ...job.size,
      terrain: { ...ground, textures: slots.map(textureImage) },
      cave: job.cave ? withFloor(job.cave.look, job.cave.floorTexture ? textureImage(job.cave.floorTexture) : null) : null,
      materials: materialShapes(job.materials, job.cell, job.dug),
      patterns: shapesOfPatterns(job.patterns, job.cell),
      waters: waterShapes(job.waters),
      // Lava's textured crust (DM 2026-12-01) under the paths.
      paths: [
        ...(job.cave?.edgeTexture ? edgeStrips(job.cave.edges, job.cave.edgeWidth, textureImage(job.cave.edgeTexture), 'tv') : []),
        ...crustShapes(job.waters, job.cell),
        ...shapesOfPaths(job.paths, job.cell),
      ],
      walls: pictureWallGroups(job.lines, job.openings, job.cell),
    };
    const parts = partsOf(job, input);
    const before = last.get(job.key);
    const dirty = before?.painter === job.paint ? pictureDirty(before.parts, parts) : 'all';
    // Whatever goes wrong from here, the painter's picture may be half painted: the next one afresh.
    last.delete(job.key);
    const bytes = await job.paint(input, { key: job.key, dirty });
    last.set(job.key, { painter: job.paint, parts });
    for (const key of last.keys()) {
      if (last.size <= KEPT_PICTURES) break;
      last.delete(key);
    }
    await writeMapData(job.mapFile, renderFileOf(job.key.slice(job.key.lastIndexOf('#') + 1)), bytes);
    versions.set(job.key, pictureVersion(job.key) + 1);
    painted.set(job.key, job.content);
    knowFile(job.key, true);
  } finally {
    if (queued.get(job.key) === job.content) queued.delete(job.key);
    if (newest.get(job.key) === job) newest.delete(job.key);
    emit();
  }
}

/** The cave's look for the picture with its floor's image – in every part of its rock. */
function withFloor(look: CavePicture['look'], floorImage: CaveLook['floorImage']): CaveLook {
  return { ...look, rockImage: null, floorImage, ...(look.more ? { more: look.more.map((m) => ({ ...m, rockImage: null, floorImage })) } : {}) };
}
