import { describe, expect, it } from 'vitest';
import { keepUnknown } from './documents';
import { sceneFromDocuments, sceneOverrideFromScene } from './persistence';
import { DEFAULT_GRID } from './grid';
import { MAP_VERSION, MapFileSchema, SCENE_VERSION, SceneFileSchema, type MapFile, type SceneFile } from './sidecar';
import { atStorey, partyStorey, shownStoreyOf, storeyBelow, storeysOf, withStoreyAdded, withStoreyAt, withStoreyRemoved, withStoreyRenamed, groundOf, patternsOf, withPatterns, mapFromFile, mapToFile, readMapFile, readSceneFile, sceneForStorey, sceneFromFile, sceneToFile, withGround } from './storeys';

/** Storeys and the file formats of the new map editor (E-102, docs/KARTENEDITOR-DATEIEN.md). */
/** A map file of the current version with the plain elements the flat form shows, and an unknown field. */
const map19 = {
  kind: 'map', schemaVersion: MAP_VERSION, name: 'testkarte', widthPx: 1940, heightPx: 600,
  grid: DEFAULT_GRID, tags: ['draußen'], mapType: 'region', subtype: 'Schwertküste',
  storeys: [{
    id: 'eg', name: 'Erdgeschoss',
    ground: { media: { resource: 'library/testkarte.png', isVideo: false }, slots: [], blend: 'organic' },
    walls: [{ id: 'w1', style: null, sight: 'block', points: [{ x: 140, y: 140 }, { x: 560, y: 140 }] }],
    openings: [
      { id: 'd1', kind: 'door', look: null, from: { x: 560, y: 140 }, to: { x: 560, y: 210 } },
      { id: 's1', kind: 'secret-door', look: null, from: { x: 0, y: 0 }, to: { x: 0, y: 70 } },
      { id: 'f1', kind: 'window', look: null, from: { x: 70, y: 0 }, to: { x: 140, y: 0 } },
    ],
    paths: [{ id: 'c1', kind: 'cliff', texture: null, points: [{ x: 10, y: 10 }, { x: 300, y: 10 }] }],
    lights: [{ id: 'l1', x: 350, y: 280, brightFt: 20, dimFt: 40, color: '#ffb14a' }],
    assets: [{ id: 'a1', assetPath: 'library/holzstamm.webp', x: 280, y: 280, rotation: 0, scale: 1 }],
  }],
  future: { kept: true },
};

describe('map files', () => {
  it('the flat form shows the storey: its picture, plain walls and cliffs as segments with their ids; openings always aside (DC-149)', () => {
    const r = readMapFile(JSON.stringify(map19));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.value).toMatchObject({ name: 'testkarte', resource: 'library/testkarte.png', isVideo: false, subtype: 'Schwertküste' });
    expect(r.value.walls.map((w) => [w.id, w.kind])).toEqual([['w1', 'wall'], ['c1', 'cliff']]);
    expect(r.value.aside!.openings.map((o) => o.id)).toEqual(['d1', 's1', 'f1']);
    expect(r.value.lights).toEqual(map19.storeys[0]!.lights);
  });

  it('written back unchanged, the file keeps what was read (plus its defaults) – also the unknown field; a second round changes nothing', () => {
    const r = readMapFile(JSON.stringify(map19));
    if (!r.ok) throw new Error('not read');
    const out = keepUnknown(MapFileSchema, r.raw, mapToFile(r.value));
    expect(out).toMatchObject(r.raw);
    const again = readMapFile(JSON.stringify(out));
    if (!again.ok) throw new Error('not read again');
    expect(keepUnknown(MapFileSchema, again.raw, mapToFile(again.value))).toEqual(out);
  });

  it('a video map stays a video', () => {
    const video = { ...map19, storeys: [{ ...map19.storeys[0]!, ground: { media: { resource: 'library/fluss.webm', isVideo: true } } }] };
    const r = readMapFile(JSON.stringify(video));
    if (!r.ok) throw new Error('not read');
    expect(r.value).toMatchObject({ resource: 'library/fluss.webm', isVideo: true });
    expect(mapToFile(r.value).storeys[0]!.ground.media).toEqual({ resource: 'library/fluss.webm', isVideo: true });
  });

  it('a file of an earlier development version is not read (E-103)', () => {
    expect(readMapFile(JSON.stringify({ ...map19, schemaVersion: MAP_VERSION - 1 }))).toMatchObject({ ok: false, reason: 'older' });
  });
});

/** A map of the current version with what the old tools cannot show and a second storey. */
const built: MapFile = MapFileSchema.parse({
  kind: 'map', schemaVersion: 30, name: 'Wachturm', widthPx: 2100, heightPx: 1540, grid: DEFAULT_GRID,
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
    expect(flat.walls.map((w) => w.id)).toEqual(['w1']);
    expect(flat.resource).toBe('');
    expect(flat.aside).toMatchObject({ storey: 'eg', walls: [{ id: 'w2' }], openings: [{ id: 'o1', open: true }, { id: 'o2' }, { id: 'o3' }], paths: [{ id: 'p1' }] });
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

  it('a cliff with any version-21 field stays aside and goes back unchanged (DC-156)', () => {
    const file = MapFileSchema.parse({ ...built, storeys: [{ ...built.storeys[0], paths: [{ id: 'c2', kind: 'cliff', texture: null, points: [{ x: 0, y: 0 }, { x: 9, y: 0 }], smooth: 0.5 }] }, built.storeys[1]] });
    const flat = mapFromFile(file);
    expect(flat.walls.some((w) => w.id === 'c2')).toBe(false);
    expect(flat.aside?.paths.map((p) => p.id)).toEqual(['c2']);
    expect(mapToFile(flat)).toEqual(file);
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

describe('editor flags (E-110)', () => {
  it('a plain wall or cliff with a name or a flag stays a line, so they are kept', () => {
    const file = MapFileSchema.parse({
      kind: 'map', schemaVersion: MAP_VERSION, name: 'F', widthPx: 100, heightPx: 100, grid: { ...DEFAULT_GRID },
      storeys: [{
        id: 'eg', name: 'EG',
        walls: [
          { id: 'w1', style: null, sight: 'block', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] },
          { id: 'w2', style: null, sight: 'block', points: [{ x: 0, y: 0 }, { x: 0, y: 10 }], name: 'Nordwand', locked: true },
        ],
        paths: [{ id: 'c1', kind: 'cliff', texture: null, points: [{ x: 0, y: 0 }, { x: 10, y: 10 }], editorHidden: true }],
      }],
    });
    const flat = mapFromFile(file);
    expect(flat.walls.map((w) => w.id)).toEqual(['w1']);
    expect(flat.aside!.walls).toEqual([file.storeys[0]!.walls[1]]);
    expect(flat.aside!.paths.map((p) => p.id)).toEqual(['c1']);
    expect(mapToFile(flat).storeys[0]!.walls[1]).toMatchObject({ id: 'w2', name: 'Nordwand', locked: true });
  });
});

describe('managing storeys (DC-160)', () => {
  it('added on top, renamed, moved, removed – the shown one keeps its flat form and what was changed on it', () => {
    let flat = mapFromFile(built);
    flat.walls.push({ id: 'w3', kind: 'wall', x1: 0, y1: 0, x2: 0, y2: 9 });
    flat = withStoreyAdded(flat, 'dg', 'Dach');
    expect(storeysOf(flat).map((x) => x.id)).toEqual(['eg', 'og', 'dg']);
    expect(shownStoreyOf(flat)).toBe('eg');
    expect(flat.walls.map((w) => w.id)).toContain('w3');
    flat = withStoreyRenamed(flat, 'og', 'Obergeschoss');
    flat = withStoreyAt(flat, 'dg', 1);
    expect(storeysOf(flat).map((x) => [x.id, x.name])).toEqual([['eg', 'Erdgeschoss'], ['dg', 'Dach'], ['og', 'Obergeschoss']]);
    // Dragged to the bottom, past the end: put at the end.
    expect(storeysOf(withStoreyAt(flat, 'og', 0)).map((x) => x.id)).toEqual(['og', 'eg', 'dg']);
    expect(storeysOf(withStoreyAt(flat, 'eg', 9)).map((x) => x.id)).toEqual(['dg', 'og', 'eg']);
    expect(storeyBelow(flat, 'og')).toMatchObject({ id: 'dg', name: 'Dach' });
    expect(storeyBelow(flat, 'eg')).toBeNull();
    flat = withStoreyRemoved(flat, 'dg');
    expect(storeysOf(flat).map((x) => x.id)).toEqual(['eg', 'og']);
    expect(mapToFile(flat).storeys[0]!.walls.map((w) => w.id)).toContain('w3');
    // The last one stays.
    expect(storeysOf(withStoreyRemoved(withStoreyRemoved(flat, 'og'), 'eg')).map((x) => x.id)).toEqual(['eg']);
  });

  it('the shown storey removed: the map shows the first then', () => {
    const flat = withStoreyRemoved(mapFromFile(built, 'og'), 'og');
    expect(shownStoreyOf(flat)).toBe('eg');
  });

  it('map and scene shown on another storey: its walls, its figures and fog; back again as it was', () => {
    const flat = mapFromFile(built);
    const at = atStorey(flat, null, 'og');
    expect(shownStoreyOf(at.map)).toBe('og');
    expect(at.map.walls.map((w) => w.id)).toEqual(['w9']);
    expect(mapToFile(atStorey(at.map, null, 'eg').map)).toEqual(built);
  });
});

describe('the painted ground of the storey shown (DC-146)', () => {
  it('slots and blending reach the shown storey in the file; its picture and the other storey stay', () => {
    const flat = mapFromFile(built, 'og');
    expect(groundOf(flat.aside)).toEqual({ slots: [], blend: 'organic' });
    const aside = withGround(flat.aside, { slots: ['pack:Grundset/terrain/grass.webp'], blend: 'smooth' });
    expect(groundOf(aside)).toEqual({ slots: ['pack:Grundset/terrain/grass.webp'], blend: 'smooth' });
    const file = mapToFile({ ...flat, aside });
    expect(file.storeys.find((s) => s.id === 'og')!.ground).toMatchObject({ slots: ['pack:Grundset/terrain/grass.webp'], blend: 'smooth' });
    expect(file.storeys.find((s) => s.id === 'eg')).toEqual(built.storeys.find((s) => s.id === 'eg'));
  });

  it('a map without anything aside gets the first storey with the ground', () => {
    const r = readMapFile(JSON.stringify(map19));
    if (!r.ok) throw new Error('unreadable');
    const { aside: _a, ...plain } = r.value;
    const file = mapToFile({ ...plain, aside: withGround(undefined, { slots: ['a', 'b'], blend: 'organic' }) });
    expect(file.storeys.map((s) => [s.id, s.ground.slots])).toEqual([['eg', ['a', 'b']]]);
    expect(file.storeys[0]!.ground.media).toEqual({ resource: 'library/testkarte.png', isVideo: false });
  });
});

describe('the pattern areas of the storey shown (DC-147)', () => {
  it('replaced on the storey shown only; the other storey keeps its own', () => {
    const flat = mapFromFile(built, 'og');
    const p = { id: 'pn', texture: 't', drawLayer: 100, shape: [{ outer: [[0, 0], [9, 0], [9, 9]] as [number, number][], holes: [] }], rotation: 0, opacity: 1, outline: false, softEdge: 0 };
    const aside = withPatterns(flat.aside, [p]);
    expect(patternsOf(aside)).toEqual([p]);
    const file = mapToFile({ ...flat, aside });
    expect(file.storeys.find((s) => s.id === 'og')!.patterns).toEqual([p]);
    expect(file.storeys.find((s) => s.id === 'eg')!.patterns).toEqual(built.storeys.find((s) => s.id === 'eg')!.patterns);
    expect(patternsOf(undefined)).toEqual([]);
  });
});

const fog = (x: number) => ({ revealed: [{ outer: [[0, 0], [x, 0], [x, x]] as [number, number][], holes: [] }], remembered: [] });
const token = (id: string, extra = {}) => ({ id, name: id, kind: 'pc', label: id, x: 1, y: 1, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, ...extra });

describe('scene files', () => {
  it('the flat form holds the storey’s fog, start fog, figures and own elements; written back unchanged', () => {
    const file = {
      kind: 'scene', schemaVersion: SCENE_VERSION, name: 'S', map: 'library/testkarte.png.dm.json',
      fogs: { eg: fog(10) }, tokens: [token('t1', { storey: 'eg' })],
      added: { eg: { walls: [{ id: 'aw', kind: 'wall', x1: 0, y1: 0, x2: 1, y2: 1, foo: 'kept' }], bar: 'kept too' } },
      start: { fogs: { eg: fog(5) }, tokens: [token('t1', { storey: 'eg' })] },
    };
    const r = readSceneFile(JSON.stringify(file));
    if (!r.ok) throw new Error(r.errors.join());
    expect(r.value.fog).toEqual(fog(10));
    expect(r.value.start!.fog).toEqual(fog(5));
    expect(r.value.tokens.map((t) => t.id)).toEqual(['t1']);
    expect(r.value.added.walls.map((w) => w.id)).toEqual(['aw']);
    // Unknown fields, also inside the own elements per storey, survive.
    expect(keepUnknown(SceneFileSchema, r.raw, sceneToFile(r.value))).toMatchObject(r.raw);
  });

  it('a scene with two storeys: the TV storey shown, the other kept as it was', () => {
    const file: SceneFile = SceneFileSchema.parse({
      kind: 'scene', schemaVersion: 20, name: 'S', map: 'm', tvStorey: 'og',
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

describe('the scene follows the storey the map shows', () => {
  it('a scene file read for another storey is shown with the map’s storey', () => {
    const file: SceneFile = SceneFileSchema.parse({
      kind: 'scene', schemaVersion: 20, name: 'S', map: 'm', tvStorey: 'og',
      fogs: { eg: fog(1), og: fog(2) },
      tokens: [token('a', { storey: 'eg' }), token('b', { storey: 'og' })],
    });
    const flat = sceneForStorey(sceneFromFile(file), 'eg');
    expect(flat.fog).toEqual(fog(1));
    expect(flat.tokens.map((t) => t.id)).toEqual(['a']);
    expect(sceneToFile(flat)).toMatchObject({ fogs: { eg: fog(1), og: fog(2) }, tvStorey: 'og' });
  });
});

describe('states of what a scene does not show', () => {
  it('kept for what lies aside and what is only hidden; dropped for what is gone; an opening’s state is the scene’s', () => {
    const file = MapFileSchema.parse({
      ...built,
      storeys: [built.storeys[0], { id: 'og', name: 'Obergeschoss', lights: [{ id: 'l9', x: 1, y: 1, brightFt: 5, dimFt: 10, color: '#ffffff' }], assets: [{ id: 'kiste', assetPath: 'library/kiste.png', x: 1, y: 1 }] }],
    });
    const map = mapFromFile(file);
    const read = sceneFromFile(SceneFileSchema.parse({
      kind: 'scene', schemaVersion: SCENE_VERSION, name: 'S', map: 'm', fogs: { eg: fog(1) },
      // o1, o2: openings aside; l9 and kiste: on the other storey; zz: gone; l1: hidden here.
      doors: { o2: true, o1: true, zz: true, 'kiste:door': true },
      lights: { l9: false, l1: false, zz: false },
      soundLevels: { 'kiste:sound': 0.4, zz: 0.1 },
      interiors: { kiste: true },
      hidden: ['l1'],
    }));
    const view = sceneFromDocuments(map, read, null);
    expect(view.openingsOpen).toMatchObject({ o1: true, o2: true });
    view.openingsOpen = { ...view.openingsOpen, o1: false };
    const out = sceneOverrideFromScene(view, 'S', 'm', { round: 1, turn: 0 }, map, { overrides: read.overrides, added: read.added, hidden: read.hidden, doors: read.doors, lights: read.lights, discoveredZones: read.discoveredZones, soundLevels: read.soundLevels });
    expect(out.doors).toMatchObject({ o2: true, o1: false, 'kiste:door': true });
    expect(out.doors).not.toHaveProperty('zz');
    expect(out.lights).toMatchObject({ l9: false, l1: false });
    expect(out.lights).not.toHaveProperty('zz');
    expect(out.soundLevels).toEqual({ 'kiste:sound': 0.4 });
    expect(out.interiors).toEqual({ kiste: true });
    expect(out.hidden).toContain('l1');
  });
});

describe('storey values and ground (DC-198, E-113)', () => {
  const file = (storeys: object[]) => MapFileSchema.parse({ kind: 'map', schemaVersion: MAP_VERSION, name: 'k', widthPx: 100, heightPx: 100, grid: DEFAULT_GRID, storeys });

  it('heights: ten feet a storey with the first storey of the map at 0; a height given counts from there on', async () => {
    const { storeyHeights, depthBelow } = await import('./storeys');
    expect(storeyHeights([{ id: 'keller' }, { id: 'eg' }, { id: 'og' }])).toEqual([-10, 0, 10]);
    expect(storeyHeights([{ id: 'a' }, { id: 'b', height: 25 }, { id: 'c' }])).toEqual([0, 25, 35]);
    const map = mapFromFile(file([{ id: 'eg', name: 'Boden' }, { id: 'p', name: 'Plateau', height: 30 }]), 'p');
    expect(storeysOf(map).map((s) => s.height)).toEqual([0, 30]);
    expect(depthBelow(map.aside, 'p')).toBe(30);
    expect(depthBelow(map.aside, 'eg')).toBe(10);
  });

  it('a storey\'s own values and its ground go to the file and come back; cleared values leave no field, the ground stays said', async () => {
    const { withStoreyValues, withLand, landOf, sunShadowsOf } = await import('./storeys');
    const map = mapFromFile(file([{ id: 'eg', name: 'Boden' }]));
    const shape = [{ outer: [[0, 0], [10, 0], [10, 10]] as [number, number][], holes: [] }];
    let aside = withStoreyValues(map.aside!, 'eg', { height: -20, sunShadows: false });
    aside = withLand(aside, [{ id: 'c1', shape, fill: 'grass' }]);
    const back = mapFromFile(MapFileSchema.parse(JSON.parse(JSON.stringify(mapToFile({ ...map, aside })))));
    expect(storeysOf(back)[0]!.height).toBe(-20);
    expect(sunShadowsOf(back.aside)).toBe(false);
    expect(landOf(back.aside)).toEqual([{ id: 'c1', shape, fill: 'grass' }]);
    const cleared = withLand(withStoreyValues(back.aside!, 'eg', { height: null, sunShadows: true }), []);
    const storey = mapToFile({ ...back, aside: cleared }).storeys[0]!;
    expect('height' in storey || 'sunShadows' in storey).toBe(false);
    // No ground left is not "ground everywhere".
    expect(storey.land).toEqual([]);
  });

  it('a storey added on top is air, one added below lies under the map; a step raises onto a new storey', async () => {
    const { withStoreyAdded, withMapStep } = await import('./storeys');
    const map = mapFromFile(file([{ id: 'eg', name: 'Boden' }]));
    const more = mapToFile(withStoreyAdded(withStoreyAdded(map, 'og', 'Oben'), 'ug', 'Keller', true));
    expect(more.storeys.map((x) => [x.id, x.land])).toEqual([['ug', undefined], ['eg', undefined], ['og', []]]);
    const part = { outer: [[10, 10], [60, 10], [60, 60], [10, 60]] as [number, number][], holes: [] };
    let n = 0;
    const ids = { land: () => `l${++n}`, storey: { id: 'p', name: 'Plateau' } };
    const up = withMapStep(map, 1, { x: 20, y: 20 }, part, ids, { fill: 'grass' })!;
    expect(up.target).toBe('p');
    expect(shownStoreyOf(up.map)).toBe('eg');
    expect(mapToFile(up.map).storeys.map((x) => x.id)).toEqual(['eg', 'p']);
    const down = withMapStep(map, -1, { x: 20, y: 20 }, part, { ...ids, storey: { id: 'g', name: 'Grube' } })!;
    expect(mapToFile(down.map).storeys.map((x) => x.id)).toEqual(['g', 'eg']);
    expect(shownStoreyOf(down.map)).toBe('eg');
  });
});

describe('the storey of the party (DC-202)', () => {
  const order = ['ug', 'eg', 'og'];
  it('where most player characters stand', () => {
    expect(partyStorey(order, ['og', 'og', 'eg'])).toBe('og');
  });
  it('of equals the lowest', () => {
    expect(partyStorey(order, ['og', 'eg'])).toBe('eg');
  });
  it('no player character: the first; one without a storey, or on one that is gone, stands on the first', () => {
    expect(partyStorey(order, [])).toBe('ug');
    expect(partyStorey(order, [undefined, 'gone', 'og'])).toBe('ug');
  });
});
