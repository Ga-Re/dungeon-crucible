import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab, readDoc, saveCampaign, switchScene, writeDoc } from './campaign';
import { MAP_VERSION, MapFileSchema, MapSidecarSchema } from '../core/sidecar';
import { mapFromFile } from '../core/storeys';
import { addLight, answerTransitionAsk, moveToken, produceFrame, setTool, setWorkspace, sightWalls, state, undo } from './store';
import { transitionClick } from './transitions';
import { deleteSelectedShape, moveSelectedShape, pickTransition, selectedTransition } from './shapeSelection';
import { transitionsOf } from '../core/storeys';
import { addStorey, moveStoreyTo, moveTokenToStorey, removeStorey, renameStorey, setTvStorey, showStorey, shownStorey, shownStoreys, tvStorey } from './storeys';

/** Files with storeys (E-102): what the tools cannot edit yet survives editing and saving. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const SCENE = 'campaigns/c/scenes/turm.scene.json';
const fog = (x: number) => ({ revealed: [{ outer: [[0, 0], [x, 0], [x, x]], holes: [] }], remembered: [] });

const mapFile = {
  kind: 'map', schemaVersion: 30, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
  storeys: [
    {
      id: 'eg', name: 'Erdgeschoss',
      ground: { media: { resource: 'library/turm.png', isVideo: false }, slots: ['builtin:textures/terrain/temperate-grass'], blend: 'organic' },
      patterns: [{ id: 'pt1', texture: 'builtin:textures/patterns/wood', shape: [{ outer: [[0, 0], [70, 0], [70, 70]], holes: [] }], futureField: 'kept' }],
      walls: [
        { id: 'w1', style: null, sight: 'block', points: [{ x: 0, y: 0 }, { x: 140, y: 0 }] },
        { id: 'w2', style: 'builtin:textures/walls/brick', points: [{ x: 0, y: 0 }, { x: 0, y: 140 }, { x: 70, y: 210 }] },
      ],
      openings: [{ id: 'o1', kind: 'door', look: null, from: { x: 140, y: 0 }, to: { x: 210, y: 0 } }],
    },
    { id: 'og', name: 'Obergeschoss', lights: [{ id: 'l9', x: 1, y: 1, brightFt: 5, dimFt: 10, color: '#ffffff' }] },
  ],
};

beforeEach(() => {
  files = new Map([[MAP, JSON.stringify(mapFile)]]);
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

describe('editing a map with storeys', () => {
  it('the Map Forge shows the first storey; a light added is saved there, the rest of the file stays', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    // The flat view: the plain sight line, not the styled wall; the door stays an opening (DC-149) and still blocks sight.
    expect(state.scene.walls.map((w) => [w.id, w.kind])).toEqual([['w1', 'wall']]);
    expect(sightWalls(state.scene).find((w) => w.id === 'o1')).toMatchObject({ kind: 'door', open: false });
    addLight({ x: 350, y: 350 });
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.schemaVersion).toBe(MAP_VERSION);
    const [eg, og] = saved.storeys;
    expect(eg.lights).toHaveLength(1);
    expect(eg.walls.map((w: { id: string }) => w.id)).toEqual(['w1', 'w2']);
    expect(eg.walls[1]).toMatchObject({ style: 'builtin:textures/walls/brick', points: [{}, {}, {}] });
    expect(eg.openings).toEqual([{ id: 'o1', kind: 'door', look: null, from: { x: 140, y: 0 }, to: { x: 210, y: 0 } }]);
    expect(eg.patterns[0]).toMatchObject({ id: 'pt1', futureField: 'kept' });
    expect(eg.ground).toEqual(mapFile.storeys[0]!.ground);
    expect(og).toEqual({ ...mapFile.storeys[1], ground: { slots: [], blend: 'organic' }, patterns: [], buildings: [], waters: [], walls: [], openings: [], paths: [], zones: [], pois: [], sounds: [], assets: [], transitions: [], roofs: [], materials: [] });
  });
});

describe('a scene with storeys', () => {
  it('playing on the first storey keeps the other storey’s fog and figures', async () => {
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP,
      fogs: { eg: fog(70), og: fog(140) },
      tokens: [{ id: 't9', name: 'Wache', label: 'W', kind: 'npc', x: 1, y: 1, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'og' }],
    }));
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    expect(state.scene.fog).toEqual(fog(70));
    expect(state.scene.tokens).toEqual([]);
    state.dirty = true;
    await saveCampaign(true);
    const saved = JSON.parse(files.get(SCENE)!);
    expect(saved.fogs.og).toEqual(fog(140));
    expect(saved.tokens.map((t: { id: string; storey: string }) => [t.id, t.storey])).toEqual([['t9', 'og']]);
  });
});

describe('several storeys (DC-160)', () => {
  it('another storey shown: its elements; added, renamed, removed (undoable) – saved as the file has them', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    expect(shownStoreys().map((x) => x.id)).toEqual(['eg', 'og']);
    await showStorey('og');
    expect(shownStorey()).toBe('og');
    expect(state.scene.lights.map((l) => l.id)).toEqual(['l9']);
    expect(state.scene.walls).toEqual([]);
    await addStorey('Dach');
    expect(shownStoreys().map((x) => x.name)).toEqual(['Erdgeschoss', 'Obergeschoss', 'Dach']);
    const roof = shownStorey();
    expect(roof).not.toBe('og');
    renameStorey(roof, 'Dachboden');
    expect(shownStoreys()[2]!.name).toBe('Dachboden');
    await removeStorey('og');
    expect(shownStoreys().map((x) => x.id)).toEqual(['eg', roof]);
    undo();
    expect(shownStoreys().map((x) => x.id)).toEqual(['eg', 'og', roof]);
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.storeys.map((x: { id: string; name: string }) => [x.id, x.name])).toEqual([['eg', 'Erdgeschoss'], ['og', 'Obergeschoss'], [roof, 'Dachboden']]);
    expect(saved.storeys[1].lights).toHaveLength(1);
    expect(saved.storeys[0].walls.map((w: { id: string }) => w.id)).toEqual(['w1', 'w2']);
  });

  it('the TV shows the storey chosen for the scene, with its own figures; a figure put on another storey goes there', async () => {
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP,
      fogs: { eg: fog(70), og: fog(140) },
      tokens: [
        { id: 't1', name: 'Held', label: 'H', kind: 'pc', x: 100, y: 100, size: 1, ringColor: '#ffffff', visionFt: 60, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' },
        { id: 't9', name: 'Wache', label: 'W', kind: 'npc', x: 1, y: 1, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'og' },
      ],
    }));
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    state.tvScenePath = state.scenePath;
    expect(tvStorey()).toBe('eg');
    expect(state.scene.tokens.map((t) => t.id)).toEqual(['t1']);
    setTvStorey('og');
    expect(tvStorey()).toBe('og');
    // The DM still sees the ground floor; the TV the upper one, its fog.
    expect(state.scene.tokens.map((t) => t.id)).toEqual(['t1']);
    const frame = produceFrame(Date.now());
    expect(JSON.stringify(frame)).not.toContain('"t1"');
    moveTokenToStorey('t1', 'og');
    expect(state.scene.tokens).toEqual([]);
    // None chosen again: the ground floor – the TV follows nobody (DM 2026-12-05), wherever the party stands.
    setTvStorey(null);
    expect(tvStorey()).toBe('eg');
    expect(JSON.stringify(produceFrame(Date.now()))).not.toContain('"t1"');
    await showStorey('og');
    moveTokenToStorey('t1', 'eg');
    expect(tvStorey()).toBe('eg');
    expect(JSON.stringify(produceFrame(Date.now()))).toContain('"t1"');
    await saveCampaign(true);
    expect(JSON.parse(files.get(SCENE)!).tvStorey).toBeUndefined();
    await showStorey('eg');
    moveTokenToStorey('t1', 'og');
    setTvStorey('og');
    await saveCampaign(true);
    const saved = JSON.parse(files.get(SCENE)!);
    expect(saved.tvStorey).toBe('og');
    expect(saved.tokens.map((t: { id: string; storey: string }) => [t.id, t.storey]).sort()).toEqual([['t1', 'og'], ['t9', 'og']]);
  });
});

describe('transitions between storeys (DC-160)', () => {
  it('a pair is set on two storeys, each leading to the other; Alt + click takes it away', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    setTool('transitions');
    state.snap = false;
    transitionClick({ x: 105, y: 105 }, false);
    expect(state.transitionDraft).toEqual({ storey: 'eg', x: 105, y: 105 });
    await showStorey('og');
    transitionClick({ x: 315, y: 315 }, false);
    expect(state.transitionDraft).toBeNull();
    const up = transitionsOf(state.scene.mapAside)[0]!;
    expect(up).toMatchObject({ x: 315, y: 315, to: 'eg' });
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    const down = saved.storeys[0].transitions[0];
    expect(down).toMatchObject({ x: 105, y: 105, to: 'og', toId: up.id });
    expect(saved.storeys[1].transitions[0]).toMatchObject({ id: up.id, toId: down.id });
    transitionClick({ x: 310, y: 320 }, true);
    expect(transitionsOf(state.scene.mapAside)).toEqual([]);
    await saveCampaign(true);
    expect(JSON.parse(files.get(MAP)!).storeys[0].transitions).toEqual([]);
  });

  it('a figure let go on one is asked; yes puts it at the other end, on the other storey', async () => {
    const withPair = { ...mapFile, storeys: [{ ...mapFile.storeys[0], transitions: [{ id: 'ta', x: 105, y: 105, to: 'og', toId: 'tb' }] }, { ...mapFile.storeys[1], transitions: [{ id: 'tb', x: 315, y: 315, to: 'eg', toId: 'ta' }] }] };
    files.set(MAP, JSON.stringify(withPair));
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP, fogs: {},
      tokens: [{ id: 't1', name: 'Held', label: 'H', kind: 'pc', x: 455, y: 455, size: 1, ringColor: '#ffffff', visionFt: 60, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' }],
    }));
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    moveToken('t1', { x: 100, y: 110 }, true);
    expect(state.transitionAsk).toMatchObject({ tokenId: 't1', storey: 'og', name: 'Obergeschoss' });
    answerTransitionAsk(true);
    expect(state.scene.tokens).toEqual([]);
    await saveCampaign(true);
    const saved = JSON.parse(files.get(SCENE)!);
    expect(saved.tokens[0]).toMatchObject({ id: 't1', storey: 'og', x: 315, y: 315 });
  });
});

describe('storeys in the browser (E-110)', () => {
  it('one dragged onto another takes its place, one undo step', async () => {
    await newCampaign('C', false);
    await openMapTab(MAP);
    moveStoreyTo('eg', 1);
    expect(shownStoreys().map((x) => x.id)).toEqual(['og', 'eg']);
    // The storey shown stays shown.
    expect(shownStorey()).toBe('eg');
    undo();
    expect(shownStoreys().map((x) => x.id)).toEqual(['eg', 'og']);
  });
});

describe('transitions in the Properties (E-110)', () => {
  it('chosen with "Auswählen", moved (the other end stays) and deleted as a pair', async () => {
    const withPair = { ...mapFile, storeys: [{ ...mapFile.storeys[0], transitions: [{ id: 'ta', x: 105, y: 105, to: 'og', toId: 'tb' }] }, { ...mapFile.storeys[1], transitions: [{ id: 'tb', x: 315, y: 315, to: 'eg', toId: 'ta' }] }] };
    files.set(MAP, JSON.stringify(withPair));
    await newCampaign('C', false);
    await openMapTab(MAP);
    setTool('select');
    expect(pickTransition({ x: 110, y: 100 })).toBe(true);
    expect(selectedTransition()?.id).toBe('ta');
    moveSelectedShape(selectedTransition()!, 70, 0, true);
    expect(transitionsOf(state.scene.mapAside)[0]).toMatchObject({ id: 'ta', x: 175, y: 105 });
    deleteSelectedShape();
    expect(transitionsOf(state.scene.mapAside)).toEqual([]);
    await saveCampaign(true);
    const saved = JSON.parse(files.get(MAP)!);
    expect(saved.storeys.map((s: { transitions: unknown[] }) => s.transitions)).toEqual([[], []]);
  });
});

describe('the TV storey without a choice (DM 2026-12-02)', () => {
  it('is the first: the TV stays there while the DM looks at another storey', async () => {
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP,
      fogs: { eg: fog(700), og: fog(700) },
      tokens: [
        { id: 't1', name: 'Held', label: 'H', kind: 'pc', x: 100, y: 100, size: 1, ringColor: '#ffffff', visionFt: 60, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' },
        { id: 't2', name: 'Elfe', label: 'E', kind: 'pc', x: 100, y: 100, size: 1, ringColor: '#ffffff', visionFt: 60, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'og' },
      ],
    }));
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    state.tvScenePath = state.scenePath;
    await showStorey('og');
    expect(tvStorey()).toBe('eg');
    expect(produceFrame(Date.now()).tokens.map((t) => t.id)).toEqual(['t1']);
  });
});

describe('holes on the TV (DC-160)', () => {
  it('on an upper storey the TV gets the storey below; its figures only once the holes are known', async () => {
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP, tvStorey: 'og',
      fogs: { og: fog(700) },
      tokens: [
        { id: 't1', name: 'Held', label: 'H', kind: 'pc', x: 100, y: 100, size: 1, ringColor: '#ffffff', visionFt: 60, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'og' },
        { id: 'm1', name: 'Wache', label: 'W', kind: 'monster', x: 120, y: 120, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 5, maxHp: 5, ac: 10, initiative: 0, storey: 'eg' },
      ],
    }));
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    state.tvScenePath = state.scenePath;
    const frame = produceFrame(Date.now());
    expect(frame.map.below).not.toBeNull();
    // The upper storey's picture is not read (here: there is none): no holes, nothing from below.
    expect(frame.tokens.map((t) => t.id)).toEqual(['t1']);
    setTvStorey('eg');
    expect(produceFrame(Date.now()).map.below).toBeNull();
  });

  it('an upper storey with its own picture has no holes', async () => {
    const own = { ...mapFile, storeys: [mapFile.storeys[0], { ...mapFile.storeys[1], ground: { media: { resource: 'library/turm-og.png', isVideo: false }, slots: [], blend: 'organic' } }] };
    files.set(MAP, JSON.stringify(own));
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({ kind: 'scene', schemaVersion: 20, name: 'Turm', map: MAP, tvStorey: 'og', fogs: {}, tokens: [] }));
    setWorkspace('play');
    await switchScene('scenes/turm.scene.json');
    state.tvScenePath = state.scenePath;
    await showStorey('og');
    expect(state.scene.map.imageUrl).toBeTruthy();
    expect(produceFrame(Date.now()).map.below).toBeNull();
  });
});

describe('a file of an earlier development version (E-103)', () => {
  it('is not read; the first save over it puts the old one in the trash first', async () => {
    const trashed: string[] = [];
    window.dc!.trash = async (rel: string) => void trashed.push(rel);
    const OLD = 'library/alt.png.dm.json';
    files.set('library/alt.png', '');
    files.set(OLD, JSON.stringify({ kind: 'map', schemaVersion: 18, name: 'Alt' }));
    expect(await readDoc(OLD, 'map', MapSidecarSchema, { quiet: true })).toBeNull();
    await writeDoc(OLD, MapSidecarSchema, { ...mapFromFile(MapFileSchema.parse(mapFile)), name: 'Neu' });
    expect(trashed).toEqual([OLD]);
    expect(JSON.parse(files.get(OLD)!)).toMatchObject({ schemaVersion: MAP_VERSION, name: 'Neu' });
    // Only once: a later save just writes.
    await writeDoc(OLD, MapSidecarSchema, { ...mapFromFile(MapFileSchema.parse(mapFile)), name: 'Neuer' });
    expect(trashed).toEqual([OLD]);
  });
});
