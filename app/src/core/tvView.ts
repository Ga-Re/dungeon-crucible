/**
 * What the TV shows of a map (DC-055, Dungeon-Manager T-106c): at true size a map is usually larger
 * than the TV, so the DM window draws the TV's view as a frame on the map and the DM drags it to
 * where play happens. The zoom stays the calibrated one; only the centre moves.
 */
import type { Point } from './geometry';
import type { TableSettings } from './scene';

/**
 * The corners of the TV's view in map pixels (clockwise from the TV's top left): the display's
 * pixels at `zoom` (display pixels per map pixel) round the table's centre, turned back by the
 * TV's rotation.
 */
export function tvViewCorners(table: Pick<TableSettings, 'centerX' | 'centerY' | 'rotation' | 'display'>, zoom: number): Point[] {
  const halfW = table.display.widthPx / zoom / 2;
  const halfH = table.display.heightPx / zoom / 2;
  // The TV turns the map by `rotation`; what it shows is turned the other way on the map.
  const angle = (-table.rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]].map(([x, y]) => ({
    x: table.centerX + x! * cos - y! * sin,
    y: table.centerY + x! * sin + y! * cos,
  }));
}

/** `p` kept on the map: the TV's centre never leaves it. */
export function clampToMap(map: { widthPx: number; heightPx: number }, p: Point): Point {
  return { x: Math.min(map.widthPx, Math.max(0, p.x)), y: Math.min(map.heightPx, Math.max(0, p.y)) };
}

/** Whether `p` is within `reach` of the frame's border (its inside is not the frame: the map is worked on there). */
export function onFrameBorder(corners: readonly Point[], p: Point, reach: number): boolean {
  return corners.some((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length2 = dx * dx + dy * dy;
    const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)) <= reach;
  });
}
