/**
 * Storeys (E-102): between the files (map version 21, scene version 16) and the flat form the app
 * works with – one storey shown, walls, doors, windows and cliffs as segments, its picture as
 * `resource`, its fog as `fog`. What the flat form cannot show (other storeys; walls with a style,
 * bends or more points; openings in a wall or with a picture; paths with a texture; patterns and
 * the painted ground) rides along in `aside` and goes back to the file unchanged. Pure.
 */
import { readDocument, type ReadResult } from './documents';
import { withFloor } from './buildingFloors';
import { lowered, raised } from './terrainSteps';
import { subtractAreas, uniteAreas } from './poly/fast-clip';
import type { Point } from './geometry';
import type { Polygon } from './poly/types';
import { MAP_VERSION, MapFileSchema, SCENE_VERSION, SceneFileSchema } from './sidecar';
import type { LandLook } from './land';
import type { Building, Cave, Land, Material, MapAside, StoreyTransition as Transition, Water, MapFile, MapSidecar, Opening, PathLine, Pattern, Roof, SceneAside, SceneFile, SceneOverride, Storey, WallLine } from './sidecar';
// Kept here for the DM side; they live in `buildings.ts`, which the table window may import (no file code).
export { allWallLines, buildingsOf } from './buildings';
export { watersOf } from './waters';

/** The storey a new map gets. */
export const FIRST_STOREY = { id: 'eg', name: 'Erdgeschoss' } as const;

type Segment = MapSidecar['walls'][number];

/** No fog yet: a fresh object each time, the flat form changes its fog in place. */
const noFog = () => ({ revealed: [], remembered: [] });

/** Fields of a wall line the flat form has no place for. */
const STYLE_FIELDS = ['thickness', 'color', 'shadow', 'rounded', 'align', 'order', 'closed', 'name', 'editorHidden', 'locked'] as const;

/** A plain sight line of two points as a segment; anything more stays aside. */
function segmentOfLine(w: WallLine): Segment | null {
  const [a, b] = w.points;
  if (w.points.length !== 2 || !a || !b || w.style !== null || w.sight !== 'block' || a.bend !== undefined || b.bend !== undefined || STYLE_FIELDS.some((k) => w[k] !== undefined)) return null;
  return { id: w.id, kind: 'wall', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

/** A cliff of two points without a texture as a segment. */
function segmentOfPath(p: PathLine): Segment | null {
  const [a, b] = p.points;
  const plain = p.width === undefined && p.smooth === undefined && !p.start && !p.end && !p.order && p.blockLight === undefined && !p.closed && p.name === undefined && !p.editorHidden && !p.locked;
  if (p.kind !== 'cliff' || p.texture !== null || p.points.length !== 2 || !a || !b || a.bend !== undefined || b.bend !== undefined || !plain) return null;
  return { id: p.id, kind: 'cliff', x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

/** Segments as the file keeps them: lines, openings and paths. */
function fileElements(walls: readonly Segment[]): { lines: WallLine[]; openings: Opening[]; paths: PathLine[] } {
  const lines: WallLine[] = [];
  const openings: Opening[] = [];
  const paths: PathLine[] = [];
  for (const w of walls) {
    const from = { x: w.x1, y: w.y1 };
    const to = { x: w.x2, y: w.y2 };
    if (w.kind === 'wall') lines.push({ id: w.id, style: null, sight: 'block', points: [from, to] });
    else if (w.kind === 'cliff') paths.push({ id: w.id, kind: 'cliff', texture: null, points: [from, to] });
    else openings.push({ id: w.id, kind: w.kind, look: null, from, to, ...(w.open === undefined ? {} : { open: w.open }) });
  }
  return { lines, openings, paths };
}

function emptyStorey(): Storey {
  return { ...FIRST_STOREY, ground: { slots: [], blend: 'organic' }, patterns: [], buildings: [], waters: [], walls: [], openings: [], paths: [], zones: [], pois: [], lights: [], sounds: [], assets: [], transitions: [], roofs: [], materials: [] };
}

/** A storey's painted ground: its slots' textures and how they blend (E-102, DC-146). */
export type GroundPaint = Pick<Storey['ground'], 'slots' | 'blend'>;

/** The painted ground of the storey shown. */
export function groundOf(aside: MapAside | undefined): GroundPaint {
  const g = aside?.storeys.find((s) => s.id === aside.storey)?.ground;
  return { slots: g?.slots ?? [], blend: g?.blend ?? 'organic' };
}

/** `aside` with the shown storey changed by `change` (none yet: the first storey, empty). */
function withShownStorey(aside: MapAside | undefined, change: (s: Storey) => Storey): MapAside {
  const base: MapAside = aside ?? { storey: FIRST_STOREY.id, storeys: [], walls: [], openings: [], paths: [] };
  const shown = base.storeys.find((s) => s.id === base.storey) ?? { ...emptyStorey(), id: base.storey };
  const next = change(shown);
  const storeys = base.storeys.some((s) => s.id === base.storey) ? base.storeys.map((s) => (s.id === base.storey ? next : s)) : [...base.storeys, next];
  return { ...base, storeys };
}

/** `aside` with the shown storey's painted ground replaced (none yet: the first storey, empty). */
export function withGround(aside: MapAside | undefined, paint: GroundPaint): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, ground: { ...s.ground, slots: [...paint.slots], blend: paint.blend } }));
}

/** The cave of the storey shown (DC-155): its look; none: the storey has no cave. */
export function caveOf(aside: MapAside | undefined): Cave | undefined {
  return aside?.storeys.find((s) => s.id === aside.storey)?.cave;
}

/** `aside` with the shown storey's cave look replaced (none: the storey has no cave). */
export function withCave(aside: MapAside | undefined, cave: Cave | undefined): MapAside {
  return withShownStorey(aside, (s) => {
    const { cave: _c, ...rest } = s;
    return cave ? { ...rest, cave: { ...cave } } : rest;
  });
}

/** No patterns: always the same list, so "unchanged" can be told by identity (the map view draws on change only). */
const NO_PATTERNS: readonly Pattern[] = Object.freeze([]);

/** `aside` with the walls drawn as lines on the storey shown replaced (DC-148; the plain sight lines stay in the flat form). */
export function withLineWalls(aside: MapAside | undefined, walls: readonly WallLine[]): MapAside {
  const base: MapAside = aside ?? { storey: FIRST_STOREY.id, storeys: [], walls: [], openings: [], paths: [] };
  return { ...base, walls: [...walls] };
}

/** `aside` with the paths of the storey shown replaced (DC-156). */
export function withPaths(aside: MapAside | undefined, paths: readonly PathLine[]): MapAside {
  const base: MapAside = aside ?? { storey: FIRST_STOREY.id, storeys: [], walls: [], openings: [], paths: [] };
  return { ...base, paths: [...paths] };
}

/** `aside` with the openings kept aside on the storey shown replaced (DC-149: on walls drawn as lines, or with a look). */
export function withOpenings(aside: MapAside | undefined, openings: readonly Opening[]): MapAside {
  const base: MapAside = aside ?? { storey: FIRST_STOREY.id, storeys: [], walls: [], openings: [], paths: [] };
  return { ...base, openings: [...openings] };
}

/** The pattern areas of the storey shown (DC-147), in drawing order. */
export function patternsOf(aside: MapAside | undefined): readonly Pattern[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.patterns ?? NO_PATTERNS;
}

/** `aside` with the shown storey's pattern areas replaced. */
export function withPatterns(aside: MapAside | undefined, patterns: readonly Pattern[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, patterns: [...patterns] }));
}

/** `aside` with the shown storey's water replaced. */
export function withWaters(aside: MapAside | undefined, waters: readonly Water[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, waters: [...waters] }));
}

const NO_LAND: readonly Land[] = Object.freeze([]);

/** The pieces of ground of the storey shown (E-113); a storey with ground everywhere has none. */
export function landOf(aside: MapAside | undefined): readonly Land[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.land ?? NO_LAND;
}

/** `aside` with the pieces of ground of the shown storey replaced (it keeps saying where its ground is, even with none left). */
export function withLand(aside: MapAside | undefined, land: readonly Land[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, land: [...land] }));
}

/** The id a pit is chosen by (it is not stored): hole `hole` of polygon `polygon` of the piece of ground `land`. */
const PIT = 'pit~';
export const isPit = (id: string): boolean => id.startsWith(PIT);

type MapSize = { readonly widthPx: number; readonly heightPx: number };

/** Whether `l` is a storey's ground all over the map (what lowering makes of a storey with ground everywhere): no rise. */
function wholeGround(l: Land, size: MapSize): boolean {
  return l.shape.some((p) => {
    const xs = p.outer.map((q) => q[0]);
    const ys = p.outer.map((q) => q[1]);
    return Math.min(...xs) <= 0 && Math.min(...ys) <= 0 && Math.max(...xs) >= size.widthPx && Math.max(...ys) >= size.heightPx;
  });
}

/**
 * The pits in the piece of ground `l`: in a storey's ground all over the map everything missing from it
 * (a pit at the map's border is a notch in its outline, no hole), in a rise its holes.
 */
function pitsOf(l: Land, size: MapSize): Land[] {
  if (!wholeGround(l, size)) return l.shape.flatMap((p, pi) => p.holes.map((hole, hi): Land => ({ id: `${PIT}${l.id}~${String(pi)}~${String(hi)}`, shape: [{ outer: hole, holes: [] }] })));
  try {
    return subtractAreas([{ outer: [[0, 0], [size.widthPx, 0], [size.widthPx, size.heightPx], [0, size.heightPx]], holes: [] }], l.shape).map((p, i): Land => ({ id: `${PIT}${l.id}~all~${String(i)}`, shape: [p] }));
  } catch {
    // The clipping library failed: no pit to choose.
    return [];
  }
}

const stepsDone = new WeakMap<readonly Land[], { own: readonly Land[] | undefined; size: string; steps: readonly Land[] }>();

/**
 * What of the terrain's steps is worked on on the storey shown (DM 2026-12-04), each where it was drawn:
 * the **rises** standing on it – the pieces of ground of the storey above, but not that storey's ground
 * all over the map – and its **pits**: the holes in its own ground, each as a piece of its own (id
 * `pit~…`, not stored). The same list while neither ground changed.
 */
export function risesOf(aside: MapAside | undefined, size: MapSize): readonly Land[] {
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  if (!aside || at < 0) return NO_LAND;
  const above = aside.storeys[at + 1]?.land ?? NO_LAND;
  const own = aside.storeys[at]!.land;
  const key = `${size.widthPx}x${size.heightPx}`;
  const had = stepsDone.get(above);
  if (had && had.own === own && had.size === key) return had.steps;
  const pits = (own ?? []).flatMap((l) => pitsOf(l, size));
  const steps = [...above.filter((l) => !wholeGround(l, size)), ...pits];
  stepsDone.set(above, { own, size: key, steps });
  return steps;
}

/**
 * `aside` with what `risesOf` gives replaced by `steps`: a rise changed or gone on the storey above, a
 * pit moved, reshaped or – gone from the list – filled in the ground of the storey shown.
 */
export function withRises(aside: MapAside | undefined, steps: readonly Land[], size: MapSize): MapAside | undefined {
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  if (!aside || at < 0) return aside;
  const before = risesOf(aside, size);
  const pits = new Map(steps.filter((l) => isPit(l.id)).map((l) => [l.id, l]));
  const rises = steps.filter((l) => !isPit(l.id));
  const storeys = aside.storeys.map((s, i) => {
    if (i === at && s.land) {
      const land = s.land.map((l) => {
        if (!wholeGround(l, size)) {
          if (!l.shape.some((p) => p.holes.length)) return l;
          // Gone: filled. Changed: its outline (a pit is one ring).
          return { ...l, shape: l.shape.map((p, pi) => ({ ...p, holes: p.holes.flatMap((hole, hi) => { const pit = pits.get(`${PIT}${l.id}~${String(pi)}~${String(hi)}`); return pit ? [pit.shape[0]?.outer ?? hole] : []; }) })) };
        }
        // In the ground all over the map: a pit gone is ground again, one changed is ground where it was and open where it is.
        let shape: Polygon[] | null = null;
        for (const old of before) {
          if (!old.id.startsWith(`${PIT}${l.id}~all~`)) continue;
          const now = pits.get(old.id);
          if (now === old) continue;
          try {
            shape = uniteAreas(shape ?? l.shape, old.shape);
            if (now) shape = subtractAreas(shape, now.shape);
          } catch {
            // The clipping library failed: this pit stays as it was.
          }
        }
        return shape ? { ...l, shape } : l;
      });
      return land.every((l, k) => l === s.land![k]) ? s : { ...s, land };
    }
    // The ground of the storey above all over the map is no rise: it stays as it is, in its place.
    if (i === at + 1 && s.land) return { ...s, land: [...s.land.filter((l) => wholeGround(l, size)), ...rises] };
    return s;
  });
  return { ...aside, storeys };
}

/** The materials of the storey shown (DC-161). */
export function materialsOf(aside: MapAside | undefined): readonly Material[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.materials ?? [];
}

/** `aside` with the shown storey's materials replaced. */
export function withMaterials(aside: MapAside | undefined, materials: readonly Material[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, materials: [...materials] }));
}

/** `aside` with the shown storey's transitions replaced (their pairs as they are). */
export function withTransitions(aside: MapAside | undefined, transitions: readonly Transition[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, transitions: [...transitions] }));
}

/** The roofs of the storey shown (DC-160). */
export function roofsOf(aside: MapAside | undefined): readonly Roof[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.roofs ?? [];
}

/** `aside` with the shown storey's roofs replaced. */
export function withRoofs(aside: MapAside | undefined, roofs: readonly Roof[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, roofs: [...roofs] }));
}

/** `aside` with the shown storey's buildings replaced. */
export function withBuildings(aside: MapAside | undefined, buildings: readonly Building[]): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, buildings: [...buildings] }));
}

/** A map file in the flat form, showing storey `storeyId` (none or unknown: the first). */
export function mapFromFile(file: MapFile, storeyId?: string): MapSidecar {
  const storey = file.storeys.find((s) => s.id === storeyId) ?? file.storeys[0]!;
  const walls: Segment[] = [];
  const aside = { walls: [] as WallLine[], openings: [] as Opening[], paths: [] as PathLine[] };
  for (const w of storey.walls) {
    const s = segmentOfLine(w);
    if (s) walls.push(s);
    else aside.walls.push(w);
  }
  // Openings always stay aside (DC-149): a flat segment has neither the map's start state nor
  // the selection's editing, and a free one would turn into a plain line on the next load.
  aside.openings.push(...storey.openings);
  for (const p of storey.paths) {
    const s = segmentOfPath(p);
    if (s) walls.push(s);
    else aside.paths.push(p);
  }
  const { storeys: _all, ...top } = file;
  // The shown storey's lists live in the flat form; aside keeps only what the flat form has no place for.
  const { startFog: _sf, ...shownRest } = storey;
  const shownAside: Storey = { ...shownRest, walls: [], openings: [], paths: [], zones: [], pois: [], lights: [], sounds: [], assets: [] };
  return {
    ...top,
    resource: storey.ground.media?.resource ?? '',
    isVideo: storey.ground.media?.isVideo ?? false,
    walls,
    zones: storey.zones,
    pois: storey.pois,
    lights: storey.lights,
    sounds: storey.sounds,
    assets: storey.assets,
    ...(storey.startFog ? { startFog: storey.startFog } : {}),
    aside: { storey: storey.id, storeys: file.storeys.map((x) => (x.id === storey.id ? shownAside : x)), ...aside },
  };
}

/** Every storey's ground picture passed through `to` (E-106: stored in the map's folder by name alone). */
function withMedia(file: MapFile, to: (resource: string) => string): MapFile {
  return { ...file, storeys: file.storeys.map((s) => (s.ground.media ? { ...s, ground: { ...s.ground, media: { ...s.ground.media, resource: to(s.ground.media.resource) } } } : s)) };
}

/** Every storey's ground picture of a flat map: the shown one's and those kept aside (none: none). */
export function groundsOf(map: MapSidecar): string[] {
  const all = [map.resource, ...(map.aside?.storeys ?? []).map((s) => s.ground.media?.resource ?? '')];
  return [...new Set(all.filter(Boolean))];
}

/**
 * A flat map back as its file: the shown storey from the flat form, everything else as it was read;
 * `store` gives each ground picture as the file keeps it (E-106; none: as it is).
 */
export function mapToFile(map: MapSidecar, store?: (resource: string) => string): MapFile {
  const { resource, isVideo, walls, zones, pois, lights, sounds, assets, startFog, aside, ...top } = map;
  const shownId = aside?.storey ?? FIRST_STOREY.id;
  const { startFog: _before, ...base } = aside?.storeys.find((s) => s.id === shownId) ?? emptyStorey();
  const { media: _media, ...ground } = base.ground;
  const elements = fileElements(walls);
  const shown: Storey = {
    ...base,
    ground: { ...(resource ? { media: { resource, isVideo } } : {}), ...ground },
    walls: [...elements.lines, ...(aside?.walls ?? [])],
    openings: [...elements.openings, ...(aside?.openings ?? [])],
    paths: [...elements.paths, ...(aside?.paths ?? [])],
    zones,
    pois,
    lights,
    sounds,
    assets,
    ...(startFog ? { startFog } : {}),
  };
  const storeys = aside?.storeys.some((s) => s.id === shownId) ? aside.storeys.map((s) => (s.id === shownId ? shown : s)) : [shown];
  // Written always as the current version, whatever the flat form carries.
  const file: MapFile = { ...top, schemaVersion: MAP_VERSION, storeys };
  return store ? withMedia(file, store) : file;
}

type Token = SceneOverride['tokens'][number];

/** The figures of storey `storey` without their storey, and the others as they are. */
function splitTokens(tokens: readonly (Token & { storey?: string | undefined })[], storey: string): { shown: Token[]; others: Token[] } {
  const shown: Token[] = [];
  const others: Token[] = [];
  for (const t of tokens) {
    if ((t.storey ?? storey) === storey) {
      const { storey: _s, ...rest } = t;
      shown.push(rest);
    } else others.push(t);
  }
  return { shown, others };
}

/** A scene file in the flat form, showing storey `storeyId` (none: the TV's, else the first with fog). */
export function sceneFromFile(file: SceneFile, storeyId?: string): SceneOverride {
  const storey = storeyId ?? file.tvStorey ?? Object.keys(file.fogs)[0] ?? FIRST_STOREY.id;
  const { fogs, tvStorey, start, added, tokens, ...rest } = file;
  const t = splitTokens(tokens, storey);
  const empty = { walls: [], zones: [], lights: [], sounds: [] };
  let flatStart: SceneOverride['start'];
  let startTokens: Token[] | undefined;
  if (start) {
    const { fogs: startFogs, tokens: st, ...startRest } = start;
    const s = splitTokens(st, storey);
    flatStart = { ...startRest, fog: startFogs[storey] ?? noFog(), tokens: s.shown };
    startTokens = s.others;
  }
  // Aside keeps the other storeys only; the shown one's state lives in the flat form.
  const others = <T>(r: Readonly<Record<string, T>>): Record<string, T> => Object.fromEntries(Object.entries(r).filter(([k]) => k !== storey));
  const aside: SceneAside = {
    storey,
    ...(tvStorey ? { tvStorey } : {}),
    fogs: others(fogs),
    ...(start ? { startFogs: others(start.fogs), startTokens } : {}),
    added: others(added),
    tokens: t.others,
  };
  return { ...rest, fog: fogs[storey] ?? noFog(), tokens: t.shown, added: added[storey] ?? empty, ...(flatStart ? { start: flatStart } : {}), aside };
}

/** A flat scene shown on storey `storey` – the one its map shows (E-102): as it is, or read anew for that storey. */
export function sceneForStorey(ov: SceneOverride, storey: string): SceneOverride {
  return (ov.aside?.storey ?? FIRST_STOREY.id) === storey ? ov : sceneFromFile(sceneToFile(ov), storey);
}

/** A flat scene back as its file: the shown storey's state from the flat form, the others' as they were read. */
export function sceneToFile(ov: SceneOverride): SceneFile {
  const { fog, start, added, tokens, aside, ...rest } = ov;
  const storey = aside?.storey ?? FIRST_STOREY.id;
  // A figure without a storey stands on the shown one; one that has its own keeps it.
  const onStorey = (t: Token) => (t.storey ? t : { ...t, storey });
  let fileStart: SceneFile['start'];
  if (start) {
    const { fog: startFog, tokens: st, ...startRest } = start;
    fileStart = { ...startRest, fogs: { ...(aside?.startFogs ?? {}), [storey]: startFog }, tokens: [...st.map(onStorey), ...(aside?.startTokens ?? [])] };
  }
  return {
    ...rest,
    schemaVersion: SCENE_VERSION,
    fogs: { ...(aside?.fogs ?? {}), [storey]: fog },
    ...(aside?.tvStorey ? { tvStorey: aside.tvStorey } : {}),
    tokens: [...tokens.map(onStorey), ...(aside?.tokens ?? [])],
    added: { ...(aside?.added ?? {}), [storey]: added },
    ...(fileStart ? { start: fileStart } : {}),
  };
}

/**
 * Reads a map file of the current version into the flat form (E-103: an older one is not read);
 * `resolve` gives each stored ground picture its path from the root folder (E-106).
 */
export function readMapFile(json: string, resolve?: (stored: string) => string): ReadResult<MapSidecar> {
  const r = readDocument('map', MapFileSchema, json);
  return r.ok ? { ...r, value: mapFromFile(resolve ? withMedia(r.value, resolve) : r.value) } : r;
}

/** Reads a scene file of the current version into the flat form (E-103: an older one is not read). */
export function readSceneFile(json: string): ReadResult<SceneOverride> {
  const r = readDocument('scene', SceneFileSchema, json);
  return r.ok ? { ...r, value: sceneFromFile(r.value) } : r;
}

/* ---------- several storeys (DC-160, E-109) ---------- */

/** A storey's name, id and height in feet. */
export interface StoreyInfo {
  readonly id: string;
  readonly name: string;
  readonly height: number;
}

/** The height between two storeys when none is given (DC-198). */
export const STOREY_STEP_FT = 10;

/**
 * The heights of storeys in feet, from the bottom up (DC-198): its own where given; else ten feet
 * above the one below – the first storey of the map (`eg`, else the lowest) at 0 when it has none.
 */
export function storeyHeights(list: readonly { id: string; height?: number | undefined }[]): number[] {
  const ground = Math.max(0, list.findIndex((x) => x.id === FIRST_STOREY.id));
  const out: number[] = [];
  list.forEach((x, i) => out.push(x.height ?? (i === 0 ? 0 - ground * STOREY_STEP_FT : out[i - 1]! + STOREY_STEP_FT)));
  return out;
}

/** The storeys of a flat map, from the bottom up (the list order, E-109); a map without any: the first. */
export function storeysOf(map: MapSidecar | null | undefined): StoreyInfo[] {
  const list = map?.aside?.storeys ?? [];
  if (!list.length) return [{ id: FIRST_STOREY.id, name: FIRST_STOREY.name, height: 0 }];
  const heights = storeyHeights(list);
  return list.map((x, i) => ({ id: x.id, name: x.name, height: heights[i]! }));
}

/** How far storey `id` lies above the one below it, in feet (never less than 0); the lowest: one step. */
export function depthBelow(aside: MapAside | undefined, id: string): number {
  const list = aside?.storeys ?? [];
  const i = list.findIndex((x) => x.id === id);
  if (i <= 0) return STOREY_STEP_FT;
  const h = storeyHeights(list);
  return Math.max(0, h[i]! - h[i - 1]!);
}

/** Whether walls cast the sun's shadow on the storey shown (DC-198). */
export function sunShadowsOf(aside: MapAside | undefined): boolean {
  return aside?.storeys.find((s) => s.id === aside.storey)?.sunShadows !== false;
}

/** `aside` with storey `id`'s own values changed (DC-198): its height (null: as the order gives it), whether the sun casts shadows. */
export function withStoreyValues(aside: MapAside, id: string, patch: { height?: number | null; sunShadows?: boolean }): MapAside {
  return {
    ...aside,
    storeys: aside.storeys.map((x) => {
      if (x.id !== id) return x;
      const { height, sunShadows, ...rest } = x;
      const h = patch.height === undefined ? height : patch.height;
      const sun = patch.sunShadows === undefined ? sunShadows : patch.sunShadows;
      return { ...rest, ...(h === null || h === undefined ? {} : { height: h }), ...(sun === false ? { sunShadows: false } : {}) };
    }),
  };
}

/** The storey a flat map shows. */
export function shownStoreyOf(map: MapSidecar | null | undefined): string {
  return map?.aside?.storey ?? FIRST_STOREY.id;
}

/** A flat map with its storeys as `change` makes them (the shown one kept in its flat form). */
function withStoreys(map: MapSidecar, change: (storeys: Storey[]) => Storey[]): MapSidecar {
  const file = mapToFile(map);
  const next = change(file.storeys);
  return mapFromFile({ ...file, storeys: next }, next.some((x) => x.id === shownStoreyOf(map)) ? shownStoreyOf(map) : next[0]!.id);
}

/**
 * A new storey `id` named `name`: on top it is empty air until ground is raised onto it; below the
 * bottom one (`below`) it has ground everywhere – it lies under the map and is hollowed out (E-113).
 */
export function withStoreyAdded(map: MapSidecar, id: string, name: string, below = false): MapSidecar {
  return withStoreys(map, (list) => (below ? [{ ...emptyStorey(), id, name }, ...list] : [...list, { ...emptyStorey(), id, name, land: [] }]));
}

/**
 * A flat map with `part` raised (`dir` 1) or lowered (-1) one step from the place `start`, seen from
 * the storey shown (E-113); a storey `added` is put on top or below when there is none. Null: nothing
 * to change there.
 */
export function withMapStep(map: MapSidecar, dir: 1 | -1, start: Point, part: Polygon, ids: { land: () => string; storey: { id: string; name: string } }, look?: LandLook): { map: MapSidecar; target: string | null } | null {
  let target: string | null = null;
  let done = false;
  const next = withStoreys(map, (list) => {
    const shown = list.findIndex((x) => x.id === shownStoreyOf(map));
    // A storey made by the step is painted with the textures of the one shown: the same ground, a step away.
    const from = list[shown]?.ground;
    const step = { land: ids.land, storey: { ...emptyStorey(), ...ids.storey, ground: { slots: [...(from?.slots ?? [])], blend: from?.blend ?? 'organic' } } };
    const up = dir === 1 ? raised(list, shown, start, part, step, look) : null;
    const made = up ?? (dir === -1 ? lowered(list, shown, start, part, step, map.widthPx, map.heightPx) : null);
    if (!made) return list;
    done = true;
    target = up?.target ?? null;
    return made.storeys;
  });
  return done ? { map: next, target } : null;
}

/**
 * A flat map with a floor of building `buildingId` of the storey shown on the storey above (`dir` 1)
 * or below (DC-201) – a new storey `storey` when there is none. Says where the floor is; null: no such building.
 */
export function withMapFloor(map: MapSidecar, buildingId: string, dir: 1 | -1, ids: { group: string; building: string; storey: { id: string; name: string } }): { map: MapSidecar; storey: string; building: string } | null {
  let made: ReturnType<typeof withFloor> = null;
  const next = withStoreys(map, (list) => {
    // A storey added above is air but for the floor (a building is ground, E-113); one below lies under the map.
    made = withFloor(list, shownStoreyOf(map), buildingId, dir, ids, { ...emptyStorey(), ...ids.storey, ...(dir === 1 ? { land: [] } : {}) });
    return made?.storeys ?? list;
  });
  const done = made as ReturnType<typeof withFloor>;
  return done ? { map: next, storey: done.storey, building: done.building } : null;
}

export function withStoreyRenamed(map: MapSidecar, id: string, name: string): MapSidecar {
  return withStoreys(map, (list) => list.map((x) => (x.id === id ? { ...x, name } : x)));
}

/** Storey `id` taken out with everything on it; the last one stays. */
export function withStoreyRemoved(map: MapSidecar, id: string): MapSidecar {
  return withStoreys(map, (list) => (list.length > 1 ? list.filter((x) => x.id !== id) : list));
}

/** `map` with storey `id` at place `index` (0: the lowest) – dragged there (E-110). */
export function withStoreyAt(map: MapSidecar, id: string, index: number): MapSidecar {
  return withStoreys(map, (list) => {
    const i = list.findIndex((x) => x.id === id);
    const to = Math.max(0, Math.min(list.length - 1, index));
    if (i < 0 || i === to) return list;
    const out = [...list];
    const [moved] = out.splice(i, 1);
    out.splice(to, 0, moved!);
    return out;
  });
}

/** The map and its scene shown on storey `id` instead (the other storeys as they are). */
export function atStorey(map: MapSidecar, ov: SceneOverride | null, id: string): { map: MapSidecar; ov: SceneOverride | null } {
  if (shownStoreyOf(map) === id) return { map, ov: ov ? sceneForStorey(ov, id) : null };
  return { map: mapFromFile(mapToFile(map), id), ov: ov ? sceneForStorey(ov, id) : null };
}

/** The storey below `id` in the order (none: it is the lowest). */
/**
 * The storey the TV shows while it follows the party (DC-202, E-112): the one most player characters
 * stand on – of equals the lowest; without any, the first. `on`: each player character's storey
 * (none: the first).
 */
export function partyStorey(order: readonly string[], on: readonly (string | undefined)[]): string | undefined {
  const count = new Map<string, number>();
  for (const s of on) {
    const id = s !== undefined && order.includes(s) ? s : order[0];
    if (id !== undefined) count.set(id, (count.get(id) ?? 0) + 1);
  }
  let best = order[0];
  for (const id of order) if ((count.get(id) ?? 0) > (count.get(best!) ?? 0)) best = id;
  return best;
}

export function storeyBelow(map: MapSidecar | null | undefined, id: string): StoreyInfo | null {
  const list = storeysOf(map);
  const i = list.findIndex((x) => x.id === id);
  return i > 0 ? list[i - 1]! : null;
}

/** The transitions of the storey shown (DC-160). */
export function transitionsOf(aside: MapAside | undefined): readonly Transition[] {
  return aside?.storeys.find((s) => s.id === aside.storey)?.transitions ?? [];
}

/** `aside` with a pair of transitions: `a` on storey `from`, `b` on storey `to`, each leading to the other. */
export function withTransitionPair(aside: MapAside, from: string, a: { id: string; x: number; y: number }, to: string, b: { id: string; x: number; y: number }): MapAside {
  return {
    ...aside,
    storeys: aside.storeys.map((s) =>
      s.id === from ? { ...s, transitions: [...(s.transitions ?? []), { ...a, to, toId: b.id }] }
      : s.id === to ? { ...s, transitions: [...(s.transitions ?? []), { ...b, to: from, toId: a.id }] }
      : s,
    ),
  };
}

/** `aside` without transition `id` and its other end. */
export function withoutTransition(aside: MapAside, id: string): MapAside {
  const end = aside.storeys.flatMap((s) => s.transitions ?? []).find((t) => t.id === id);
  const gone = new Set([id, ...(end ? [end.toId] : [])]);
  return { ...aside, storeys: aside.storeys.map((s) => (s.transitions?.some((t) => gone.has(t.id)) ? { ...s, transitions: s.transitions.filter((t) => !gone.has(t.id)) } : s)) };
}

/** `aside` with transition `id` of the storey shown moved to (`x`, `y`); its other end stays. */
export function withTransitionMoved(aside: MapAside, id: string, x: number, y: number): MapAside {
  return withShownStorey(aside, (s) => ({ ...s, transitions: (s.transitions ?? []).map((t) => (t.id === id ? { ...t, x, y } : t)) }));
}

/** The other end of transition `t`: where a figure stands after taking it. */
export function transitionEnd(aside: MapAside | undefined, t: Transition): Transition | null {
  return aside?.storeys.find((s) => s.id === t.to)?.transitions?.find((x) => x.id === t.toId) ?? null;
}
