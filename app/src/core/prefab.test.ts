import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from './grid';
import { instanceAnchor, instanceAssets, instanceOutline, parsePrefab, prefabFromClip, prefabRaster, withInstances, type Prefab } from './prefab';
import { copyRaster } from './build/clip';
import { classId } from './build/terrain/groundTool';
import { blockKeyOf, localPoint, pointAt, type RasterBlock } from './build/terrain/block';
import { emptyTerrain, setPoints, shownStack } from './build/terrain/state';

/** Prefabs (E-65, E-96): a file with a piece of raster and assets, placed as linked instances. Cells of 100 px from 0, 0. */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };
const rect = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });

/** A camp: earth over cells 0–2 × 0–2 (only the ground channels), a fire in the middle, a log right of it. */
const camp: Prefab = {
  kind: 'prefab', schemaVersion: 1, name: 'Camp', featherCells: 0, params: {},
  outline: [[[0, 0], [3, 0], [3, 3], [0, 3]]],
  raster: {
    channels: ['ground1Class', 'ground1Weight'],
    points: Array.from({ length: 13 * 13 }, (_, i) => [i % 13, Math.floor(i / 13), 5, classId('earth'), 255]),
    cells: [],
  },
  assets: [
    { id: 'fire', assetPath: 'library/fire.png', x: 1.5, y: 1.5, rotation: 0, scale: 1 },
    { id: 'log', assetPath: 'library/log.png', x: 2.5, y: 1.5, rotation: 90, scale: 1 },
  ],
};

const at = (blocks: ReadonlyMap<string, RasterBlock>, ch: 'ground1Class' | 'step', px: number, py: number) => {
  const b = blocks.get(blockKeyOf(px, py));
  const l = localPoint(px, py);
  return b ? pointAt(b, ch, l.x, l.y) : 0;
};

describe('the prefab file', () => {
  it('reads what it writes; an unknown kind or a newer version is no prefab', () => {
    const r = parsePrefab(JSON.stringify(camp));
    expect(r.ok && r.value.assets).toHaveLength(2);
    expect(parsePrefab(JSON.stringify({ ...camp, kind: 'map' })).ok).toBe(false);
    const newer = parsePrefab(JSON.stringify({ ...camp, schemaVersion: 2 }));
    expect(newer.ok).toBe(false);
    // A point short of a value, or one far off: not read (a file edited by hand).
    expect(parsePrefab(JSON.stringify({ ...camp, raster: { ...camp.raster, points: [[0, 0, 1, 3]] } })).ok).toBe(false);
    expect(parsePrefab(JSON.stringify({ ...camp, raster: { ...camp.raster, points: [[100000, 0, 1, 3, 255]] } })).ok).toBe(false);
    expect(parsePrefab(JSON.stringify({ ...camp, assets: [{ ...camp.assets[0], x: 1e9 }] })).ok).toBe(false);
  });

  it('made from a copied selection: its raster and the assets in it, relative to the anchor; the raster comes back the same', () => {
    const t = setPoints(emptyTerrain(['temperate']), 'map', 'step', [[6, 6, 2]]);
    const clip = copyRaster(shownStack(t, 'map', []), t.biomePalette, grid, [rect(100, 100, 400, 400)], { x: 1, y: 1 });
    const p = prefabFromClip('Hill', clip, [{ id: 'a1', assetPath: 'library/x.png', x: 1, y: 2, rotation: 30, scale: 1.2 }], [[[0, 0], [3, 0], [3, 3], [0, 3]]]);
    expect(p.raster!.channels).toHaveLength(12);
    const back = prefabRaster(p)!;
    expect(back.points).toHaveLength(clip.points.length);
    expect(back.points.find((q) => q.dx === 2 && q.dy === 2)!.v).toEqual(clip.points.find((q) => q.dx === 2 && q.dy === 2)!.v);
    expect(parsePrefab(JSON.stringify(p)).ok).toBe(true);
  });
});

describe('an instance', () => {
  const pl = { id: 'pf1', prefab: 'library/camp.prefab.json', x: 1000, y: 500, rotation: 0 as const, params: {} };

  it('lies with its anchor on a cell corner', () => {
    expect(instanceAnchor({ ...pl, x: 1040, y: 470 }, grid)).toEqual({ x: 10, y: 5 });
  });

  it('brings its assets turned with it, their ids made from its own; its layer and storey', () => {
    const plain = instanceAssets(camp, { ...pl, layer: 'l1', storey: 's1' }, grid);
    expect(plain.map((a) => a.id)).toEqual(['pf1_fire', 'pf1_log']);
    expect(plain[1]).toMatchObject({ assetPath: 'library/log.png', x: 1250, y: 650, rotation: 90, layer: 'l1', storey: 's1' });
    // Turned a quarter clockwise round the anchor: right of it becomes below, below becomes left.
    const turned = instanceAssets(camp, { ...pl, rotation: 90 }, grid);
    expect(turned[1]).toMatchObject({ x: 1000 - 150, y: 500 + 250, rotation: 180 });
    const outline = instanceOutline(camp, { ...pl, rotation: 90 }, grid);
    expect(outline[0]!.outer).toContainEqual([700, 800]);
  });

  it('its raster lies over the blocks shown: only the channels it has, steps untouched; none: the same blocks', () => {
    const t = setPoints(emptyTerrain(['temperate']), 'map', 'step', [[45, 25, 1]]);
    const blocks = shownStack(t, 'map', []);
    const out = withInstances(blocks, t, [{ prefab: camp, placement: pl }], grid);
    expect(at(out, 'ground1Class', 44, 24)).toBe(classId('earth'));
    expect(at(out, 'step', 45, 25)).toBe(1);
    expect(at(out, 'ground1Class', 60, 24)).toBe(0);
    expect(withInstances(blocks, t, [], grid)).toBe(blocks);
  });
});
