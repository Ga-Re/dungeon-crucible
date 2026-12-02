/**
 * How figures move on the TV (DC-181): one being dragged is shown where it is at once – a glide
 * would trail behind the DM's hand; one put on a cell (let go with snapping, moved in one step)
 * glides there (T-233b). The TV tells the two apart by where the figure is now: on a cell's centre,
 * as the snap leaves it, or anywhere, as a drag does.
 */
import { snapToCell, type GridConfig } from './grid';

/** How long a figure glides onto its cell (ms). */
export const TOKEN_GLIDE_MS = 120;

interface Placed {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/** Whether a point is a cell's centre (within rounding). */
export function restsOnCell(grid: GridConfig, p: { x: number; y: number }): boolean {
  const c = snapToCell(grid, p);
  return Math.abs(c.x - p.x) < 0.01 && Math.abs(c.y - p.y) < 0.01;
}

/**
 * The glide (ms) from the figures shown (`before`) to the new ones: the full glide when every figure
 * that moved rests on a cell now, none while one is in between (dragged).
 */
export function tokenGlideMs(grid: GridConfig, before: readonly Placed[], after: readonly Placed[]): number {
  const was = new Map(before.map((t) => [t.id, t]));
  const dragged = after.some((t) => {
    const old = was.get(t.id);
    return !!old && (old.x !== t.x || old.y !== t.y) && !restsOnCell(grid, t);
  });
  return dragged ? 0 : TOKEN_GLIDE_MS;
}
