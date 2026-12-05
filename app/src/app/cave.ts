/**
 * The cave tool (DC-155, E-108), as Dungeondraft's: dig a cave out of the rock with a brush or a shape
 * (rectangle, ellipse, polygon); the panel's switch or Alt fills it back. Under the ground of the storey
 * above – a rise, or the storey over a basement – the rock stands by itself (`rock: under`, DC-205). The first dig gives the storey its cave look; the
 * look is changed in the panel. A stroke or a shape is one undo step, dug on a fresh copy of the mask.
 */
import { caveEdges, closedCaveEdges, roughCaveEdges, withoutCalm, type CaveEdge } from '../core/caveEdge';
import { pathStrip } from '../core/pathLines';
import type { PathShape } from '../render/pixi/path-layer';
import { CAVE_TEXELS_PER_CELL, computeBand, copyCave, coverEnds, markCalm, markCover, markOpen, paintCave, paintCaveShape, type CaveMask } from '../core/cave';
import { caveRoughReach } from '../core/caveNoise';
import { areasKey } from '../core/poly/key';
import { buildingsOf } from '../core/storeys';
import { terrainEntry } from './terrainState';
import type { CaveLook } from '../render/pixi/cave-layer';
import { starterTerrainRef, TERRAIN_BIOME_IDS, TERRAIN_TILE_CELLS, terrainSize, type TerrainBiome } from '../core/terrain';
import { STARTER_PACK, textureRef } from '../core/packs';
import { textureImage } from './textureImages';
import type { Point } from '../core/geometry';
import type { Polygon } from '../core/poly/types';
import { growAreas } from '../core/poly/fast-clip';
import { isInside } from '../core/poly/fog';
import { ringArea } from '../core/caveEdge';
import { caveSchema, type Cave, type Land, type WallLine } from '../core/sidecar';
import { caveOf, withCave } from '../core/storeys';
import { LAND_ROUGHNESS } from '../core/roughLand';
import { riseCliffs, rockUnder } from '../core/terrainSteps';
import { flattenWall } from '../core/wallLines';
import { caveEntry, isCaveUnreadable, nextCaveRevision, touchCave } from './caveState';
import { checkpoint, emit, recomputeVision, setTool, shownTerrainKey, state } from './store';
import { setCaveHollowsSource, setCaveWallsSource } from './caveWallsSource';
import type { Scene, Wall } from '../core/scene';
import { terrainKey } from './terrainState';
import { loadCave } from './caveFiles';

/** The brush's diameter in cells. */
export const CAVE_SIZE = { min: 0.5, max: 30 } as const;

/** A cave's look as it starts. */
export const DEFAULT_CAVE: Cave = caveSchema.parse({});

/** Where the storey shown on `scene` lies in its map's storeys, and the map's size. */
const storeyAt = (scene: Scene) => {
  const aside = scene.mapAside;
  return { storeys: aside?.storeys ?? [], at: aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1, width: scene.map.widthPx, height: scene.map.heightPx };
};

/** The rock's colour with no texture chosen (DM 2026-12-04): black. With one: neutral, the texture as it is. */
const ROCK_PLAIN = '#000000';
const ROCK_TEXTURED = '#808080';

/** Rock as it stands by itself under the ground of a storey above, before anything is dug (DC-205). */
const UNDER_CAVE: Cave = { ...DEFAULT_CAVE, rock: 'under', rockColor: ROCK_PLAIN };

/**
 * The cave look that holds on `scene`'s storey: its own, or – nothing dug yet – rock under the ground of
 * the storey above (a rise, or the storey over a basement); none: no cave and nothing above.
 */
function caveShownOf(scene: Scene): Cave | undefined {
  const own = caveOf(scene.mapAside);
  if (own) return own;
  const { storeys, at, width, height } = storeyAt(scene);
  return rockUnder(storeys, at, width, height).length ? UNDER_CAVE : undefined;
}

/** The cave of the storey shown: its look (see `caveShownOf`); none: no cave yet. */
export function shownCave(): Cave | undefined {
  return caveShownOf(state.scene);
}

/** The look stored in the storey shown; none: nothing dug or set there yet. */
const ownCave = (): Cave | undefined => caveOf(state.scene.mapAside);

export function setCaveOption(patch: Partial<typeof state.caveOptions>): void {
  const o = state.caveOptions;
  state.caveOptions = { shape: patch.shape ?? o.shape, fill: patch.fill ?? o.fill, size: Math.max(CAVE_SIZE.min, Math.min(CAVE_SIZE.max, patch.size ?? o.size)) };
  if (state.tool !== 'cave') setTool('cave');
  emit();
}

/** `[`, `]` and Shift+wheel: one step smaller or larger, finer when small. */
export function stepCaveSize(dir: 1 | -1): void {
  const s = state.caveOptions.size;
  const scaled = Math.round(s * (dir > 0 ? 1.25 : 0.8) * 2) / 2;
  setCaveOption({ size: dir > 0 ? Math.max(s + 0.5, scaled) : Math.min(s - 0.5, scaled) });
}

/** The last look change: a colour or slider dragged on the same field is one step. */
let lastLook: { key: string; at: number } | null = null;
const LOOK_STEP_MS = 800;

/** The storey's cave look changed (one step; a colour or slider dragged is one too); none yet: it gets one. */
export function setCaveLook(patch: Partial<Cave>): void {
  const key = `${shownTerrainKey()}|${Object.keys(patch).sort().join(',')}`;
  const now = Date.now();
  if (!lastLook || lastLook.key !== key || now - lastLook.at > LOOK_STEP_MS || !shownCave()) checkpoint('tool.cave');
  lastLook = { key, at: now };
  state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, caveSchema.parse({ ...(shownCave() ?? DEFAULT_CAVE), ...patch })) };
  touchCave();
  emit();
}

/** The cave removed from the storey shown: its look and everything dug (one step). */
export function removeCave(): void {
  const e = caveEntry(shownTerrainKey());
  if (!ownCave() || !e) return;
  checkpoint('tool.cave');
  state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, undefined) };
  e.mask = { width: e.mask.width, height: e.mask.height, data: new Uint8ClampedArray(e.mask.data.length).map((_, i) => (i % 4 === 3 ? 255 : 0)) };
  e.revision = nextCaveRevision();
  touchCave();
  recomputeVision();
  emit();
}

/**
 * A dig about to begin: a copy of the mask shown to dig on (the step and the cave look come once
 * something changes, see `commitStep`). Null: no mask (not read, or unreadable), or filling where
 * there is no cave (all rock already).
 */
function prepareStep(fill: boolean): { key: string; base: CaveMask; mask: CaveMask } | null {
  const key = shownTerrainKey();
  const e = caveEntry(key);
  if (!e || state.layer !== 'map' || (fill && !ownCave())) return null;
  return { key, base: e.mask, mask: copyCave(e.mask) };
}

/** Where rock stands on `scene`'s storey when its cave's rock is `under` (map px); null: the cave itself says (all, band). */
function underOf(scene: Scene): Polygon[] | null {
  if (caveShownOf(scene)?.rock !== 'under') return null;
  const { storeys, at, width, height } = storeyAt(scene);
  return rockUnder(storeys, at, width, height);
}

/** Something was dug: one undo step, the copy shown, the storey given its cave look if it has none. */
function commitStep(key: string, mask: CaveMask): void {
  const e = caveEntry(key)!;
  checkpoint('tool.cave');
  if (!ownCave()) state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, shownCave() ?? DEFAULT_CAVE) };
  e.mask = mask;
  e.revision = nextCaveRevision();
}

/**
 * Map px per texel of `mask` on a map `width` × `height` px: the mask is stretched over the map (as the
 * renderer draws it), so digging, the edge and the walls all keep to what is drawn.
 */
export function maskScale(mask: CaveMask, width: number, height: number): { x: number; y: number } {
  return { x: width / mask.width, y: height / mask.height };
}

const toTexels = (p: Point): Point => {
  const e = caveEntry(shownTerrainKey());
  const m = state.scene.map;
  const k = e ? maskScale(e.mask, m.widthPx, m.heightPx) : { x: m.grid.cellWidth / CAVE_TEXELS_PER_CELL, y: m.grid.cellWidth / CAVE_TEXELS_PER_CELL };
  return { x: p.x / k.x, y: p.y / k.y };
};

/** A brush stroke being dug: on its own copy of one storey's mask (shown once it changed something). */
export interface CaveStroke {
  readonly key: string;
  /** The mask shown when it began. */
  readonly base: CaveMask;
  readonly mask: CaveMask;
  readonly fill: boolean;
  /** It has changed something: it is one undo step. */
  begun: boolean;
  ended: boolean;
}

/**
 * Whether `mask` differs from `base` where rock stands: with rock under the storey above, digging beside
 * it changes nothing that shows and is no step.
 */
function changesRock(base: CaveMask, mask: CaveMask): boolean {
  const cave = shownCave();
  const e = caveEntry(shownTerrainKey());
  if (!cave || !e || !underOf(state.scene)) return true;
  const cover = drawnMask(e, cave).mask.data;
  for (let i = 0; i < cover.length; i += 4) if (cover[i + 1]! > 0 && base.data[i] !== mask.data[i]) return true;
  return false;
}

/** With rock under the storey above: `mask` beside the rock as `base` was – nothing is dug where no rock stands. */
function keepToRock(base: CaveMask, mask: CaveMask): void {
  const cave = shownCave();
  const e = caveEntry(shownTerrainKey());
  if (!cave || !e || !underOf(state.scene)) return;
  const cover = drawnMask(e, cave).mask.data;
  for (let i = 0; i < cover.length; i += 4) if (cover[i + 1] === 0) mask.data[i] = base.data[i]!;
}

/** A stroke begins (one undo step once it digs anything); `fill`: Alt fills the rock back. Null: nothing to dig on. */
export function beginCaveStroke(fill: boolean): CaveStroke | null {
  const s = prepareStep(fill);
  return s ? { ...s, fill, begun: false, ended: false } : null;
}

/**
 * The brush goes from `from` to `at` (map px): dabs along the way, half a radius apart. False: the
 * stroke is over (undone, or another map or storey shown) and must not dig any more.
 */
export function digCave(stroke: CaveStroke, from: Point, at: Point): boolean {
  const e = caveEntry(stroke.key);
  if (stroke.ended || !e || e.mask !== (stroke.begun ? stroke.mask : stroke.base) || stroke.key !== shownTerrainKey()) return false;
  const a = toTexels(from);
  const b = toTexels(at);
  const radius = (state.caveOptions.size * state.scene.map.grid.cellWidth) / 2 / maskScale(stroke.mask, state.scene.map.widthPx, state.scene.map.heightPx).x;
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, radius / 2)));
  let changed = false;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (paintCave(stroke.mask, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, radius }, !stroke.fill)) changed = true;
  }
  if (changed) {
    // Nothing of it in the rock yet: no step.
    if (!stroke.begun && !changesRock(stroke.base, stroke.mask)) return true;
    if (!stroke.begun) {
      commitStep(stroke.key, stroke.mask);
      stroke.begun = true;
    } else e.revision = nextCaveRevision();
    touchCave();
  }
  return true;
}

/** The stroke ends: sight follows the new edge, the rock band and the edge too. */
export function endCaveStroke(stroke: CaveStroke): void {
  const e = caveEntry(stroke.key);
  if (stroke.begun && !stroke.ended && e?.mask === stroke.mask && stroke.key === shownTerrainKey()) {
    keepToRock(stroke.base, stroke.mask);
    e.revision = nextCaveRevision();
  }
  stroke.ended = true;
  bandDone = null;
  ringsDone = null;
  touchCave();
  recomputeVision();
  emit();
}

/** A shape (rectangle, ellipse, polygon – map px) dug out or, with `fill`, filled back: one step. */
export function digCaveShape(part: Polygon, fill: boolean): void {
  const s = prepareStep(fill);
  if (!s) return;
  const rings = [part.outer, ...part.holes].map((ring) => ring.map(([x, y]) => toTexels({ x, y })));
  // Nothing changed (already dug, or off the map): no step.
  if (!paintCaveShape(s.mask, rings, !fill) || !changesRock(s.base, s.mask)) return;
  keepToRock(s.base, s.mask);
  commitStep(s.key, s.mask);
  bandDone = null;
  ringsDone = null;
  touchCave();
  recomputeVision();
  emit();
}

/* ---------- buildings and rooms in the rock (DC-195) ---------- */

/** The outlines of what is built into the rock on `scene`'s storey: its buildings and its rooms. */
function builtInto(scene: Scene): Polygon[] {
  return [...buildingsOf(scene.mapAside).flatMap((b) => b.shape), ...scene.zones.filter((z) => z.room && z.shape.length).flatMap((z) => z.shape)];
}

/** What stands on a storey beside its cave and changes how the cave is drawn and seen. */
interface Built {
  /** Buildings and rooms: no rock inside. */
  readonly shapes: readonly Polygon[];
  /** Walls drawn on the storey (the drawn mask only: the rock meets them straight, DC-205). */
  readonly walls: readonly WallLine[];
  /** Where the rock stands with `rock: under`; null: the cave itself says. */
  readonly under: readonly Polygon[] | null;
}

/**
 * `mask` as the cave is drawn and seen with what is built into the rock: inside a building or a room
 * there is no rock (it reads as dug), and round it and along a wall the edge is calm – the rock meets
 * walls straight, and a cave dug up to a wall joins it without a rough seam. With rock only in a band,
 * only what stands at the cave counts (a house in the open gets no rock round it); with rock under the
 * storey above, the rock is that ground's and nothing is dug beyond it. Written into `into` (a mask of
 * the same size); the stored mask itself is never changed by this.
 */
function withBuilt(mask: CaveMask, into: CaveMask, cave: Cave, built: Built, map: { widthPx: number; heightPx: number }): void {
  const shapes = built.shapes;
  into.data.set(mask.data);
  const k = maskScale(mask, map.widthPx, map.heightPx);
  const texels = (ring: readonly (readonly [number, number])[]) => ring.map(([x, y]) => ({ x: x / k.x, y: y / k.y }));
  const atCave = (shape: Polygon) => shape.outer.some(([x, y]) => {
    const i = (Math.min(mask.height - 1, Math.max(0, Math.floor(y / k.y))) * mask.width + Math.min(mask.width - 1, Math.max(0, Math.floor(x / k.x)))) * 4;
    return mask.data[i]! > 0 || mask.data[i + 1]! > 0;
  });
  const calm = (caveRoughReach(cave.roughness) + 3) * k.x;
  for (const shape of shapes) {
    if (cave.rock === 'band' && !atCave(shape)) continue;
    paintCaveShape(into, [shape.outer, ...shape.holes].map(texels), true);
    let round: Polygon[];
    try {
      round = growAreas([{ outer: shape.outer, holes: [] }], calm);
    } catch {
      round = [shape];
    }
    for (const r of round) markCalm(into, [texels(r.outer)]);
  }
  // Along a wall: a strip as wide on either side.
  for (const w of built.walls) {
    const pts = flattenWall(w);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!len) continue;
      const nx = (-(b.y - a.y) / len) * calm;
      const ny = ((b.x - a.x) / len) * calm;
      markCalm(into, [texels([[a.x + nx, a.y + ny], [b.x + nx, b.y + ny], [b.x - nx, b.y - ny], [a.x - nx, a.y - ny]])]);
    }
  }
  if (built.under) markCover(into, built.under.map((p) => [p.outer, ...p.holes].map(texels)));
}

const NO_LINES: readonly WallLine[] = Object.freeze([]);

/** The mask drawn for the storey shown: what `withBuilt` made last, in a buffer of its own that is written anew when something changed. */
let drawn: { src: CaveMask; revision: number; key: string; walls: readonly WallLine[]; out: CaveMask; count: number; at: number; cost: number } | null = null;

/** The mask the storey shown is drawn with (see `withBuilt`); the stored one itself while nothing stands on the storey. */
function drawnMask(e: { mask: CaveMask; revision: number }, cave: Cave): { mask: CaveMask; count: number; under: boolean } {
  const shapes = builtInto(state.scene);
  const walls = state.scene.mapAside?.walls ?? NO_LINES;
  const under = underOf(state.scene);
  if (!shapes.length && !walls.length && !under) {
    drawn = null;
    return { mask: e.mask, count: 0, under: false };
  }
  const m = state.scene.map;
  const key = `${areasKey(shapes)}|${under ? areasKey(under) : '-'}|${cave.rock}|${String(cave.roughness)}|${String(m.widthPx)}x${String(m.heightPx)}`;
  const same = drawn && drawn.src === e.mask && drawn.revision === e.revision && drawn.key === key && drawn.walls === walls;
  const fits = drawn && drawn.out.width === e.mask.width && drawn.out.height === e.mask.height;
  // While digging it follows as often as it can be afforded (as the band and the edge do).
  if (!same && (!drawn || !fits || drawn.src !== e.mask || drawn.key !== key || drawn.walls !== walls || Date.now() - drawn.at >= drawn.cost * REST)) {
    const started = performance.now();
    const out = fits ? drawn!.out : copyCave(e.mask);
    withBuilt(e.mask, out, cave, { shapes, walls, under }, m);
    drawn = { src: e.mask, revision: e.revision, key, walls, out, count: (drawn?.count ?? 0) + 1, at: Date.now(), cost: performance.now() - started };
  }
  return { mask: drawn!.out, count: drawn!.count, under: !!under };
}

/** For which mask and state "where no rock is" was last written, and how often (the mask is uploaded again). */
let openDone: { mask: CaveMask; key: string } | null = null;
let opens = 0;

/** The band was last worked out for this mask, revision and width (a stroke works it out at most every few frames). */
let bandDone: { mask: CaveMask; revision: number; cells: number; at: number; cost: number } | null = null;
/** Counts the bands worked out: the mask changed in place, so it is uploaded again. */
let bands = 0;
/**
 * While digging, the band and the edge follow as often as they can be afforded: again once `REST`
 * times what the last one took has passed – with every frame on most maps, every few on a huge one.
 * (They followed every quarter of a second whatever they cost: the cave showed only then.)
 */
const REST = 3;

/** "#rrggbb" → 0–1 each. */
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** What the renderer draws of the cave of the storey shown; null: none (no cave, or its mask not read). */
export function shownCaveLook(): CaveLook | null {
  const cave = shownCave();
  const e = caveEntry(shownTerrainKey());
  if (!cave || !e) return null;
  const m = state.scene.map;
  // With rock only in a band, the stored mask's band says what stands at the cave (`withBuilt`): worked out first.
  if (cave.rock === 'band' && !bandDone) computeBand(e.mask, (cave.bandCells * m.grid.cellWidth) / maskScale(e.mask, m.widthPx, m.heightPx).x);
  const shown = drawnMask(e, cave);
  const mask = shown.mask;
  // The revision of what is drawn: the stored mask's, and how often the drawn one was written.
  const revision = e.revision * 100_000 + shown.count;
  if (cave.rock === 'band') {
    const now = Date.now();
    const stale = !bandDone || bandDone.mask !== mask || bandDone.revision !== revision || bandDone.cells !== cave.bandCells;
    // While digging, the band follows every few frames; once a stroke ends, at once.
    if (stale && (!bandDone || bandDone.mask !== mask || bandDone.cells !== cave.bandCells || now - bandDone.at >= bandDone.cost * REST)) {
      const started = performance.now();
      computeBand(mask, (cave.bandCells * m.grid.cellWidth) / maskScale(mask, m.widthPx, m.heightPx).x);
      bandDone = { mask, revision, cells: cave.bandCells, at: Date.now(), cost: performance.now() - started };
      bands++;
    }
  }
  // Where no rock is (A of the mask): the shadows of walls fall there only (DC-197).
  const openKey = `${String(revision)}:${String(bands)}:${cave.rock}`;
  if (!openDone || openDone.mask !== mask || openDone.key !== openKey) {
    markOpen(mask, cave.rock === 'all');
    openDone = { mask, key: openKey };
    opens++;
  }
  // The ground painted in the cave shows over the cave's floor (DC-195); on a map built with the
  // tools the first slot is the ground everywhere on the lowest storey and is no paint.
  const ground = terrainEntry(shownTerrainKey());
  const lowest = !state.scene.mapAside || state.scene.mapAside.storeys[0]?.id === state.scene.mapAside.storey;
  const over = ground && cave.floorTexture ? { weights: ground.weights, revision: ground.revision, base: !state.mapResource && lowest } : null;
  const cell = m.grid.cellWidth;
  const common = {
    width: m.widthPx, height: m.heightPx, over, rockAll: cave.rock === 'all', floorImage: cave.floorTexture ? textureImage(cave.floorTexture) : null,
    tilePx: cell * TERRAIN_TILE_CELLS, texelPx: maskScale(mask, m.widthPx, m.heightPx).x, roughness: cave.roughness, shadow: cave.shadow, rim: cave.rim,
  };
  const whole = { ...common, mask, revision: `${String(revision)}:${String(bands)}:${String(opens)}`, rock: rgb(cave.rockColor), rockImage: cave.rockTexture ? textureImage(cave.rockTexture) : null };
  // Rock under rises (DM 2026-12-04): each rise in its own look, apart from the cave's – one part of the rock per look.
  const groups = shown.under ? riseGroups(state.scene) : [];
  if (!groups.length) return whole;
  const parts = groups.map((g, i): CaveLook => {
    const part = groups.length === 1 ? { mask, count: 0 } : groupMask(i, mask, whole.revision, g.shapes, m);
    const l = g.land;
    return {
      ...common, mask: part.mask, revision: `${whole.revision}:${String(part.count)}`,
      // A texture without a colour shows as it is; neither: the storey's cave look.
      rock: rgb(l.rockColor ?? (l.rockTexture ? ROCK_TEXTURED : cave.rockColor)),
      rockImage: l.rockTexture ? textureImage(l.rockTexture) : l.rockColor ? null : whole.rockImage,
      outline: { roughness: l.roughness ?? LAND_ROUGHNESS, shadow: l.shadow ?? 0, rim: l.darken ?? 0 },
    };
  });
  groupMasks.length = groups.length === 1 ? 0 : groups.length;
  return { ...parts[0]!, more: parts.slice(1) };
}

/** The rises over `scene`'s storey by the look of their rock: those that look alike are drawn as one. None: no rise there (ground everywhere above, or none). */
function riseGroups(scene: Scene): { land: Land; shapes: Polygon[] }[] {
  const { storeys, at } = storeyAt(scene);
  const groups = new Map<string, { land: Land; shapes: Polygon[] }>();
  for (const l of storeys[at + 1]?.land ?? []) {
    const key = JSON.stringify([l.rockTexture ?? null, l.rockColor ?? null, l.roughness ?? null, l.shadow ?? null, l.darken ?? null]);
    const g = groups.get(key);
    if (g) g.shapes.push(...l.shape);
    else groups.set(key, { land: l, shapes: [...l.shape] });
  }
  return [...groups.values()];
}

/** The mask of each look's part of the rock: the mask drawn, its rock (G) only inside that look's rises – written anew when the mask or the rises changed. */
const groupMasks: { src: CaveMask; revision: string; key: string; out: CaveMask; count: number; at: number; cost: number }[] = [];

function groupMask(i: number, src: CaveMask, revision: string, shapes: readonly Polygon[], map: { widthPx: number; heightPx: number }): { mask: CaveMask; count: number } {
  const key = areasKey(shapes);
  const had = groupMasks[i];
  const fits = had && had.out.width === src.width && had.out.height === src.height;
  if (had && fits && had.src === src && had.key === key) {
    // While digging it follows as often as it can be afforded (as the drawn mask does): 32 ms a look on a map of 200 × 200 cells.
    if (had.revision === revision || Date.now() - had.at < had.cost * REST) return { mask: had.out, count: had.count };
  }
  const started = performance.now();
  const out = fits ? had.out : copyCave(src);
  out.data.set(src.data);
  const k = maskScale(src, map.widthPx, map.heightPx);
  markCover(out, shapes.map((p) => [p.outer, ...p.holes].map((ring) => ring.map(([x, y]) => ({ x: x / k.x, y: y / k.y })))));
  groupMasks[i] = { src, revision, key, out, count: (had?.count ?? 0) + 1, at: Date.now(), cost: performance.now() - started };
  return { mask: out, count: groupMasks[i].count };
}

/** The edge was last worked out for this mask and revision (a stroke works it out at most every few frames). */
let ringsDone: { mask: CaveMask; revision: number; cell: number; rough: number; at: number; cost: number; rings: CaveEdge[] } | null = null;
/** Masks up to this many texels have their rough edge traced twice as fine as the mask. */
const FINE_EDGE_TEXELS = 400_000;
/** Counts the edges worked out: strips of a new edge are built anew. */
let ringsMade = 0;

/** The edge of the cave of the storey shown in map px: rings, and runs ending at the map's border (none: no cave). */
export function shownCaveRings(): CaveEdge[] {
  const e = caveEntry(shownTerrainKey());
  if (!shownCave() || !e) return [];
  const cell = state.scene.map.grid.cellWidth;
  const now = Date.now();
  // As the edge is drawn: rough, with the pockets and islands that makes (DC-188).
  const rough = shownCave()?.roughness ?? 0;
  // Of the mask as it is drawn (with what is built into the rock, DC-195).
  const shown = drawnMask(e, shownCave()!);
  const mask = shown.mask;
  const revision = e.revision * 100_000 + shown.count;
  const same = ringsDone && ringsDone.mask === mask && ringsDone.cell === cell && ringsDone.rough === rough;
  if (!same || (ringsDone!.revision !== revision && now - ringsDone!.at >= ringsDone!.cost * REST)) {
    const started = performance.now();
    const k = maskScale(mask, state.scene.map.widthPx, state.scene.map.heightPx);
    // Where the edge runs into something built (the mask's calm part), its strip goes on to the wall and ends hard there (DC-197, DM 2026-12-05).
    const calm = (p: Point) => mask.data[(Math.min(mask.height - 1, Math.max(0, Math.floor(p.y))) * mask.width + Math.min(mask.width - 1, Math.max(0, Math.floor(p.x)))) * 4 + 2]! > 127;
    // As wide as the calm part round what is built (`withBuilt`), in texels.
    const toWall = caveRoughReach(shownCave()!.roughness) + 3;
    // Where a tunnel leaves the rock (`rock: under`) it ends open: no edge across its mouth, the strip fades out (DC-205).
    const mouth = (p: Point) => coverEnds(mask, p.x, p.y);
    const rings = roughCaveEdges(mask, rough, mask.width * mask.height <= FINE_EDGE_TEXELS ? 2 : 1)
      .flatMap((r) => (shown.count ? withoutCalm(r, calm, 1, toWall) : [r]))
      .flatMap((r) => (shown.under ? withoutCalm(r, mouth) : [r]))
      .map((r) => ({ closed: r.closed, ...(r.fade ? { fade: r.fade } : {}), points: r.points.map((p) => ({ x: p.x * k.x, y: p.y * k.y })) }));
    ringsDone = { mask, revision, cell, rough, at: Date.now(), cost: performance.now() - started, rings };
    ringsMade++;
  }
  return ringsDone!.rings;
}

/** The edge strips last made, kept while nothing changed (the map view compares them by identity). */
let edgeShapes: { rings: CaveEdge[]; key: string; image: unknown; shapes: PathShape[] } = { rings: [], key: '', image: null, shapes: [] };

/** The cave's edge strip (DC-155): its texture along every ring of the edge, `edgeWidth` wide; none without either. */
export function caveEdgeShapes(): PathShape[] {
  const cave = shownCave();
  if (!cave?.edgeTexture || cave.edgeWidth <= 0) return edgeShapes.shapes.length ? (edgeShapes = { rings: [], key: '', image: null, shapes: [] }).shapes : edgeShapes.shapes;
  const rings = shownCaveRings();
  const image = textureImage(cave.edgeTexture);
  const key = `${cave.edgeTexture}|${String(cave.edgeWidth)}`;
  if (edgeShapes.rings === rings && edgeShapes.key === key && edgeShapes.image === image) return edgeShapes.shapes;
  const shapes = edgeStrips(rings, cave.edgeWidth, image, `${String(ringsMade)}|${key}`);
  edgeShapes = { rings, key, image, shapes };
  return shapes;
}

/** A pattern texture of the starter set (DC-173 layout). */
const starterPattern = (sub: string, name: string) => textureRef(STARTER_PACK, `textures/patterns/${sub}/${name}.webp`);

/** The cave's look per biome (E-108): rock colour and texture, floor – as the ground brush's biomes. */
export const CAVE_BIOMES: Record<TerrainBiome, Partial<Cave>> = {
  temperate: { rockColor: '#5a5850', rockTexture: starterPattern('cliff-faces', 'cliff-face-rock'), floorTexture: starterTerrainRef('temperate-earth') },
  desert: { rockColor: '#9a7a52', rockTexture: starterPattern('cliff-faces', 'cliff-face-earth'), floorTexture: starterTerrainRef('desert-ground') },
  swamp: { rockColor: '#4a5240', rockTexture: starterPattern('floors', 'moss'), floorTexture: starterTerrainRef('swamp-earth') },
  winter: { rockColor: '#a9b0b8', rockTexture: starterPattern('cliff-faces', 'cliff-face-scree'), floorTexture: starterTerrainRef('winter-snow') },
  dungeon: { rockColor: '#4a423a', rockTexture: starterPattern('floors', 'cave-rock'), floorTexture: starterTerrainRef('dungeon-ground') },
};
export const CAVE_BIOME_IDS = TERRAIN_BIOME_IDS;

/** A biome's look for the cave (one step); free to change afterwards. */
export function applyCaveBiome(biome: TerrainBiome): void {
  lastLook = null;
  setCaveLook(CAVE_BIOMES[biome]);
}

/** The walls made per storey (`mapFile#storey`), kept while its mask is the same (sight compares them by identity). */
const wallsMade = new Map<string, { mask: CaveMask; revision: number; cell: number; built: string; storeys: unknown; list: readonly Wall[] }>();
/** The cliffs of the rises above a storey without a cave, kept while its map's storeys are the same. */
const risesMade = new Map<string, { storeys: unknown; cell: number; list: readonly Wall[] }>();
const NONE: readonly Wall[] = Object.freeze([]);

/**
 * The rock's walls for sight: the edges of the rises above the storey as cliffs (DC-206), and
 * the cave's edge as walls (DC-155) for `scene` on `mapFile` – the shown one, the TV's or another
 * tab's: every piece of the edge (rings, and runs ending at the map's border) blocks sight and light
 * as a wall does. None without a cave; null while the mask is not read (its reading starts) or cannot
 * be – sight then fails closed.
 */
export function caveWallsOf(mapFile: string, scene: Scene): readonly Wall[] | null {
  const storey = scene.mapAside?.storey ?? 'eg';
  const key = terrainKey(mapFile, storey);
  const { storeys, at } = storeyAt(scene);
  if (!caveOf(scene.mapAside)) {
    // No cave: only the edges of the rises above (DC-206).
    const had = risesMade.get(key);
    if (had && had.storeys === storeys && had.cell === scene.map.grid.cellWidth) return had.list;
    const made = riseCliffs(storeys, at, scene.map.grid.cellWidth / 2);
    const list = made.length ? made : NONE;
    risesMade.set(key, { storeys, cell: scene.map.grid.cellWidth, list });
    return list;
  }
  const e = caveEntry(key);
  if (!e) {
    const m = scene.map;
    void loadCave(mapFile, storey, terrainSize(m.widthPx, m.heightPx, m.grid.cellWidth));
    return null;
  }
  const cell = scene.map.grid.cellWidth;
  // What is built into the rock is no rock for sight either (DC-195): a room in the cave is seen into from the cave.
  const cave = caveOf(scene.mapAside)!;
  const shapes = builtInto(scene);
  const under = underOf(scene);
  const built = shapes.length || under ? `${areasKey(shapes)}|${under ? areasKey(under) : '-'}|${cave.rock}|${String(scene.map.widthPx)}x${String(scene.map.heightPx)}` : '';
  const hit = wallsMade.get(key);
  if (hit && hit.mask === e.mask && hit.revision === e.revision && hit.cell === cell && hit.built === built && hit.storeys === storeys) return hit.list;
  // Coarser than the drawn edge: fewer walls for sight, still within a texel or two.
  const k = maskScale(e.mask, scene.map.widthPx, scene.map.heightPx);
  let mask = e.mask;
  if (shapes.length || under) {
    mask = copyCave(e.mask);
    withBuilt(e.mask, mask, cave, { shapes, walls: [], under }, scene.map);
  }
  const list: Wall[] = [];
  caveEdges(mask, 1.5, 16).forEach((edge, i) => {
    const pts = edge.closed ? [...edge.points, edge.points[0]!] : edge.points;
    for (let j = 1; j < pts.length; j++) {
      // The mouth of a tunnel that leaves the rock is open: seen and walked through (DC-205).
      if (under && coverEnds(mask, (pts[j - 1]!.x + pts[j]!.x) / 2, (pts[j - 1]!.y + pts[j]!.y) / 2)) continue;
      list.push({ id: `cave~${String(i)}~${String(j)}`, kind: 'wall', x1: pts[j - 1]!.x * k.x, y1: pts[j - 1]!.y * k.y, x2: pts[j]!.x * k.x, y2: pts[j]!.y * k.y });
    }
  });
  // The edges of the rises above (DC-206), open where a cave comes out of the rock under them.
  const dug = (p: Point) => mask.data[(Math.min(mask.height - 1, Math.max(0, Math.floor(p.y / k.y))) * mask.width + Math.min(mask.width - 1, Math.max(0, Math.floor(p.x / k.x)))) * 4]! > 127;
  list.push(...riseCliffs(storeys, at, cell / 2, dug));
  wallsMade.set(key, { mask: e.mask, revision: e.revision, cell, built, storeys, list });
  return list;
}

setCaveWallsSource(caveWallsOf);

const hollowsMade = new Map<string, { mask: CaveMask; revision: number; built: string; storeys: unknown; list: readonly Polygon[] }>();

/**
 * The hollows of `scene`'s storey on `mapFile` for the TV's ceilings (E-114): every piece of the cave as
 * an area (the rock left standing in it as holes are not needed: a ceiling opens over the whole piece).
 * As the cave is seen – with what is built into the rock, within the rock. None without a cave or while
 * its mask is not read.
 */
export function caveHollowsOf(mapFile: string, scene: Scene): readonly Polygon[] {
  const cave = caveOf(scene.mapAside);
  const key = terrainKey(mapFile, scene.mapAside?.storey ?? 'eg');
  const e = caveEntry(key);
  if (!cave || !e) return NO_SHAPES;
  const shapes = builtInto(scene);
  const under = underOf(scene);
  const built = `${areasKey(shapes)}|${under ? areasKey(under) : '-'}|${cave.rock}|${String(scene.map.widthPx)}x${String(scene.map.heightPx)}`;
  const storeys = scene.mapAside?.storeys;
  const hit = hollowsMade.get(key);
  if (hit && hit.mask === e.mask && hit.revision === e.revision && hit.built === built && hit.storeys === storeys) return hit.list;
  let mask = e.mask;
  if (shapes.length || under) {
    mask = copyCave(e.mask);
    withBuilt(e.mask, mask, cave, { shapes, walls: [], under }, scene.map);
  }
  const k = maskScale(mask, scene.map.widthPx, scene.map.heightPx);
  const list = closedCaveEdges(mask, 1, 16).map((r) => ({ outer: r.points.map((p) => [p.x * k.x, p.y * k.y] as [number, number]), holes: [] }));
  hollowsMade.set(key, { mask: e.mask, revision: e.revision, built, storeys, list });
  return list;
}

setCaveHollowsSource(caveHollowsOf);

/** The edge strip along `rings`, `width` px wide, of `image` (its tiles as long as it is wide for its height). */
export function edgeStrips(rings: readonly CaveEdge[], width: number, image: HTMLImageElement | null, key: string): PathShape[] {
  const tile = image ? width * (image.width / Math.max(1, image.height)) : width;
  return rings.map((edge, i) => ({ key: `cave~edge~${key}~${String(i)}`, strip: pathStrip(edge.closed ? [...edge.points, edge.points[0]!] : edge.points, width, tile, edge.fade?.[0] ? 'fade' : 'hard', edge.fade?.[1] ? 'fade' : 'hard', edge.closed), image }));
}

/** What the storey picture for the TV (DC-152) needs of the cave shown, as it is now (the mask copied); null: no cave. */
export interface CavePicture {
  readonly look: Omit<CaveLook, 'rockImage' | 'floorImage'>;
  readonly floorTexture: string | null;
  readonly edges: readonly CaveEdge[];
  readonly edgeTexture: string | null;
  readonly edgeWidth: number;
}

export function caveForPicture(): CavePicture | null {
  const cave = shownCave();
  const look = shownCaveLook();
  if (!cave || !look) return null;
  ringsDone = null;
  const { rockImage: _r, floorImage: _f, more, ...rest } = look;
  // The other looks' parts of the rock: black too, each with its own outline.
  const others = (more ?? []).map(({ rockImage: _ri, floorImage: _fi, more: _m, ...part }) => ({ ...part, mask: { ...part.mask, data: part.mask.data.slice() }, over: null, rock: [0, 0, 0] as [number, number, number], rim: 0, rockImage: null, floorImage: null }));
  return {
    // On the TV the rock is black (unexplored, E-108); the inside as painted.
    look: { ...rest, mask: { ...look.mask, data: look.mask.data.slice() }, over: look.over ? { ...look.over, weights: { ...look.over.weights, a: look.over.weights.a.slice(), b: look.over.weights.b.slice() } } : null, rock: [0, 0, 0], rim: 0, ...(others.length ? { more: others } : {}) },
    floorTexture: cave.floorTexture ?? null,
    edges: shownCaveRings(),
    edgeTexture: cave.edgeTexture && cave.edgeWidth > 0 ? cave.edgeTexture : null,
    edgeWidth: cave.edgeWidth,
  };
}

/** What changes the storey picture (its key): the cave's look and its mask's revision. */
export function caveContentKey(): unknown {
  const e = caveEntry(shownTerrainKey());
  // What is built into the rock and the ground painted over the floor are part of the cave's picture (DC-195).
  const under = underOf(state.scene);
  // The rises' own rock (their outline's roughness and shadow show in the picture).
  const rises = under ? riseGroups(state.scene).map((g) => [g.land.roughness ?? null, g.land.shadow ?? null, areasKey(g.shapes)]) : null;
  return [shownCave() ?? null, e?.revision ?? null, areasKey(builtInto(state.scene)), under ? areasKey(under) : null, rises, terrainEntry(shownTerrainKey())?.revision ?? null];
}

/* ---------- a piece of the cave chosen as a shape (DC-192) ---------- */

/**
 * A piece of the cave lifted off its mask to be worked on as a shape – its edge as points, moved whole
 * or point by point like an area: the mask without the piece (`without`), the piece as it is now
 * (`shape`, map px: the edge and, as holes, the rock left standing in it) and the mask shown with it.
 * A mask shown that is another one (undone, dug with the brush) ends it.
 */
let lift: { key: string; without: CaveMask; shown: CaveMask; shape: Polygon[] } | null = null;

const dist2 = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return (p.x - a.x - t * dx) ** 2 + (p.y - a.y - t * dy) ** 2;
};

/**
 * Lifts the piece of the cave whose edge runs within `tol` (map px) of `p`: the dug place that edge
 * belongs to – also when the edge clicked is that of rock left standing inside it, and when the cave
 * reaches the map's border (its edge runs along the border there). False: no edge there.
 */
export function liftCaveAt(p: Point, tol: number): boolean {
  const key = shownTerrainKey();
  const e = caveEntry(key);
  if (!e || !shownCave() || state.layer !== 'map') return false;
  const m = state.scene.map;
  const k = maskScale(e.mask, m.widthPx, m.heightPx);
  // Closed also where the cave reaches the map's border (the ring runs along it there).
  const rings = closedCaveEdges(e.mask, 1, 16)
    .map((r) => r.points.map((q) => ({ x: q.x * k.x, y: q.y * k.y })));
  const near = (ring: readonly Point[]) => ring.some((a, i) => dist2(p, a, ring[(i + 1) % ring.length]!) <= tol * tol);
  const hit = rings.find(near);
  if (!hit) return false;
  const poly = (ring: readonly Point[]): Polygon => ({ outer: ring.map((q) => [q.x, q.y] as [number, number]), holes: [] });
  const dugAtPx = (x: number, y: number) => e.mask.data[(Math.min(e.mask.height - 1, Math.max(0, Math.floor(y / k.y))) * e.mask.width + Math.min(e.mask.width - 1, Math.max(0, Math.floor(x / k.x)))) * 4]! > 127;
  // Rings round something dug (not round rock left standing): just inside their edge it is dug.
  const roundDug = (ring: readonly Point[]) => {
    const inside = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const c = ring[(i + 2) % ring.length]!;
      return { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 };
    }).filter((q) => isInside([poly(ring)], [q.x, q.y]));
    return inside.filter((q) => dugAtPx(q.x, q.y)).length * 2 > inside.length;
  };
  const holds = (outer: readonly Point[], inner: readonly Point[]) => outer !== inner && isInside([poly(outer)], [inner[0]!.x, inner[0]!.y]);
  // The smallest dug place the edge clicked lies in or is.
  const places = rings.filter((r) => (r === hit || holds(r, hit)) && roundDug(r)).sort((a, b) => Math.abs(ringArea(a)) - Math.abs(ringArea(b)));
  const outer = places[0];
  if (!outer) return false;
  const shape: Polygon[] = [{ outer: poly(outer).outer, holes: rings.filter((r) => holds(outer, r)).map((r) => poly(r).outer) }];
  // The mask without the piece: rock again inside its edge and a little beyond (the edge is soft by a texel).
  const without = copyCave(e.mask);
  let cover: Polygon[];
  try {
    cover = growAreas([poly(outer)], 2 * k.x);
  } catch {
    cover = [poly(outer)];
  }
  for (const c of cover) paintCaveShape(without, [c.outer.map(([x, y]) => ({ x: x / k.x, y: y / k.y }))], false);
  lift = { key, without, shown: e.mask, shape };
  return true;
}

/** The piece lifted, if it is still what the mask shows: its shape, and how a changed one is put back (null: the piece goes). */
export function liftedCave(final = true): { shape: readonly Polygon[]; set: (shape: Polygon[] | null) => void } | null {
  const l = lift;
  const e = l ? caveEntry(l.key) : undefined;
  if (!l || !e || e.mask !== l.shown || l.key !== shownTerrainKey() || state.layer !== 'map') return null;
  return {
    shape: l.shape,
    set: (shape) => {
      const m = state.scene.map;
      const k = maskScale(l.without, m.widthPx, m.heightPx);
      const mask = copyCave(l.without);
      for (const piece of shape ?? []) paintCaveShape(mask, [piece.outer, ...piece.holes].map((ring) => ring.map(([x, y]) => ({ x: x / k.x, y: y / k.y }))), true);
      e.mask = mask;
      e.revision = nextCaveRevision();
      lift = shape ? { ...l, shown: mask, shape } : null;
      // On the way the band and the edge follow as often as they can be afforded (as while digging); let go, at once.
      if (final || !shape) {
        bandDone = null;
        ringsDone = null;
      }
      touchCave();
      // Sight follows the new edge once the piece is let go.
      if (final) recomputeVision();
    },
  };
}

/* ---------- the cave of the storey below, seen from above (DC-205) ---------- */

let belowDone: { mask: CaveMask; revision: number; storeys: unknown; shapes: readonly Polygon[] } | null = null;
const NO_SHAPES: readonly Polygon[] = Object.freeze([]);

/**
 * The outlines (map px) of what is dug on the storey below the one shown, for the DM's dashed guide:
 * where a cave runs under the ground stood on. None without a storey below or a cave there; its mask is
 * read when first asked for.
 */
export function caveBelowOutlines(): readonly Polygon[] {
  const { storeys, at, width, height } = storeyAt(state.scene);
  const below = at > 0 ? storeys[at - 1] : undefined;
  if (!below?.cave || state.layer !== 'map' || !state.mapFile) return NO_SHAPES;
  const key = terrainKey(state.mapFile, below.id);
  const e = caveEntry(key);
  if (!e) {
    if (!isCaveUnreadable(key)) void loadCave(state.mapFile, below.id, terrainSize(width, height, state.scene.map.grid.cellWidth)).then(() => emit());
    return NO_SHAPES;
  }
  if (belowDone?.mask === e.mask && belowDone.revision === e.revision && belowDone.storeys === storeys) return belowDone.shapes;
  const k = maskScale(e.mask, width, height);
  // Only what is dug in the rock counts (the ground above may have shrunk since).
  let mask = e.mask;
  if (below.cave.rock === 'under') {
    mask = copyCave(e.mask);
    markCover(mask, rockUnder(storeys, at - 1, width, height).map((p) => [p.outer, ...p.holes].map((ring) => ring.map(([x, y]) => ({ x: x / k.x, y: y / k.y })))));
  }
  const shapes = closedCaveEdges(mask, 1, 16).map((r) => ({ outer: r.points.map((p) => [p.x * k.x, p.y * k.y] as [number, number]), holes: [] }));
  belowDone = { mask: e.mask, revision: e.revision, storeys, shapes };
  return shapes;
}
