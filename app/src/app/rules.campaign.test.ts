import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { closeCampaign, newCampaign, openMapTab } from './campaign';
import { setWorkingStorey, orphanedScatterOverrides, dropOrphanedScatterOverrides, selectScatterAt, selectedScatterNow, deleteSelectedScatter, moveSelectedScatter, pinSelectedScatter, cycleScatterVariant, resetSelectedScatter, addDensityStroke, addReseed, removeScatterAreaAt, startDetailCommand, undo, updateDetailCommand, cycleAssetVariant, placeAsset, produceFrame, setTvScene, setWorkspace, sightWalls, state } from './store';
import { newSceneOnMap, saveCampaign } from './campaign';
import { terrainOf } from './terrain';
import { DRAWN_RESOURCE, mapSidecarFromScene } from '../core/persistence';
import { createSampleScene } from '../sample/crypt';
import { emptyTerrain, encodeTerrain, EncodeCache } from '../core/build/terrain/state';

/** What the rules scatter, on the DM's side (E-94, DC-131a). */
let files: Map<string, string>;
const MAP = 'library/meadow.map.json';

beforeEach(() => {
  files = new Map();
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async (dir: string) => [...files.keys()].filter((k) => k.startsWith(`${dir}/`)),
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

describe('scattered objects (E-94)', () => {
  it('on a drawn temperate map, trunks and boulders block sight; ground details do not', async () => {
    const scene = createSampleScene();
    const t = emptyTerrain(['temperate']);
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Meadow', walls: [], terrain: await encodeTerrain(t, new EncodeCache()) }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    expect(state.scene.map.drawn).toBe(true);
    const walls = sightWalls(state.scene, terrainOf(MAP)).filter((w) => w.id.startsWith('scatter:'));
    expect(walls.some((w) => w.id.startsWith('scatter:temperate.tree:'))).toBe(true);
    expect(walls.some((w) => w.id.startsWith('scatter:temperate.grass-tuft:'))).toBe(false);
    // Six sides round each.
    expect(walls.length % 6).toBe(0);
  });

  it('a built-in object placed by hand: a tree blocks sight at its trunk and its crown goes to the TV as a crown; a fern does neither', async () => {
    const scene = createSampleScene();
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Meadow', walls: [], terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    expect(state.assetInfo['builtin:object/tree-a']).toMatchObject({ kind: 'prop', canopy: true, sizeCells: { w: 3.2, h: 3.2 } });
    const tree = placeAsset('builtin:object/tree-a', { x: 700, y: 700 }, { snap: false })!;
    // Trees are variants of one (DM 2026-11-29): V goes to the next.
    expect(state.assetInfo['builtin:object/tree-b']!.group).toBe(state.assetInfo['builtin:object/tree-a']!.group);
    cycleAssetVariant(tree);
    expect(state.scene.map.assets.find((a) => a.id === tree)?.assetPath).toBe('builtin:object/tree-b');
    placeAsset('builtin:object/fern', { x: 1000, y: 700 }, { snap: false });
    const own = sightWalls(state.scene, terrainOf(MAP)).filter((w) => w.id.startsWith(`${tree}~`));
    expect(own).toHaveLength(6);
    for (const w of own) expect(Math.hypot(w.x1 - 700, w.y1 - 700)).toBeCloseTo(0.2 * state.scene.map.grid.cellWidth, 5);
    expect(state.assetInfo['builtin:object/log']!.group).toBeUndefined();
    await saveCampaign();
    await newSceneOnMap(MAP);
    setWorkspace('play');
    setTvScene(state.scenePath);
    const assets = produceFrame(1).assets;
    expect(assets.filter((a) => a.canopy)).toHaveLength(1);
    expect(assets).toHaveLength(2);
  });

  it('"Dichte": a stroke makes trees go there – their walls of sight go with them; Alt+click removes it; "Neu würfeln" an area; one step of undo each', async () => {
    const scene = createSampleScene();
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Meadow', walls: [], terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    const trees = () => sightWalls(state.scene, terrainOf(MAP)).filter((w) => w.id.startsWith('scatter:temperate.tree:')).length;
    const before = trees();
    expect(before).toBeGreaterThan(0);
    startDetailCommand('density');
    updateDetailCommand({ group: 'trees', factor: 0, sizeCells: 40 });
    const cell = state.scene.map.grid.cellWidth;
    const id = addDensityStroke([{ x: 0, y: 10 * cell }, { x: 40 * cell, y: 10 * cell }], false)!;
    expect(state.scene.map.intent?.derived?.regions).toEqual([expect.objectContaining({ id, group: 'trees', factor: 0 })]);
    expect(trees()).toBeLessThan(before);
    expect(removeScatterAreaAt({ x: 10 * cell, y: 10 * cell })).toBe(true);
    expect(state.scene.map.intent?.derived).toBeUndefined();
    expect(trees()).toBe(before);
    undo();
    expect(state.scene.map.intent?.derived?.regions).toHaveLength(1);
    startDetailCommand('reroll');
    expect(addReseed({ x: 0, y: 0 }, { x: 10 * cell, y: 10 * cell })).not.toBeNull();
    expect(state.scene.map.intent?.derived?.reseeds).toHaveLength(1);
  });

  it('"Objekt": a tree selected tells its rule; moved, its walls go along; its variant changed; pinned; deleted it stays gone; reset brings it back', async () => {
    const scene = createSampleScene();
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Meadow', walls: [], terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    const wallsOf = (key: string) => sightWalls(state.scene, terrainOf(MAP)).filter((w) => w.id.startsWith(`${key}~`));
    const tree = sightWalls(state.scene, terrainOf(MAP)).find((w) => w.id.startsWith('scatter:temperate.tree:'))!;
    const key = tree.id.split('~')[0]!;
    const at = { x: (tree.x1 + tree.x2) / 2, y: (tree.y1 + tree.y2) / 2 };
    startDetailCommand('object');
    expect(selectScatterAt(at)).toBe(key);
    const sel = selectedScatterNow()!;
    expect(sel.explained?.rule).toBe('temperate.tree');
    expect(sel.explained?.checks.some((c) => c.name === 'slope')).toBe(true);
    moveSelectedScatter({ x: at.x + 500, y: at.y }, true);
    expect(Math.abs(wallsOf(key)[0]!.x1 - at.x - 500)).toBeLessThan(40);
    cycleScatterVariant();
    expect(selectedScatterNow()!.variant).toBe(true);
    pinSelectedScatter(true);
    expect(state.scene.map.intent?.derived?.pinned[key]).toBeTruthy();
    expect(state.scene.map.intent?.derived?.moved[key]).toBeUndefined();
    expect(deleteSelectedScatter()).toBe(true);
    expect(wallsOf(key)).toEqual([]);
    expect(state.scene.map.intent?.derived?.suppressed[key]).toBe(true);
    undo();
    expect(state.scene.map.intent?.derived?.pinned[key]).toBeTruthy();
    state.selectedScatter = key;
    resetSelectedScatter();
    expect(state.scene.map.intent?.derived).toBeUndefined();
    // An override of an object the rules no longer put: kept, told, removable.
    state.scene.map.intent = { ...state.scene.map.intent, derived: { pinned: {}, suppressed: { 'scatter:temperate.tree:999_999:0': true }, moved: {}, variant: {}, regions: [], reseeds: [] } };
    expect(orphanedScatterOverrides()).toEqual(['scatter:temperate.tree:999_999:0']);
    dropOrphanedScatterOverrides();
    expect(orphanedScatterOverrides()).toEqual([]);
  });

  it('changes to objects stay on their storey: a tree deleted on the map itself is still there in the cave, and nothing there counts as orphaned', async () => {
    const scene = createSampleScene();
    const storeys = [{ id: 'cave', name: 'Cave', level: 1, footprint: [] }];
    files.set(MAP, JSON.stringify({ ...mapSidecarFromScene(scene, DRAWN_RESOURCE, 'map'), name: 'Meadow', walls: [], storeys, terrain: await encodeTerrain(emptyTerrain(['temperate']), new EncodeCache()) }));
    await newCampaign('C', false);
    await openMapTab(MAP);
    const tree = sightWalls(state.scene, terrainOf(MAP)).find((w) => w.id.startsWith('scatter:temperate.tree:'))!;
    const key = tree.id.split('~')[0]!;
    startDetailCommand('object');
    state.selectedScatter = key;
    deleteSelectedScatter();
    expect(state.scene.map.intent?.derived?.suppressed[key]).toBe(true);
    expect(orphanedScatterOverrides()).toEqual([]);
    setWorkingStorey('cave');
    expect(orphanedScatterOverrides()).toEqual([]);
    dropOrphanedScatterOverrides();
    expect(state.scene.map.intent?.derived?.suppressed[key]).toBe(true);
  });
});
