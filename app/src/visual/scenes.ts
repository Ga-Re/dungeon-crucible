// The scenes of the image comparisons (DC-126, E-91): fixed terrain the real renderer draws the same
// every time – no animation, no time, no randomness – so a picture that changes shows a change in
// how the terrain is drawn. Developer tool: its text is English on purpose.
import type { Mood } from '../core/build/intent';
import { DEFAULT_GRID, type GridConfig } from '../core/grid';
import type { Point } from '../core/geometry';
import type { RockLook, TerrainBiome, WaterKind } from '../core/build/terrainKeys';
import { applyRock, roomPoints } from '../core/build/terrain/rock';
import type { FloorChoice } from '../core/build/floors';
import { findRooms } from '../core/build/rooms';
import type { Opening, WallLine } from '../core/build/intent';
import { WALL_LINE_LOOKS } from '../core/build/wallLines';
import { brushPoints } from '../core/build/terrain/stepTool';
import { emptyTerrain, shownStack, type TerrainState } from '../core/build/terrain/state';
import { paintWater } from '../core/build/terrain/water';
import { pathPlazas, samplePath } from '../core/build/paths';
import type { PathShape } from '../render/pixi/pathLayer';
import type { CrossingShape } from '../render/pixi/crossingLayer';
import { applyStroke, lassoPoints } from '../core/build/terrain/stepTool';
import { brushWeights, paintGround, type GroundClass } from '../core/build/terrain/groundTool';
import { paintRelief, paintSlope } from '../core/build/terrain/heightTool';
import { benchTerrain, TERRAIN_GRID, TERRAIN_MAP } from '../bench/bench-terrain';
import type { Camera, Size } from '../render/pixi/camera';
import { fitCamera } from '../render/pixi/camera';

/** Size of every picture (CSS px at resolution 1). */
export const VISUAL_VIEW: Size = { width: 512, height: 512 };

export interface VisualScene {
  readonly terrain: TerrainState;
  readonly grid: GridConfig;
  readonly map: Size;
  readonly camera: Camera;
  /** Rock (E-92): untouched ground is rock, and how it looks; `void`: a storey's (shown only behind walls); none: open ground. */
  readonly rock?: { readonly look: RockLook; readonly void?: boolean };
  /** Rooms' own floors (E-92). */
  readonly floors?: readonly FloorChoice[];
  /** Wall lines and openings (E-92), with the openings' state (`<id>` open, `<id>:found`). */
  readonly wallLines?: readonly WallLine[];
  readonly openings?: readonly Opening[];
  readonly openingState?: Readonly<Record<string, boolean>>;
  /** Paths (E-95): sampled, with plazas. */
  readonly paths?: readonly PathShape[];
  readonly plazas?: readonly { x: number; y: number; r: number }[];
  /** Crossings (E-95): fitted. */
  readonly crossings?: readonly CrossingShape[];
  /** The density brush's areas (E-94). */
  readonly scatterAreas?: { readonly density: readonly { readonly shape: readonly { outer: [number, number][]; holes: [number, number][][] }[]; readonly group?: string; readonly factor: number }[]; readonly reseeds: readonly { readonly shape: readonly { outer: [number, number][]; holes: [number, number][][] }[]; readonly seed: number }[] };
  /** Cave mouths (E-94): entrances at cliffs, map px. */
  readonly caveMouths?: readonly { readonly x: number; readonly y: number; readonly width: number }[];
  /** Kinds of water bodies set by hand (E-93): map px. */
  readonly waterSettings?: readonly { readonly x: number; readonly y: number; readonly kind?: WaterKind; readonly levelFt?: number }[];
  /** Arrows for the flow on flat ground (E-93): map px, degrees. */
  readonly flowHints?: readonly { readonly x: number; readonly y: number; readonly angle: number }[];
  /** The mood (E-97): drawn still (clouds, haze and drops at one moment). */
  readonly mood?: Mood;
}

const CELL = 70;
const GRID: GridConfig = { ...DEFAULT_GRID, cellWidth: CELL, cellHeight: CELL, originX: 0, originY: 0, rotationDeg: 0 };
const SMALL: Size = { width: 14 * CELL, height: 14 * CELL };
const c = (x: number, y: number): Point => ({ x: x * CELL, y: y * CELL });
const poly = (pts: [number, number][]) => lassoPoints(pts.map(([x, y]) => c(x, y)), GRID);

/** Plateaus of 10, 20 and 40 ft in `biome`, `cls` painted over the whole map (null: Auto). */
function plateaus(biome: TerrainBiome, cls: GroundClass | null): TerrainState {
  let t = emptyTerrain([biome]);
  t = applyStroke(t, 'map', poly([[1, 1], [3, 0.8], [5.2, 1.2], [5.5, 3], [5, 5.2], [2.5, 5.4], [1, 4.5]]), 'raise', 1);
  t = applyStroke(t, 'map', poly([[8, 1], [11, 0.7], [13.2, 1.5], [13, 4], [11.5, 5.5], [8.5, 5.2], [7.8, 3]]), 'raise', 2);
  t = applyStroke(t, 'map', poly([[1.5, 8], [5, 7.6], [9, 8.2], [12.5, 8], [13, 10.5], [10, 12], [6, 11.6], [2, 12.2], [1.2, 10]]), 'raise', 4);
  if (cls) t = paintGround(t, 'map', brushWeights([c(0, 7), c(14, 7)], 30, 0.1, GRID), cls);
  return t;
}

/** A plateau with a ramp, a higher block casting shadow, a hill, a gully with erosion edges. */
function heights(): TerrainState {
  let t = emptyTerrain(['temperate']);
  t = applyStroke(t, 'map', poly([[1, 1], [7, 1], [7, 6], [1, 6]]), 'raise', 1);
  t = paintSlope(t, 'map', brushWeights([c(7, 2.5), c(7, 4.5)], 2.5, 0.3, GRID), false);
  t = applyStroke(t, 'map', poly([[9, 1], [12, 1], [12, 4], [9, 4]]), 'raise', 2);
  t = paintRelief(t, 'map', brushWeights([c(4, 10)], 6, 1, GRID), 'raise', { amountFt: 8, strength: 1, startFt: 0 });
  t = paintRelief(t, 'map', brushWeights([c(9, 8), c(12, 12)], 2, 0.2, GRID), 'lower', { amountFt: 6, strength: 1, startFt: 0 });
  return t;
}

/** Water (E-93): a lake in a basin of fine height, deepest in its middle; a brook down a hill. */
function waters(): TerrainState {
  let t = emptyTerrain(['temperate']);
  t = paintRelief(t, 'map', brushWeights([c(4.5, 5)], 7, 0.8, GRID), 'lower', { amountFt: 8, strength: 1, startFt: 0 });
  t = paintWater(t, 'map', brushWeights([c(4.5, 5)], 5.4, 0.15, GRID), false);
  t = paintRelief(t, 'map', brushWeights([c(11, 4)], 7, 1, GRID), 'raise', { amountFt: 10, strength: 1, startFt: 0 });
  t = paintWater(t, 'map', brushWeights([c(11.2, 2.6), c(11, 4.5), c(10, 6.5), c(10.5, 9), c(9.5, 12)], 0.9, 0.2, GRID), false);
  return t;
}

/** Waterfalls (E-93): a brook off a 20 ft plateau into a pool, a wide fall off a 10 ft terrace into the flat river below. */
function falls(): TerrainState {
  let t = emptyTerrain(['temperate']);
  t = applyStroke(t, 'map', poly([[0, 0], [14, 0], [14, 4], [0, 4]]), 'raise', 1);
  t = applyStroke(t, 'map', poly([[0, 0], [7, 0], [7, 2.5], [0, 2.5]]), 'raise', 2);
  // The pool under the high fall: a hollow of fine height.
  t = paintRelief(t, 'map', brushWeights([c(4, 6)], 3.5, 0.8, GRID), 'lower', { amountFt: 5, strength: 1, startFt: 0 });
  t = paintWater(t, 'map', brushWeights([c(3.5, 0), c(4, 2), c(4, 4.2)], 1, 0.2, GRID), false);
  t = paintWater(t, 'map', brushWeights([c(4, 6)], 2.8, 0.2, GRID), false);
  // A wide brook over the terrace's edge into the river.
  t = paintWater(t, 'map', brushWeights([c(10.5, 0), c(10.5, 4.3)], 1.6, 0.2, GRID), false);
  t = paintWater(t, 'map', brushWeights([c(0, 10), c(14, 10)], 1.5, 0.2, GRID), false);
  return t;
}

/** Ponds (E-93): six hollows of fine height filled with water, each to be set to a kind. */
function ponds(biome: TerrainBiome = 'temperate'): TerrainState {
  let t = emptyTerrain([biome]);
  for (const [x, y] of PONDS) {
    t = paintRelief(t, 'map', brushWeights([c(x, y)], 4, 0.8, GRID), 'lower', { amountFt: 5, strength: 1, startFt: 0 });
    t = paintWater(t, 'map', brushWeights([c(x, y)], 3, 0.2, GRID), false);
  }
  return t;
}
const PONDS = [[3, 3.5], [7, 3.5], [11, 3.5], [3, 10], [7, 10], [11, 10]] as const;
const KINDS: WaterKind[] = ['clear', 'murky', 'bog', 'frozen', 'dry', 'clear'];

/** Paths (E-95): each kind once, a trail ending on the track (a plaza). */
function pathScene(): VisualScene {
  const node = (x: number, y: number, ox = 0, oy = 0) => ({ x: x * CELL, y: y * CELL, inX: -ox * CELL, inY: -oy * CELL, outX: ox * CELL, outY: oy * CELL });
  const mk = (kind: 'trail' | 'track' | 'cobblestone' | 'flagstone' | 'boardwalk', w: number, nodes: ReturnType<typeof node>[]) => ({ kind, width: w * CELL, points: samplePath({ width: w * CELL, nodes }, CELL * 0.25) });
  const paths = [
    mk('track', 1.6, [node(0, 3), node(7, 2.5, 2, 0), node(14, 3.5)]),
    mk('trail', 0.9, [node(6, 13), node(6.5, 8, 0, -1.5), node(7, 2.7)]),
    mk('cobblestone', 1.5, [node(0, 6.5), node(14, 6.5)]),
    mk('flagstone', 0.9, [node(10, 13), node(10.5, 10, 0.5, -1), node(10, 7.3)]),
    mk('boardwalk', 1.2, [node(1, 10), node(4.5, 10)]),
  ];
  return { ...small(emptyTerrain(['temperate'])), paths, plazas: pathPlazas(paths, CELL * 0.5) };
}

/**
 * Crossings (E-95): a terrace of 10 ft along the top, a river across the middle; three paths come
 * down – cobbled (stone stairs, stone bridge), a track (ramp, wooden bridge), a narrow trail
 * (ladder, ford) – and a jetty runs into the river.
 */
function crossingScene(): VisualScene {
  let t = emptyTerrain(['temperate']);
  t = applyStroke(t, 'map', poly([[-1, -1], [15, -1], [15, 5], [-1, 5]]), 'raise', 1);
  t = paintWater(t, 'map', brushWeights([c(-1, 10), c(15, 10)], 3.2, 0.2, GRID), false);
  const line = (kind: 'trail' | 'track' | 'cobblestone' | 'boardwalk', w: number, x: number) => ({ kind, width: w * CELL, points: samplePath({ width: w * CELL, nodes: [{ x: x * CELL, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 }, { x: x * CELL, y: 14 * CELL, inX: 0, inY: 0, outX: 0, outY: 0 }] }, CELL * 0.25) });
  const cross = (kind: CrossingShape['kind'], style: string | undefined, w: number, x: number, y0: number, y1: number): CrossingShape => ({ kind, ...(style ? { style } : {}), width: w * CELL, points: [{ x: x * CELL, y: y0 * CELL, w: w * CELL, d: 0 }, { x: x * CELL, y: y1 * CELL, w: w * CELL, d: Math.abs(y1 - y0) * CELL }] });
  return {
    ...small(t),
    paths: [line('cobblestone', 1.2, 2.5), line('track', 1.5, 6.5), line('trail', 0.45, 10.5)],
    crossings: [
      cross('stairs', 'stone', 1.2, 2.5, 5.7, 4.65),
      cross('ramp', 'track', 1.5, 6.5, 5.7, 4.65),
      cross('ladder', undefined, 0.45, 10.5, 5.7, 4.65),
      cross('bridge', 'stone', 1.2, 2.5, 8, 12),
      cross('bridge', 'wood', 1.5, 6.5, 8, 12),
      cross('ford', undefined, 1, 10.5, 8.2, 11.8),
      cross('jetty', undefined, 1, 13, 7.6, 9.8),
    ],
  };
}

/** The river of `falls` steered to the right on flat ground (E-93). */
const FLOW_RIGHT = [{ x: 2 * CELL, y: 10 * CELL, angle: 0 }, { x: 12 * CELL, y: 10 * CELL, angle: 0 }];

/** A dungeon in rock: a built hall, a slanted built room joined to it, a winding cave passage to a round cave. */
function dungeon(): TerrainState {
  let t = emptyTerrain(['dungeon']);
  t = applyRock(t, 'map', roomPoints('rect', [c(1, 1), c(6, 5)], GRID), 'carve', 'built');
  t = applyRock(t, 'map', roomPoints('polygon', [c(1, 7), c(7, 7), c(1, 12.5)], GRID), 'carve', 'built');
  t = applyRock(t, 'map', roomPoints('rect', [c(2, 5), c(3, 7)], GRID), 'carve', 'built');
  t = applyRock(t, 'map', brushPoints([c(6.5, 3), c(8.5, 2.5), c(10, 3.8), c(10.5, 6)], 'round', 1.4, GRID, false), 'carve', 'cave');
  t = applyRock(t, 'map', roomPoints('circle', [c(10.5, 9), c(13, 9)], GRID), 'carve', 'cave');
  return t;
}

/** One line of every style, a castle wall round a corner, and thin walls inside a carved room. */
function wallLines(): WallLine[] {
  const styles = ['stone', 'brick', 'wood', 'palisade', 'fence', 'drystone', 'hedge'] as const;
  const at = (pts: [number, number][]) => pts.map(([x, y]) => c(x, y));
  return [
    ...styles.map((style, i): WallLine => ({ id: `wl-${style}`, points: at([[1, 1 + i * 1.2], [6, 1 + i * 1.2], [7.5, 2 + i * 1.2]]), closed: false, style, thickness: WALL_LINE_LOOKS[style].thickness, seed: i })),
    { id: 'wl-castle', points: at([[9, 1.5], [12.5, 1.5], [12.5, 7], [9.5, 10]]), closed: false, style: 'stone', thickness: WALL_LINE_LOOKS.stone.thickness, fortified: true, seed: 9 },
    { id: 'wl-inner', points: at([[2, 10], [2, 12.5], [6, 12.5]]), closed: false, style: 'stone', thickness: WALL_LINE_LOOKS.stone.thickness, seed: 10 },
  ];
}

/** A hall carved out of the rock with a corridor; the openings' walls run inside it. */
function openingsRock(): TerrainState {
  let t = emptyTerrain(['dungeon']);
  t = applyRock(t, 'map', roomPoints('rect', [c(1, 1), c(13, 10)], GRID), 'carve', 'built');
  t = applyRock(t, 'map', roomPoints('rect', [c(5, 10), c(7, 13)], GRID), 'carve', 'built');
  return t;
}

function openingWalls(): WallLine[] {
  const at = (pts: [number, number][]) => pts.map(([x, y]) => c(x, y));
  return [
    { id: 'wl-a', points: at([[1, 4], [13, 4]]), closed: false, style: 'stone', thickness: WALL_LINE_LOOKS.stone.thickness, seed: 1 },
    { id: 'wl-b', points: at([[1, 7], [13, 7]]), closed: false, style: 'stone', thickness: WALL_LINE_LOOKS.stone.thickness, seed: 2 },
  ];
}

function openingsAll(): Opening[] {
  const o = (id: string, wall: string | undefined, x: number, y: number, kind: Opening['kind'], width: number, extra: Partial<Opening> = {}): Opening => ({ id, ...(wall ? { wall } : {}), x: x * CELL, y: y * CELL, width: width * CELL, kind, secret: false, ...extra });
  return [
    o('op-door', 'wl-a', 2.5, 4, 'door', 1),
    o('op-door-open', 'wl-a', 4.5, 4, 'door', 1, { opensTo: 'right' }),
    o('op-iron', 'wl-a', 6.5, 4, 'door', 1, { material: 'iron' }),
    o('op-double', 'wl-a', 9.5, 4, 'double-door', 2),
    o('op-portcullis', 'wl-b', 3, 7, 'portcullis', 2),
    o('op-window', 'wl-b', 6, 7, 'window', 1),
    o('op-slit', 'wl-b', 7.75, 7, 'arrow-slit', 0.25),
    o('op-arch', 'wl-b', 9.5, 7, 'archway', 1.5),
    o('op-breach', 'wl-b', 11.75, 7, 'breach', 1.5),
    o('op-passage', undefined, 6, 11.5, 'door', 1),
  ];
}

/** The dungeon with floorboards in its square hall (closed at the corridor and the cave passage), the room at (3, 3). */
function woodHall(): VisualScene {
  const terrain = dungeon();
  const barriers = [{ x1: 2 * CELL, y1: 5 * CELL, x2: 3 * CELL, y2: 5 * CELL }, { x1: 6 * CELL, y1: 1.5 * CELL, x2: 6 * CELL, y2: 4.5 * CELL }];
  const rooms = findRooms({ source: { blocks: shownStack(terrain, 'map', []), missingIsUnknown: false }, rockGround: true, grid: GRID, area: { x: 0, y: 0, ...SMALL }, barriers });
  const hall = rooms.at(c(3, 3))!;
  return { ...small(terrain), rock: { look: 'rock' }, floors: [{ kind: 'wood', polygons: hall.outline, along: 'x' }] };
}

const small = (terrain: TerrainState): VisualScene => ({ terrain, grid: GRID, map: SMALL, camera: fitCamera(SMALL, VISUAL_VIEW, 0) });

/** The scenes by name; each builds its terrain when asked. */
export const VISUAL_SCENES: Record<string, () => VisualScene> = {
  'sandstone-heights': () => small(plateaus('temperate', null)),
  'granite-ice': () => small(plateaus('winter', 'snow')),
  'clay': () => small(plateaus('desert', 'earth')),
  'built-walls': () => small(plateaus('swamp', 'paving')),
  'slope-shade-erosion': () => small(heights()),
  // Rock (E-92) in its three looks.
  'rock-dungeon': () => ({ ...small(dungeon()), rock: { look: 'rock' } }),
  'rock-black': () => ({ ...small(dungeon()), rock: { look: 'black' } }),
  // Close: where the built hall meets the cave passage, the crown and the cave face.
  'rock-close': () => ({ terrain: dungeon(), grid: GRID, map: SMALL, camera: { centerX: 6.5 * CELL, centerY: 3.5 * CELL, zoom: 512 / (4 * CELL), rotation: 0 }, rock: { look: 'rock' } }),
  // Floors (E-92): boards in the square hall, slabs elsewhere; the same as a storey, untouched shown only behind the walls.
  'floors': () => woodHall(),
  'floors-storey': () => ({ ...woodHall(), rock: { look: 'rock', void: true } }),
  // Water (E-93): a lake and a brook; close on the lake's shore.
  'water': () => small(waters()),
  'water-close': () => ({ terrain: waters(), grid: GRID, map: SMALL, camera: { centerX: 6 * CELL, centerY: 4 * CELL, zoom: 512 / (4 * CELL), rotation: 0 } }),
  // Waterfalls and flow (E-93): close on the high fall and its pool; the wide fall into a river steered by arrows.
  'waterfall': () => ({ terrain: falls(), grid: GRID, map: SMALL, camera: { centerX: 4.5 * CELL, centerY: 4 * CELL, zoom: 512 / (6 * CELL), rotation: 0 } }),
  'waterfall-close': () => ({ terrain: falls(), grid: GRID, map: SMALL, camera: { centerX: 4 * CELL, centerY: 3 * CELL, zoom: 512 / (2.5 * CELL), rotation: 0 } }),
  'waterfall-foot': () => ({ terrain: falls(), grid: GRID, map: SMALL, camera: { centerX: 4 * CELL, centerY: 2.9 * CELL, zoom: 512 / (1.2 * CELL), rotation: 0 } }),
  'water-flow': () => ({ ...small(falls()), flowHints: FLOW_RIGHT }),
  'water-flow-close': () => ({ ...small(falls()), flowHints: FLOW_RIGHT, camera: { centerX: 7 * CELL, centerY: 10 * CELL, zoom: 512 / (4 * CELL), rotation: 0 } }),
  // Kinds of water (E-93): clear, murky, bog; frozen, dried up, clear again; in Winter the clear ones freeze by themselves.
  'water-kinds': () => ({ ...small(ponds()), waterSettings: PONDS.map(([x, y], i) => ({ x: x * CELL, y: y * CELL, kind: KINDS[i]! })) }),
  'water-winter': () => small(ponds('winter')),
  // What the rules scatter in Gemäßigt (E-94): a meadow with a pond and a hill, far and at play zoom.
  'cliff-plants': () => ({ terrain: plateaus('temperate', null), grid: GRID, map: SMALL, camera: { centerX: 4 * CELL, centerY: 7 * CELL, zoom: 512 / (5 * CELL), rotation: 0 } }),
  // A cave mouth (E-94) where an entrance meets the 40 ft plateau's southern cliff.
  'cave-mouth': () => ({ terrain: plateaus('temperate', null), grid: GRID, map: SMALL, camera: { centerX: 6 * CELL, centerY: 12 * CELL, zoom: 512 / (5 * CELL), rotation: 0 }, caveMouths: [{ x: 6 * CELL, y: 11.9 * CELL, width: 1.6 * CELL }] }),
  'paths': () => pathScene(),
  'crossings': () => crossingScene(),
  'crossings-close': () => ({ ...crossingScene(), camera: { centerX: 4.5 * CELL, centerY: 7 * CELL, zoom: 512 / (6 * CELL), rotation: 0 } }),
  'paths-close': () => ({ ...pathScene(), camera: { centerX: 7 * CELL, centerY: 4.5 * CELL, zoom: 512 / (5 * CELL), rotation: 0 } }),
  'meadow': () => small(waters()),
  'meadow-close': () => ({ terrain: waters(), grid: GRID, map: SMALL, camera: { centerX: 7 * CELL, centerY: 9 * CELL, zoom: 512 / (6 * CELL), rotation: 0 } }),
  // The mood (E-97) over the meadow with its water.
  'mood-morning': () => ({ ...small(waters()), mood: { timeOfDay: 'morning' } }),
  'mood-evening': () => ({ ...small(waters()), mood: { timeOfDay: 'evening' } }),
  'mood-night': () => ({ ...small(waters()), mood: { timeOfDay: 'night' } }),
  'mood-rain': () => ({ ...small(waters()), mood: { weather: 'rain', clouds: 0.7, haze: 0.3 } }),
  'mood-snow': () => ({ ...small(waters()), mood: { season: 'winter', weather: 'snow' } }),
  'mood-autumn': () => ({ ...small(waters()), mood: { season: 'autumn' } }),
  // Wall lines (E-92): every style, a castle wall with towers.
  'wall-lines': () => ({ ...small(plateaus('temperate', null)), wallLines: wallLines() }),
  'wall-lines-close': () => ({ terrain: emptyTerrain(['temperate']), grid: GRID, map: SMALL, camera: { centerX: 4.5 * CELL, centerY: 4.6 * CELL, zoom: 512 / (7.5 * CELL), rotation: 0 }, wallLines: wallLines() }),
  // Openings (E-92): every kind in a wall, doors open and shut, a door across a passage in the rock.
  'openings': () => ({ terrain: openingsRock(), grid: GRID, map: SMALL, camera: fitCamera(SMALL, VISUAL_VIEW, 0), rock: { look: 'rock' }, wallLines: openingWalls(), openings: openingsAll(), openingState: { 'op-door-open': true, 'op-double': true } }),
  'openings-doors': () => ({ ...VISUAL_SCENES['openings']!(), camera: { centerX: 6 * CELL, centerY: 4 * CELL, zoom: 512 / (8 * CELL), rotation: 0 } }),
  'openings-more': () => ({ ...VISUAL_SCENES['openings']!(), camera: { centerX: 7.5 * CELL, centerY: 7 * CELL, zoom: 512 / (8 * CELL), rotation: 0 } }),
  'castle-close': () => ({ terrain: emptyTerrain(['temperate']), grid: GRID, map: SMALL, camera: { centerX: 11 * CELL, centerY: 4.5 * CELL, zoom: 512 / (7 * CELL), rotation: 0 }, wallLines: wallLines() }),
  // The bench map close on its lake and the brook off the plateau (E-93).
  'bench-water': () => ({ terrain: benchTerrain(), grid: TERRAIN_GRID, map: TERRAIN_MAP, camera: { centerX: 36 * TERRAIN_GRID.cellWidth, centerY: 18 * TERRAIN_GRID.cellWidth, zoom: 512 / (14 * TERRAIN_GRID.cellWidth), rotation: 0 } }),
  // The bench map far out: drawn from baked blocks.
  'bench-far': () => ({ terrain: benchTerrain(), grid: TERRAIN_GRID, map: TERRAIN_MAP, camera: fitCamera(TERRAIN_MAP, VISUAL_VIEW, 0) }),
};
