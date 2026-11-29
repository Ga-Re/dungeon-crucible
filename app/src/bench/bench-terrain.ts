import { fitCamera, zoomAt, type Camera, type Size } from '../render/pixi/camera';
import type { TokenShape } from '../render/pixi/renderer';
import { DEFAULT_GRID, type GridConfig } from '../core/grid';
import type { Point } from '../core/geometry';
import type { TerrainBiome } from '../core/build/terrainKeys';
import { emptyTerrain, layerView, writeLayer, type TerrainState } from '../core/build/terrain/state';
import { applyStroke, brushPoints, lassoPoints } from '../core/build/terrain/stepTool';
import { brushCells, brushWeights, paintBiome, paintGround, type GroundClass } from '../core/build/terrain/groundTool';
import { paintRelief, paintSlope } from '../core/build/terrain/heightTool';
import { applyRock, roomPoints } from '../core/build/terrain/rock';
import { paintWater } from '../core/build/terrain/water';
import type { BenchArea } from './bench-scene';
import type { Mood } from '../core/build/intent';

// The terrain benchmark scene (DC-126, E-91): a large drawn map as the Map Forge paints it – four
// biomes, cliffs of 10 to 40 ft in many materials, ground classes, fine height, erosion edges and
// shading, a dungeon in a ridge of rock (E-92) – under fog with tokens, and a camera that zooms from the whole map (drawn from baked
// blocks) down to play distance. Pure data: the benchmark page draws it with the real renderer.

/** Cells per side. */
export const TERRAIN_CELLS = 96;
/** Grid cells in map pixels, as in the video scene. */
export const TERRAIN_CELL = 140;
export const TERRAIN_MAP: Size = { width: TERRAIN_CELLS * TERRAIN_CELL, height: TERRAIN_CELLS * TERRAIN_CELL };
export const TERRAIN_GRID: GridConfig = { ...DEFAULT_GRID, cellWidth: TERRAIN_CELL, cellHeight: TERRAIN_CELL, originX: 0, originY: 0, rotationDeg: 0 };
/** Four biomes: as many as a map's palette holds (E-88). */
export const TERRAIN_PALETTE: readonly TerrainBiome[] = ['temperate', 'desert', 'winter', 'swamp'];

const STACK = 'map';
const c = (x: number, y: number): Point => ({ x: x * TERRAIN_CELL, y: y * TERRAIN_CELL });

/** A rough polygon around (cx, cy) of rx × ry cells, `corners` points, irregular by a fixed pattern. */
function blob(cx: number, cy: number, rx: number, ry: number, corners = 12): Point[] {
  return Array.from({ length: corners }, (_, i) => {
    const a = (i / corners) * Math.PI * 2;
    const k = 1 + 0.12 * Math.sin(i * 2.7 + cx);
    return c(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
  });
}

/** What each quadrant puts on top of its plateaus, so their cliffs show different materials (`cliffMaterial.ts`). */
const QUADRANTS: readonly { biome: TerrainBiome; ox: number; oy: number; onMiddle: GroundClass; onHigh: GroundClass }[] = [
  { biome: 'temperate', ox: 0, oy: 0, onMiddle: 'rock', onHigh: 'earth' },
  { biome: 'desert', ox: 48, oy: 0, onMiddle: 'earth', onHigh: 'rock' },
  { biome: 'winter', ox: 0, oy: 48, onMiddle: 'snow', onHigh: 'earth' },
  { biome: 'swamp', ox: 48, oy: 48, onMiddle: 'rock', onHigh: 'grass' },
];

/** The terrain of the scene, built with the Map Forge's own tools. */
export function benchTerrain(): TerrainState {
  let t = emptyTerrain(TERRAIN_PALETTE);
  const ground = (path: Point[], size: number, cls: GroundClass) => (t = paintGround(t, STACK, brushWeights(path, size, 0.3, TERRAIN_GRID), cls));
  for (const q of QUADRANTS) {
    const x = (dx: number) => q.ox + dx;
    const y = (dy: number) => q.oy + dy;
    if (q.biome !== TERRAIN_PALETTE[0]) t = paintBiome(t, STACK, brushCells([c(x(24), y(24))], 64, 0.25, TERRAIN_GRID), q.biome) ?? t;
    // A low plateau with a paved top (a built wall) and a ramp on one side.
    t = applyStroke(t, STACK, lassoPoints(blob(x(11), y(11), 7, 5), TERRAIN_GRID), 'raise', 1);
    ground([c(x(5), y(11)), c(x(17), y(11))], 12, 'paving');
    t = paintSlope(t, STACK, brushWeights([c(x(18), y(10)), c(x(18), y(13))], 2.5, 0.3, TERRAIN_GRID), false);
    // A middle plateau (20 ft) with the quadrant's class on top.
    t = applyStroke(t, STACK, lassoPoints(blob(x(33), y(12), 8, 6), TERRAIN_GRID), 'raise', 2);
    ground([c(x(26), y(12)), c(x(40), y(12))], 14, q.onMiddle);
    // A high plateau (40 ft) with a terrace, half of its top another class.
    t = applyStroke(t, STACK, lassoPoints(blob(x(20), y(34), 11, 7, 16), TERRAIN_GRID), 'raise', 4);
    t = applyStroke(t, STACK, lassoPoints(blob(x(22), y(34), 5, 3), TERRAIN_GRID), 'raise', 1);
    ground([c(x(8), y(30)), c(x(16), y(38))], 10, q.onHigh);
    // A hill, a steep gully (erosion edges) and some loose ground below.
    t = paintRelief(t, STACK, brushWeights([c(x(39), y(36))], 9, 1, TERRAIN_GRID), 'raise', { amountFt: 9, strength: 1, startFt: 0 });
    t = paintRelief(t, STACK, brushWeights([c(x(36), y(40)), c(x(44), y(44))], 2, 0.2, TERRAIN_GRID), 'lower', { amountFt: 6, strength: 1, startFt: 0 });
    ground([c(x(4), y(24)), c(x(12), y(26))], 5, 'gravel');
  }
  // Water (E-93): a lake in a basin below the middle plateau, a brook running off the plateau into it.
  t = paintRelief(t, STACK, brushWeights([c(37, 23)], 7, 0.8, TERRAIN_GRID), 'lower', { amountFt: 7, strength: 1, startFt: 0 });
  t = paintWater(t, STACK, brushWeights([c(37, 23)], 5.5, 0.2, TERRAIN_GRID), false);
  t = paintWater(t, STACK, brushWeights([c(34, 10), c(35, 14), c(36.5, 18), c(37, 21)], 1.1, 0.2, TERRAIN_GRID), false);
  // A ridge of rock down the middle with a dungeon in it (E-92): built halls joined by a built
  // corridor, a cave passage to a round cave.
  const room = (shape: 'rect' | 'circle', a: Point, b: Point, style: 'cave' | 'built') => (t = applyRock(t, STACK, roomPoints(shape, [a, b], TERRAIN_GRID), 'carve', style));
  t = applyRock(t, STACK, roomPoints('rect', [c(42, 3), c(55, 93)], TERRAIN_GRID), 'fill', 'built');
  room('rect', c(44, 8), c(53, 16), 'built');
  room('rect', c(45, 30), c(52, 38), 'built');
  room('rect', c(48, 38), c(49, 56), 'built');
  t = applyRock(t, STACK, brushPoints([c(48.5, 16.5), c(47, 21), c(49.5, 25), c(48.5, 30)], 'round', 1.6, TERRAIN_GRID, false), 'carve', 'cave');
  room('circle', c(48.5, 62), c(52.5, 62), 'cave');
  room('rect', c(48, 56), c(49, 59), 'cave');
  return t;
}

/**
 * The mood the bench draws under (E-97): night, rain, haze and clouds – all moving, the worst case
 * of the mood pass, the atmosphere and the rain on the water.
 */
export const BENCH_MOOD: Mood = { timeOfDay: 'night', weather: 'rain', haze: 0.4, clouds: 0.6 };

/** A drawing layer with its own raster (E-58, E-96): "Damm gebrochen", shown on in the bench. */
export const BENCH_LAYER = 'dam';

/**
 * The layer "Damm gebrochen" (E-96): painted as the Map Forge paints into a layer – on the terrain
 * with the layer on top, what changes kept as its patches. The middle plateau's lake spills: its
 * basin deepens and floods to the south, and a gap is cut into the plateau's edge.
 */
export function benchLayer(t: TerrainState): TerrainState {
  const view = layerView(t, STACK, BENCH_LAYER, []);
  let next = paintRelief(view, STACK, brushWeights([c(37, 23), c(37, 29), c(36, 34)], 4, 0.6, TERRAIN_GRID), 'lower', { amountFt: 5, strength: 1, startFt: 0 });
  next = paintWater(next, STACK, brushWeights([c(37, 23), c(37, 28), c(36, 33)], 3.5, 0.25, TERRAIN_GRID), false);
  next = applyStroke(next, STACK, brushPoints([c(30, 17), c(33, 18)], 'round', 1.5, TERRAIN_GRID, false), 'lower', 1);
  return writeLayer(t, STACK, BENCH_LAYER, view, next);
}

/** The underground's storey (E-62, A.8): its own stack of the terrain. */
export const UNDERGROUND = 'cave';

/**
 * An underground below the map (E-62, A.8), shown through it – the worst case on the TV: a cave
 * passage winding across the whole map with caves on it, and built halls off it, so its outline is
 * long and the whole map shows around it, darkened. Carved into stack `UNDERGROUND` of `t`.
 */
export function benchUnderground(t: TerrainState): TerrainState {
  const c = (x: number, y: number): Point => ({ x: x * TERRAIN_CELL, y: y * TERRAIN_CELL });
  let u = applyRock(t, UNDERGROUND, brushPoints([c(6, 72), c(18, 66), c(30, 74), c(44, 68), c(58, 76), c(72, 66), c(88, 72)], 'round', 1.8, TERRAIN_GRID, false), 'carve', 'cave');
  for (const [x, y, r] of [[12, 69, 4], [36, 71, 5], [64, 72, 4], [84, 70, 5]] as const) u = applyRock(u, UNDERGROUND, roomPoints('circle', [c(x, y), c(x + r, y)], TERRAIN_GRID), 'carve', 'cave');
  for (const [x, y] of [[24, 78], [50, 58], [76, 80]] as const) {
    u = applyRock(u, UNDERGROUND, roomPoints('rect', [c(x, y), c(x + 8, y + 6)], TERRAIN_GRID), 'carve', 'built');
    u = applyRock(u, UNDERGROUND, roomPoints('rect', [c(x + 3.5, y < 70 ? y + 6 : y - 4), c(x + 4.5, y < 70 ? y + 10 : y)], TERRAIN_GRID), 'carve', 'built');
  }
  return u;
}

/** Fog as play leaves it on a large map: most explored, a few regions still dark, a hidden room inside. */
export function terrainFog(): BenchArea[] {
  const rect = (x: number, y: number, w: number, h: number): [number, number][] => [
    [x * TERRAIN_CELL, y * TERRAIN_CELL],
    [(x + w) * TERRAIN_CELL, y * TERRAIN_CELL],
    [(x + w) * TERRAIN_CELL, (y + h) * TERRAIN_CELL],
    [x * TERRAIN_CELL, (y + h) * TERRAIN_CELL],
  ];
  return [
    { outer: rect(0, 0, 70, 60), holes: [rect(30, 20, 6, 5)] },
    { outer: rect(70, 0, 26, 40), holes: [] },
    { outer: rect(0, 60, 51, 36), holes: [] },
    { outer: rect(50, 50, 46, 46), holes: [rect(80, 82, 8, 6)] },
  ];
}

/** 20 tokens round the middle of the map. */
export function terrainTokens(): TokenShape[] {
  return Array.from({ length: 20 }, (_, i) => {
    const cells = i === 0 ? 3 : i < 3 ? 2 : 1;
    return {
      id: `terrain-${String(i)}`,
      name: `T${String(i + 1)}`,
      x: (40 + (i % 5) * 4) * TERRAIN_CELL,
      y: (40 + Math.floor(i / 5) * 4) * TERRAIN_CELL,
      width: cells * TERRAIN_CELL,
      height: cells * TERRAIN_CELL,
      ...(i === 0 && { active: true }),
    };
  });
}

/** How long one camera cycle takes, in milliseconds. */
export const TERRAIN_CYCLE_MS = 24_000;

/**
 * The camera at `ms` for a view of `view` CSS pixels: the whole map fitted (far out: the baked
 * blocks), then zoomed in up to 6× on a point that wanders across the map and back.
 */
export function terrainCamera(ms: number, view: Size): Camera {
  const fitted = fitCamera(TERRAIN_MAP, view, 0);
  const phase = (ms % TERRAIN_CYCLE_MS) / TERRAIN_CYCLE_MS;
  const wave = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
  const anchor = {
    x: view.width * (0.3 + 0.4 * phase),
    y: view.height * (0.4 + 0.25 * Math.sin(phase * 2 * Math.PI)),
  };
  return zoomAt(fitted, 1 + 5 * wave, anchor, view);
}
