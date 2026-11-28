// The scenes of the image comparisons (DC-126, E-91): fixed terrain the real renderer draws the same
// every time – no animation, no time, no randomness – so a picture that changes shows a change in
// how the terrain is drawn. Developer tool: its text is English on purpose.
import { DEFAULT_GRID, type GridConfig } from '../core/grid';
import type { Point } from '../core/geometry';
import type { RockLook, TerrainBiome } from '../core/build/terrainKeys';
import { applyRock, roomPoints } from '../core/build/terrain/rock';
import type { WallLine } from '../core/build/intent';
import { WALL_LINE_LOOKS } from '../core/build/wallLines';
import { brushPoints } from '../core/build/terrain/stepTool';
import { emptyTerrain, type TerrainState } from '../core/build/terrain/state';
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
  /** Rock (E-92): untouched ground is rock, and how it looks; none: open ground. */
  readonly rock?: { readonly look: RockLook };
  /** Wall lines (E-92). */
  readonly wallLines?: readonly WallLine[];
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
  // Wall lines (E-92): every style, a castle wall with towers.
  'wall-lines': () => ({ ...small(plateaus('temperate', null)), wallLines: wallLines() }),
  'wall-lines-close': () => ({ terrain: emptyTerrain(['temperate']), grid: GRID, map: SMALL, camera: { centerX: 4.5 * CELL, centerY: 4.6 * CELL, zoom: 512 / (7.5 * CELL), rotation: 0 }, wallLines: wallLines() }),
  'castle-close': () => ({ terrain: emptyTerrain(['temperate']), grid: GRID, map: SMALL, camera: { centerX: 11 * CELL, centerY: 4.5 * CELL, zoom: 512 / (7 * CELL), rotation: 0 }, wallLines: wallLines() }),
  // The bench map far out: drawn from baked blocks.
  'bench-far': () => ({ terrain: benchTerrain(), grid: TERRAIN_GRID, map: TERRAIN_MAP, camera: fitCamera(TERRAIN_MAP, VISUAL_VIEW, 0) }),
};
