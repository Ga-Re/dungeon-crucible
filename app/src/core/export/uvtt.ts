/**
 * Universal VTT (`.dd2vtt`, format 0.3; E-98, Teil B §23.3): the picture with its grid, walls,
 * doors, windows and lights, in cells from the picture's top left – read by many VTTs and by
 * Foundry's importer module. The format knows no one-way walls and no secret doors: cliffs and what
 * blocks sight only go with the objects' walls (a VTT may make them walls or leave them), a secret
 * door is a wall; doors are closed portals, windows and portcullises open ones. Pure.
 */
import type { Point } from '../geometry';
import { toCells, type ExportArea } from './area';
import type { ExportWall } from './walls';

export interface UvttPortal {
  readonly position: Point;
  readonly bounds: readonly [Point, Point];
  readonly rotation: number;
  /** Blocks light: a door; not: a window. */
  readonly closed: boolean;
  readonly freestanding: boolean;
}

export interface UvttLight {
  readonly position: Point;
  /** Cells. */
  readonly range: number;
  readonly intensity: number;
  /** AARRGGBB. */
  readonly color: string;
  readonly shadows: boolean;
}

export interface Uvtt {
  readonly format: 0.3;
  readonly resolution: { readonly map_origin: Point; readonly map_size: Point; readonly pixels_per_grid: number };
  readonly line_of_sight: Point[][];
  readonly objects_line_of_sight: Point[][];
  readonly portals: UvttPortal[];
  readonly environment: { readonly baked_lighting: boolean; readonly ambient_light: string };
  readonly lights: UvttLight[];
  /** The picture, base64 (PNG or WebP). */
  readonly image: string;
}

export interface UvttInput {
  readonly area: ExportArea;
  readonly walls: readonly ExportWall[];
  readonly lights: readonly { readonly x: number; readonly y: number; readonly dimFt: number; readonly color: string }[];
  readonly feetPerCell: number;
  readonly image: string;
  /** Whether the lights are in the picture already. */
  readonly bakedLighting: boolean;
}

/** Rounded to a thousandth of a cell: shorter files, nothing lost a VTT could show. */
const r = (v: number) => Math.round(v * 1000) / 1000;

export function buildUvtt(input: UvttInput): Uvtt {
  const cells = (p: Point): Point => {
    const c = toCells(input.area, p);
    return { x: r(c.x), y: r(c.y) };
  };
  const lineOfSight: Point[][] = [];
  const objects: Point[][] = [];
  const portals: UvttPortal[] = [];
  for (const w of input.walls) {
    const a = cells(w.a);
    const b = cells(w.b);
    if (w.door === 'door' || (w.door === 'none' && w.move && w.sight === 'none')) {
      portals.push({ position: { x: r((a.x + b.x) / 2), y: r((a.y + b.y) / 2) }, bounds: [a, b], rotation: Math.atan2(b.y - a.y, b.x - a.x), closed: w.door === 'door', freestanding: false });
    } else if (w.oneWay || !w.move) objects.push([a, b]);
    else lineOfSight.push([a, b]);
  }
  return {
    format: 0.3,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: input.area.cols, y: input.area.rows }, pixels_per_grid: input.area.pxPerCell },
    line_of_sight: lineOfSight,
    objects_line_of_sight: objects,
    portals,
    environment: { baked_lighting: input.bakedLighting, ambient_light: 'ffffffff' },
    lights: input.lights.map((l) => ({ position: cells(l), range: r(l.dimFt / input.feetPerCell), intensity: 1, color: argb(l.color), shadows: true })),
    image: input.image,
  };
}

/** `#rrggbb` (or `#rgb`) as AARRGGBB, opaque; anything else white. */
function argb(color: string): string {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(color.trim());
  if (!m) return 'ffffffff';
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return `ff${hex.toLowerCase()}`;
}
