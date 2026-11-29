/**
 * Prefabs (E-65, E-96): a file of its own, `library/<name>.prefab.json`, with a piece of raster and
 * the assets on it, relative to an anchor at a cell corner. A map places it as a linked instance
 * (its list `prefabs`): turned in quarter turns, mirrored, on a layer and storey – what the file
 * holds shows there, and changes with the file. Nothing of an instance is written into the map;
 * "dissolve" bakes it in. Here: the file, and what an instance brings. Pure.
 */
import { z } from 'zod';
import { idSchema, readDocument, type ReadResult } from './documents';
import { fromCellSpace, toCellSpace, type GridConfig } from './grid';
import type { MapAssetPlacement } from './scene';
import type { Polygon } from './poly/types';
import type { PrefabPlacement } from './build/intent';
import { pasteRaster, turnCells, turnPlacement, type ClipRaster, type PasteTurn } from './build/clip';
import { POINT_CHANNELS, type RasterBlock } from './build/terrain/block';
import type { TerrainState } from './build/terrain/state';

export const PREFAB_VERSION = 1;
export const PREFAB_SUFFIX = '.prefab.json';

/** How far from its anchor a prefab may reach (cells): no larger, and no far-off blocks from a file edited by hand. */
export const PREFAB_REACH = 256;
const coord = z.number().finite().min(-PREFAB_REACH).max(PREFAB_REACH);
const pt = z.tuple([coord, coord]);
const support = z.number().int().min(-PREFAB_REACH * 4).max(PREFAB_REACH * 4);

export const PrefabSchema = z.object({
  kind: z.literal('prefab'),
  schemaVersion: z.literal(PREFAB_VERSION),
  name: z.string().min(1),
  /** The outline it was saved from (cells from the anchor): the instance's frame, and where a click hits it. */
  outline: z.array(z.array(pt).min(3)).default([]),
  /** Within this many cells of its edge its raster blends into what lies there (E-96); steps stay hard. */
  featherCells: z.number().min(0).max(10).default(0),
  /**
   * Its raster: support points `[dx, dy, edge, …values]` (cells × 4 from the anchor, distance to the
   * edge in cells, then one value per channel named – `step` relative to the anchor's), and cells
   * `[dx, dy, edge, { biome: weight }]`. Channels not named stay as they are where it lies.
   */
  raster: z
    .object({
      channels: z.array(z.enum(POINT_CHANNELS)).min(1),
      points: z.array(z.tuple([support, support, z.number().min(0)]).rest(z.number().int().min(-32768).max(65535))),
      cells: z.array(z.tuple([coord, coord, z.number().min(0), z.record(z.string(), z.number().int().min(0).max(255))])).default([]),
    })
    // Each point holds a value for every channel named, no more, no less.
    .refine((r) => r.points.every((p) => p.length === 3 + r.channels.length), { message: 'every point needs one value per channel' })
    .optional(),
  /** Its assets: positions in cells from the anchor, turn in degrees (E-96: light and sound come with them). */
  assets: z.array(z.object({ id: idSchema, assetPath: z.string().min(1), variant: z.string().optional(), x: coord, y: coord, rotation: z.number().default(0), flip: z.boolean().optional(), scale: z.number().positive().default(1) })).default([]),
  /** Parameters an instance may set (E-65); none yet. */
  params: z.record(z.string().min(1), z.union([z.number(), z.string(), z.boolean()])).default({}),
});
export type Prefab = z.infer<typeof PrefabSchema>;

/** Reads a prefab file (version check, migration, validation). */
export function parsePrefab(json: string): ReadResult<Prefab> {
  return readDocument('prefab', PrefabSchema, json);
}

/** A prefab from a copied selection (E-96): its raster, the assets in it and its outline, all relative to the anchor. */
export function prefabFromClip(name: string, raster: ClipRaster | null, assets: Prefab['assets'], outline: Prefab['outline']): Prefab {
  const channels = raster?.channels ?? POINT_CHANNELS;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    kind: 'prefab',
    schemaVersion: PREFAB_VERSION,
    name,
    outline: outline.map((ring) => ring.map(([x, y]) => [round(x), round(y)] as [number, number])),
    featherCells: 0,
    ...(raster && raster.points.length ? { raster: { channels: [...channels], points: raster.points.map((p) => [p.dx, p.dy, round(p.edge), ...p.v]), cells: raster.cells.map((c) => [c.dx, c.dy, round(c.edge), { ...c.w }] as [number, number, number, Record<string, number>]) } } : {}),
    assets: assets.map((a) => ({ ...a, x: round(a.x), y: round(a.y) })),
    params: {},
  };
}

/** A prefab's raster as pasting takes it. */
export function prefabRaster(p: Prefab): ClipRaster | null {
  const r = p.raster;
  if (!r) return null;
  return {
    channels: r.channels,
    points: r.points.map(([dx, dy, edge, ...v]) => ({ dx: dx!, dy: dy!, edge: edge!, v })),
    cells: r.cells.map(([dx, dy, edge, w]) => ({ dx, dy, edge, w })),
  };
}

type Instance = Pick<PrefabPlacement, 'id' | 'x' | 'y' | 'rotation' | 'flip' | 'layer' | 'storey'>;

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
    return { id: `${pl.id}_${a.id}`, assetPath: a.assetPath, ...(a.variant ? { variant: a.variant } : {}), x: at.x, y: at.y, rotation: t.rotation, ...(t.flip ? { flip: true } : {}), scale: a.scale, ...(pl.layer ? { layer: pl.layer } : {}), ...(pl.storey ? { storey: pl.storey } : {}) };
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

/**
 * `blocks` (of a terrain shown, with `t`'s palette and step) with each instance's raster laid over
 * them, in order: turned, its steps relative to the step under its anchor, only the channels it
 * has, biomes only those the palette has. None: `blocks` itself.
 */
export function withInstances(blocks: ReadonlyMap<string, RasterBlock>, t: Pick<TerrainState, 'stepFt' | 'biomePalette'>, instances: readonly { prefab: Prefab; placement: Instance }[], grid: GridConfig): ReadonlyMap<string, RasterBlock> {
  const laid = instances.filter((i) => i.prefab.raster);
  if (!laid.length) return blocks;
  let view: TerrainState = { stepFt: t.stepFt, biomePalette: t.biomePalette, stacks: new Map([['view', { base: blocks, layers: new Map() }]]) };
  for (const { prefab, placement } of laid) view = pasteRaster(view, 'view', prefabRaster(prefab)!, instanceAnchor(placement, grid), instanceTurn(placement), 0, prefab.featherCells, false).terrain;
  return view.stacks.get('view')!.base;
}
