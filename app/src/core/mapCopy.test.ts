import { describe, expect, it } from 'vitest';
import { DEFAULT_GRID } from './grid';
import { builtMap, duplicateMap } from './mapCopy';
import { MapFileSchema, MapSidecarSchema, MAP_VERSION } from './sidecar';
import { mapFromFile, mapToFile } from './storeys';

/** Duplicating a map (E-32, DC-118). */
const map = MapSidecarSchema.parse({
  kind: 'map', schemaVersion: MAP_VERSION, name: 'Camp', resource: 'file:eg.ground.png', widthPx: 1000, heightPx: 800, grid: { ...DEFAULT_GRID, cellWidth: 100, cellHeight: 100 },
  tags: ['woods'], biome: 'Forest', mapType: 'region',
  walls: [{ id: 'w1', kind: 'wall', x1: 0, y1: 0, x2: 1, y2: 0 }],
  zones: [{ id: 'tent', name: 'Tent', color: '#88aa55', shape: [{ outer: [[0, 0], [1, 0], [1, 1]], holes: [] }] }],
  lights: [{ id: 'lamp', x: 1, y: 1, brightFt: 10, dimFt: 20, color: '#ffaa00' }],
  sounds: [{ id: 'brook', sound: 'library/brook.ogg', x: 2, y: 2, radiusFt: 20, volume: 0.5 }],
  ambientSound: { sound: 'builtin:wind', volume: 0.3 },
  assets: [{ id: 'a1', assetPath: 'library/barrel.png', x: 5, y: 5 }],
  startFog: { revealed: [{ outer: [[0, 0], [1, 0], [1, 1]], holes: [] }], remembered: [] },
});
let n = 0;
const fresh = (prefix: string) => `${prefix}-n${++n}`;

describe('duplicating a map', () => {
  it('"only the map": picture, grid, type, tags, landscape – no walls, areas, lights, assets, start fog', () => {
    const c = duplicateMap(map, 'Camp (copy)', false, fresh);
    expect(c).toMatchObject({ name: 'Camp (copy)', resource: 'file:eg.ground.png', grid: { cellWidth: 100 }, tags: ['woods'], biome: 'Forest', mapType: 'region', walls: [], zones: [], lights: [], sounds: [], assets: [] });
    expect(c.startFog).toBeUndefined();
    // The map's sound belongs to its look, like the fog's (E-37).
    expect(c.ambientSound).toEqual({ sound: 'builtin:wind', volume: 0.3 });
  });

  it('"with everything": all of it under new ids, references between them following', () => {
    const c = duplicateMap(map, 'Camp 2', true, fresh);
    const ids = [...c.walls, ...c.zones, ...c.lights, ...c.sounds, ...c.assets].map((x) => x.id);
    expect(ids.some((id) => ['w1', 'tent', 'lamp', 'brook', 'a1'].includes(id))).toBe(false);
    expect(c.sounds[0]).toMatchObject({ sound: 'library/brook.ogg' });
    expect(c.startFog!.revealed).toHaveLength(1);
    // The original is untouched.
    expect(map.walls[0]!.id).toBe('w1');
  });

  it('a copy is a map of its own: it gets its id with its first save', () => {
    expect(duplicateMap({ ...map, id: 'map-first' }, 'Camp 2', true, fresh).id).toBeUndefined();
    expect(duplicateMap({ ...map, id: 'map-first' }, 'Camp 2', false, fresh).id).toBeUndefined();
  });
});

describe('duplicating a map with storeys (E-102)', () => {
  const built = mapFromFile(MapFileSchema.parse({
    kind: 'map', schemaVersion: MAP_VERSION, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
    storeys: [
      {
        id: 'eg', name: 'Erdgeschoss',
        ground: { media: { file: 'eg.ground.png' }, slots: ['builtin:textures/terrain/temperate-grass'] },
        patterns: [{ id: 'pt1', texture: 'builtin:textures/patterns/wood', shape: [{ outer: [[0, 0], [70, 0], [70, 70]], holes: [] }] }],
        walls: [
          { id: 'w1', style: null, points: [{ x: 0, y: 0 }, { x: 140, y: 0 }] },
          { id: 'w2', style: 'builtin:textures/walls/brick', points: [{ x: 0, y: 0 }, { x: 0, y: 140 }, { x: 70, y: 210 }] },
        ],
        buildings: [{ id: 'b1', shape: [{ outer: [[0, 0], [140, 0], [140, 140], [0, 140]], holes: [] }], floor: 'builtin:textures/patterns/wood', wall: 'builtin:textures/walls/brick' }],
        openings: [
          { id: 'o1', kind: 'door', look: 'builtin:textures/openings/door-wood', wall: 'w2', at: 30, width: 40 },
          { id: 'o2', kind: 'door', look: 'builtin:textures/openings/door-wood', wall: 'b1~0', at: 70, width: 40 },
        ],
      },
      {
        id: 'og', name: 'Obergeschoss', walls: [{ id: 'w9', style: 'builtin:textures/walls/brick', points: [{ x: 5, y: 5 }, { x: 6, y: 6 }] }],
        buildings: [{ id: 'b9', shape: [{ outer: [[0, 0], [70, 0], [70, 70]], holes: [] }], floor: null, wall: 'builtin:textures/walls/brick' }],
        openings: [{ id: 'o9', kind: 'window', wall: 'w9', at: 0, width: 1 }, { id: 'o8', kind: 'window', wall: 'b9~0', at: 10, width: 1 }],
      },
    ],
  }));

  it('"with everything": every storey under new ids, an opening following its wall – on a building\u2019s, its building', () => {
    const file = mapToFile(duplicateMap(built, 'Turm 2', true, fresh));
    const [eg, og] = file.storeys;
    const oldIds = ['pt1', 'w1', 'w2', 'o1', 'o2', 'b1', 'w9', 'o9', 'o8', 'b9'];
    const ids = [...eg!.patterns, ...eg!.walls, ...eg!.buildings, ...eg!.openings, ...og!.walls, ...og!.buildings, ...og!.openings].map((x) => x.id);
    expect(ids.some((id) => oldIds.includes(id))).toBe(false);
    expect(eg!.openings[0]!.wall).toBe(eg!.walls.find((w) => w.style)!.id);
    expect(eg!.openings[1]!.wall).toBe(`${eg!.buildings[0]!.id}~0`);
    expect(og!.openings[0]!.wall).toBe(og!.walls[0]!.id);
    expect(og!.openings[1]!.wall).toBe(`${og!.buildings[0]!.id}~0`);
    expect(eg!.ground.slots).toEqual(['builtin:textures/terrain/temperate-grass']);
  });

  it('"only the map": the picture on one empty storey', () => {
    const file = mapToFile(duplicateMap(built, 'Turm 3', false, fresh));
    expect(file.storeys).toHaveLength(1);
    expect(file.storeys[0]).toMatchObject({ id: 'eg', ground: { media: { file: 'eg.ground.png' } }, walls: [], openings: [], patterns: [], buildings: [] });
  });
});

describe('a map built without a picture (DC-163)', () => {
  it('its size in cells of the default grid, its slots, no picture in the file; sizes kept within limits', () => {
    const m = builtMap('Wachturm', 30, 20, ['a', 'b', 'c', 'd']);
    expect(m).toMatchObject({ name: 'Wachturm', resource: '', widthPx: 30 * DEFAULT_GRID.cellWidth, heightPx: 20 * DEFAULT_GRID.cellHeight, walls: [] });
    const file = mapToFile(m);
    expect(MapFileSchema.safeParse(file).success).toBe(true);
    expect(file.storeys).toHaveLength(1);
    expect(file.storeys[0]!.ground).toEqual({ slots: ['a', 'b', 'c', 'd'], blend: 'organic' });
    expect(mapFromFile(file).resource).toBe('');
    expect(builtMap('X', 0, 999, []).widthPx).toBe(DEFAULT_GRID.cellWidth);
    expect(builtMap('X', 0, 999, []).heightPx).toBe(200 * DEFAULT_GRID.cellHeight);
    expect(builtMap('X', Number.NaN, 2, []).widthPx).toBe(DEFAULT_GRID.cellWidth);
  });
});
