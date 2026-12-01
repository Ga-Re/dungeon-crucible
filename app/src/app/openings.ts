/**
 * The openings tool (E-102, DC-149), as Dungeondraft's portal tool: a door, window, secret door or
 * hole – kind and look chosen apart (E-102) – put on a wall drawn as a line by a click (it sits on
 * the wall's middle where clicked, as wide as set), or, free-standing, dragged from one end to the
 * other. "Umdrehen" turns it round (Dungeondraft's "Rotate 180"); a door starts open or closed.
 */
import type { Point } from '../core/geometry';
import { snapToCorner } from '../core/grid';
import { snapOpeningAt, wallPlaceAt } from '../core/openings';
import type { Opening, WallLine } from '../core/sidecar';
import { allWallLines, withOpenings } from '../core/storeys';
import { wallMiddle, wallThickness } from '../core/wallLines';
import { checkpoint, emit, freshId, recomputeVision, setTool, state } from './store';

export type OpeningOptions = typeof state.openingOptions;

/** An opening's width in cells, at least and at most. */
export const OPENING_WIDTH = { min: 0.5, max: 4 } as const;

/** The look a kind starts with (Dungeondraft shows a fitting portal first); null: no picture. */
export const DEFAULT_LOOKS: Record<OpeningOptions['kind'], string | null> = {
  door: 'pack:Grundset/textures/openings/doors/door-wood.webp',
  window: 'pack:Grundset/textures/openings/windows/window.webp',
  'secret-door': null,
  hole: null,
};

const shownOpenings = (): readonly Opening[] => state.scene.mapAside?.openings ?? [];
// The walls drawn as lines and those of buildings (DC-154): openings go into both.
const shownLines = (): readonly WallLine[] => allWallLines(state.scene.mapAside);

/** Changes an option; another kind brings its own look unless one is given; any change makes the tool active. */
export function setOpeningOption(patch: Partial<OpeningOptions>): void {
  if (state.tool !== 'openings') setTool('openings');
  const o = { ...state.openingOptions, ...patch };
  if (patch.kind && patch.kind !== state.openingOptions.kind && patch.look === undefined) o.look = DEFAULT_LOOKS[patch.kind];
  o.width = Math.max(OPENING_WIDTH.min, Math.min(OPENING_WIDTH.max, o.width));
  state.openingOptions = o;
  emit();
}

/** Where a click would put an opening on a wall (for the preview too), or null: no wall there. */
export function openingSpot(p: Point, tol: number, free = false): { wall: WallLine; at: number } | null {
  const cell = state.scene.map.grid.cellWidth;
  return snappedOpeningSpot(wallPlaceAt(shownLines(), p, tol, (l) => wallThickness(l, cell)), state.openingOptions.width * cell, free);
}

/**
 * A spot on a wall, with snapping on (and Alt not held) moved so the opening `widthPx` wide starts
 * on a grid line (DC-149).
 */
export function snappedOpeningSpot<T extends { wall: WallLine; at: number }>(spot: T | null, widthPx: number, free: boolean): T | null {
  if (!spot || free || !state.snap) return spot;
  const grid = state.scene.map.grid;
  const middle = wallMiddle(spot.wall, wallThickness(spot.wall, grid.cellWidth));
  return { ...spot, at: snapOpeningAt(middle, spot.at, widthPx, (q) => snapToCorner(grid, q)) };
}

function lookFields(): Pick<Opening, 'kind' | 'look'> & Partial<Pick<Opening, 'flipped' | 'open'>> {
  const o = state.openingOptions;
  return {
    kind: o.kind,
    look: o.look,
    ...(o.flipped ? { flipped: true } : {}),
    ...(o.open && (o.kind === 'door' || o.kind === 'secret-door') ? { open: true } : {}),
  };
}

function addOpening(opening: Opening): void {
  checkpoint('tool.openings');
  state.scene = { ...state.scene, mapAside: withOpenings(state.scene.mapAside, [...shownOpenings(), opening]) };
  recomputeVision();
  emit();
}

/** A click on a wall: the opening there (one step), on the grid unless `free`. False: no wall there. */
export function placeOpening(p: Point, tol: number, free = false): boolean {
  if (state.layer !== 'map') return false;
  const spot = openingSpot(p, tol, free);
  if (!spot) return false;
  const cell = state.scene.map.grid.cellWidth;
  addOpening({ id: freshId('opening'), ...lookFields(), wall: spot.wall.id, at: spot.at, width: state.openingOptions.width * cell });
  return true;
}

/** Free-standing: dragged from `from` to `to` (one step); too short, nothing. */
export function placeFreeOpening(from: Point, to: Point): boolean {
  if (state.layer !== 'map' || Math.hypot(to.x - from.x, to.y - from.y) < 4) return false;
  addOpening({ id: freshId('opening'), ...lookFields(), from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y } });
  return true;
}
