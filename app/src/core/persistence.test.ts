import { describe, expect, it } from 'vitest';
import { areaBounds } from './areas';
import { History } from './history';
import { commitStart, elementsFromSidecar, lockedAreas, sceneChanges, mapSidecarFromScene, mapSidecarPath, manifestFromState, resetToStart, sceneFromDocuments, sceneOverrideFromScene, slugify, startOf, tableFromManifest } from './persistence';
import { CampaignManifestSchema, MAP_VERSION, MapSidecarSchema, SceneOverrideSchema } from './sidecar';
import { createSampleScene } from '../sample/crypt';
import { updateVision, visiblePolygons } from './vision';
import { hideAll, rememberSeen, revealAll } from './fogModel';
import { isInside } from './poly/fog';
import { sceneFromFile, sceneToFile } from './storeys';

describe('persistence', () => {
  it('round-trips a scene through map sidecar and scene override', () => {
    const scene = createSampleScene();
    scene.fog = rememberSeen(scene.fog, visiblePolygons(updateVision(scene)));
    scene.fogEffect = { biome: 'schnee', strength: 0.4 };
    scene.walls.find((w) => w.id === 'd-throne')!.open = true;
    scene.tokens[0].hp = 7;
    scene.tokens[0].conditions = ['prone'];
    scene.templates.push({ id: 't1', shape: 'cone', x: 10, y: 20, angle: 1, sizeFt: 15, color: '#e2554c' });

    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(scene, 'builtin:crypt'))));
    const ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify(sceneOverrideFromScene(scene, 'Session 3', mapSidecarPath('builtin:crypt'), { round: 2, turn: 3 }, map))));
    expect(ov.overrides).toEqual({});
    expect(ov.added).toEqual({ walls: [], zones: [], lights: [], sounds: [] });
    const back = sceneFromDocuments(map, ov, 'builtin:crypt');

    expect(back.walls).toHaveLength(scene.walls.length);
    expect(back.walls.find((w) => w.id === 'd-throne')!.open).toBe(true);
    expect(back.walls.find((w) => w.id === 'd-secret')!.open).toBe(false);
    expect(back.tokens[0]).toMatchObject({ hp: 7, conditions: ['prone'] });
    expect(back.templates).toHaveLength(1);
    expect(back.fog).toEqual(scene.fog);
    expect(back.fog.remembered.length).toBeGreaterThan(0);
    expect(back.fogEffect).toEqual({ biome: 'schnee', strength: 0.4 });
    expect(ov.combat).toEqual({ round: 2, turn: 3 });
  });

  it('sound sources and the map\'s sound go into the map; a scene hides one, changes another\'s volume, adds its own (E-37)', () => {
    const forge = createSampleScene();
    forge.map.ambientSound = { sound: 'builtin:wind', volume: 0.4 };
    forge.sounds = [
      { id: 'sound-fire', sound: 'builtin:fire', x: 10, y: 10, radiusFt: 20, volume: 0.7, fade: true },
      { id: 'sound-drip', sound: 'library/drip.ogg', x: 50, y: 50, radiusFt: 15, volume: 1, fade: false },
    ];
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(forge, 'builtin:crypt'))));
    expect(map.sounds.map((x) => x.id)).toEqual(['sound-fire', 'sound-drip']);
    expect(map.ambientSound).toEqual({ sound: 'builtin:wind', volume: 0.4 });

    const scene = sceneFromDocuments(map, null, null);
    expect(scene.map.ambientSound).toEqual({ sound: 'builtin:wind', volume: 0.4 });
    const drip = scene.sounds.find((x) => x.id === 'sound-drip')!;
    scene.sounds = scene.sounds.filter((x) => x !== drip);
    scene.hidden.sounds.push(drip);
    scene.sounds[0].volume = 0.2;
    scene.sounds.push({ id: 'sound-own', sound: 'builtin:rain', x: 0, y: 0, radiusFt: 10, volume: 1, fade: true });
    const ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify(sceneOverrideFromScene(scene, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map))));
    expect(ov.hidden).toContain('sound-drip');
    expect(ov.overrides).toEqual({ 'sound-fire': { volume: 0.2 } });
    expect(ov.added.sounds.map((x) => x.id)).toEqual(['sound-own']);

    const back = sceneFromDocuments(map, ov, null);
    expect(back.sounds.map((x) => [x.id, x.volume])).toEqual([['sound-fire', 0.2], ['sound-own', 1]]);
    expect(back.hidden.sounds.map((x) => x.id)).toEqual(['sound-drip']);
  });

  it('a scene\'s own sound everywhere: start and play apart, reset brings the start\'s back (DC-104c)', () => {
    const forge = createSampleScene();
    forge.map.ambientSound = { sound: 'builtin:wind', volume: 0.4 };
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(forge, 'builtin:crypt'))));
    const fresh = sceneFromDocuments(map, null, null);
    expect(fresh.ambientOverride).toBeUndefined();
    // Prepared: a storm from the start; then silenced in play.
    const startView = { ...fresh, ambientOverride: { sound: 'builtin:storm', volume: 0.8 } };
    const fromStart = sceneOverrideFromScene(startView, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map);
    const base = sceneOverrideFromScene(fresh, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map);
    let ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify(commitStart(base, fromStart, []))));
    expect(ov.start!.ambientSound).toEqual({ sound: 'builtin:storm', volume: 0.8 });
    expect(ov.ambientSound).toBeUndefined();
    const played = sceneOverrideFromScene({ ...sceneFromDocuments(map, ov, null), ambientOverride: 'none' }, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map);
    ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify({ ...played, start: ov.start })));
    expect(sceneFromDocuments(map, ov, null).ambientOverride).toBe('none');
    expect(sceneFromDocuments(map, ov, null, undefined, 'start').ambientOverride).toEqual({ sound: 'builtin:storm', volume: 0.8 });
    expect(sceneFromDocuments(map, resetToStart(ov), null).ambientOverride).toEqual({ sound: 'builtin:storm', volume: 0.8 });
  });

  it('a source\'s volume in a scene is state: start and play apart, not an override; reset brings the start\'s back (DC-104c)', () => {
    const forge = createSampleScene();
    forge.sounds = [{ id: 'sound-fire', sound: 'builtin:fire', x: 10, y: 10, radiusFt: 20, volume: 0.7, fade: true }];
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(forge, 'builtin:crypt'))));
    const path = mapSidecarPath('builtin:crypt');
    const view = sceneFromDocuments(map, null, null);
    view.sounds[0].level = 0.3;
    const start = sceneOverrideFromScene(view, 'S', path, { round: 1, turn: 0 }, map);
    expect(start.overrides).toEqual({});
    expect(start.soundLevels).toEqual({ 'sound-fire': 0.3 });
    let ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify(commitStart(sceneOverrideFromScene(sceneFromDocuments(map, null, null), 'S', path, { round: 1, turn: 0 }, map), start, []))));
    const play = sceneFromDocuments(map, ov, null);
    play.sounds[0].level = 0.9;
    ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify({ ...sceneOverrideFromScene(play, 'S', path, { round: 1, turn: 0 }, map), start: ov.start })));
    expect(sceneFromDocuments(map, ov, null).sounds[0]).toMatchObject({ volume: 0.7, level: 0.9 });
    expect(sceneFromDocuments(map, ov, null, undefined, 'start').sounds[0].level).toBe(0.3);
    expect(sceneFromDocuments(map, resetToStart(ov), null).sounds[0].level).toBe(0.3);
    expect(map.sounds[0].volume).toBe(0.7);
  });

  it('a map\'s scene transition goes into the map file and back (DC-105)', () => {
    const forge = createSampleScene();
    forge.map.transition = { kind: 'black', seconds: 2 };
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(forge, 'builtin:crypt'))));
    expect(map.transition).toEqual({ kind: 'black', seconds: 2 });
    expect(sceneFromDocuments(map, null, null).map.transition).toEqual({ kind: 'black', seconds: 2 });
    const { transition: _t, ...without } = map;
    expect(sceneFromDocuments(without, null, null).map.transition).toBeUndefined();
  });

  it('keeps secret zones locked on a fresh scene', () => {
    const scene = createSampleScene();
    const map = mapSidecarFromScene(scene, 'builtin:crypt');
    const fresh = sceneFromDocuments(map, null, null);
    const secret = fresh.zones.find((z) => z.secret)!;
    expect(secret.discovered).toBe(false);
    const fog = revealAll(fresh.fog, fresh.map.widthPx, fresh.map.heightPx, lockedAreas(fresh.zones));
    const c = areaBounds(secret.shape);
    expect(isInside(fog.revealed, [c.x + 10, c.y + 10])).toBe(false);
  });

  it('stores the table calibration in the campaign manifest', () => {
    const scene = createSampleScene();
    scene.table.ppiCorrection = 1.02;
    const m = CampaignManifestSchema.parse(manifestFromState('Ashes', 'scenes/s3.scene.json', scene.table));
    expect(tableFromManifest(m)).toMatchObject({ ppiCorrection: 1.02, display: { diagonalInches: 55, widthPx: 3840, heightPx: 2160 } });
  });

  it('names files safely', () => {
    expect(slugify("Crypt of Vhal'Durn – Übersicht")).toBe('crypt-of-vhal-durn-ubersicht');
    expect(slugify('***')).toBe('untitled');
    expect(mapSidecarPath('maps/crypt.webp')).toBe('maps/crypt.webp.dm.json');
    expect(mapSidecarPath('builtin:crypt')).toBe('library/crypt.builtin.dm.json');
  });
});

describe('history', () => {
  it('undoes and redoes', () => {
    const h = new History<number>(3);
    h.push(1);
    h.push(2);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBeNull();
    expect(h.redo(1)).toBe(2);
    h.push(5);
    expect(h.canRedo).toBe(false);
  });
  it('a step keeps its name both ways, and lists what can be undone and redone (E-96)', () => {
    type Step = { v: number; name: string };
    const h = new History<Step>();
    h.push({ v: 0, name: 'path' });
    h.push({ v: 1, name: 'step' });
    const carry = (current: Step, restored: Step) => ({ ...current, name: restored.name });
    expect(h.undo({ v: 2, name: '' }, carry)).toEqual({ v: 1, name: 'step' });
    expect(h.steps).toEqual({ undo: [{ v: 0, name: 'path' }], redo: [{ v: 2, name: 'step' }] });
    expect(h.redo({ v: 1, name: '' }, carry)).toEqual({ v: 2, name: 'step' });
    expect(h.steps.undo.map((s) => s.name)).toEqual(['path', 'step']);
  });
  it('drops the oldest entries beyond the limit', () => {
    const h = new History<number>(2);
    [1, 2, 3].forEach((n) => h.push(n));
    expect(h.undo(4)).toBe(3);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBeNull();
  });
});

describe('map sidecar round trip', () => {
  it('keeps the catalog data (tags, theme, type, POIs, assets)', () => {
    const map = MapSidecarSchema.parse({
      kind: 'map', schemaVersion: MAP_VERSION, name: 'Tavern', resource: 'library/tavern.webp', widthPx: 1000, heightPx: 800,
      tags: ['town', 'inn'], biome: 'city', mapType: 'building', fogBiome: 'kueste', fogStrength: 0.5,
      grid: { type: 'square', cellWidth: 50, cellHeight: 50, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 },
      pois: [{ id: 'poi-bar', name: 'Bar', x: 10, y: 20, icon: 'flag' }],
      assets: [{ id: 'asset-table', assetPath: 'library/table.webp', x: 1, y: 2, rotation: 15, scale: 1 }],
    });
    const scene = sceneFromDocuments(map, null, 'x');
    const back = mapSidecarFromScene(scene, map.resource);
    expect(back).toMatchObject({ tags: ['town', 'inn'], biome: 'city', mapType: 'building', fogBiome: 'kueste', fogStrength: 0.5, pois: map.pois, assets: map.assets });
  });
});

describe('map and scene layers', () => {
  it('the map layer shows the map: its start fog, no tokens, no scene changes', () => {
    const scene = createSampleScene();
    scene.fog = revealAll(scene.fog, 100, 100, []);
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(scene, 'builtin:crypt', 'map'))));
    expect(map.startFog?.revealed.length).toBeGreaterThan(0);
    // The scene hides a wall and adds one.
    const inScene = sceneFromDocuments(map, null, null);
    const hidden = inScene.walls[0]!.id;
    inScene.walls = inScene.walls.filter((w) => w.id !== hidden);
    inScene.walls.push({ id: 'wall-rubble', kind: 'wall', x1: 0, y1: 0, x2: 10, y2: 0 });
    inScene.fog = hideAll();
    inScene.tokens = scene.tokens;
    const ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify(sceneOverrideFromScene(inScene, 'S', 'library/crypt.builtin.dm.json', { round: 1, turn: 0 }, map))));
    expect(ov.overrides).toEqual({ [hidden]: { hidden: true } });
    expect(ov.added.walls.map((w) => w.id)).toEqual(['wall-rubble']);
    // Scene layer: with the changes; map layer: without them, with the start fog and no tokens.
    const sceneView = sceneFromDocuments(map, ov, null, undefined, 'scene');
    expect(sceneView.walls.some((w) => w.id === hidden)).toBe(false);
    expect(sceneView.walls.some((w) => w.id === 'wall-rubble')).toBe(true);
    expect(sceneView.tokens.length).toBe(scene.tokens.length);
    const mapView = sceneFromDocuments(map, ov, null, undefined, 'map');
    expect(mapView.walls.some((w) => w.id === hidden)).toBe(true);
    expect(mapView.walls.some((w) => w.id === 'wall-rubble')).toBe(false);
    expect(mapView.tokens).toEqual([]);
    expect(mapView.fog).toEqual(map.startFog);
    // A new scene starts with the start fog.
    expect(sceneFromDocuments(map, null, null).fog).toEqual(map.startFog);
  });

  it('a scene view never changes the map elements of the sidecar', () => {
    const scene = createSampleScene();
    const map = mapSidecarFromScene(scene, 'builtin:crypt', 'map');
    const view = sceneFromDocuments(map, null, null, undefined, 'scene');
    view.walls = [];
    view.map.name = 'Renamed';
    const again = mapSidecarFromScene(view, 'builtin:crypt', 'scene', map);
    expect(again.walls).toEqual(map.walls);
    expect(again.name).toBe('Renamed');
  });
});

describe('start state and play state', () => {
  function sceneFile() {
    const sample = createSampleScene();
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(sample, 'builtin:crypt', 'map'))));
    const view = sceneFromDocuments(map, null, null);
    view.tokens = sample.tokens;
    const ov = SceneOverrideSchema.parse(JSON.parse(JSON.stringify(sceneOverrideFromScene(view, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map))));
    return { map, ov };
  }

  it('an older file without a start state starts where it is now', () => {
    const { ov } = sceneFile();
    expect(ov.start).toBeUndefined();
    const start = startOf(ov);
    expect(start.fog).toEqual(ov.fog);
    expect(start.tokens).toEqual(ov.tokens);
  });

  it('the start view shows the start state; editing it never touches the play state', () => {
    const { map, ov } = sceneFile();
    // Play: the fighter is hurt, the door open, a template on the map, the fog look changed.
    const play = sceneFromDocuments(map, ov, null);
    play.tokens[0]!.hp = 1;
    const door = play.walls.find((w) => w.kind === 'door')!;
    door.open = true;
    play.templates.push({ id: 'tpl-a', shape: 'cone', x: 0, y: 0, angle: 0, sizeFt: 15, color: '#e2554c' });
    play.fogEffect = { biome: 'schnee', strength: 0.5 };
    play.fog = revealAll(play.fog, 1000, 1000, []);
    const played = { ...sceneOverrideFromScene(play, 'S', ov.mapSidecar, { round: 3, turn: 2 }, map), start: startOf(ov) };

    // The start view: as planned, no templates, the map's fog look.
    const startView = sceneFromDocuments(map, played, null, undefined, 'start');
    expect(startView.tokens[0]!.hp).toBe(ov.tokens[0]!.hp);
    expect(startView.walls.find((w) => w.id === door.id)!.open).toBe(false);
    expect(startView.templates).toEqual([]);
    expect(startView.fogEffect).toBeNull();

    // Edit the start: the ghoul starts elsewhere.
    startView.tokens.find((t) => t.id === 'ghoul')!.x = 5;
    const next = commitStart(played, sceneOverrideFromScene(startView, 'S', ov.mapSidecar, { round: 1, turn: 0 }, map), [{ path: 'library/wind.ogg', volume: 0.5 }]);
    expect(next.start!.tokens.find((t) => t.id === 'ghoul')!.x).toBe(5);
    expect(next.start!.ambience).toEqual([{ path: 'library/wind.ogg', volume: 0.5 }]);
    expect(next.tokens[0]!.hp).toBe(1);
    expect(next.combat).toEqual({ round: 3, turn: 2 });
    expect(next.fog).toEqual(played.fog);
  });

  it('reset scene: play state back to the start; combat, templates, fog look and ambience too', () => {
    const { map, ov } = sceneFile();
    const play = sceneFromDocuments(map, ov, null);
    play.tokens[0]!.hp = 1;
    play.templates.push({ id: 'tpl-a', shape: 'cone', x: 0, y: 0, angle: 0, sizeFt: 15, color: '#e2554c' });
    play.fogEffect = { biome: 'schnee', strength: 0.5 };
    const start = { ...startOf(ov), ambience: [{ path: 'library/drip.ogg', volume: 1 }] };
    const played = { ...sceneOverrideFromScene(play, 'S', ov.mapSidecar, { round: 4, turn: 1 }, map), ambience: [{ path: 'library/battle.ogg', volume: 1 }], start };
    const r = resetToStart(played);
    expect(r.tokens[0]!.hp).toBe(ov.tokens[0]!.hp);
    expect(r.templates).toEqual([]);
    expect(r.combat).toEqual({ round: 1, turn: 0 });
    expect(r.fogEffect).toBeUndefined();
    expect(r.ambience).toEqual([{ path: 'library/drip.ogg', volume: 1 }]);
    expect(r.fog).toEqual(start.fog);
    expect(r.start).toEqual(start);
    // The scene file stays valid.
    expect(SceneOverrideSchema.safeParse(JSON.parse(JSON.stringify(r))).success).toBe(true);
  });
});


describe('files from before E-99', () => {
  it('a scene keeps the states and levels of things the app no longer shows (openings, derived sounds), play and start alike', () => {
    const forge = createSampleScene();
    const map = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(forge, 'builtin:crypt'))));
    const door = forge.walls.find((w) => w.kind === 'door')!;
    const legacy = { 'op-1': true, 'op-1:found': true };
    const levels = { 'water~lake~1': 0.2, rain: 0 };
    const raw = SceneOverrideSchema.parse(JSON.parse(JSON.stringify({
      ...sceneOverrideFromScene(sceneFromDocuments(map, null, null), 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map),
      doors: { ...legacy, [door.id]: true }, soundLevels: levels,
    })));
    const view = sceneFromDocuments(map, raw, null);
    const prev = { overrides: raw.overrides, added: raw.added, hidden: raw.hidden, doors: raw.doors, soundLevels: raw.soundLevels };
    const out = sceneOverrideFromScene(view, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map, prev);
    expect(out.doors).toMatchObject({ ...legacy, [door.id]: true });
    expect(out.soundLevels).toEqual(levels);
    // A door of the map closed again: its own state wins over what was read.
    view.walls.find((w) => w.id === door.id)!.open = false;
    expect(sceneOverrideFromScene(view, 'S', mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, map, prev).doors[door.id]).toBe(false);
  });

  it('elements and figures on a storey or layer are kept aside: not shown, not on the TV, written back unchanged', () => {
    const forge = createSampleScene();
    const plain = MapSidecarSchema.parse(JSON.parse(JSON.stringify(mapSidecarFromScene(forge, 'builtin:crypt'))));
    const map = MapSidecarSchema.parse({
      ...plain,
      walls: [...plain.walls, { id: 'cellar-wall', kind: 'wall', x1: 0, y1: 0, x2: 70, y2: 0, storey: 'cellar' }],
      lights: [...plain.lights, { id: 'roof-light', x: 10, y: 10, brightFt: 10, dimFt: 20, color: '#ffaa00', layer: 'roof' }],
      assets: [{ id: 'cellar-crate', assetPath: 'library/crate.png', x: 5, y: 5, rotation: 0, scale: 1, storey: 'cellar' }],
    });
    const path = mapSidecarPath('builtin:crypt');
    const fresh = sceneOverrideFromScene(sceneFromDocuments(map, null, null), 'S', path, { round: 1, turn: 0 }, map);
    const monster = { ...forge.tokens[0]!, id: 'cellar-ghoul', name: 'Ghoul', storey: 'cellar' };
    const house = { id: 'cellar-house', assetPath: 'library/house.png', x: 5, y: 5, rotation: 0, scale: 1, storey: 'cellar' };
    // As read from its file (E-102): the figure on the old storey is kept aside with the file's other storeys.
    const ov = sceneFromFile(sceneToFile(SceneOverrideSchema.parse({ ...fresh, tokens: [...fresh.tokens, monster], assets: [house], lights: { 'roof-light': false }, doors: { 'cellar-house:door': true }, interiors: { 'cellar-house': true }, soundLevels: { 'cellar-house:sound': 0.3 }, hidden: ['cellar-wall'] })));
    const scene = sceneFromDocuments(map, ov, null);
    const ids = [...scene.walls, ...scene.hidden.walls, ...scene.lights, ...scene.map.assets, ...scene.tokens].map((x) => x.id);
    for (const id of ['cellar-wall', 'roof-light', 'cellar-crate', 'cellar-ghoul']) expect(ids).not.toContain(id);
    // Back into the files: unchanged, with their storey or layer, their state and hidden ids kept.
    const mapOut = mapSidecarFromScene(sceneFromDocuments(map, null, null), 'builtin:crypt');
    expect(elementsFromSidecar(mapOut).walls.find((w) => w.id === 'cellar-wall')).toMatchObject({ storey: 'cellar' });
    expect(mapOut.lights.find((l) => l.id === 'roof-light')).toMatchObject({ layer: 'roof' });
    expect(mapOut.assets.find((a) => a.id === 'cellar-crate')).toMatchObject({ storey: 'cellar' });
    const prev = { overrides: ov.overrides, added: ov.added, hidden: ov.hidden, doors: ov.doors, soundLevels: ov.soundLevels, lights: ov.lights, discoveredZones: ov.discoveredZones };
    // Nothing kept aside shows as a change of the scene.
    expect(sceneChanges(elementsFromSidecar(map), scene)).toEqual([]);
    const out = sceneOverrideFromScene(scene, 'S', path, { round: 1, turn: 0 }, map, prev);
    expect(sceneToFile(out).tokens.find((t) => t.id === 'cellar-ghoul')).toMatchObject({ storey: 'cellar', name: 'Ghoul' });
    expect(out.lights['roof-light']).toBe(false);
    expect(out.assets.find((x) => x.id === 'cellar-house')).toMatchObject({ storey: 'cellar' });
    expect(out.doors['cellar-house:door']).toBe(true);
    expect(out.interiors['cellar-house']).toBe(true);
    expect(out.soundLevels['cellar-house:sound']).toBe(0.3);
    expect(out.hidden).toContain('cellar-wall');
    expect(out.overrides).toEqual({});
  });
});
