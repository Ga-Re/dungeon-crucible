import { describe, expect, it } from 'vitest';
import { keepUnknown } from './documents';
import { DEFAULT_GRID } from './grid';
import { MapFileSchema, SceneFileSchema, type MapFile, type SceneFile } from './sidecar';
import { mapFromFile, mapToFile, readMapFile, readSceneFile, sceneForStorey, sceneFromFile, sceneToFile } from './storeys';

/** Storeys and the file formats of the new map editor (E-102, docs/KARTENEDITOR-DATEIEN.md). */
const map18 = {
  kind: 'map', schemaVersion: 18, name: 'testkarte', resource: 'library/testkarte.png', isVideo: false, widthPx: 1940, heightPx: 600,
  grid: DEFAULT_GRID, tags: ['draußen'], mapType: 'region', subtype: 'Schwertküste',
  walls: [
    { id: 'w1', kind: 'wall', x1: 140, y1: 140, x2: 560, y2: 140 },
    { id: 'd1', kind: 'door', x1: 560, y1: 140, x2: 560, y2: 210 },
    { id: 's1', kind: 'secret-door', x1: 0, y1: 0, x2: 0, y2: 70 },
    { id: 'f1', kind: 'window', x1: 70, y1: 0, x2: 140, y2: 0 },
    { id: 'c1', kind: 'cliff', x1: 10, y1: 10, x2: 300, y2: 10 },
    // Kept aside since E-99: on a storey of the old Map Forge.
    { id: 'old', kind: 'wall', x1: 1, y1: 1, x2: 2, y2: 2, storey: 'st-keller' },
  ],
  lights: [{ id: 'l1', x: 350, y: 280, brightFt: 20, dimFt: 40, color: '#ffb14a' }],
  assets: [{ id: 'a1', assetPath: 'library/holzstamm.webp', x: 280, y: 280, rotation: 0, scale: 1 }],
  startFog: { revealed: [], remembered: [] },
  prefabs: [{ id: 'p1', prefab: 'library/lager.prefab.json' }],
};

describe('map files version 18 → 19', () => {
  it('everything moves into the storey "Erdgeschoss": walls as lines, doors, secret doors and windows as openings, cliffs as paths, all with their ids', () => {
    const r = readMapFile(JSON.stringify(map18));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const storey = (r.raw['storeys'] as Record<string, unknown>[])[0]!;
    expect(storey).toMatchObject({
      id: 'eg', name: 'Erdgeschoss',
      ground: { media: { resource: 'library/testkarte.png', isVideo: false }, slots: [], blend: 'organic' },
      walls: [{ id: 'w1', style: null, sight: 'block', points: [{ x: 140, y: 140 }, { x: 560, y: 140 }] }, { id: 'old', storey: 'st-keller' }],
      openings: [{ id: 'd1', kind: 'door', look: null, from: { x: 560, y: 140 }, to: { x: 560, y: 210 } }, { id: 's1', kind: 'secret-door' }, { id: 'f1', kind: 'window' }],
      paths: [{ id: 'c1', kind: 'cliff', texture: null, points: [{ x: 10, y: 10 }, { x: 300, y: 10 }] }],
      lights: [{ id: 'l1' }],
      assets: [{ id: 'a1' }],
    });
    expect(r.raw).not.toHaveProperty('walls');
    expect(r.raw).not.toHaveProperty('resource');
    // An unknown field stays.
    expect(r.raw['prefabs']).toEqual(map18.prefabs);
    // The flat form is the map as before: the same picture and segments with the same ids and kinds.
    const flat = r.value;
    expect(flat).toMatchObject({ schemaVersion: 19, name: 'testkarte', resource: 'library/testkarte.png', isVideo: false, subtype: 'Schwertküste' });
    expect(flat.walls.map((w) => [w.id, w.kind])).toEqual([['w1', 'wall'], ['old', 'wall'], ['d1', 'door'], ['s1', 'secret-door'], ['f1', 'window'], ['c1', 'cliff']]);
    expect(flat.walls.find((w) => w.id === 'old')).toMatchObject({ storey: 'st-keller' });
    expect(flat.lights).toEqual(map18.lights);
  });

  it('written back unchanged, the file keeps what was read (plus its defaults) – also the unknown field; a second round changes nothing', () => {
    const r = readMapFile(JSON.stringify(map18));
    if (!r.ok) throw new Error('not read');
    const out = keepUnknown(MapFileSchema, r.raw, mapToFile(r.value));
    expect(out).toMatchObject(r.raw);
    const again = readMapFile(JSON.stringify(out));
    if (!again.ok) throw new Error('not read again');
    expect(keepUnknown(MapFileSchema, again.raw, mapToFile(again.value))).toEqual(out);
  });

  it('a video map stays a video', () => {
    const r = readMapFile(JSON.stringify({ ...map18, resource: 'library/fluss.webm', isVideo: true }));
    if (!r.ok) throw new Error('not read');
    expect(r.value).toMatchObject({ resource: 'library/fluss.webm', isVideo: true });
    expect(mapToFile(r.value).storeys[0]!.ground.media).toEqual({ resource: 'library/fluss.webm', isVideo: true });
  });
});

/** A map of version 19 with what the old tools cannot show and a second storey. */
const built: MapFile = MapFileSchema.parse({
  kind: 'map', schemaVersion: 19, name: 'Wachturm', widthPx: 2100, heightPx: 1540, grid: DEFAULT_GRID,
  storeys: [
    {
      id: 'eg', name: 'Erdgeschoss',
      ground: { slots: ['builtin:textures/terrain/temperate-earth', 'builtin:textures/terrain/temperate-grass'], blend: 'smooth' },
      patterns: [{ id: 'pt1', texture: 'builtin:textures/patterns/wood', shape: [{ outer: [[0, 0], [100, 0], [100, 100]], holes: [] }] }],
      walls: [
        { id: 'w1', style: null, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] },
        { id: 'w2', style: 'builtin:textures/walls/dungeon-stone', thickness: 16, points: [{ x: 0, y: 0 }, { x: 0, y: 100, bend: 0.3 }, { x: 50, y: 150 }] },
      ],
      openings: [
        { id: 'o1', kind: 'door', from: { x: 10, y: 0 }, to: { x: 50, y: 0 }, open: true },
        { id: 'o2', kind: 'door', look: 'builtin:textures/openings/door-wood', wall: 'w2', at: 40, width: 44 },
        { id: 'o3', kind: 'hole', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } },
      ],
      paths: [{ id: 'p1', kind: 'path', texture: 'builtin:textures/paths/trail', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }], width: 70 }],
      lights: [{ id: 'l1', x: 1, y: 1, brightFt: 10, dimFt: 20, color: '#ffffff' }],
    },
    { id: 'og', name: 'Obergeschoss', walls: [{ id: 'w9', style: null, points: [{ x: 5, y: 5 }, { x: 6, y: 6 }] }] },
  ],
});

describe('a map with storeys', () => {
  it('shows the old tools only what they can edit; the rest goes back unchanged', () => {
    const flat = mapFromFile(built);
    expect(flat.walls.map((w) => w.id)).toEqual(['w1', 'o1']);
    expect(flat.walls[1]).toMatchObject({ kind: 'door', x1: 10, x2: 50, open: true });
    expect(flat.resource).toBe('');
    expect(flat.aside).toMatchObject({ storey: 'eg', walls: [{ id: 'w2' }], openings: [{ id: 'o2' }, { id: 'o3' }], paths: [{ id: 'p1' }] });
    expect(mapToFile(flat)).toEqual(built);
  });

  it('a change on the shown storey reaches the file; the other storey stays as it was', () => {
    const flat = mapFromFile(built);
    flat.walls.push({ id: 'w3', kind: 'wall', x1: 0, y1: 0, x2: 0, y2: 9 });
    flat.lights = [];
    const file = mapToFile(flat);
    expect(file.storeys[0]!.walls.map((w) => w.id)).toEqual(['w1', 'w3', 'w2']);
    expect(file.storeys[0]!.lights).toEqual([]);
    expect(file.storeys[0]!.patterns).toEqual(built.storeys[0]!.patterns);
    expect(file.storeys[1]).toEqual(built.storeys[1]);
  });

  it('can show the other storey', () => {
    const flat = mapFromFile(built, 'og');
    expect(flat.walls.map((w) => w.id)).toEqual(['w9']);
    expect(mapToFile(flat)).toEqual(built);
  });

  it('a map made without a file (new or from a view) gets the storey "Erdgeschoss"', () => {
    const { aside: _a, ...plain } = mapFromFile(built);
    const file = mapToFile({ ...plain, resource: 'library/neu.png' });
    expect(file.storeys.map((s) => [s.id, s.name])).toEqual([['eg', 'Erdgeschoss']]);
    expect(file.storeys[0]!.ground.media).toEqual({ resource: 'library/neu.png', isVideo: false });
  });
});

const fog = (x: number) => ({ revealed: [{ outer: [[0, 0], [x, 0], [x, x]] as [number, number][], holes: [] }], remembered: [] });
const token = (id: string, extra = {}) => ({ id, name: id, kind: 'pc', label: id, x: 1, y: 1, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, ...extra });

describe('scene files version 15 → 16', () => {
  it('the fog, the start fog and the figures go to the first storey; figures kept aside stay on theirs', () => {
    const scene15 = {
      kind: 'scene', schemaVersion: 15, name: 'S', mapSidecar: 'library/testkarte.png.dm.json', fog: fog(10),
      tokens: [token('t1'), token('t2', { storey: 'st-keller' })],
      added: { walls: [{ id: 'aw', kind: 'wall', x1: 0, y1: 0, x2: 1, y2: 1 }] },
      start: { fog: fog(5), tokens: [token('t1')] },
    };
    const r = readSceneFile(JSON.stringify(scene15));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.raw).toMatchObject({ fogs: { eg: fog(10) }, start: { fogs: { eg: fog(5) } }, added: { eg: { walls: [{ id: 'aw' }] } } });
    expect((r.raw['tokens'] as { storey: string }[]).map((t) => t.storey)).toEqual(['eg', 'st-keller']);
    // The flat form: the storey's fog, its figures, its own elements.
    expect(r.value.fog).toEqual(fog(10));
    expect(r.value.start!.fog).toEqual(fog(5));
    expect(r.value.tokens.map((t) => t.id)).toEqual(['t1']);
    expect(r.value.added.walls.map((w) => w.id)).toEqual(['aw']);
    expect(keepUnknown(SceneFileSchema, r.raw, sceneToFile(r.value))).toMatchObject(r.raw);
  });

  it('a scene with two storeys: the TV storey shown, the other kept as it was', () => {
    const file: SceneFile = SceneFileSchema.parse({
      kind: 'scene', schemaVersion: 16, name: 'S', mapSidecar: 'm', tvStorey: 'og',
      fogs: { eg: fog(1), og: fog(2) },
      tokens: [token('a', { storey: 'eg' }), token('b', { storey: 'og' })],
    });
    const flat = sceneFromFile(file);
    expect(flat.fog).toEqual(fog(2));
    expect(flat.tokens.map((t) => t.id)).toEqual(['b']);
    flat.fog = fog(3);
    const back = sceneToFile(flat);
    expect(back.fogs).toEqual({ eg: fog(1), og: fog(3) });
    expect(back.tvStorey).toBe('og');
    expect(back.tokens.map((t) => [t.id, t.storey])).toEqual([['b', 'og'], ['a', 'eg']]);
  });
});

describe('fields of the storeys before E-99 (E-40) in old files', () => {
  it('a map’s old storey list is kept aside under another name, not overwritten', () => {
    const old = [{ id: 'storey-abcd1234', name: 'Keller', level: -1 }];
    const r = readMapFile(JSON.stringify({ ...map18, storeys: old }));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.raw['legacyStoreys']).toEqual(old);
    expect((r.raw['storeys'] as { id: string }[]).map((s) => s.id)).toEqual(['eg']);
    expect(keepUnknown(MapFileSchema, r.raw, mapToFile(r.value))).toMatchObject({ legacyStoreys: old });
  });

  it('a scene’s old TV storey does not choose the storey shown; figures on old storeys stay aside', () => {
    const r = readSceneFile(JSON.stringify({
      kind: 'scene', schemaVersion: 15, name: 'S', mapSidecar: 'm', fog: fog(10), tvStorey: 'storey-abcd1234',
      tokens: [token('t1'), token('t2', { storey: 'storey-abcd1234' })], start: { fog: fog(5), tvStorey: 'storey-abcd1234' },
    }));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.raw).toMatchObject({ legacyTvStorey: 'storey-abcd1234', start: { legacyTvStorey: 'storey-abcd1234' } });
    expect(r.raw).not.toHaveProperty('tvStorey');
    expect(r.value.fog).toEqual(fog(10));
    expect(r.value.tokens.map((t) => t.id)).toEqual(['t1']);
  });
});

describe('unknown fields', () => {
  it('inside a scene’s own elements per storey survive', () => {
    const r = readSceneFile(JSON.stringify({
      kind: 'scene', schemaVersion: 15, name: 'S', mapSidecar: 'm', fog: fog(1),
      added: { walls: [{ id: 'aw', kind: 'wall', x1: 0, y1: 0, x2: 1, y2: 1, foo: 'kept' }], bar: 'kept too' },
    }));
    if (!r.ok) throw new Error(r.errors.join());
    expect(keepUnknown(SceneFileSchema, r.raw, sceneToFile(r.value))).toMatchObject({ added: { eg: { walls: [{ id: 'aw', foo: 'kept' }], bar: 'kept too' } } });
  });
});

describe('the scene follows the storey the map shows', () => {
  it('a scene file read for another storey is shown with the map’s storey', () => {
    const file: SceneFile = SceneFileSchema.parse({
      kind: 'scene', schemaVersion: 16, name: 'S', mapSidecar: 'm', tvStorey: 'og',
      fogs: { eg: fog(1), og: fog(2) },
      tokens: [token('a', { storey: 'eg' }), token('b', { storey: 'og' })],
    });
    const flat = sceneForStorey(sceneFromFile(file), 'eg');
    expect(flat.fog).toEqual(fog(1));
    expect(flat.tokens.map((t) => t.id)).toEqual(['a']);
    expect(sceneToFile(flat)).toMatchObject({ fogs: { eg: fog(1), og: fog(2) }, tvStorey: 'og' });
  });
});
