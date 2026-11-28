/**
 * Floors (E-92, Teil B §16.4): what each quarter cell shows as its floor – stone slabs where a
 * built room is, nothing where a cave or the rock is (a cave keeps its natural ground), a room's
 * own choice (`rooms`, by its outline) over that, and painted ground classes over all of it. Per
 * block with a border of one quarter cell, as the rock field (`terrain/rock.ts`): RGBA, R the
 * floor's kind, G 255 where boards run along y. The slabs' pattern itself hangs on the grid alone
 * (the renderer), so the DM and the TV, from the same cells, lay the same slabs. Pure.
 */
import { fromCellSpace, type GridConfig } from '../grid';
import { isInside } from '../poly/fog';
import type { Polygon } from '../poly/types';
import type { RoomFloor } from './intent';
import { BLOCK_POINTS, SUBDIVISIONS } from './terrain/block';
import type { CliffSource } from './terrain/cliffs';
import { FIELD_BORDER, FIELD_SIDE, roomCellStyle } from './terrain/rock';

export const FLOOR_KIND = { none: 0, flagstone: 1, wood: 2 } as const;

/** A room's own floor: its outline and, for boards, the way they run. */
export interface FloorChoice {
  readonly kind: RoomFloor;
  readonly polygons: readonly Polygon[];
  readonly along: 'x' | 'y';
}

export function floorField(source: CliffSource, rockGround: boolean, grid: GridConfig, bx: number, by: number, choices: readonly FloorChoice[]): Uint8Array {
  const out = new Uint8Array(FIELD_SIDE * FIELD_SIDE * 4);
  const ox = bx * BLOCK_POINTS - FIELD_BORDER;
  const oy = by * BLOCK_POINTS - FIELD_BORDER;
  // Only the choices whose outline reaches this block.
  const lo = fromCellSpace(grid, { x: ox / SUBDIVISIONS, y: oy / SUBDIVISIONS });
  const hi = fromCellSpace(grid, { x: (ox + FIELD_SIDE) / SUBDIVISIONS, y: (oy + FIELD_SIDE) / SUBDIVISIONS });
  const box = { x0: Math.min(lo.x, hi.x), y0: Math.min(lo.y, hi.y), x1: Math.max(lo.x, hi.x), y1: Math.max(lo.y, hi.y) };
  const near = choices.filter((ch) =>
    ch.polygons.some((p) => {
      const xs = p.outer.map(([x]) => x);
      const ys = p.outer.map(([, y]) => y);
      return Math.max(...xs) >= box.x0 && Math.min(...xs) <= box.x1 && Math.max(...ys) >= box.y0 && Math.min(...ys) <= box.y1;
    }),
  );
  for (let y = 0; y < FIELD_SIDE; y++)
    for (let x = 0; x < FIELD_SIDE; x++) {
      const cx = ox + x;
      const cy = oy + y;
      const style = roomCellStyle(source, rockGround, cx, cy);
      if (style === null) continue;
      let kind: number = style === 'built' ? FLOOR_KIND.flagstone : FLOOR_KIND.none;
      let across = 0;
      if (near.length) {
        const centre = fromCellSpace(grid, { x: (cx + 0.5) / SUBDIVISIONS, y: (cy + 0.5) / SUBDIVISIONS });
        const choice = near.find((ch) => isInside(ch.polygons as Polygon[], [centre.x, centre.y]));
        if (choice) {
          kind = choice.kind === 'cave' ? FLOOR_KIND.none : FLOOR_KIND[choice.kind];
          across = choice.kind === 'wood' && choice.along === 'y' ? 255 : 0;
        }
      }
      if (kind !== FLOOR_KIND.none && paintedAt(source, cx, cy)) kind = FLOOR_KIND.none;
      const o = (y * FIELD_SIDE + x) * 4;
      out[o] = kind;
      out[o + 1] = across;
      out[o + 3] = 255;
    }
  return out;
}

/** Whether a ground class is painted strongly at the quarter cell's top left point. */
function paintedAt(source: CliffSource, cx: number, cy: number): boolean {
  const bx = Math.floor(cx / BLOCK_POINTS);
  const by = Math.floor(cy / BLOCK_POINTS);
  const b = source.blocks.get(`${bx}_${by}`);
  if (!b) return false;
  const i = (cy - by * BLOCK_POINTS) * BLOCK_POINTS + (cx - bx * BLOCK_POINTS);
  return b.planes.ground1Class[i]! > 0 && b.planes.ground1Weight[i]! >= 128;
}
