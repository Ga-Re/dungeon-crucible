import { describe, expect, it } from 'vitest';
import { areaBounds } from './areas';
import { isVisibleFrom, visibilityPolygon } from './geometry';
import {
  gridFromBox,
  shiftGrid,
  squareBox,
  cellAt,
  cellCenter,
  cellsVisibleOnTable,
  DEFAULT_GRID,
  gridDistanceFeet,
  pixelsPerInch,
  ppiCorrectionFromMeasurement,
  tableZoomForPhysicalGrid,
} from './grid';
import { EMPTY_LEVEL_FOG, hideIn, mapPolygon, openArea, rectPolygon, rememberSeen, revealAll, revealIn, seenNow, sightPolygon } from './fogModel';
import { isInside } from './poly/fog';
import { lockedAreas } from './persistence';
import { visiblePolygons } from './vision';
import { d20Test, parseDice, rollDice } from './rules/dice';
import {
  abilityModifier,
  evaluateEncounter,
  exhaustionEffects,
  proficiencyBonusForCr,
  proficiencyBonusForLevel,
  savingThrowBonus,
} from './rules/rules2024';
import { buildPlayerFrame, MAX_FRAME_AGE_MS, parsePlayerFrame, playerLighting } from './projection';
import { litSources, tokensVisibleToPlayers, updateVision } from './vision';
import { createSampleScene } from '../sample/crypt';
import { CreatureSchema, GridSchema, MAP_VERSION, MapSidecarSchema, parseSidecar, resourcePathForSidecar, sidecarPathFor } from './sidecar';

const seq = (...vals: number[]) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};

describe('visibility', () => {
  const wall = { x1: 100, y1: -50, x2: 100, y2: 50 };
  it('blocks sight behind a wall', () => {
    const o = { x: 0, y: 0 };
    const poly = visibilityPolygon(o, 300, [wall]);
    expect(isVisibleFrom(o, 300, poly, { x: 50, y: 0 })).toBe(true);
    expect(isVisibleFrom(o, 300, poly, { x: 150, y: 0 })).toBe(false);
    expect(isVisibleFrom(o, 300, poly, { x: 150, y: 120 })).toBe(true);
  });
  it('respects the sight radius', () => {
    const o = { x: 0, y: 0 };
    const poly = visibilityPolygon(o, 100, []);
    expect(isVisibleFrom(o, 100, poly, { x: 90, y: 0 })).toBe(true);
    expect(isVisibleFrom(o, 100, poly, { x: 80, y: 80 })).toBe(false);
  });
});

describe('grid calibration with an N×N box (E-7, DC-021)', () => {
  it('the dragged box is a square in the direction of the drag', () => {
    expect(squareBox({ x: 10, y: 20 }, { x: 100, y: 50 })).toEqual({ x: 10, y: 20, size: 90 });
    // Dragged up and left: the square ends at the start point.
    expect(squareBox({ x: 100, y: 100 }, { x: 70, y: 40 })).toEqual({ x: 40, y: 40, size: 60 });
  });

  it('cell size and offset follow from a box over N×N cells', () => {
    const g = gridFromBox(DEFAULT_GRID, { x: 13 + 2 * 64, y: 27 + 64, size: 3 * 64 }, 3);
    expect(g.cellWidth).toBeCloseTo(64);
    expect(g.cellHeight).toBeCloseTo(64);
    expect(g.originX).toBeCloseTo(13);
    expect(g.originY).toBeCloseTo(27);
    expect(g.rotationDeg).toBe(0);
    expect(g.feetPerCell).toBe(DEFAULT_GRID.feetPerCell);
  });

  it('a too small box or cell count changes nothing', () => {
    expect(gridFromBox(DEFAULT_GRID, { x: 0, y: 0, size: 0 }, 3)).toBe(DEFAULT_GRID);
    expect(gridFromBox(DEFAULT_GRID, { x: 0, y: 0, size: 90 }, 0)).toBe(DEFAULT_GRID);
  });

  it('shifts the grid, its offset staying within one cell', () => {
    const g = { ...DEFAULT_GRID, cellWidth: 50, cellHeight: 50, originX: 48, originY: 1 };
    expect(shiftGrid(g, 3, -2)).toMatchObject({ originX: 1, originY: 49 });
  });
});

describe('physical table calibration (55" 4K)', () => {
  const tv = { diagonalInches: 55, widthPx: 3840, heightPx: 2160 };
  it('computes about 80 px per inch', () => {
    expect(pixelsPerInch(tv)).toBeCloseTo(80.1, 1);
  });
  it('scales a 140 px map cell to one inch on the glass', () => {
    const zoom = tableZoomForPhysicalGrid({ cellWidth: 140 }, tv, 1);
    expect(140 * zoom).toBeCloseTo(pixelsPerInch(tv));
  });
  it('fits about 47 × 26 one-inch squares', () => {
    expect(cellsVisibleOnTable(tv)).toEqual({ cols: 47, rows: 26 });
  });
  it('derives a correction from a ruler measurement', () => {
    expect(ppiCorrectionFromMeasurement(4, 3.9)).toBeCloseTo(1.0256, 3);
  });
});

describe('cell addressing', () => {
  it('round-trips square cells', () => {
    const g = { ...DEFAULT_GRID, cellWidth: 50, cellHeight: 50 };
    expect(cellAt(g, cellCenter(g, { col: 3, row: 7 }))).toEqual({ col: 3, row: 7 });
  });
  it('reads a map saved with the removed hex grid as a square grid (E-7)', () => {
    const old = { type: 'hex-flat', cellWidth: 60, cellHeight: 60, originX: 0, originY: 0, rotationDeg: 0, feetPerCell: 5 };
    expect(GridSchema.parse(old).type).toBe('square');
    expect(GridSchema.safeParse({ ...old, type: 'triangle' }).success).toBe(false);
  });
  it('counts diagonals as 5 ft (2024 rules)', () => {
    const g = { ...DEFAULT_GRID, cellWidth: 50, cellHeight: 50 };
    expect(gridDistanceFeet(g, { x: 25, y: 25 }, { x: 175, y: 175 })).toBe(15);
  });
});

describe('polygon fog with token sight', () => {
  const look = { softEdges: true, fadeSeconds: 0.65, quality: 'medium' as const, edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' as const };
  it('reveals what a token sees, blocked by walls, and remembers it after leaving', () => {
    const o = { x: 50, y: 50 };
    const sight = sightPolygon(o, 300, visibilityPolygon(o, 300, [{ x1: 150, y1: -1000, x2: 150, y2: 1000 }]));
    expect(isInside(sight, [100, 50])).toBe(true);
    expect(isInside(sight, [200, 50])).toBe(false);
    expect(isInside(sight, [50, 360])).toBe(false);
    const fog = rememberSeen(EMPTY_LEVEL_FOG, sight);
    expect(isInside(fog.remembered, [100, 50])).toBe(true);
    // Moved away: memory stays, but nothing is seen now there.
    expect(seenNow(fog, [], { x: 100, y: 50 })).toBe(false);
    expect(isInside(openArea(fog, []), [100, 50])).toBe(true);
  });
  it('DM reveal and hide work on polygons; hide-with-remember turns revealed into memory', () => {
    let fog = revealIn(EMPTY_LEVEL_FOG, rectPolygon(0, 0, 100, 100), []);
    expect(isInside(fog.revealed, [50, 50])).toBe(true);
    fog = hideIn(fog, rectPolygon(0, 0, 50, 100), true);
    expect(isInside(fog.revealed, [25, 50])).toBe(false);
    expect(isInside(fog.remembered, [25, 50])).toBe(true);
    expect(isInside(fog.revealed, [75, 50])).toBe(true);
  });
  it('reveal all leaves undiscovered secret rooms hidden', () => {
    const scene = createSampleScene();
    const locked = lockedAreas(scene.zones);
    expect(locked).toHaveLength(1);
    const fog = revealAll(EMPTY_LEVEL_FOG, scene.map.widthPx, scene.map.heightPx, locked);
    const secret = scene.zones.find((z) => z.secret)!;
    const c = areaBounds(secret.shape);
    expect(isInside(fog.revealed, [c.x + c.w / 2, c.y + c.h / 2])).toBe(false);
    expect(isInside(fog.revealed, [100, 100])).toBe(true);
    // Aimed at on purpose (force), the DM may reveal it.
    expect(isInside(revealIn(EMPTY_LEVEL_FOG, mapPolygon(10, 10), locked, true).revealed, [5, 5])).toBe(true);
  });
  it('keeps the sample hall revealed and sight out of closed rooms', () => {
    const scene = createSampleScene();
    const visible = visiblePolygons(updateVision(scene));
    expect(isInside(scene.fog.revealed, [5 * 70, 12 * 70])).toBe(true);
    // The throne room lies behind a closed door.
    expect(isInside(visible, [18 * 70, 15 * 70])).toBe(false);
  });
  void look;
});

describe('dice', () => {
  it('parses English and German notation', () => {
    expect(parseDice('2d6+3')).toHaveLength(2);
    expect(parseDice('1W20 - 1')).toHaveLength(2);
    expect(() => parseDice('2d')).toThrow();
    expect(() => parseDice('d20d')).toThrow();
  });
  it('rolls with keep-highest', () => {
    // 4d6kh3 with rolls 1,6,4,3 → 13
    const r = rollDice('4d6kh3', seq(0, 5 / 6, 3 / 6, 2 / 6));
    expect(r.total).toBe(13);
  });
  it('reports natural 20', () => {
    expect(rollDice('1d20+5', seq(0.999)).natural20).toBe(20);
  });
  it('cancels advantage and disadvantage', () => {
    const r = d20Test(3, { advantage: true, disadvantage: true }, seq(0.5));
    expect(r.rolls).toHaveLength(1);
  });
});

describe('2024 rules', () => {
  it('computes modifiers and proficiency', () => {
    expect(abilityModifier(8)).toBe(-1);
    expect(abilityModifier(17)).toBe(3);
    expect(proficiencyBonusForLevel(1)).toBe(2);
    expect(proficiencyBonusForLevel(5)).toBe(3);
    expect(proficiencyBonusForLevel(17)).toBe(6);
    expect(proficiencyBonusForCr('1/4')).toBe(2);
    expect(proficiencyBonusForCr('5')).toBe(3);
    expect(proficiencyBonusForCr('30')).toBe(9);
    expect(savingThrowBonus(16, true, 2)).toBe(5);
  });
  it('rates encounters with the 2024 budget', () => {
    const party = [4, 4, 4];
    expect(evaluateEncounter(party, [{ cr: '3', count: 1 }]).rating).toBe('low');
    expect(evaluateEncounter(party, [{ cr: '1/4', count: 2 }, { cr: '1', count: 1 }, { cr: '3', count: 1 }]).rating).toBe('moderate');
    expect(evaluateEncounter(party, [{ cr: '3', count: 2 }]).rating).toBe('high');
    expect(evaluateEncounter(party, [{ cr: '5', count: 1 }]).rating).toBe('beyond');
  });
  it('applies 2024 exhaustion', () => {
    expect(exhaustionEffects(3)).toEqual({ d20Penalty: -6, speedPenalty: -15, dead: false });
    expect(exhaustionEffects(6).dead).toBe(true);
  });
});

describe('player projection (fail-closed)', () => {
  it('only contains whitelisted data and visible tokens', () => {
    const scene = createSampleScene();
    const visible = visiblePolygons(updateVision(scene));
    const frame = buildPlayerFrame(scene, frameOpts(1, 1000, visible));
    const json = JSON.stringify(frame);
    expect(json).not.toContain('walls');
    expect(json).not.toContain('zones');
    expect(json).not.toContain('Ash Wight');
    const ids = frame.tokens.map((t) => t.id);
    expect(ids).toContain('thorin');
    expect(ids).not.toContain('wight');
    expect(frame.tokens.every((t) => t.label.length <= 4)).toBe(true);
    expect(parsePlayerFrame(frame, 1000, 0).ok).toBe(true);
  });
  it('never sends sound sources or the map\'s sound (E-37)', () => {
    const scene = createSampleScene();
    scene.map.ambientSound = { sound: 'library/secret-storm.ogg', volume: 1 };
    scene.sounds = [{ id: 'sound-lair', sound: 'library/dragon-breath.ogg', x: 10, y: 10, radiusFt: 30, volume: 1, fade: true }];
    const json = JSON.stringify(buildPlayerFrame(scene, frameOpts(1, 0, visiblePolygons(updateVision(scene)))));
    for (const word of ['sound', 'storm', 'dragon-breath', 'sound-lair']) expect(json).not.toContain(word);
  });
  it('the map\'s turn adds to the TV\'s; its cut and adjustment go along, nothing else of its look (DC-022)', () => {
    const scene = createSampleScene();
    scene.table.rotation = 270;
    scene.map.look = { rotation: 180, crop: { x: 0, y: 0, w: 100, h: 50 }, adjust: { brightness: 1.1, contrast: 1, saturation: 1, hue: 0 } };
    const frame = buildPlayerFrame(scene, frameOpts(1, 0, visiblePolygons(updateVision(scene))));
    expect(frame.rotation).toBe(90);
    expect(frame.map.look).toEqual({ crop: { x: 0, y: 0, w: 100, h: 50 }, adjust: { brightness: 1.1, contrast: 1, saturation: 1, hue: 0 } });
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });
  it('sends only where the stairs of the storey shown are and their way up – nothing about where they lead (E-44)', () => {
    const scene = createSampleScene();
    scene.map.storeys = [{ id: 'gallery', name: 'Secret gallery', level: 1, footprint: [] }];
    scene.map.stairs = [{ id: 'stair-a', x: 70, y: 70, w: 70, h: 140, to: 'gallery', dir: 'n' }, { id: 'stair-b', x: 700, y: 70, w: 70, h: 70, from: 'gallery', to: 'attic', dir: 'e' }];
    const frame = buildPlayerFrame(scene, frameOpts(1, 0, visiblePolygons(updateVision(scene))));
    expect(frame.stairs).toEqual([{ x: 70, y: 70, w: 70, h: 140, dir: 'n' }]);
    const json = JSON.stringify(frame);
    for (const word of ['stair-a', 'stair-b', 'gallery', 'Secret', 'attic']) expect(json).not.toContain(word);
  });
  it('rejects stale, out-of-order and malformed frames', () => {
    const scene = createSampleScene();
    const frame = buildPlayerFrame(scene, frameOpts(5, 0, visiblePolygons(updateVision(scene))));
    expect(parsePlayerFrame(frame, MAX_FRAME_AGE_MS + 1, 0)).toEqual({ ok: false, reason: 'stale' });
    expect(parsePlayerFrame(frame, 0, 5)).toEqual({ ok: false, reason: 'out-of-order' });
    expect(parsePlayerFrame({ ...frame, fog: undefined }, 0, 0)).toEqual({ ok: false, reason: 'invalid-frame' });
  });
  it('never sends the secret room: not open, not clear', () => {
    const scene = createSampleScene();
    scene.fog = revealAll(scene.fog, scene.map.widthPx, scene.map.heightPx, lockedAreas(scene.zones));
    const frame = buildPlayerFrame(scene, frameOpts(1, 0, visiblePolygons(updateVision(scene))));
    const secret = scene.zones.find((z) => z.secret)!;
    const c = areaBounds(secret.shape);
    const mid: [number, number] = [c.x + c.w / 2, c.y + c.h / 2];
    expect(isInside(frame.fog.open, mid)).toBe(false);
    expect(isInside(frame.fog.clear, mid)).toBe(false);
  });
  it('the terrain goes as checksums per block; anything else in that place makes the frame black (E-61)', () => {
    const scene = createSampleScene();
    expect(buildPlayerFrame(scene, frameOpts(1, 0, [])).map.raster).toBeNull();
    const raster = { stepFt: 10 as const, palette: ['temperate' as const], perspective: 0.45, erosion: true, lightAngle: 45, rockGround: true, rockVoid: false, rockLook: 'black' as const, blocks: { '0_0': '0123456789abcdef', '-1_2': 'fedcba9876543210' } };
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), raster });
    expect(frame.map.raster).toEqual(raster);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
    for (const blocks of [{ '0_0': 'not-a-checksum' }, { 'a_b': '0123456789abcdef' }]) expect(parsePlayerFrame({ ...frame, map: { ...frame.map, raster: { ...raster, blocks } } }, 0, 0).ok).toBe(false);
    // The band's width and the light's direction (E-87): numbers in their range only.
    for (const odd of [{ perspective: 3 }, { lightAngle: 'x' }]) expect(parsePlayerFrame({ ...frame, map: { ...frame.map, raster: { ...raster, ...odd } } }, 0, 0).ok).toBe(false);
  });

  it('water (E-93): a body\'s level only once a point of it was explored, outside undiscovered secret areas, without ids; its arrows only where explored', () => {
    const scene = createSampleScene();
    scene.fog = { revealed: [rectPolygon(0, 0, 700, 700)], remembered: [] };
    const lake = { samples: [{ x: 900, y: 900 }, { x: 650, y: 650 }], levelFt: 4, flowing: false, kind: 'murky' as const, hints: [] };
    const hidden = { samples: [{ x: 1200, y: 1200 }], levelFt: 2, flowing: false, kind: 'clear' as const, hints: [{ x: 1200, y: 1200, angle: 0 }] };
    const brook = { samples: [{ x: 100, y: 100 }], levelFt: null, flowing: true, kind: 'clear' as const, hints: [{ x: 120, y: 100, angle: 90 }, { x: 900, y: 100, angle: 0 }] };
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), water: [lake, hidden, brook] });
    expect(frame.map.water).toEqual([{ x: 650, y: 650, levelFt: 4, flowing: false, kind: 'murky', flow: [] }, { x: 100, y: 100, levelFt: null, flowing: true, kind: 'clear', flow: [{ x: 120, y: 100, angle: 90 }] }]);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
    // In a secret area not yet found: nothing.
    scene.zones = [...scene.zones, { id: 'z-secret', name: 'S', shape: [rectPolygon(600, 600, 700, 700)], secret: true, discovered: false } as (typeof scene.zones)[number]];
    expect(buildPlayerFrame(scene, { ...frameOpts(1, 0, []), water: [lake] }).map.water).toEqual([]);
  });

  it('cave mouths (E-94): only of entrances not secret or found, explored, outside undiscovered secret areas, without ids', () => {
    const scene = createSampleScene();
    scene.fog = { revealed: [rectPolygon(0, 0, 700, 700)], remembered: [] };
    const entrances = [
      { x: 100, y: 100, width: 140, secret: false, found: false },
      { x: 200, y: 200, width: 140, secret: true, found: false },
      { x: 300, y: 300, width: 140, secret: true, found: true },
      { x: 900, y: 900, width: 140, secret: false, found: false },
    ];
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), entrances });
    expect(frame.map.caveMouths).toEqual([{ x: 100, y: 100, width: 140 }, { x: 300, y: 300, width: 140 }]);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
    scene.zones = [...scene.zones, { id: 'z-secret', name: 'S', shape: [rectPolygon(50, 50, 150, 150)], secret: true, discovered: false } as (typeof scene.zones)[number]];
    expect(buildPlayerFrame(scene, { ...frameOpts(1, 0, []), entrances }).map.caveMouths).toEqual([{ x: 300, y: 300, width: 140 }]);
  });

  it('scatter areas (E-94): cut to what was explored, outside undiscovered secret areas', () => {
    const scene = createSampleScene();
    scene.fog = { revealed: [rectPolygon(0, 0, 700, 700)], remembered: [] };
    const scatterAreas = { density: [{ shape: [rectPolygon(500, 0, 1500, 700)], group: 'trees', factor: 0 }, { shape: [rectPolygon(900, 900, 1000, 1000)], group: 'all', factor: 2 }], reseeds: [{ shape: [rectPolygon(0, 0, 100, 100)], seed: 7 }] };
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), scatterAreas });
    expect(frame.map.scatterAreas.density).toHaveLength(1);
    const xs = frame.map.scatterAreas.density[0]!.shape[0]!.outer.map(([x]) => x);
    expect(Math.max(...xs)).toBeLessThanOrEqual(700);
    expect(frame.map.scatterAreas.reseeds).toEqual([{ shape: [expect.anything()], seed: 7 }]);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });

  it('overrides of scattered objects (E-94): only of objects standing or put where explored', () => {
    const scene = createSampleScene();
    scene.fog = { revealed: [rectPolygon(0, 0, 700, 700)], remembered: [] };
    const scatterOverrides = {
      suppressed: [{ key: 'scatter:a:0_0:0', at: [{ x: 100, y: 100 }] }, { key: 'scatter:a:9_9:0', at: [{ x: 900, y: 900 }] }],
      moved: [{ key: 'scatter:a:1_1:0', x: 900, y: 900, rotation: 0, scale: 1, at: [{ x: 200, y: 200 }, { x: 900, y: 900 }] }],
      variant: [{ key: 'scatter:a:8_8:0', asset: 'tree-b', at: [{ x: 1000, y: 1000 }] }],
      pinned: [{ key: 'scatter:a:2_2:0', x: 300, y: 300, rotation: 0, scale: 1, asset: 'tree-a', at: [{ x: 300, y: 300 }] }],
    };
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), scatterOverrides });
    expect(frame.map.scatterOverrides).toEqual({ suppressed: ['scatter:a:0_0:0'], moved: [{ key: 'scatter:a:1_1:0', x: 900, y: 900, rotation: 0, scale: 1 }], variant: [], pinned: [{ key: 'scatter:a:2_2:0', x: 300, y: 300, rotation: 0, scale: 1, asset: 'tree-a' }] });
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });

  it('an override of a trunk reaches the TV though its middle, inside its own walls, was never seen (E-94)', () => {
    const scene = createSampleScene();
    // Explored round the tree, not its middle (a hole of 30 px round 400, 400).
    const hole = [[370, 370], [430, 370], [430, 430], [370, 430]] as [number, number][];
    scene.fog = { revealed: [{ outer: [[0, 0], [700, 0], [700, 700], [0, 700]], holes: [hole] }], remembered: [] };
    const ring = [{ x: 400, y: 400 }, ...[0, 1, 2, 3].map((i) => ({ x: 400 + Math.cos((i * Math.PI) / 2) * 62, y: 400 + Math.sin((i * Math.PI) / 2) * 62 }))];
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), scatterOverrides: { suppressed: [{ key: 'scatter:t:1_1:0', at: ring }], moved: [], variant: [], pinned: [] } });
    expect(frame.map.scatterOverrides.suppressed).toEqual(['scatter:t:1_1:0']);
  });

  it('paths reach the TV cut to what was explored, never inside an undiscovered secret area; a plaza only where all of it is known (E-95)', () => {
    const scene = createSampleScene();
    scene.fog = { revealed: [rectPolygon(0, 0, 1000, 400)], remembered: [] };
    scene.zones = [...scene.zones, { id: 'vault', name: 'Vault', shape: [rectPolygon(500, 0, 700, 400)], secret: true, discovered: false, color: '#ffffff' } as (typeof scene.zones)[number]];
    const road = { kind: 'track' as const, width: 60, points: [{ x: 0, y: 200, w: 60, d: 0 }, { x: 1200, y: 200, w: 60, d: 1200 }] };
    // A branch running off into the fog from (300, 200), and one from (900, 200) whose plaza reaches past the explored area.
    const plazas = [{ x: 300, y: 200, r: 54 }, { x: 900, y: 380, r: 54 }];
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), paths: { paths: [road], plazas } });
    expect(frame.map.paths.map((p) => p.points.map((q) => q.x))).toEqual([[0, 500], [700, 1000]]);
    expect(frame.map.paths[1]!.points[0]).toEqual({ x: 700, y: 200, w: 60, d: 700 });
    expect(frame.map.plazas).toEqual([{ x: 300, y: 200, r: 54 }]);
    expect(JSON.stringify(frame.map.paths)).not.toContain('"id"');
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });

  it('crossings reach the TV cut to what was explored, only with looks it knows (E-95)', () => {
    const scene = createSampleScene();
    scene.fog = { revealed: [rectPolygon(0, 0, 500, 400)], remembered: [] };
    const bridge = { kind: 'bridge' as const, style: 'wood', width: 70, points: [{ x: 100, y: 200, w: 70, d: 0 }, { x: 900, y: 200, w: 70, d: 800 }] };
    const odd = { ...bridge, style: 'x'.repeat(60) };
    const frame = buildPlayerFrame(scene, { ...frameOpts(1, 0, []), crossings: [bridge, odd] });
    expect(frame.map.crossings).toEqual([
      { kind: 'bridge', style: 'wood', width: 70, points: [{ x: 100, y: 200, w: 70, d: 0 }, { x: 500, y: 200, w: 70, d: 400 }] },
      { kind: 'bridge', width: 70, points: [{ x: 100, y: 200, w: 70, d: 0 }, { x: 500, y: 200, w: 70, d: 400 }] },
    ]);
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });

  it('a drawn map sends where its area starts, a picture map none (E-33)', () => {
    const scene = createSampleScene();
    expect(buildPlayerFrame(scene, frameOpts(1, 0, [])).map.drawnOrigin).toBeNull();
    scene.map = { ...scene.map, imageUrl: null, drawn: true, origin: { x: -140, y: 70 } };
    const frame = buildPlayerFrame(scene, frameOpts(1, 0, []));
    expect(frame.map.drawnOrigin).toEqual({ x: -140, y: 70 });
    expect(parsePlayerFrame(frame, 0, 0).ok).toBe(true);
  });
});

function frameOpts(seq: number, now: number, visible: ReturnType<typeof visiblePolygons>) {
  return {
    seq, now, showGrid: true, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible, quick: false, activeTokenId: null, seedKey: 'builtin:crypt', lights: [],
    look: { softEdges: true, fadeSeconds: 0.65, quality: 'medium' as const, edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' as const },
  };
}

describe('sidecars', () => {
  it('maps resource paths', () => {
    expect(sidecarPathFor('maps/crypt.webp')).toBe('maps/crypt.webp.dm.json');
    expect(resourcePathForSidecar('maps/crypt.webp.dm.json')).toBe('maps/crypt.webp');
    expect(resourcePathForSidecar('maps/crypt.webp')).toBeNull();
  });
  it('validates a map sidecar and reports errors', () => {
    const ok = parseSidecar(MapSidecarSchema, JSON.stringify({ kind: 'map', schemaVersion: MAP_VERSION, name: 'Crypt', resource: 'maps/crypt.webp', widthPx: 2000, heightPx: 1400, grid: DEFAULT_GRID }));
    expect(ok.ok).toBe(true);
    const bad = parseSidecar(CreatureSchema, JSON.stringify({ kind: 'creature', schemaVersion: 1, name: '' }));
    expect(bad.ok).toBe(false);
    expect(parseSidecar(MapSidecarSchema, '{').ok).toBe(false);
  });
});

describe('light and sight (2024)', () => {
  // Empty map without walls: 70 px per 5 ft cell.
  const open = () => {
    const s = createSampleScene();
    s.walls = [];
    s.lights = [];
    s.tokens = [];
    return s;
  };
  const pc = (o: Partial<ReturnType<typeof createSampleScene>['tokens'][number]>) => ({
    id: 'p', name: 'P', label: 'P', kind: 'pc' as const, x: 1000, y: 800, size: 1, ringColor: '#ffffff', visionFt: 0, hp: 10, maxHp: 10, ac: 10, initiative: 10, conditions: [], ...o,
  });
  const ftRight = (ft: number): [number, number] => [1000 + (ft / 5) * 70, 800];

  it('a human without darkvision sees only what light reaches', () => {
    const s = open();
    s.tokens = [pc({ lightFt: 20 })]; // torch: bright 20 ft, dim 40 ft
    const v = visiblePolygons(updateVision(s));
    expect(isInside(v, ftRight(35))).toBe(true);
    expect(isInside(v, ftRight(45))).toBe(false);
  });
  it('darkvision sees darkness within its range', () => {
    const s = open();
    s.tokens = [pc({ visionFt: 60 })];
    const v = visiblePolygons(updateVision(s));
    expect(isInside(v, ftRight(55))).toBe(true);
    expect(isInside(v, ftRight(65))).toBe(false);
  });
  it('a distant lit area in line of sight is visible, monsters there too', () => {
    const s = open();
    s.tokens = [pc({ visionFt: 0 }), { ...pc({}), id: 'm', kind: 'monster' as const, x: ftRight(100)[0], y: 800 }];
    s.lights = [{ id: 'l', x: ftRight(100)[0], y: 800, brightFt: 10, dimFt: 20, color: '#ffaa00', on: true }];
    const v = visiblePolygons(updateVision(s));
    expect(isInside(v, ftRight(100))).toBe(true);
    expect(isInside(v, ftRight(50))).toBe(false);
    expect(tokensVisibleToPlayers(s.tokens, s.fog, v).map((t) => t.id)).toContain('m');
    s.lights[0].on = false;
    expect(isInside(visiblePolygons(updateVision(s)), ftRight(100))).toBe(false);
  });
  it('light does not pass walls', () => {
    const s = open();
    s.tokens = [pc({ visionFt: 0 })];
    s.lights = [{ id: 'l', x: ftRight(30)[0], y: 800, brightFt: 20, dimFt: 40, color: '#ffaa00', on: true }];
    s.walls = [{ id: 'w', kind: 'wall', x1: ftRight(15)[0], y1: 0, x2: ftRight(15)[0], y2: 2000 }];
    const v = visiblePolygons(updateVision(s));
    expect(isInside(v, ftRight(30))).toBe(false);
  });
  it('on a lit map line of sight is enough', () => {
    const s = open();
    s.ambient = 'lit';
    s.tokens = [pc({ visionFt: 0 })];
    expect(isInside(visiblePolygons(updateVision(s)), ftRight(150))).toBe(true);
  });
});

describe('lighting on the TV (fail-closed)', () => {
  it('shows glows only where players see now; a light out of sight gives nothing away', () => {
    const scene = createSampleScene();
    // The braziers are in the throne room, behind a closed door.
    let visible = visiblePolygons(updateVision(scene));
    let lit = playerLighting(scene, litSources(scene), [...scene.fog.revealed, ...visible]);
    const brazierX = new Set(scene.lights.map((l) => l.x));
    // Only Bram's torch in the hall glows; the braziers give nothing away.
    expect(lit.glows).toHaveLength(1);
    expect(lit.glows.some((g) => brazierX.has(g.x))).toBe(false);
    expect(litSources(scene).length).toBe(3);
    scene.walls.find((w) => w.id === 'd-throne')!.open = true;
    visible = visiblePolygons(updateVision(scene));
    lit = playerLighting(scene, litSources(scene), [...scene.fog.revealed, ...visible]);
    expect(lit.darkness).toBeGreaterThan(0);
    expect(lit.glows.some((g) => brazierX.has(g.x))).toBe(true);
    scene.ambient = 'lit';
    expect(playerLighting(scene, litSources(scene), visible)).toEqual({ darkness: 0, lit: [], glows: [] });
  });
});
