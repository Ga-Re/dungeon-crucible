import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { rectPolygon } from '../core/fogModel';
import { closeCampaign, newCampaign, openMapTab, saveCampaign } from './campaign';
import { setTool, setWorkspace, state, undo } from './store';
import { drawMaterialPart, fillMaterialRoom, paintMaterialStroke, setMaterialOption, shownMaterials } from './materials';
import { deleteSelectedShape, pickMaterial, selectedMaterial, updateSelectedMaterial } from './shapeSelection';
import { browserTree, setElementFlags } from './mapBrowser';

/** Materials (DC-161, E-111): drawn, melted, chosen, changed, saved; a room filled. */
let files: Map<string, string>;
const MAP = 'library/maps/hof/map.json';
const DIRT = 'pack:Grundset/patterns/dirt.webp';
const SHORE = 'pack:Grundset/materials/shore.webp';

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify({
    kind: 'map', schemaVersion: 30, name: 'Hof', widthPx: 1400, heightPx: 1400, grid: DEFAULT_GRID,
    storeys: [{ id: 'eg', name: 'EG', walls: [
      { id: 'w1', style: 'pack:Grundset/walls/brick.webp', sight: 'block', closed: true, points: [{ x: 700, y: 700 }, { x: 1050, y: 700 }, { x: 1050, y: 1050 }, { x: 700, y: 1050 }] },
    ] }],
  })]]);
  const api: Partial<DcApi> = {
    readText: async (rel: string) => {
      const t = files.get(rel);
      if (t === undefined) throw new Error('missing');
      return t;
    },
    writeText: async (rel: string, content: string) => void files.set(rel, content),
    listFiles: async () => [],
    createCampaign: async (name: string) => name.toLowerCase(),
  };
  window.dc = new Proxy(api, { get: (t, k) => (t as Record<string | symbol, unknown>)[k] ?? (async () => []) }) as DcApi;
  state.root = { root: '/root', suggested: '/root' };
  state.textures = { ...state.textures, entries: [
    { ref: DIRT, pack: 'Grundset', path: 'patterns/dirt.webp', name: 'dirt', art: 'patterns' },
    { ref: SHORE, pack: 'Grundset', path: 'materials/shore.webp', name: 'shore', art: 'materials' },
  ] };
});
afterEach(async () => {
  await closeCampaign();
  delete window.dc;
});

describe('materials in the Map Forge (DC-161)', () => {
  it('drawn with the library’s first fill and edge, melted, chosen, changed, saved, deleted – each one step', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWorkspace('forge');
    setMaterialOption({ shape: 'rect', edgeWidth: 0.5 });
    drawMaterialPart(rectPolygon(0, 0, 280, 280), false);
    drawMaterialPart(rectPolygon(210, 0, 490, 280), false);
    expect(shownMaterials()).toHaveLength(1);
    expect(shownMaterials()[0]).toMatchObject({ fill: DIRT, edge: SHORE, edgeWidth: 35, edgeSide: 'center' });
    expect(browserTree()[0]!.groups.find((g) => g.kind === 'material')!.items[0]!.label).toEqual({ text: 'dirt' });
    setTool('select');
    expect(pickMaterial({ x: 140, y: 140 })).toBe(true);
    updateSelectedMaterial({ edgeSide: 'outside', color: '#336633' });
    expect(selectedMaterial()).toMatchObject({ edgeSide: 'outside', color: '#336633' });
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].materials[0]).toMatchObject({ fill: DIRT, edge: SHORE, edgeSide: 'outside', color: '#336633' });
    deleteSelectedShape();
    expect(shownMaterials()).toEqual([]);
    undo();
    expect(shownMaterials()).toHaveLength(1);
  });

  it('a room closed by walls is filled; outside a closed room nothing is made', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWorkspace('forge');
    setMaterialOption({ shape: 'fill', edge: 'none' });
    fillMaterialRoom({ x: 875, y: 875 });
    expect(shownMaterials()).toHaveLength(1);
    expect(shownMaterials()[0]!.edge).toBeNull();
    fillMaterialRoom({ x: 200, y: 200 });
    expect(shownMaterials()).toHaveLength(1);
    // Alt: the room cut out of what lies in it.
    fillMaterialRoom({ x: 875, y: 875 }, true);
    expect(shownMaterials()).toEqual([]);
  });

  it('an open door closes the room as a wall does', async () => {
    const doc = JSON.parse(files.get(MAP)!);
    doc.storeys[0].openings = [{ id: 'd1', kind: 'door', wall: 'w1', at: 175, width: 70, open: true }];
    files.set(MAP, JSON.stringify(doc));
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWorkspace('forge');
    setMaterialOption({ shape: 'fill' });
    fillMaterialRoom({ x: 875, y: 875 });
    expect(shownMaterials()).toHaveLength(1);
  });

  it('one locked or hidden in the editor is left alone by the brush, a shape and the fill', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setWorkspace('forge');
    setMaterialOption({ shape: 'rect', edge: 'none' });
    drawMaterialPart(rectPolygon(700, 700, 1050, 1050), false);
    const id = shownMaterials()[0]!.id;
    for (const flag of [{ locked: true }, { editorHidden: true }]) {
      setElementFlags('material', [id], flag);
      const before = shownMaterials();
      paintMaterialStroke([{ x: 800, y: 800 }, { x: 900, y: 800 }], true);
      drawMaterialPart(rectPolygon(700, 700, 900, 900), true);
      fillMaterialRoom({ x: 875, y: 875 }, true);
      expect(shownMaterials()).toBe(before);
      setElementFlags('material', [id], { locked: false, editorHidden: false });
    }
  });
});
