/**
 * Prefabs (E-65, E-96, E-99): a file of its own, `library/<name>.prefab.json`, with assets relative to
 * an anchor at a cell corner. A map places it as a linked instance (its list `prefabs`): turned in
 * quarter turns, mirrored – what the file holds shows there, and changes with the file. Nothing of
 * an instance is written into the map; "dissolve" bakes it in. Here: the file, and what an instance
 * brings. Pure.
 */
import { z } from 'zod';
import { idSchema, readDocument, type ReadResult } from './documents';
import { fromCellSpace, toCellSpace, type GridConfig } from './grid';
import type { MapAssetPlacement } from './scene';
import type { Polygon } from './poly/types';
import { turnCells, turnPlacement, type PasteTurn } from './clip';

export const PREFAB_VERSION = 1;
export const PREFAB_SUFFIX = '.prefab.json';

/** How far from its anchor a prefab may reach (cells): no larger, and no far-off things from a file edited by hand. */
export const PREFAB_REACH = 256;
const coord = z.number().finite().min(-PREFAB_REACH).max(PREFAB_REACH);
const pt = z.tuple([coord, coord]);

export const PrefabSchema = z.object({
  kind: z.literal('prefab'),
  schemaVersion: z.literal(PREFAB_VERSION),
  name: z.string().min(1),
  /** The outline it was saved from (cells from the anchor): the instance's frame, and where a click hits it. */
  outline: z.array(z.array(pt).min(3)).default([]),
  /** Its assets: positions in cells from the anchor, turn in degrees (E-96: light and sound come with them). */
  assets: z.array(z.object({ id: idSchema, assetPath: z.string().min(1), variant: z.string().optional(), x: coord, y: coord, rotation: z.number().default(0), flip: z.boolean().optional(), scale: z.number().positive().default(1) })).default([]),
  /** Parameters an instance may set (E-65); none yet. */
  params: z.record(z.string().min(1), z.union([z.number(), z.string(), z.boolean()])).default({}),
});
export type Prefab = z.infer<typeof PrefabSchema>;

/** A prefab placed on a map (E-96): a linked instance at a cell corner, in its list `prefabs`. */
export const prefabPlacementSchema = z.object({
  id: idSchema,
  /** The prefab file in the flat library, relative to the root folder. */
  prefab: z.string().regex(/^library\/[^/\\]+\.prefab\.json$/, 'must be library/<name>.prefab.json'),
  x: z.number(),
  y: z.number(),
  /** In quarter turns; mirrored first. */
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
  flip: z.boolean().optional(),
  params: z.record(z.string().min(1), z.union([z.number(), z.string(), z.boolean()])).default({}),
});
export type PrefabPlacement = z.infer<typeof prefabPlacementSchema>;

/** Reads a prefab file (version check, migration, validation). */
export function parsePrefab(json: string): ReadResult<Prefab> {
  return readDocument('prefab', PrefabSchema, json);
}

/** A prefab from a copied selection (E-96): the assets in it and its outline, all relative to the anchor. */
export function prefabFromClip(name: string, assets: Prefab['assets'], outline: Prefab['outline']): Prefab {
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    kind: 'prefab',
    schemaVersion: PREFAB_VERSION,
    name,
    outline: outline.map((ring) => ring.map(([x, y]) => [round(x), round(y)] as [number, number])),
    assets: assets.map((a) => ({ ...a, x: round(a.x), y: round(a.y) })),
    params: {},
  };
}

type Instance = Pick<PrefabPlacement, 'id' | 'x' | 'y' | 'rotation' | 'flip'>;

/** How an instance is turned. */
export function instanceTurn(pl: Pick<PrefabPlacement, 'rotation' | 'flip'>): PasteTurn {
  return { rotation: pl.rotation, flip: !!pl.flip };
}

/** The cell corner an instance's anchor lies on. */
export function instanceAnchor(pl: Pick<PrefabPlacement, 'x' | 'y'>, grid: GridConfig): { x: number; y: number } {
  const c = toCellSpace(grid, pl);
  return { x: Math.round(c.x), y: Math.round(c.y) };
}

/** A point in cells from a prefab's anchor → map px where `pl` puts it. */
function placeOf(pl: Instance, grid: GridConfig): (p: { x: number; y: number }) => { x: number; y: number } {
  const a = instanceAnchor(pl, grid);
  const turn = instanceTurn(pl);
  return (p) => {
    const t = turnCells(p, turn);
    return fromCellSpace(grid, { x: a.x + t.x, y: a.y + t.y });
  };
}

/** The assets an instance brings (E-96): placed where it puts them, turned with it; ids from its own (`<instance>_<asset>`). */
export function instanceAssets(p: Prefab, pl: Instance, grid: GridConfig): MapAssetPlacement[] {
  const place = placeOf(pl, grid);
  const turn = instanceTurn(pl);
  return p.assets.map((a) => {
    const at = place(a);
    const t = turnPlacement(a.rotation, !!a.flip, turn);
    return { id: `${pl.id}_${a.id}`, assetPath: a.assetPath, ...(a.variant ? { variant: a.variant } : {}), x: at.x, y: at.y, rotation: t.rotation, ...(t.flip ? { flip: true } : {}), scale: a.scale };
  });
}

/** An instance's outline on the map (px). */
export function instanceOutline(p: Prefab, pl: Instance, grid: GridConfig): Polygon[] {
  const place = placeOf(pl, grid);
  return p.outline.map((ring) => ({ outer: ring.map(([x, y]) => {
    const q = place({ x, y });
    return [q.x, q.y] as [number, number];
  }), holes: [] }));
}
