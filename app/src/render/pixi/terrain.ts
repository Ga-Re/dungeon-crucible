/**
 * The terrain layer (E-46, E-52, E-87, E-88, E-90): the ground – biomes and painted classes, see
 * `groundSplat.ts` – and the cliffs as accepted in the look spike (DC-127) – a band below each top
 * edge, wider with the drop and wandering by ±35 %, lit by its turn to the light, in the material
 * its upper side calls for (`cliffMaterial.ts`: biome, ground class, drop) made of modules; foot AO
 * and the biome's gravel running out in patches on the lower ground; the ground hanging over the
 * edge (not in caves, not over built walls) with small bare stone caps here and there; scree in a
 * few heaps at the foot and rare stones on the rim. The same
 * lines as the DM's one-way walls (`core/build/terrain/cliffs.ts`); built anew only when the
 * blocks shown or the look change; solid rock over all of it (`rockLayer.ts`, E-92). Above the map,
 * under the grid. Shared by the DM window and the TV.
 */
import { Container, Graphics, Mesh, type Renderer, type Texture } from 'pixi.js';
import { bandFoot, cliffBand } from '../../core/build/geom/band';
import { chaikin, type Pt } from '../../core/build/geom/contours';
import { noise2 } from '../../core/build/handDrawn';
import { CLIFF_NOISE_CELLS, CliffCache, cliffLines, type CliffLine, type CliffSource } from '../../core/build/terrain/cliffs';
import { BUILT, CLIFF_MATERIALS, bandVariant, classWeightsAtPx, materialCliffOptions, materialWeights, type CliffMaterial } from '../../core/build/terrain/cliffMaterial';
import type { RockLook, TerrainBiome } from '../../core/build/terrainKeys';
import { hashNoise } from '../../core/build/variance';
import type { GridConfig } from '../../core/grid';
import { terrainTextures, type TerrainTextures } from '../build/terrainTextures';
import { bandAtlas, type BandAtlas } from '../build/cliffTextures';
import { biomeWeightsAtPx } from '../../core/build/terrain/groundSample';
import { createSnowCover } from './snowCover';
import { createGroundLayer } from './groundSplat';
import { createShadeLayer } from './shading';
import { createTerrainBake } from './terrainBake';
import { createRockLayer, type RockInput } from './rockLayer';
import { createWallLineLayer } from './wallLineLayer';
import { createOpeningLayer, openingTextures, type OpeningTextures } from './openingLayer';
import { wallLineTextures, type WallLineTextures } from '../build/wallLineTextures';
import type { TvWallLine } from '../../core/build/wallLines';
import type { TvOpening } from '../../core/build/openings';
import type { FloorChoice } from '../../core/build/floors';
import { createWaterLayer, waterBodiesOf, type FlowHintAt, type WaterBodies, type WaterLevel, type WaterSettingAt } from './waterLayer';
import { supportPointAt } from '../../core/build/terrain/groundTool';
import { createWaterfallLayer, WET_CELLS, type FallShape } from './waterfallLayer';
import { waterTextures, type WaterTextures } from '../build/waterTextures';
import { scatterTextures, type ScatterTextures } from '../build/scatterTextures';
import { createScatterLayer } from './scatterLayer';
import { createPathLayer, type PathShape, type PathTextures } from './pathLayer';
import { createCrossingLayer, type CrossingShape, type CrossingTextures } from './crossingLayer';
import { crossingTextures } from '../build/crossingTextures';
import { crossingKeepOff } from '../../core/build/crossings';
import { pathTextures } from '../build/pathTextures';
import { autoGetter, cliffRuleObjects, keepOffOf, objectsOver, RuleCache, type RuleInput } from '../../core/build/rules/derive';
import type { Placed } from '../../core/build/rules/scatter';
import { applyOverrides, type ObjectOverrides } from '../../core/build/rules/overrides';
import { SUBDIVISIONS } from '../../core/build/terrain/block';
import { fromCellSpace } from '../../core/grid';
import { waterfalls } from '../../core/build/terrain/water';
import { createFloorLayer, floorTextures, type FloorTextures } from './floorLayer';
import type { Point } from '../../core/geometry';
import { rockTextures, type RockTextures } from '../build/rockTextures';
import { AO, faceMesh, LIP_CELLS, MATERIAL_LOOKS, mesh, MODULE_CELLS, PATCH_STEP, type Rgb } from './bandMeshes';

export interface TerrainShape {
  /** The blocks of the stack shown (base and active layers' patches). */
  readonly source: CliffSource;
  readonly grid: GridConfig;
  /** The map's biomes by palette place (E-88): the first is where none is painted; on the TV a place its blocks do not use is null. */
  readonly palette: readonly (TerrainBiome | null)[];
  readonly stepFt: number;
  /** Band width in cells per 10 ft drop (Teil B §11.2). */
  readonly perspective: number;
  /** Where the light falls towards (degrees, map coordinates). */
  readonly lightAngle: number;
  /** The sun's height over the horizon (degrees, E-97): shading and cast shadows; none: 50°. */
  readonly sunElevation?: number;
  /** What the season does to what grows (E-97): grassy grounds, green classes, scattered plants; none: as drawn. */
  readonly foliage?: readonly [number, number, number];
  /** Snow lies on the open ground (E-97: winter, or snowing). */
  readonly snowCover?: boolean;
  /** The season when not summer (E-97): standing water freezes in winter, the rules scatter by it. */
  readonly season?: string;
  /** Rain (E-97, 0…1): rings on the water. */
  readonly rain?: number;
  /** Erosion edges where the fine height is steep (E-89); off per map. */
  readonly erosion: boolean;
  /** Untouched ground is rock, and how rock looks (E-92). */
  readonly rockGround: boolean;
  readonly rockLook: RockLook;
  /** On a storey (E-92): untouched closes rooms like rock but shows only behind their walls. */
  readonly rockVoid?: boolean;
  /** Wall lines and a castle wall's towers (E-92): the DM's all on the storey, the TV's the pieces it may know; none: no lines. */
  readonly walls?: { readonly lines: readonly TvWallLine[]; readonly towers: readonly Point[] };
  /** Openings (E-92) where they sit, with their state: the DM's of the storey (a secret door not found left out), the TV's those it may know. */
  readonly openings?: readonly TvOpening[];
  /** Rooms' own floors (E-92): where a room chose one, its outline; the TV's cut to what it may know. Built rooms lay stone slabs anyway. */
  readonly floors?: readonly FloorChoice[];
  /** The TV's water levels from the DM (E-93), each told by a point in its body; none: as found in the blocks. */
  readonly waterLevels?: readonly WaterLevel[];
  /** Arrows for the flow on flat ground (E-93): the DM's of the storey, the TV's those it may know. */
  readonly flowHints?: readonly FlowHintAt[];
  /** The density brush's areas and the areas rolled anew (E-94; map px): the DM's of the storey, the TV's cut to what it may know. */
  readonly scatterAreas?: { readonly density: NonNullable<RuleInput['regions']>; readonly reseeds: NonNullable<RuleInput['reseeds']> };
  /** Paths sampled (E-95), and plazas where they meet: the DM's of the storey, the TV's cut to what it may know. */
  readonly paths?: readonly PathShape[];
  readonly plazas?: readonly { readonly x: number; readonly y: number; readonly r: number }[];
  /** Crossings fitted (E-95): the DM's of the storey, the TV's cut to what it may know. */
  readonly crossings?: readonly CrossingShape[];
  /** Where placed assets keep the scatter off (E-96; map px): the DM's shown, the TV's those it is sent. */
  readonly footprints?: readonly { readonly x: number; readonly y: number; readonly r: number }[];
  /** How scattered objects' keys begin (E-94): on a storey the DM's carry it; the TV's never do. */
  readonly scatterKeyPrefix?: string;
  /** The DM's overrides of single scattered objects (E-51, E-94): the DM's all, the TV's those it may know. */
  readonly scatterOverrides?: ObjectOverrides;
  /** Cave mouths on cliffs (E-94): entrances to undergrounds the viewer may know (map px, width). */
  readonly caveMouths?: readonly { readonly x: number; readonly y: number; readonly width: number }[];
  /** Kinds and levels of water bodies set by hand (E-93): the DM's; the TV has them in `waterLevels`. */
  readonly waterSettings?: readonly WaterSettingAt[];
  /** The ground's area (map px): the map's. */
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Over a picture or video map (E-60, E-90): only what is painted shows, without light and shadow (the picture has its own). */
  readonly overPicture: boolean;
}

export interface TerrainLayer {
  readonly view: Container;
  /** Crowns of trees (E-94): drawn by the renderer over the figures. */
  readonly canopy: Container;
  /** Where figures stand (map px, radius): crowns over them turn see-through. */
  setFigures(figures: readonly { x: number; y: number; r: number }[]): void;
  /** Shows the terrain (`null`: none); the same blocks and look again change nothing. */
  set(shape: TerrainShape | null): void;
  /** Settles once the last shape set is built (its textures loaded) or could not be. */
  ready(): Promise<void>;
  /** Before a frame at `scale` (device px per map px): far out, baked blocks show (E-90). True if more baking is due. */
  prepare(scale: number): boolean;
  /** Moves the water's waves to `seconds` (E-93); true while there is water to move. */
  setTime(seconds: number): boolean;
  destroy(): void;
}


/** Whether a biome's ground hangs over its cliffs' edge (E-87): not in caves. */
const LIPS: Record<TerrainBiome, boolean> = { temperate: true, dungeon: false, swamp: true, desert: true, winter: true };

/** How much a band's width wanders: protrusions and niches (DC-127). */
const WIDTH_WANDER = 0.35;
const MAX_BAND_CELLS = 2.5;
/** How long (ms) after the last change the details by the rules follow. */
const SETTLE_MS = 200;

/**
 * The ground hanging over the edge, opaque, only its ragged lower rim fading into the face; towards
 * the bare spots (from `uBare` on, where a stone cap may show) it narrows to nothing over about a
 * cell instead of ending square – the patches are read evened out over ±0.3 cell for that (DM
 * 2026-11-28: no hard cuts, nothing see-through).
 */
const OVERHANG = `in vec2 vUV;
in float vAlpha;
uniform sampler2D uTexture;
uniform sampler2D uPatch;
uniform float uBare;
out vec4 finalColor;
void main() {
  vec3 c = texture(uTexture, vec2(vUV.x * 1.6, vUV.y * 0.15)).rgb;
  float tuft = texture(uTexture, vec2(vUV.x * 18.0, 0.5)).g;
  // One cell is a quarter of the band's u; the patches run 0.35 times as fast.
  float pu = vUV.x * 0.35;
  float p = 0.0;
  for (int i = -3; i <= 3; i++) p += texture(uPatch, vec2(pu + float(i) * ${PATCH_STEP}, 0.5)).r;
  p /= 7.0;
  float keep = 1.0 - smoothstep(uBare - 0.04, uBare + 0.1, p);
  // Towards a bare spot it gets narrower, not see-through; only its outermost rim fades (DM 2026-11-28).
  float reach = (0.25 + 0.75 * smoothstep(0.42, 0.62, tuft)) * smoothstep(0.0, 1.0, keep);
  float a = (1.0 - smoothstep(reach - 0.2, reach, vUV.y)) * smoothstep(0.0, 0.15, keep) * vAlpha;
  finalColor = vec4(c * (0.82 + 0.18 * (1.0 - vUV.y)) * a, a);
}`;

/**
 * Auto at a cliff's foot (E-88): the biome's gravel running out into the lower ground in patches,
 * ragged and fading. The band's u runs over a whole texture tile, v over its width's share of one.
 */
const soil = (vScale: number) => `in vec2 vUV;
in float vAlpha;
uniform sampler2D uTexture;
out vec4 finalColor;
void main() {
  vec3 c = texture(uTexture, vUV * vec2(1.0, ${vScale.toFixed(4)})).rgb;
  float edge = texture(uTexture, vec2(vUV.x * 3.0, 0.7)).r;
  float a = (1.0 - smoothstep(0.35 + 0.4 * edge, 1.0, vUV.y)) * 0.9 * vAlpha;
  finalColor = vec4(c * a, a);
}`;

/** An irregular stone at `p`, `size` px: a soft contact shadow, a body in the biome's stone, a lit top. */
function stone(g: Graphics, p: Pt, size: number, seed: number, base: Rgb): void {
  const corners = 6 + Math.floor(hashNoise(p.x, p.y, seed) * 3);
  const ring = (scale: number, dx: number, dy: number) =>
    Array.from({ length: corners }, (_, i) => {
      const a = (i / corners) * Math.PI * 2 + hashNoise(p.x, i, seed + 1) * 0.6;
      const r = size * scale * (0.7 + hashNoise(p.y, i, seed + 2) * 0.45);
      return [p.x + dx + Math.cos(a) * r, p.y + dy + Math.sin(a) * r * 0.8] as const;
    }).flat();
  const t = hashNoise(p.x, p.y, seed + 3);
  const ch = (v: number, spread: number) => Math.min(255, Math.round(v * 255 + t * spread));
  const color = (ch(base[0], 40) << 16) | (ch(base[1], 34) << 8) | ch(base[2], 26);
  g.poly(ring(1.15, size * 0.25, size * 0.3)).fill({ color: 0x000000, alpha: 0.3 });
  g.poly(ring(1, 0, 0)).fill({ color }).stroke({ color: 0x2a2620, width: 1, alpha: 0.7 });
  g.poly(ring(0.55, -size * 0.18, -size * 0.2)).fill({ color: 0xffffff, alpha: 0.18 });
}

/** Points along a line every `spacing` px with the normal to its lower side (they stay where they are: world hashes decide). */
function alongLine(line: readonly Pt[], closed: boolean, spacing: number): { p: Pt; normal: Pt }[] {
  const out: { p: Pt; normal: Pt }[] = [];
  const n = closed ? line.length : line.length - 1;
  for (let i = 0; i < n; i++) {
    const a = line[i]!;
    const b = line[(i + 1) % line.length]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1e-6) continue;
    const normal = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
    for (let t = 0; t < len; t += spacing) out.push({ p: { x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len }, normal });
  }
  return out;
}

function pathLength(points: readonly Pt[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  return sum;
}

/** A cliff line worked out: per point of it (a closed one's first again at its end) the biomes and materials on its upper side. */
interface PlannedLine {
  readonly line: CliffLine;
  readonly dropFt: number;
  readonly biomes: readonly number[][];
  readonly materials: readonly ReadonlyMap<CliffMaterial, number>[];
  /** Its materials, the strongest first. */
  readonly order: readonly CliffMaterial[];
}

interface CliffPlan {
  readonly key: { planes: unknown[]; look: string };
  /** What the cliffs would show (lines, biomes, materials, rounded to 1/64), with `key.look`: equal, nothing needs building. */
  readonly result: Float64Array;
  readonly lines: readonly PlannedLine[];
  readonly erosion: readonly PlannedLine[];
  /** The band pictures needed, as `material|height`. */
  readonly atlases: readonly string[];
}

/** What a plan's cliffs show, as numbers in order. */
function* planValues(lines: readonly PlannedLine[]): Generator<number> {
  for (const { line, dropFt, biomes, materials, order } of lines) {
    yield line.points.length;
    yield dropFt;
    yield line.closed ? 1 : 0;
    yield (line.runOut[0] ? 2 : 0) + (line.runOut[1] ? 1 : 0);
    for (const p of line.points) {
      yield p.x;
      yield p.y;
    }
    for (const w of biomes) yield* w;
    yield order.length;
    for (const m of order) {
      yield CLIFF_MATERIALS.indexOf(m);
      for (const w of materials) yield w.get(m) ?? 0;
    }
  }
}

/** The materials present along a line, the strongest first. */
function byTotal(materials: readonly ReadonlyMap<CliffMaterial, number>[]): CliffMaterial[] {
  const totals = new Map<CliffMaterial, number>();
  for (const w of materials) for (const [m, x] of w) totals.set(m, (totals.get(m) ?? 0) + x);
  return [...totals].filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]).map(([m]) => m);
}

/** The palette places present along a line with their textures loaded, the strongest first. */
function biomeSlots(biomes: readonly number[][], palette: readonly (TerrainBiome | null)[], textures: ReadonlyMap<TerrainBiome, TerrainTextures>): number[] {
  const totals = [0, 1, 2, 3].map((k) => biomes.reduce((sum, w) => sum + w[k]!, 0));
  return [0, 1, 2, 3].filter((k) => totals[k]! > 0 && palette[k] && textures.has(palette[k]!)).sort((a, b) => totals[b]! - totals[a]!);
}

/** Cliff materials whose cave mouth is dug in earth. */
const EARTHY: ReadonlySet<CliffMaterial> = new Set(['earth', 'clay', 'peat']);

/** How far (cells) from an entrance's middle a cliff's top edge may lie for its cave mouth. */
const MOUTH_REACH = 2;

/**
 * Cave mouths (E-94, Teil B §11.5 „Höhleneingang“): at the cliff top edge nearest to each entrance
 * (within `MOUTH_REACH`), a cave opening down the face, as wide as the entrance, as high as the face.
 */
function caveMouthObjects(mouths: readonly { x: number; y: number; width: number }[], runs: readonly { points: readonly Pt[]; closed: boolean; width: number; earthy: boolean }[], cell: number): Placed[] {
  const out: Placed[] = [];
  for (const m of mouths) {
    let best: { p: Pt; down: Pt; band: number; d: number; earthy: boolean } | null = null;
    for (const r of runs) {
      const pts = r.closed ? [...r.points, r.points[0]!] : r.points;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (!len) continue;
        const t = Math.max(0, Math.min(1, ((m.x - a.x) * (b.x - a.x) + (m.y - a.y) * (b.y - a.y)) / (len * len)));
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        const d = Math.hypot(p.x - m.x, p.y - m.y);
        if (d <= MOUTH_REACH * cell && (!best || d < best.d)) best = { p, down: { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }, band: r.width, d, earthy: r.earthy };
      }
    }
    if (!best) continue;
    const rotation = (Math.atan2(best.down.y, best.down.x) * 180) / Math.PI - 90;
    out.push({ key: `cave:${Math.round(m.x)}_${Math.round(m.y)}`, rule: 'cave-mouth', group: 'stones', layer: 'small', asset: best.earthy ? 'cave-mouth-earth' : 'cave-mouth', x: best.p.x, y: best.p.y, size: Math.max(cell, m.width), rotation, canopy: false, hang: { length: best.band } });
  }
  return out;
}

/** How a natural face juts out and recedes along its line. */
function wanderOf(cell: number): (p: Pt) => number {
  return (p) => 1 + WIDTH_WANDER * noise2(p.x / (cell * 0.9), p.y / (cell * 0.9), 17);
}

/** The band a face of `main` dropping `dropFt` shows: its width, how calm its foot is, how it wanders. */
function faceOf(dropFt: number, main: CliffMaterial, perspective: number, cell: number): { width: number; footSmooth: number; wander: (p: Pt) => number } {
  const width = Math.min(MAX_BAND_CELLS, (dropFt / 10) * perspective) * cell;
  // A wide band hangs its foot from a calmer line, or the edge's small wiggles fan it out (low bands keep the accepted look).
  const footSmooth = Math.max(0, width - cell * 0.5) * 0.5;
  // A built wall keeps its width; natural faces jut out and recede.
  return { width, footSmooth, wander: BUILT.has(main) ? () => 1 : wanderOf(cell) };
}

function smoothRange(e0: number, e1: number, v: number): number {
  const x = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return x * x * (3 - 2 * x);
}

/** True if `a` and `b` show the same: the same blocks (by identity) and the same look. */
function same(a: TerrainShape | null, b: TerrainShape | null): boolean {
  if (!a || !b) return a === b;
  if (a.palette.join() !== b.palette.join() || a.overPicture !== b.overPicture || a.erosion !== b.erosion || a.stepFt !== b.stepFt || a.perspective !== b.perspective || a.lightAngle !== b.lightAngle || a.sunElevation !== b.sunElevation || String(a.foliage) !== String(b.foliage) || !!a.snowCover !== !!b.snowCover || a.season !== b.season || (a.rain ?? 0) !== (b.rain ?? 0) || a.rockGround !== b.rockGround || a.rockLook !== b.rockLook || !!a.rockVoid !== !!b.rockVoid) return false;
  if (JSON.stringify([a.walls ?? null, a.openings ?? null, a.floors ?? null, a.waterLevels ?? null, a.flowHints ?? null, a.waterSettings ?? null, a.caveMouths ?? null, a.scatterAreas ?? null, a.scatterOverrides ?? null, a.scatterKeyPrefix ?? null, a.paths ?? null, a.plazas ?? null, a.crossings ?? null, a.footprints ?? null]) !== JSON.stringify([b.walls ?? null, b.openings ?? null, b.floors ?? null, b.waterLevels ?? null, b.flowHints ?? null, b.waterSettings ?? null, b.caveMouths ?? null, b.scatterAreas ?? null, b.scatterOverrides ?? null, b.scatterKeyPrefix ?? null, b.paths ?? null, b.plazas ?? null, b.crossings ?? null, b.footprints ?? null])) return false;
  if (a.source.missingIsUnknown !== b.source.missingIsUnknown || a.source.blocks.size !== b.source.blocks.size) return false;
  if (JSON.stringify([a.grid, a.area]) !== JSON.stringify([b.grid, b.area])) return false;
  for (const [k, v] of a.source.blocks) if (b.source.blocks.get(k) !== v) return false;
  return true;
}

export function createTerrainLayer(redraw: () => void, renderer: Renderer): TerrainLayer {
  const view = new Container();
  const ground = createGroundLayer();
  // Snow on the open ground (E-97): over the ground, under everything standing or lying on it.
  const snow = createSnowCover();
  const shade = createShadeLayer(renderer);
  // Cliffs below the light and shadow (their feet, faces, erosion edges), the overhang and stones above it.
  const cliffs = new Container();
  const above = new Container();
  // Live: every mesh drawn each frame; far out its blocks are baked into textures instead (E-90).
  const live = new Container();
  live.isRenderGroup = true;
  // Solid rock over everything of the ground it covers (E-92).
  const rock = createRockLayer();
  // Wall lines over the rock they may stand in (E-92).
  const wallLines = createWallLineLayer(renderer);
  // Openings in the lines and passages (E-92).
  const openings = createOpeningLayer();
  // Floors of rooms over the ground (E-92), under everything standing on it.
  const floors = createFloorLayer();
  // Water over the ground and floors, under the cliffs that fall into it (E-93).
  const water = createWaterLayer();
  // Paths over the ground and floors, under water and cliffs (E-95).
  const pathLayer = createPathLayer();
  // Crossings over water and cliffs, under what is scattered (E-95).
  const crossingLayer = createCrossingLayer();
  // Waterfalls over the cliffs and the ground hanging over their edge (E-93).
  const falls = createWaterfallLayer();
  // What the rules scatter (E-94): on the ground with the terrain; crowns go over the figures.
  const scatter = createScatterLayer();
  const ruleCache = new RuleCache();
  live.addChild(ground.view, snow.view, floors.view, pathLayer.view, water.view, cliffs, shade.view, above, falls.view, crossingLayer.view, scatter.view, rock.view, wallLines.view, openings.view);
  /** The foam's picture, for the spray at waterfalls. */
  let waterFoam: Texture | null = null;
  /** The cliff lines shown, as planned: where water falls over them. */
  let shownLines: readonly PlannedLine[] = [];
  /** How often the wall lines changed: baked blocks from before are due. */
  let wallBuilds = 0;
  const bake = createTerrainBake(renderer, live);
  view.addChild(live, bake.view);
  const erosionCache = new CliffCache();
  const cache = new CliffCache();
  let shown: TerrainShape | null = null;
  let wanted: TerrainShape | null = null;
  /** How often the cliffs were built: baked blocks from before are due. */
  let cliffBuilds = 0;
  /** The build of the last shape set: its textures load first. */
  let building: Promise<void> = Promise.resolve();
  let destroyed = false;

  // A mesh leaves its geometry and shader behind when destroyed (Pixi 8): freed here, every rebuild.
  const free = (node: Container) => {
    for (const child of node.children) free(child);
    if (node instanceof Mesh) {
      // With its buffers: they would wait for Pixi's collector otherwise, and live painting rebuilds often.
      node.geometry.destroy(true);
      node.shader?.destroy();
    }
  };
  const clearCliffs = () => {
    for (const child of [...cliffs.removeChildren(), ...above.removeChildren()]) {
      free(child);
      child.destroy({ children: true });
    }
  };

  /** What the cliffs were built from: the blocks' step, biome and ground planes (never changed, only replaced) and the look. */
  let cliffsFrom: { planes: unknown[]; look: string } | null = null;
  /** What they show (`CliffPlan.result`, with the look). */
  let cliffsShow: { look: string; result: Float64Array } | null = null;
  const showsSame = (p: CliffPlan) => !!cliffsShow && cliffsShow.look === p.key.look && cliffsShow.result.length === p.result.length && cliffsShow.result.every((v, i) => v === p.result[i]);

  /** What the cliffs of `s` would be built from. */
  const cliffKey = (s: TerrainShape) => ({
    // Fine height matters only to erosion edges; the ground classes pick the materials (E-90).
    planes: [...s.source.blocks].flatMap(([k, b]) => [k, b.planes.step, b.planes.slope, s.erosion ? b.planes.relief : null, b.planes.biome1, b.planes.biome2, b.planes.biome3, b.planes.biome4, b.planes.ground1Class, b.planes.ground1Weight, b.planes.ground2Class, b.planes.ground2Weight]),
    look: JSON.stringify([s.palette, s.stepFt, s.perspective, s.lightAngle, s.grid, s.source.missingIsUnknown, s.erosion]),
  });
  const sameKey = (a: { planes: unknown[]; look: string } | null, b: { planes: unknown[]; look: string }) => !!a && a.look === b.look && a.planes.length === b.planes.length && a.planes.every((x, i) => x === b.planes[i]);

  /** The cliffs of `s` worked out (lines, biomes and materials along them) and the band pictures they need, unless built from the same already. */
  const plan = (s: TerrainShape): CliffPlan | null => {
    const key = cliffKey(s);
    if (sameKey(cliffsFrom, key)) return null;
    const cell = s.grid.cellWidth;
    const upper = (pts: readonly Pt[], i: number) => {
      // A little to the left of the line: its upper side.
      const a = pts[Math.max(0, i - 1)]!;
      const b = pts[Math.min(pts.length - 1, i + 1)]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: pts[i]!.x + ((b.y - a.y) / len) * cell * 0.35, y: pts[i]!.y - ((b.x - a.x) / len) * cell * 0.35 };
    };
    const lines: PlannedLine[] = [];
    // The edges wander by the material on top, as the DM's walls of sight do (`store.ts`).
    for (const line of cliffLines(s.source, materialCliffOptions(s.source.blocks, s.grid, s.palette, s.stepFt), cache)) {
      if (line.points.length < 2) continue;
      const pts = line.closed ? [...line.points, line.points[0]!] : [...line.points];
      const dropFt = line.drop * s.stepFt;
      const biomes = pts.map((_, i) => biomeWeightsAtPx(s.source.blocks, s.grid, upper(pts, i)));
      const materials = pts.map((_, i) => materialWeights(biomes[i]!, s.palette, classWeightsAtPx(s.source.blocks, s.grid, upper(pts, i)), dropFt));
      lines.push({ line, dropFt, biomes, materials, order: byTotal(materials) });
    }
    const erosion: PlannedLine[] = [];
    if (s.erosion)
      for (const line of cliffLines(s.source, { grid: s.grid, noiseCells: CLIFF_NOISE_CELLS * 0.6, erosion: true }, erosionCache)) {
        // Only edges of some length: rough ground gives specks, not edges.
        if (line.points.length < 2 || pathLength(line.points) < cell * 1.5) continue;
        // One material per edge: the one at its start, as for a low step.
        const at = line.points[0]!;
        const materials = [materialWeights(biomeWeightsAtPx(s.source.blocks, s.grid, at), s.palette, classWeightsAtPx(s.source.blocks, s.grid, at), s.stepFt)];
        erosion.push({ line, dropFt: s.stepFt, biomes: [], materials, order: byTotal(materials).slice(0, 1) });
      }
    const atlases = new Set<string>();
    for (const l of [...lines, ...erosion]) for (const m of l.order) atlases.add(`${m}|${bandVariant(m, l.dropFt)}`);
    const result = Float64Array.from([...planValues(lines), -1, ...planValues(erosion)], (v) => Math.round(v * 64) / 64);
    return { key, result, lines, erosion, atlases: [...atlases] };
  };

  /** What the rock was built from: the blocks' rock planes (never changed, only replaced) and the look. */
  let rockFrom: { planes: unknown[]; look: string } | null = null;
  /** How often the rock was built: baked blocks from before are due. */
  let rockBuilds = 0;
  const rockInput = (s: TerrainShape): RockInput => ({ source: s.source, grid: s.grid, area: s.area, rockGround: s.rockGround, rockVoid: !!s.rockVoid, look: s.rockLook, lightAngle: s.lightAngle });
  const rockKey = (s: TerrainShape) => ({
    // The step plane marks what the TV does not know.
    planes: [...s.source.blocks].flatMap(([k, b]) => [k, b.planes.solid, b.planes.solidStyle, s.source.missingIsUnknown ? b.planes.step : null]),
    look: JSON.stringify([s.grid, s.area, s.rockGround, !!s.rockVoid, s.rockLook, s.lightAngle, s.source.missingIsUnknown]),
  });
  /** The rock of `s`, built again only if its planes or look changed. */
  const buildRock = (s: TerrainShape, textures: RockTextures, cave: BandAtlas, patches: Texture) => {
    const key = rockKey(s);
    if (sameKey(rockFrom, key)) return;
    rockFrom = key;
    rockBuilds++;
    const input = rockInput(s);
    rock.set(input, rock.lines(input), textures, cave, patches);
  };

  /** The rules' input the details are drawn from: settled, it lags behind painting by `SETTLE_MS`. */
  let settled: RuleInput | null = null;
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Builds the last shape again (once the details settle). */
  let rebuild: (() => void) | null = null;
  const lookOfRules = (r: RuleInput) => JSON.stringify([r.grid, r.palette, r.stepFt, r.rockGround, r.seed, r.keepOff ?? [], r.regions ?? [], r.reseeds ?? [], r.keyPrefix ?? '']);
  /** The rules' input to draw `s`'s details from now: a new look at once, new blocks after a moment. */
  const settle = (s: TerrainShape): RuleInput | null => {
    const now = ruleInput(s);
    if (!now) {
      settled = null;
      return null;
    }
    if (!settled || lookOfRules(settled) !== lookOfRules(now)) settled = now;
    else if (settled.blocks !== now.blocks) {
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        if (destroyed || wanted !== s || shown !== s) return;
        settled = now;
        rebuild?.();
      }, SETTLE_MS);
    }
    return settled;
  };

  /** `at` within the map's area only: the blocks reach beyond it, and nothing grows there. */
  const insideArea = (s: TerrainShape, at: (px: number, py: number) => ReadonlyMap<number, number>) => {
    const NONE: ReadonlyMap<number, number> = new Map();
    const a = s.area;
    return (px: number, py: number) => {
      const p = fromCellSpace(s.grid, { x: px / SUBDIVISIONS, y: py / SUBDIVISIONS });
      return p.x < a.x || p.y < a.y || p.x > a.x + a.width || p.y > a.y + a.height ? NONE : at(px, py);
    };
  };

  /** The objects along the cliffs shown (E-94), kept while the lines and the rules' blocks stay. */
  let cliffObjectsKept: { lines: readonly PlannedLine[]; blocks: unknown; look: string; objects: readonly Placed[] } | null = null;
  const withCliffObjects = (s: TerrainShape, rules: RuleInput, byBlock: Map<string, readonly Placed[]>): Map<string, readonly Placed[]> => {
    const look = JSON.stringify([s.perspective, s.stepFt, s.grid, lookOfRules(rules), s.caveMouths ?? null]);
    if (!cliffObjectsKept || cliffObjectsKept.lines !== shownLines || cliffObjectsKept.blocks !== rules.blocks || cliffObjectsKept.look !== look) {
      const cell = s.grid.cellWidth;
      const runs = shownLines.flatMap((l) => {
        const main = l.order[0];
        if (!main) return [];
        return [{ points: l.line.points, closed: l.line.closed, dropFt: l.dropFt, width: faceOf(l.dropFt, main, s.perspective, cell).width, earthy: EARTHY.has(main) }];
      });
      const a = s.area;
      const objects = [...cliffRuleObjects(rules, ruleCache, runs), ...caveMouthObjects(s.caveMouths ?? [], runs, cell)].filter((o) => o.x >= a.x && o.y >= a.y && o.x <= a.x + a.width && o.y <= a.y + a.height);
      cliffObjectsKept = { lines: shownLines, blocks: rules.blocks, look, objects };
    }
    byBlock.set('cliffs', cliffObjectsKept.objects);
    return byBlock;
  };

  /** What the rules read of `s` (none over a picture: only what is painted shows there). */
  const ruleInput = (s: TerrainShape): RuleInput | null =>
    s.overPicture ? null : { blocks: s.source.blocks, grid: s.grid, palette: s.palette.map((b) => b ?? null), stepFt: s.stepFt, rockGround: s.rockGround, seed: 1, keepOff: keepOffOf(s.grid, s.walls, [...(s.paths ?? []), ...(s.crossings ?? []).map(crossingKeepOff)], s.footprints), ...(s.scatterAreas ? { regions: s.scatterAreas.density, reseeds: s.scatterAreas.reseeds } : {}), ...(s.scatterKeyPrefix ? { keyPrefix: s.scatterKeyPrefix } : {}), ...(s.season ? { season: s.season } : {}) };

  /** The waterfalls where water lies at the top of the cliffs shown (E-93); true if that changed what is drawn. */
  const buildFalls = (s: TerrainShape, bodies: WaterBodies): boolean => {
    const cell = s.grid.cellWidth;
    // Ice and a dry bed do not fall.
    const holds = (p: Pt) => {
      const [px, py] = supportPointAt(s.grid, p);
      const b = bodies.at(px, py);
      return !!b && b.kind !== 'frozen' && b.kind !== 'dry';
    };
    const shapes: FallShape[] = s.overPicture
      ? []
      : waterfalls(shownLines.map((l) => l.line), s.source, s.grid, cell * WET_CELLS, holds).flatMap((f) => {
          const planned = shownLines[f.line]!;
          const main = planned.order[0];
          if (!main) return [];
          const { width, footSmooth, wander } = faceOf(planned.dropFt, main, s.perspective, cell);
          return [{ points: f.points, width, widthFactor: wander, footSmooth, built: BUILT.has(main), dropFt: planned.dropFt, margin: f.margin }];
        });
    return falls.set(shapes, cell, s.lightAngle, waterFoam);
  };

  const build = (s: TerrainShape, textures: ReadonlyMap<TerrainBiome, TerrainTextures>, cliffPlan: CliffPlan | null, atlases: ReadonlyMap<string, BandAtlas>, rockPictures: { textures: RockTextures; cave: BandAtlas }, linePictures: WallLineTextures, openingPictures: OpeningTextures, floorPictures: FloorTextures, waterPictures: WaterTextures, scatterPictures: ScatterTextures, pathPictures: PathTextures, crossingPictures: CrossingTextures) => {
    if (floors.set(s.overPicture ? null : { source: s.source, rockGround: s.rockGround, grid: s.grid, area: s.area, choices: s.floors ?? [] }, floorPictures)) wallBuilds++;
    const waterInput = { source: s.source, stepFt: s.stepFt, grid: s.grid, area: s.area, lightAngle: s.lightAngle, ...(s.waterLevels ? { levels: s.waterLevels } : {}), ...(s.flowHints?.length ? { flowHints: s.flowHints } : {}), ...(s.waterSettings?.length ? { settings: s.waterSettings } : {}), palette: s.palette, ...(s.season ? { season: s.season } : {}) };
    const bodies = waterBodiesOf(waterInput);
    water.setRain(s.rain ?? 0);
    if (water.set(waterInput, bodies, waterPictures)) wallBuilds++;
    if (pathLayer.set(s.overPicture ? [] : (s.paths ?? []), s.overPicture ? [] : (s.plazas ?? []), s.grid.cellWidth, pathPictures)) wallBuilds++;
    if (crossingLayer.set(s.overPicture ? [] : (s.crossings ?? []), s.grid.cellWidth, { own: crossingPictures, paths: pathPictures })) wallBuilds++;
    waterFoam = waterPictures.foam;
    if (openings.set(s.openings?.length ? s.openings : null, s.grid.cellWidth, openingPictures)) wallBuilds++;
    buildRock(s, rockPictures.textures, rockPictures.cave, [...textures.values()][0]!.patches);
    if (wallLines.set(s.walls ? { ...s.walls, cell: s.grid.cellWidth, pxPerFt: s.grid.cellWidth / s.grid.feetPerCell, lightAngle: s.lightAngle, sun: !s.rockGround, ...(s.sunElevation !== undefined ? { sunElevation: s.sunElevation } : {}) } : null, linePictures)) wallBuilds++;
    // The details by the rules follow a moment after the last change (Teil B §4.9): painting stays fluid.
    const rules = settle(s);
    rebuild = () => build(s, textures, null, atlases, rockPictures, linePictures, openingPictures, floorPictures, waterPictures, scatterPictures, pathPictures, crossingPictures);
    ground.set({ blocks: s.source.blocks, grid: s.grid, palette: s.palette, textures, area: s.area, overPicture: s.overPicture, ...(s.foliage ? { foliage: s.foliage } : {}), ...(rules ? { auto: { at: insideArea(s, autoGetter(rules, ruleCache)), blocks: rules.blocks } } : {}) });
    // After the cliff lines are known: some rules go along them.
    // Scattered plants take the season's colour too (E-97).
    const f = s.foliage ?? [1, 1, 1];
    scatter.view.tint = (Math.round(f[0] * 255) << 16) | (Math.round(f[1] * 255) << 8) | Math.round(f[2] * 255);
    const setScatter = () => scatter.set(rules ? applyOverrides(withCliffObjects(s, rules, objectsOver(rules, ruleCache, s.area, s.source.missingIsUnknown)), s.scatterOverrides, s.grid) : null, scatterPictures, s.grid.cellWidth);
    // Standing water is flat for the light: its ground is not shaded as a slope (E-93).
    const levelAt = (px: number, py: number) => {
      const b = bodies.at(px, py);
      return b && !b.flowing && b.kind !== 'dry' ? b.levelFt : null;
    };
    shade.set(s.overPicture ? null : { blocks: s.source.blocks, grid: s.grid, stepFt: s.stepFt, lightAngle: s.lightAngle, ...(s.sunElevation !== undefined ? { sunElevation: s.sunElevation } : {}), water: { key: bodies.key, levelAt } });
    // The baked blocks (E-90) are baked again where blocks changed, all of them when the cliffs were built again.
    const toBake = () => bake.update({ blocks: s.source.blocks, grid: s.grid, area: s.area, look: JSON.stringify([s.palette, s.stepFt, s.perspective, s.lightAngle, s.sunElevation ?? null, s.foliage ?? null, !!s.snowCover, s.erosion, s.overPicture, s.source.missingIsUnknown, s.rockGround, !!s.rockVoid, s.rockLook]), cliffs: cliffBuilds + rockBuilds + wallBuilds });
    // Painting that leaves every cliff as it was – fine height away from erosion edges, ground away
    // from cliff tops – keeps them, and the baked blocks away from the brush.
    if (!cliffPlan || sameKey(cliffsFrom, cliffPlan.key) || showsSame(cliffPlan)) {
      if (cliffPlan) {
        cliffsFrom = cliffPlan.key;
        shownLines = cliffPlan.lines;
      }
      if (buildFalls(s, bodies)) wallBuilds++;
      if (setScatter()) wallBuilds++;
      toBake();
      redraw();
      return;
    }
    cliffsFrom = cliffPlan.key;
    cliffsShow = { look: cliffPlan.key.look, result: cliffPlan.result };
    shownLines = cliffPlan.lines;
    cliffBuilds++;
    clearCliffs();
    buildFalls(s, bodies);
    setScatter();
    const cell = s.grid.cellWidth;
    const soilLayer = new Container();
    const aoLayer = new Container();
    const faces = new Container();
    const overhang = new Container();
    const rubble = new Graphics();
    const rim = new Graphics();
    const widthFactor = wanderOf(cell);
    const soilWidth = (p: Pt) => 0.05 + 1.1 * Math.max(0, noise2(p.x / (cell * 1.4), p.y / (cell * 1.4), 83));
    const patches = [...textures.values()][0]!.patches;
    const atlasOf = (m: CliffMaterial, dropFt: number) => atlases.get(`${m}|${bandVariant(m, dropFt)}`)!;
    // Where a slope ends a cliff, it runs out to a point over about a cell (E-89); its foot and hems too –
    // not where only its drop changes or the known ground ends.
    const taper = cell;
    for (const { line, dropFt, biomes, materials, order } of cliffPlan.lines) {
      if (!order.length) continue;
      const main = order[0]!;
      const seed = hashNoise(line.points[0]!.x, line.points[0]!.y, 91) * 100;
      const { width, footSmooth, wander } = faceOf(dropFt, main, s.perspective, cell);
      const band = cliffBand(line.points, line.closed, width, { textureLength: cell * MODULE_CELLS, lightAngle: s.lightAngle, widthFactor: wander, taper, runOut: line.runOut, footSmooth });
      // Its materials, the strongest first: drawn whole, the others over it where they hold – where the ground above changes, about there the cliff does too.
      order.forEach((m, n) => {
        const alpha = n === 0 ? undefined : materials.map((w) => smoothRange(0.3, 0.7, w.get(m) ?? 0));
        faces.addChild(faceMesh(band, m, atlasOf(m, dropFt), bandVariant(m, dropFt), patches, seed, alpha));
      });
      // The ground hanging over the edge: per biome on top, not over built walls.
      const lip = cliffBand(line.points, line.closed, cell * 0.22, { textureLength: cell * LIP_CELLS, lightAngle: s.lightAngle, taper, runOut: line.runOut, arcWidth: (p) => width * wander(p) });
      const built = materials.map((w) => [...w].reduce((sum, [m, x]) => sum + (BUILT.has(m) ? x : 0), 0));
      const slots = biomeSlots(biomes, s.palette, textures);
      slots.forEach((slot, n) => {
        const biome = s.palette[slot]!;
        if (!LIPS[biome]) return;
        const alpha = biomes.map((w, i) => (n === 0 ? 1 : smoothRange(0.3, 0.7, w[slot]!)) * (1 - smoothRange(0.3, 0.7, built[i]!)));
        if (alpha.every((a) => a <= 0)) return;
        overhang.addChild(mesh(lip, OVERHANG, textures.get(biome)!.ground.texture, patches, alpha, { uBare: { value: MATERIAL_LOOKS[main].bare, type: 'f32' } }));
      });
      const feet = bandFoot(band, line.closed);
      // Smoothed, so mitred corners of the foot leave no slivers in the hems; the AO smoother still.
      const foot = chaikin(feet, line.closed, 2);
      const hem = chaikin(feet, line.closed, 4);
      // Auto at the foot: each biome's gravel, blended along the foot like the face (its points map onto the line's in order).
      slots.forEach((slot, n) => {
        const tex = textures.get(s.palette[slot]!)!;
        const gravel = tex.classes.get('gravel') ?? tex.ground;
        // The gravel at its own size: u runs over a tile, v over the hem's share of one.
        const soilBand = cliffBand(foot, line.closed, cell * 0.6, { textureLength: gravel.tileCells * cell, lightAngle: s.lightAngle, widthFactor: soilWidth, taper, runOut: line.runOut });
        const footPoints = line.closed ? foot.length + 1 : foot.length;
        const alpha = n === 0 ? undefined : Array.from({ length: footPoints }, (_, j) => smoothRange(0.3, 0.7, biomes[Math.round((j * (biomes.length - 1)) / Math.max(1, footPoints - 1))]![slot]!));
        soilLayer.addChild(mesh(soilBand, soil(0.6 / gravel.tileCells), gravel.texture, undefined, alpha));
      });
      aoLayer.addChild(mesh(cliffBand(hem, line.closed, cell * 0.4, { textureLength: cell, lightAngle: s.lightAngle, taper, runOut: line.runOut }), AO, patches));
      const stoneColour = MATERIAL_LOOKS[main].stone;
      // Scree in a few heaps at the foot, smaller the further it rolled.
      for (const { p, normal } of alongLine(foot, line.closed, cell * 0.1)) {
        const heap = noise2(p.x / (cell * 1.6), p.y / (cell * 1.6), 81) > 0.45;
        if (hashNoise(p.x, p.y, 41) > (heap ? 0.3 : 0.008)) continue;
        const out = hashNoise(p.x, p.y, 43) ** 1.6 * cell * 0.55;
        const size = cell * (0.09 - (out / (cell * 0.55)) * 0.06) * (0.6 + hashNoise(p.y, p.x, 45) * 0.8);
        stone(rubble, { x: p.x + normal.x * out, y: p.y + normal.y * out }, size, 51, stoneColour);
      }
      // A broken rim: rare stones on the edge – none on built walls.
      if (BUILT.has(main)) continue;
      for (const { p, normal } of alongLine(line.points, line.closed, cell * 0.25)) {
        if (hashNoise(p.x, p.y, 61) > 0.025) continue;
        const off = (hashNoise(p.y, p.x, 63) - 0.6) * cell * 0.1;
        stone(rim, { x: p.x + normal.x * off, y: p.y + normal.y * off }, cell * (0.04 + hashNoise(p.x, p.y, 65) * 0.05), 71, stoneColour);
      }
    }
    // Erosion edges (E-89): low bands of the material's face where the fine height is steep, no walls, no overhang.
    const erosion = new Container();
    for (const { line, dropFt, order } of cliffPlan.erosion) {
      const m = order[0];
      if (!m) continue;
      const width = 0.2 * cell;
      const band = cliffBand(line.points, line.closed, width, { textureLength: cell * MODULE_CELLS, lightAngle: s.lightAngle, widthFactor, taper: taper * 0.5 });
      erosion.addChild(mesh(cliffBand(line.points, line.closed, width * 1.4, { textureLength: cell, lightAngle: s.lightAngle, taper: taper * 0.5 }), AO, patches));
      erosion.addChild(faceMesh(band, m, atlasOf(m, dropFt), bandVariant(m, dropFt), patches, 0));
    }
    cliffs.addChild(soilLayer, aoLayer, erosion, faces);
    above.addChild(overhang, rubble, rim);
    toBake();
    redraw();
  };

  return {
    view,
    canopy: scatter.canopy,
    setFigures(figures) {
      if (scatter.setFigures(figures)) redraw();
    },
    set(next) {
      if (same(next, wanted)) return;
      wanted = next;
      if (!next) {
        shown = null;
        // A pending settle must not bring the old shape back.
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = null;
        settled = null;
        rebuild = null;
        cliffsFrom = null;
        cliffsShow = null;
        rockFrom = null;
        rock.set(null, [], null, null, null);
        wallLines.set(null, null);
        openings.set(null, 0, null);
        floors.set(null, null);
        ground.set(null);
        shade.set(null);
        water.set(null);
        falls.set([], 0, 0, null);
        scatter.set(null, null, 0);
        snow.set(null);
        pathLayer.set([], [], 0, null);
        crossingLayer.set([], 0, null);
        shownLines = [];
        bake.update(null);
        clearCliffs();
        redraw();
        building = Promise.resolve();
        return;
      }
      const stale = () => destroyed || wanted !== next || same(next, shown);
      building = (async () => {
        const [loaded, rockPictures, linePictures, openingPictures, floorPictures, waterPictures, scatterPictures, pathPictures, crossingPictures, snowTextures] = await Promise.all([
          Promise.all(next.palette.flatMap((b) => (b ? [terrainTextures(b).then((t) => [b, t] as const)] : []))),
          Promise.all([rockTextures(), bandAtlas('caveRock', 'low')]).then(([textures, cave]) => ({ textures, cave })),
          wallLineTextures(),
          openingTextures(),
          floorTextures(),
          waterTextures(),
          scatterTextures(),
          pathTextures(),
          crossingTextures(),
          // The snow lying in winter is the Winter biome's (E-97), whatever biomes the map has.
          next.snowCover && !next.overPicture ? terrainTextures('winter') : Promise.resolve(null),
        ]);
        // A newer shape may have come while the textures loaded.
        if (stale()) return;
        const cliffPlan = plan(next);
        const atlases = await Promise.all(
          (cliffPlan?.atlases ?? []).map(async (k) => {
            const [m, h] = k.split('|') as [CliffMaterial, Parameters<typeof bandAtlas>[1]];
            return [k, await bandAtlas(m, h)] as const;
          }),
        );
        if (stale()) return;
        shown = next;
        build(next, new Map(loaded), cliffPlan, new Map(atlases), rockPictures, linePictures, openingPictures, floorPictures, waterPictures, scatterPictures, pathPictures, crossingPictures);
        const snowSurface = snowTextures?.classes.get('snow');
        snow.set(next.snowCover && snowSurface ? { area: next.area, cell: next.grid.cellWidth, surface: snowSurface } : null);
      })().catch((e: unknown) => console.error('The terrain could not be drawn.', e));
    },
    ready: () => building,
    prepare: (scale) => bake.prepare(scale),
    setTime: (seconds) => {
      const moving = water.setTime(seconds);
      return falls.setTime(seconds) || moving;
    },
    destroy() {
      destroyed = true;
      if (settleTimer) clearTimeout(settleTimer);
      water.destroy();
      falls.destroy();
      scatter.destroy();
      pathLayer.destroy();
      crossingLayer.destroy();
      clearCliffs();
      rock.destroy();
      wallLines.destroy();
      openings.destroy();
      floors.destroy();
      ground.destroy();
      snow.destroy();
      shade.destroy();
      bake.destroy();
      view.destroy({ children: true });
    },
  };
}
