/**
 * The cave tool (DC-155, E-108), as Dungeondraft's: dig a cave out of the rock with a brush or a shape
 * (rectangle, ellipse, polygon); Alt fills it back. The first dig gives the storey its cave look; the
 * look is changed in the panel. A stroke or a shape is one undo step, dug on a fresh copy of the mask.
 */
import { caveEdges, type CaveEdge } from '../core/caveEdge';
import { pathStrip } from '../core/pathLines';
import type { PathShape } from '../render/pixi/path-layer';
import { CAVE_TEXELS_PER_CELL, computeBand, copyCave, paintCave, paintCaveShape, type CaveMask } from '../core/cave';
import type { CaveLook } from '../render/pixi/cave-layer';
import { starterTerrainRef, TERRAIN_BIOME_IDS, TERRAIN_TILE_CELLS, type TerrainBiome } from '../core/terrain';
import { STARTER_PACK, textureRef } from '../core/packs';
import { textureImage } from './textureImages';
import type { Point } from '../core/geometry';
import type { Polygon } from '../core/poly/types';
import { caveSchema, type Cave } from '../core/sidecar';
import { caveOf, withCave } from '../core/storeys';
import { caveEntry, nextCaveRevision, touchCave } from './caveState';
import { checkpoint, emit, recomputeVision, setTool, shownTerrainKey, state } from './store';
import { setCaveWallsSource } from './caveWallsSource';
import type { Wall } from '../core/scene';

/** The brush's diameter in cells. */
export const CAVE_SIZE = { min: 0.5, max: 30 } as const;

/** A cave's look as it starts. */
export const DEFAULT_CAVE: Cave = caveSchema.parse({});

/** The cave of the storey shown: its look; none: no cave yet. */
export function shownCave(): Cave | undefined {
  return caveOf(state.scene.mapAside);
}

export function setCaveOption(patch: Partial<typeof state.caveOptions>): void {
  const o = state.caveOptions;
  state.caveOptions = { shape: patch.shape ?? o.shape, size: Math.max(CAVE_SIZE.min, Math.min(CAVE_SIZE.max, patch.size ?? o.size)) };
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
  if (!shownCave() || !e) return;
  checkpoint('tool.cave');
  state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, undefined) };
  e.mask = { width: e.mask.width, height: e.mask.height, data: new Uint8ClampedArray(e.mask.data.length).map((_, i) => (i % 4 === 3 ? 255 : 0)) };
  e.revision = nextCaveRevision();
  touchCave();
  recomputeVision();
  emit();
}

/** One step: the mask copied to dig on, the storey given its cave look if it has none. Null: no mask (not read, or unreadable). */
function beginStep(): { key: string; mask: CaveMask } | null {
  const key = shownTerrainKey();
  const e = caveEntry(key);
  if (!e || state.layer !== 'map') return null;
  checkpoint('tool.cave');
  if (!shownCave()) state.scene = { ...state.scene, mapAside: withCave(state.scene.mapAside, DEFAULT_CAVE) };
  e.mask = copyCave(e.mask);
  e.revision = nextCaveRevision();
  return { key, mask: e.mask };
}

/** Map px → texels of the mask. */
const toTexels = (p: Point): Point => {
  const k = CAVE_TEXELS_PER_CELL / state.scene.map.grid.cellWidth;
  return { x: p.x * k, y: p.y * k };
};

/** A brush stroke being dug: on its own copy of one storey's mask. */
export interface CaveStroke {
  readonly key: string;
  readonly mask: CaveMask;
  readonly fill: boolean;
  ended: boolean;
}

/** A stroke begins (one undo step); `fill`: Alt fills the rock back. Null: nothing to dig on. */
export function beginCaveStroke(fill: boolean): CaveStroke | null {
  const s = beginStep();
  return s ? { ...s, fill, ended: false } : null;
}

/**
 * The brush goes from `from` to `at` (map px): dabs along the way, half a radius apart. False: the
 * stroke is over (undone, or another map or storey shown) and must not dig any more.
 */
export function digCave(stroke: CaveStroke, from: Point, at: Point): boolean {
  const e = caveEntry(stroke.key);
  if (stroke.ended || !e || e.mask !== stroke.mask || stroke.key !== shownTerrainKey()) return false;
  const a = toTexels(from);
  const b = toTexels(at);
  const radius = (state.caveOptions.size * CAVE_TEXELS_PER_CELL) / 2;
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, radius / 2)));
  let changed = false;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (paintCave(stroke.mask, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, radius }, !stroke.fill)) changed = true;
  }
  if (changed) {
    e.revision = nextCaveRevision();
    touchCave();
  }
  return true;
}

/** The stroke ends: sight follows the new edge, the rock band and the edge too. */
export function endCaveStroke(stroke: CaveStroke): void {
  stroke.ended = true;
  bandDone = null;
  ringsDone = null;
  touchCave();
  recomputeVision();
  emit();
}

/** A shape (rectangle, ellipse, polygon – map px) dug out or, with `fill`, filled back: one step. */
export function digCaveShape(part: Polygon, fill: boolean): void {
  const s = beginStep();
  if (!s) return;
  const rings = [part.outer, ...part.holes].map((ring) => ring.map(([x, y]) => toTexels({ x, y })));
  paintCaveShape(s.mask, rings, !fill);
  bandDone = null;
  ringsDone = null;
  touchCave();
  recomputeVision();
  emit();
}

/** The band was last worked out for this mask, revision and width (a stroke works it out at most every few frames). */
let bandDone: { mask: CaveMask; revision: number; cells: number; at: number } | null = null;
/** Counts the bands worked out: the mask changed in place, so it is uploaded again. */
let bands = 0;
const BAND_EVERY_MS = 120;

/** "#rrggbb" → 0–1 each. */
const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** What the renderer draws of the cave of the storey shown; null: none (no cave, or its mask not read). */
export function shownCaveLook(): CaveLook | null {
  const cave = shownCave();
  const e = caveEntry(shownTerrainKey());
  if (!cave || !e) return null;
  const m = state.scene.map;
  if (cave.rock === 'band') {
    const now = Date.now();
    const stale = !bandDone || bandDone.mask !== e.mask || bandDone.revision !== e.revision || bandDone.cells !== cave.bandCells;
    // While digging, the band follows every few frames; once a stroke ends, at once.
    if (stale && (!bandDone || bandDone.mask !== e.mask || bandDone.cells !== cave.bandCells || now - bandDone.at >= BAND_EVERY_MS)) {
      computeBand(e.mask, cave.bandCells * CAVE_TEXELS_PER_CELL);
      bandDone = { mask: e.mask, revision: e.revision, cells: cave.bandCells, at: now };
      bands++;
    }
  }
  const cell = m.grid.cellWidth;
  return {
    width: m.widthPx, height: m.heightPx, mask: e.mask, revision: `${String(e.revision)}:${String(bands)}`, rockAll: cave.rock === 'all', rock: rgb(cave.rockColor),
    rockImage: cave.rockTexture ? textureImage(cave.rockTexture) : null, floorImage: cave.floorTexture ? textureImage(cave.floorTexture) : null,
    tilePx: cell * TERRAIN_TILE_CELLS, texelPx: cell / CAVE_TEXELS_PER_CELL, roughness: cave.roughness, shadow: cave.shadow, rim: cave.rim,
  };
}

/** The edge was last worked out for this mask and revision (a stroke works it out at most every few frames). */
let ringsDone: { mask: CaveMask; revision: number; cell: number; at: number; rings: CaveEdge[] } | null = null;
const RINGS_EVERY_MS = 200;
/** Counts the edges worked out: strips of a new edge are built anew. */
let ringsMade = 0;

/** The edge of the cave of the storey shown in map px: rings, and runs ending at the map's border (none: no cave). */
export function shownCaveRings(): CaveEdge[] {
  const e = caveEntry(shownTerrainKey());
  if (!shownCave() || !e) return [];
  const cell = state.scene.map.grid.cellWidth;
  const now = Date.now();
  const same = ringsDone && ringsDone.mask === e.mask && ringsDone.cell === cell;
  if (!same || (ringsDone!.revision !== e.revision && now - ringsDone!.at >= RINGS_EVERY_MS)) {
    const k = cell / CAVE_TEXELS_PER_CELL;
    ringsDone = { mask: e.mask, revision: e.revision, cell, at: now, rings: caveEdges(e.mask).map((r) => ({ closed: r.closed, points: r.points.map((p) => ({ x: p.x * k, y: p.y * k })) })) };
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

/** The walls last made from the edge, kept while it is the same (sight compares them by identity). */
let walls: { rings: CaveEdge[] | null; list: readonly Wall[] } = { rings: null, list: [] };
const NONE: readonly Wall[] = Object.freeze([]);

/**
 * The cave's edge as walls (DC-155): every piece of the edge – rings, and runs ending at the map's
 * border – blocks sight and light as a wall does. None without a cave.
 */
export function shownCaveWalls(): readonly Wall[] {
  if (!shownCave() || !caveEntry(shownTerrainKey())) return NONE;
  // Worked out now (sight after a stroke must not wait for the throttle).
  ringsDone = ringsDone && ringsDone.revision === caveEntry(shownTerrainKey())!.revision ? ringsDone : null;
  const rings = shownCaveRings();
  if (walls.rings === rings) return walls.list;
  const list: Wall[] = [];
  rings.forEach((edge, i) => {
    const pts = edge.closed ? [...edge.points, edge.points[0]!] : edge.points;
    for (let j = 1; j < pts.length; j++) list.push({ id: `cave~${String(i)}~${String(j)}`, kind: 'wall', x1: pts[j - 1]!.x, y1: pts[j - 1]!.y, x2: pts[j]!.x, y2: pts[j]!.y });
  });
  walls = { rings, list };
  return list;
}

setCaveWallsSource(shownCaveWalls);

/** The edge strip along `rings`, `width` px wide, of `image` (its tiles as long as it is wide for its height). */
export function edgeStrips(rings: readonly CaveEdge[], width: number, image: HTMLImageElement | null, key: string): PathShape[] {
  const tile = image ? width * (image.width / Math.max(1, image.height)) : width;
  return rings.map((edge, i) => ({ key: `cave~edge~${key}~${String(i)}`, strip: pathStrip(edge.closed ? [...edge.points, edge.points[0]!] : edge.points, width, tile, 'hard', 'hard', edge.closed), image }));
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
  const { rockImage: _r, floorImage: _f, ...rest } = look;
  return {
    // On the TV the rock is black (unexplored, E-108); the inside as painted.
    look: { ...rest, mask: { ...look.mask, data: look.mask.data.slice() }, rock: [0, 0, 0], rim: 0 },
    floorTexture: cave.floorTexture ?? null,
    edges: shownCaveRings(),
    edgeTexture: cave.edgeTexture && cave.edgeWidth > 0 ? cave.edgeTexture : null,
    edgeWidth: cave.edgeWidth,
  };
}

/** What changes the storey picture (its key): the cave's look and its mask's revision. */
export function caveContentKey(): unknown {
  const e = caveEntry(shownTerrainKey());
  return [shownCave() ?? null, e?.revision ?? null];
}
