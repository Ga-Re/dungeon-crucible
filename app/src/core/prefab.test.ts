import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID, type GridConfig } from './grid';
import { instanceAnchor, instanceAssets, instanceOutline, parsePrefab, prefabFromClip, type Prefab } from './prefab';

/** Prefabs (E-65, E-96, E-99): a file with assets, placed as linked instances. Cells of 100 px from 0, 0. */
const grid: GridConfig = { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100, originX: 0, originY: 0, rotationDeg: 0 };

/** A camp: a fire in the middle, a log right of it. */
const camp: Prefab = {
  kind: 'prefab', schemaVersion: 1, name: 'Camp', params: {},
  outline: [[[0, 0], [3, 0], [3, 3], [0, 3]]],
  assets: [
    { id: 'fire', assetPath: 'library/fire.png', x: 1.5, y: 1.5, rotation: 0, scale: 1 },
    { id: 'log', assetPath: 'library/log.png', x: 2.5, y: 1.5, rotation: 90, scale: 1 },
  ],
};

describe('the prefab file', () => {
  it('reads what it writes; an unknown kind, a newer version or a far-off asset is no prefab', () => {
    const r = parsePrefab(JSON.stringify(camp));
    expect(r.ok && r.value.assets).toHaveLength(2);
    expect(parsePrefab(JSON.stringify({ ...camp, kind: 'map' })).ok).toBe(false);
    expect(parsePrefab(JSON.stringify({ ...camp, schemaVersion: 2 })).ok).toBe(false);
    expect(parsePrefab(JSON.stringify({ ...camp, assets: [{ ...camp.assets[0], x: 1e9 }] })).ok).toBe(false);
  });

  it('an older file with a piece of raster is still read; the raster is not used', () => {
    const r = parsePrefab(JSON.stringify({ ...camp, featherCells: 0, raster: { channels: ['step'], points: [[0, 0, 1, 2]], cells: [] } }));
    expect(r.ok && r.value.assets).toHaveLength(2);
  });

  it('made from a copied selection: the assets in it and its outline, relative to the anchor', () => {
    const p = prefabFromClip('Camp', [{ id: 'a1', assetPath: 'library/x.png', x: 1.00004, y: 2, rotation: 30, scale: 1.2 }], [[[0, 0], [3, 0], [3, 3], [0, 3]]]);
    expect(p.assets[0]).toMatchObject({ x: 1, y: 2, rotation: 30 });
    expect(parsePrefab(JSON.stringify(p)).ok).toBe(true);
  });
});

describe('an instance', () => {
  const pl = { id: 'pf1', prefab: 'library/camp.prefab.json', x: 1000, y: 500, rotation: 0 as const, params: {} };

  it('lies with its anchor on a cell corner', () => {
    expect(instanceAnchor({ ...pl, x: 1040, y: 470 }, grid)).toEqual({ x: 10, y: 5 });
  });

  it('brings its assets turned with it, their ids made from its own', () => {
    const plain = instanceAssets(camp, pl, grid);
    expect(plain.map((a) => a.id)).toEqual(['pf1_fire', 'pf1_log']);
    expect(plain[1]).toMatchObject({ assetPath: 'library/log.png', x: 1250, y: 650, rotation: 90 });
    // Turned a quarter clockwise round the anchor: right of it becomes below, below becomes left.
    const turned = instanceAssets(camp, { ...pl, rotation: 90 }, grid);
    expect(turned[1]).toMatchObject({ x: 1000 - 150, y: 500 + 250, rotation: 180 });
    const outline = instanceOutline(camp, { ...pl, rotation: 90 }, grid);
    expect(outline[0]!.outer).toContainEqual([700, 800]);
  });
});
