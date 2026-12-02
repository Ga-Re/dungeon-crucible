import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DcApi } from '../platform/desktop-api';
import { DEFAULT_GRID } from '../core/grid';
import { closeCampaign, newCampaign, openMapTab, readDoc, saveCampaign, switchScene, writeDoc } from './campaign';
import { MAP_VERSION, MapFileSchema, MapSidecarSchema } from '../core/sidecar';
import { mapFromFile } from '../core/storeys';
import { addLight, produceFrame, setWorkspace, sightWalls, state, undo } from './store';
import { addStorey, moveTokenToStorey, removeStorey, renameStorey, setTvStorey, showStorey, shownStorey, shownStoreys, tvStorey } from './storeys';

/** Files with storeys (E-102): what the tools cannot edit yet survives editing and saving. */
let files: Map<string, string>;
const MAP = 'library/maps/turm/map.json';
const SCENE = 'campaigns/c/scenes/turm.scene.json';
const fog = (x: number) => ({ revealed: [{ outer: [[0, 0], [x, 0], [x, x]], holes: [] }], remembered: [] });

const mapFile = {
  kind: 'map', schemaVersion: 26, name: 'Turm', widthPx: 700, heightPx: 700, grid: DEFAULT_GRID,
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
    expect(og).toEqual({ ...mapFile.storeys[1], ground: { slots: [], blend: 'organic' }, patterns: [], buildings: [], waters: [], walls: [], openings: [], paths: [], zones: [], pois: [], sounds: [], assets: [] });
  });
});

describe('a scene with storeys', () => {
  it('playing on the first storey keeps the other storey’s fog and figures', async () => {
    await newCampaign('C', false);
    files.set(SCENE, JSON.stringify({
      kind: 'scene', schemaVersion: 19, name: 'Turm', map: MAP,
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
      kind: 'scene', schemaVersion: 19, name: 'Turm', map: MAP,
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
    await saveCampaign(true);
    const saved = JSON.parse(files.get(SCENE)!);
    expect(saved.tvStorey).toBe('og');
    expect(saved.tokens.map((t: { id: string; storey: string }) => [t.id, t.storey]).sort()).toEqual([['t1', 'og'], ['t9', 'og']]);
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
