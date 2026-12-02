// The benchmark's second scene (DC-183): a player character dragged across a 4K map that is already
// widely explored – what costs with every step while a figure moves: its sight, what is remembered
// of it, and the fog, memory and light the TV sets anew. Pure data and maths, as `bench-scene.ts`:
// the benchmark page draws it with the real renderer, the tests check its shape.
import { emptyScene } from '../core/emptyScene';
import { clearArea, openArea, rememberOnTheWay, rememberSeen } from '../core/fogModel';
import type { Polygon } from '../core/poly/types';
import type { Scene, Wall } from '../core/scene';
import { litSources, updateVision, visiblePolygons, type LitSource } from '../core/vision';
import { BENCH_CELL, BENCH_MAP } from './bench-scene';

/** Pillars every this many cells: plenty of corners for sight to break on. */
const PILLAR_EVERY = 3;
/** Segments of the ragged ring round the map, as a cave's traced edge has them. */
const RING_SEGMENTS = 600;
/** How far the figure moves per step, in map pixels: a brisk drag at 60 steps a second. */
const STEP_PX = 14;
/** Steps walked before measuring, remembered along the way: the map is widely explored by then. */
export const DRAG_EXPLORE_STEPS = 900;
/** Of those, every this many is worked out (sight reaches much further than a step). */
export const DRAG_EXPLORE_STRIDE = 6;

const PC = 'bench-pc';

/** Pillars on a grid and a ragged ring round the map: ~800 short walls. */
export function benchDragWalls(): Wall[] {
  const walls: Wall[] = [];
  const add = (x1: number, y1: number, x2: number, y2: number) => walls.push({ id: `w${walls.length}`, kind: 'wall', x1, y1, x2, y2 });
  const half = BENCH_CELL * 0.35;
  for (let cy = 2; cy * BENCH_CELL < BENCH_MAP.height - BENCH_CELL; cy += PILLAR_EVERY) {
    for (let cx = 2; cx * BENCH_CELL < BENCH_MAP.width - BENCH_CELL; cx += PILLAR_EVERY) {
      const x = cx * BENCH_CELL;
      const y = cy * BENCH_CELL;
      add(x - half, y - half, x + half, y - half);
      add(x + half, y - half, x + half, y + half);
      add(x + half, y + half, x - half, y + half);
      add(x - half, y + half, x - half, y - half);
    }
  }
  const at = (i: number): [number, number] => {
    const a = (i / RING_SEGMENTS) * Math.PI * 2;
    const wobble = 1 + 0.03 * Math.sin(i * 1.7) + 0.02 * Math.sin(i * 0.37);
    return [BENCH_MAP.width / 2 + Math.cos(a) * (BENCH_MAP.width / 2 - 40) * wobble * 0.97, BENCH_MAP.height / 2 + Math.sin(a) * (BENCH_MAP.height / 2 - 40) * wobble * 0.97];
  };
  for (let i = 0; i < RING_SEGMENTS; i++) add(...at(i), ...at(i + 1));
  return walls;
}

/** Where the figure is after `step` steps: a path that wanders over the whole map between the pillars and never repeats soon. */
export function benchDragPoint(step: number): { x: number; y: number } {
  const t = (step * STEP_PX) / 1000;
  return {
    x: BENCH_MAP.width / 2 + Math.sin(t * 0.61) * BENCH_MAP.width * 0.36,
    y: BENCH_MAP.height / 2 + Math.sin(t * 0.93 + 1) * BENCH_MAP.height * 0.33,
  };
}

/** What the TV is given after a step. */
export interface DragStep {
  readonly open: Polygon[];
  readonly clear: Polygon[];
  readonly lights: LitSource[];
  readonly token: { x: number; y: number };
}

/**
 * A dark 4K map with pillars, three torches and one character with darkvision and a light of its
 * own. `step(n)` moves the character to where it is after `n` steps – `put`: and puts it down there –
 * and works out what the DM's window does then: sight and light, and what is remembered.
 */
export function benchDrag(): { readonly scene: Scene; step(n: number, put?: boolean): DragStep; vertices(): number } {
  const scene = emptyScene();
  scene.map = { ...scene.map, widthPx: BENCH_MAP.width, heightPx: BENCH_MAP.height, grid: { ...scene.map.grid, cellWidth: BENCH_CELL, cellHeight: BENCH_CELL } };
  scene.walls = benchDragWalls();
  scene.ambient = 'dark';
  scene.lights = [0.2, 0.5, 0.8].map((share, i) => ({ id: `l${i}`, x: BENCH_MAP.width * share, y: BENCH_MAP.height * (i % 2 ? 0.7 : 0.3), brightFt: 20, dimFt: 40, color: '#ffb14a', on: true }));
  const start = benchDragPoint(0);
  scene.tokens = [{ id: PC, name: 'Aria', label: 'A', kind: 'pc', x: start.x, y: start.y, size: 1, ringColor: '#d9d2c0', visionFt: 60, lightFt: 20, hp: 10, maxHp: 10, ac: 10, initiative: 10, conditions: [] }];
  const pc = scene.tokens[0]!;
  /** From which remembered area on the way so far is kept; null: the figure stands. */
  let from: number | null = null;
  return {
    scene,
    step(n, put = false) {
      const p = benchDragPoint(n);
      pc.x = p.x;
      pc.y = p.y;
      const visible = visiblePolygons(updateVision(scene));
      // As the store does: on the way next to the explored map, put down made one with it.
      if (put) {
        scene.fog = rememberSeen(scene.fog, visible);
        from = null;
      } else {
        from ??= scene.fog.remembered.length;
        scene.fog = rememberOnTheWay(scene.fog, visible, from);
      }
      return { open: openArea(scene.fog, visible), clear: clearArea(scene.fog, visible), lights: litSources(scene), token: p };
    },
    vertices: () => [...scene.fog.revealed, ...scene.fog.remembered].reduce((n, p) => n + p.outer.length + p.holes.reduce((m, h) => m + h.length, 0), 0),
  };
}
