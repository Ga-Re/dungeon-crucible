/**
 * Fail-closed player projection.
 *
 * The table window never receives the DM scene. It receives a `PlayerFrame` built here from a
 * whitelist of fields. The table validates every frame with `parsePlayerFrame`; anything invalid,
 * stale or missing fog results in black.
 */
import { z } from 'zod';
import type { AssetDraw } from './placement';
import { clearArea, openArea } from './fogModel';
import { polygonSchema, type Polygon } from './poly/types';
import type { Scene } from './scene';
import type { TransitionPlay } from './transition';
import { stairsOn } from './stairs';
import { tokensVisibleToPlayers, type LitSource } from './vision';
import { difference, intersection } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import { BLOCK_KEY, OPENING_KINDS, ROCK_LOOKS, stepFtSchema, TERRAIN_BIOMES, WALL_LINE_STYLES, type RockLook, type TerrainBiome } from './build/terrainKeys';
import { isInside } from './poly/fog';
import type { Point } from './geometry';
import { clipWallLines, tvWallLines, type TvWallLine } from './build/wallLines';
import { tvOpenings, type PlacedOpening } from './build/openings';
import type { FloorChoice } from './build/floors';
import { ROOM_FLOORS, WATER_KINDS, type WaterKind } from './build/terrainKeys';
import { CROSSING_KINDS, moodSchema, PATH_KINDS, type Mood } from './build/intent';
import { clipPaths, type PathPoint } from './build/paths';

export const FRAME_VERSION = 11;

/** How dark unlit areas look on a dark map (darkvision sees them, dimmed). */
export const DARKNESS = 0.45;
/** The table blacks out when no valid frame or heartbeat arrived for this long. */
export const MAX_FRAME_AGE_MS = 2500;

const point = z.object({ x: z.number().finite(), y: z.number().finite() });

/** The device's fog look (Dungeon-Manager's fog settings), so the TV looks like the DM's preview. */
export const fogLookSchema = z.object({
  softEdges: z.boolean(),
  fadeSeconds: z.number().min(0).max(3),
  quality: z.enum(['high', 'medium', 'off']),
  edge: z.number().min(0).max(2.5),
  motion: z.number().min(0).max(3),
  /** Grid cells per second; `null` is "Sofort" (JSON has no Infinity). */
  speed: z.number().positive().nullable(),
  coverFrom: z.enum(['middle', 'random']),
});
export type FogLookWire = z.infer<typeof fogLookSchema>;

/** One storey's picture on the TV (E-40): the frame itself, and those of the storeys below it. */
export const StoreyFrameSchema = z.object({
  version: z.literal(FRAME_VERSION),
  /**
   * The TV's last change of picture (DC-105, E-38): a counter, what to play and how long. Only
   * this – the table draws the transition from the picture it already shows and black.
   */
  cut: z.object({ n: z.number().int().min(0), play: z.enum(['fade', 'black', 'cut', 'out', 'in']), ms: z.number().min(0).max(10_000) }).default({ n: 0, play: 'cut', ms: 0 }),
  seq: z.number().int().nonnegative(),
  issuedAt: z.number().finite(),
  blackout: z.boolean(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  /** Table pixels per map pixel at physical scale. */
  zoom: z.number().positive().finite(),
  /** Physical resolution of the table display the frame is laid out for. */
  display: z.object({ widthPx: z.number().int().positive(), heightPx: z.number().int().positive() }),
  center: point,
  map: z.object({
    imageUrl: z.string().nullable(),
    isVideo: z.boolean(),
    widthPx: z.number().positive(),
    heightPx: z.number().positive(),
    /** Seeds the ragged spread front, so DM window and TV spread alike. */
    seedKey: z.string(),
    grid: z.object({
      type: z.literal('square'),
      cellWidth: z.number().positive(),
      cellHeight: z.number().positive(),
      originX: z.number(),
      originY: z.number(),
      rotationDeg: z.number(),
      feetPerCell: z.number().positive(),
    }),
    showGrid: z.boolean(),
    /** The mood shown (E-97): the map's with the scene's own over it – only the look, nothing hidden. */
    mood: moodSchema.default({}),
    /** Whether water, clouds, haze and drops move (the map's "bewegt sich", E-97). */
    moving: z.boolean().default(true),
    /** A drawn map (E-33): where its area starts (it has no picture); null for a picture or video map. */
    drawnOrigin: z.object({ x: z.number(), y: z.number() }).nullable(),
    /**
     * The terrain (E-61): step height, biome palette and, per block the TV may know, its checksum –
     * the blocks themselves come over the raster channel; the cliff band's width (cells per 10 ft)
     * and where the light falls (degrees, E-87), so the TV draws the DM's cliffs. None: no terrain shown.
     */
    raster: z
      .object({
        stepFt: stepFtSchema,
        /** The biomes by palette place; a place the TV's blocks do not use is null – it never learns its name (E-88). */
        palette: z
          .array(z.enum(TERRAIN_BIOMES).nullable())
          .min(1)
          .max(4)
          .refine((p) => p[0] !== null && new Set(p.filter((b) => b !== null)).size === p.filter((b) => b !== null).length, 'the first known, each biome once'),
        perspective: z.number().min(0.2).max(1),
        /** Erosion edges drawn (E-89). */
        erosion: z.boolean(),
        lightAngle: z.number(),
        /** Untouched ground is rock, and how rock looks (E-92). */
        rockGround: z.boolean(),
        rockVoid: z.boolean(),
        rockLook: z.enum(ROCK_LOOKS),
        blocks: z.record(z.string().regex(BLOCK_KEY), z.string().regex(/^[0-9a-f]{16}$/)),
      })
      .nullable(),
    /**
     * Wall lines (E-92): only the pieces inside what the players explored, outside undiscovered
     * secret areas, with their look but no ids; the castle walls' towers among them.
     */
    wallLines: z
      .object({
        lines: z.array(z.object({ points: z.array(z.object({ x: z.number(), y: z.number() })).min(2).max(4000), style: z.enum(WALL_LINE_STYLES), thickness: z.number().positive().max(10), fortified: z.boolean() })).max(5000),
        towers: z.array(z.object({ x: z.number(), y: z.number() })).max(5000),
      })
      .nullable(),
    /** Rooms' own floors (E-92): their outlines cut to what the players explored, outside undiscovered secret areas. */
    floors: z.array(z.object({ kind: z.enum(ROOM_FLOORS), polygons: z.array(polygonSchema).max(500), along: z.enum(['x', 'y']) })).max(2000),
    /**
     * Water (E-93): per body explored, a point in it with its level (none: flowing), its kind and the arrows
     * for its flow that lie in what was explored – its shape the TV takes from its blocks; no ids.
     */
    water: z
      .array(z.object({ x: z.number(), y: z.number(), levelFt: z.number().nullable(), flowing: z.boolean(), kind: z.enum(WATER_KINDS), flow: z.array(z.object({ x: z.number(), y: z.number(), angle: z.number() })).max(200) }))
      .max(2000),
    /**
     * What steers the scattering there (E-94): the density brush's areas and the areas rolled anew,
     * cut to what was explored, outside undiscovered secret areas; no ids.
     */
    scatterAreas: z
      .object({
        density: z.array(z.object({ shape: z.array(polygonSchema).max(500), group: z.string().max(40).optional(), rule: z.string().max(100).optional(), factor: z.number().min(0).max(4) })).max(500),
        reseeds: z.array(z.object({ shape: z.array(polygonSchema).max(500), seed: z.number().int() })).max(500),
      })
      .default({ density: [], reseeds: [] }),
    /** Overrides of single scattered objects (E-51, E-94): those of objects standing (or put) where it was explored; keys, no ids. */
    scatterOverrides: z
      .object({
        suppressed: z.array(z.string().max(200)).max(5000),
        moved: z.array(z.object({ key: z.string().max(200), x: z.number(), y: z.number(), rotation: z.number(), scale: z.number().positive() })).max(5000),
        variant: z.array(z.object({ key: z.string().max(200), asset: z.string().max(60) })).max(5000),
        pinned: z.array(z.object({ key: z.string().max(200), x: z.number(), y: z.number(), rotation: z.number(), scale: z.number().positive(), asset: z.string().max(60) })).max(5000),
      })
      .default({ suppressed: [], moved: [], variant: [], pinned: [] }),
    /** Paths (E-95): their pieces inside what was explored, outside undiscovered secret areas, sampled with their widths; plazas there; no ids. */
    paths: z.array(z.object({ kind: z.enum(PATH_KINDS), width: z.number().positive(), points: z.array(z.object({ x: z.number(), y: z.number(), w: z.number().positive(), d: z.number() })).max(20000) })).max(2000).default([]),
    plazas: z.array(z.object({ x: z.number(), y: z.number(), r: z.number().positive() })).max(500).default([]),
    /** Crossings (E-95): their pieces inside what was explored, outside undiscovered secret areas, with kind and look; no ids. */
    crossings: z.array(z.object({ kind: z.enum(CROSSING_KINDS), style: z.string().max(40).optional(), width: z.number().positive(), points: z.array(z.object({ x: z.number(), y: z.number(), w: z.number().positive(), d: z.number() })).max(50) })).max(1000).default([]),
    /** Cave mouths on cliffs (E-94): entrances to an underground that the players may know – not secret or found, explored, outside undiscovered secret areas; no ids. */
    caveMouths: z.array(z.object({ x: z.number(), y: z.number(), width: z.number().positive() })).max(200).default([]),
    /** Where the placed assets sent keep the scatter off (E-96; map px): theirs only, no ids. */
    footprints: z.array(z.object({ x: z.number(), y: z.number(), r: z.number().positive() })).max(5000).default([]),
    /** Openings (E-92): those inside what the players explored, never a secret door not found, no ids. */
    openings: z
      .array(
        z.object({
          kind: z.enum(OPENING_KINDS),
          a: z.object({ x: z.number(), y: z.number() }),
          b: z.object({ x: z.number(), y: z.number() }),
          open: z.boolean(),
          hinge: z.enum(['start', 'end']),
          opensTo: z.enum(['left', 'right']),
          material: z.enum(['wood', 'iron', 'stone']),
        }),
      )
      .max(5000),
    /** How the picture is cut and adjusted (E-42); its turn is in `rotation`. Numbers only. */
    look: z.object({ crop: z.object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive() }).optional(), adjust: z.object({ brightness: z.number(), contrast: z.number(), saturation: z.number(), hue: z.number() }).optional() }).optional(),
  }),
  fog: z.object({
    /** Not covered by opaque fog. */
    open: z.array(polygonSchema),
    /** Seen right now (no memory dimming). */
    clear: z.array(polygonSchema),
    memoryOpacity: z.number().min(0.2).max(1),
    look: fogLookSchema,
    effect: z.object({ biome: z.string().min(1), strength: z.number().min(0).max(1) }),
    /** A change from token movement switches quickly instead of spreading. */
    quick: z.boolean(),
  }),
  /** Light and darkness, already limited to what players see now (no hints from hidden lights). */
  lighting: z.object({
    darkness: z.number().min(0).max(1),
    lit: z.array(polygonSchema),
    glows: z.array(z.object({ x: z.number(), y: z.number(), brightPx: z.number().min(0), dimPx: z.number().min(0), color: z.string(), flicker: z.number().min(0).max(1).optional(), area: z.array(polygonSchema) })),
  }),
  tokens: z.array(
    z.object({
      id: z.string(),
      label: z.string().max(4),
      x: z.number(),
      y: z.number(),
      size: z.number().positive(),
      ringColor: z.string(),
      /** Only for player characters; monsters show no HP to players. */
      hpRatio: z.number().min(0).max(1).nullable(),
      down: z.boolean(),
      locked: z.boolean(),
      active: z.boolean(),
    }),
  ),
  templates: z.array(
    z.object({ shape: z.enum(['cone', 'sphere', 'line', 'cube']), x: z.number(), y: z.number(), angle: z.number(), sizeFt: z.number().positive(), color: z.string() }),
  ),
  pings: z.array(z.object({ x: z.number(), y: z.number(), age: z.number().nonnegative() })),
  /** Placed assets (DC-041): under the fog like the map; assets a scene hides are never sent. */
  assets: z.array(z.object({ url: z.string(), video: z.boolean(), x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive(), rotation: z.number(), once: z.number().optional(), canopy: z.boolean().optional(), shadow: z.object({ dx: z.number(), dy: z.number() }).optional(), tint: z.object({ hue: z.number().min(-180).max(180), value: z.number().min(-0.5).max(0.5) }).optional(), flip: z.boolean().optional() })).default([]),
  /** The area this storey covers (E-40); none: everything. Outside it, the storey below shows. */
  storeyClip: z.array(polygonSchema).optional(),
  /** Stairs on this storey (E-44): where and which way up – drawn under the fog like the map. */
  stairs: z.array(z.object({ x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive(), dir: z.enum(['n', 'e', 's', 'w']) })).max(200).optional(),
});

/** What the TV shows: its storey, and the storeys below it nearest first, each with its own fog (E-40). */
export const PlayerFrameSchema = StoreyFrameSchema.extend({
  below: z.array(StoreyFrameSchema).max(16).optional(),
  /** An underground (E-62, A.8): the map itself shows beneath, darkened but sharp, and the edge of the footprint is soft. */
  through: z.boolean().optional(),
});

export type PlayerFrame = z.infer<typeof PlayerFrameSchema>;
export type StoreyFrame = z.infer<typeof StoreyFrameSchema>;

export interface ProjectionOptions {
  /** The mood shown (E-97). */
  mood?: Mood;
  seq: number;
  now: number;
  showGrid: boolean;
  memoryOpacity: number;
  movementLocked: boolean;
  zoom: number;
  look: FogLookWire;
  /** What players see right now (from `visiblePolygons`). */
  visible: readonly Polygon[];
  quick: boolean;
  activeTokenId: string | null;
  seedKey: string;
  /** Lights that are on (from `litSources`). */
  lights: readonly LitSource[];
  /** The scene's shown placed assets, as drawn (`assetShapes`). */
  assets?: readonly AssetDraw[];
  /** Where they keep the scatter off (E-96; map px). */
  footprints?: readonly { x: number; y: number; r: number }[];
  /** Their cover masks: figures inside one stay hidden until a character is in there too. */
  covers?: readonly Polygon[];
  /** The TV's last change of picture (DC-105); none: no transition yet. */
  cut?: { n: number; play: TransitionPlay; ms: number };
  /** The terrain the TV may know (`tvRaster`): its checksums by block; none: no terrain. */
  /** Wall lines (cut at their openings, a secret door not found left whole) and openings as the DM's side worked them out (E-92); the TV gets what it may know of them. */
  structures?: { lines: readonly TvWallLine[]; towers: readonly Point[]; openings: readonly PlacedOpening[]; floors: readonly FloorChoice[] } | null;
  /** The density brush's areas and the areas rolled anew on the storey shown (E-94; map px). */
  scatterAreas?: { density: readonly { shape: readonly Polygon[]; group?: string; rule?: string; factor: number }[]; reseeds: readonly { shape: readonly Polygon[]; seed: number }[] } | null;
  /** The DM's overrides of scattered objects (E-94), each with where its object stands (and is put). */
  scatterOverrides?: {
    suppressed: readonly { key: string; at: readonly Point[] }[];
    moved: readonly { key: string; x: number; y: number; rotation: number; scale: number; at: readonly Point[] }[];
    variant: readonly { key: string; asset: string; at: readonly Point[] }[];
    pinned: readonly { key: string; x: number; y: number; rotation: number; scale: number; asset: string; at: readonly Point[] }[];
  } | null;
  /** The paths sampled and their plazas (E-95), as the DM's side worked them out. */
  paths?: { paths: readonly { kind: (typeof PATH_KINDS)[number]; width: number; points: readonly PathPoint[] }[]; plazas: readonly { x: number; y: number; r: number }[] } | null;
  /** The crossings fitted (E-95), as the DM's side worked them out. */
  crossings?: readonly { kind: (typeof CROSSING_KINDS)[number]; style?: string; width: number; points: readonly PathPoint[] }[] | null;
  /** Entrances to undergrounds on the map itself (E-94): where a cave mouth would show, whether secret and found. */
  entrances?: readonly { x: number; y: number; width: number; secret: boolean; found: boolean }[] | null;
  /** The water bodies as the DM worked them out (E-93): points spread over each (map px), its level (none: flowing), the arrows for the flow in it. */
  water?: readonly { samples: readonly Point[]; levelFt: number | null; flowing: boolean; kind: WaterKind; hints: readonly { x: number; y: number; angle: number }[] }[] | null;
  raster?: { stepFt: 5 | 10 | 15 | 20; palette: readonly (TerrainBiome | null)[]; perspective: number; erosion: boolean; lightAngle: number; rockGround: boolean; rockVoid: boolean; rockLook: RockLook; blocks: Readonly<Record<string, string>> } | null;
}

/** Light for the players: only inside what they see now, so a light in remembered or hidden areas gives nothing away. */
export function playerLighting(scene: Scene, lights: readonly LitSource[], clear: readonly Polygon[]): PlayerFrame['lighting'] {
  if (scene.ambient === 'lit') return { darkness: 0, lit: [], glows: [] };
  const clip = (ps: readonly Polygon[]) => (ps.length && clear.length ? fromClip(intersection(asGeom(ps), asGeom(clear))) : []);
  // A light whose clipping fails is left out: the TV stays dark there rather than showing more.
  const safeClip = (ps: readonly Polygon[]) => {
    try {
      return clip(ps);
    } catch {
      return [];
    }
  };
  const glows = lights.map((l) => ({ x: l.x, y: l.y, brightPx: l.brightPx, dimPx: l.dimPx, color: l.color, ...(l.flicker ? { flicker: l.flicker } : {}), area: safeClip(l.area) })).filter((g) => g.area.length > 0);
  return { darkness: DARKNESS, lit: glows.flatMap((g) => g.area), glows };
}

/**
 * The wall lines and openings the TV may know (E-85, E-92): cut to what the players explored and
 * outside undiscovered secret areas – from the lines and openings the DM's side worked out
 * (`structures`: the openings in rock need its rock), else from the map's lines alone.
 */
function tvStructures(scene: Scene, o: ProjectionOptions): Pick<PlayerFrame['map'], 'wallLines' | 'openings' | 'floors'> {
  const open = openArea(scene.fog, o.visible);
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  const s = o.structures;
  if (!s) return { wallLines: tvWallLines(scene.map.intent?.wallLines ?? [], scene.map.storey, scene.map.grid, open, locked), openings: [], floors: [] };
  const lines = clipWallLines(s.lines, open, locked);
  const towers = s.towers.filter((p) => isInside(open, [p.x, p.y]) && !isInside(locked, [p.x, p.y])).map((p) => ({ x: p.x, y: p.y }));
  return { wallLines: lines.length || towers.length ? { lines, towers } : null, openings: tvOpenings(s.openings, open, locked), floors: tvFloors(s.floors, scene.fog, o.visible, open, locked) };
}

/** The scattering's areas as the TV may know them (E-94): cut to what was explored, outside undiscovered secret areas. */
function tvScatterAreas(scene: Scene, o: ProjectionOptions): PlayerFrame['map']['scatterAreas'] {
  const a = o.scatterAreas;
  if (!a || (!a.density.length && !a.reseeds.length)) return { density: [], reseeds: [] };
  const open = openArea(scene.fog, o.visible);
  if (!open.length) return { density: [], reseeds: [] };
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  const cut = (ps: readonly Polygon[]) => {
    const shown = intersection(asGeom(ps), asGeom(open));
    return fromClip(locked.length ? difference(shown, asGeom(locked)) : shown);
  };
  return {
    // Within the frame's limits, the newest first kept: a TV beyond them would go black.
    density: a.density.slice(-500).flatMap((d) => {
      const shape = cut(d.shape);
      return shape.length ? [{ shape, ...(d.group ? { group: d.group } : {}), ...(d.rule ? { rule: d.rule } : {}), factor: d.factor }] : [];
    }),
    reseeds: a.reseeds.slice(-500).flatMap((r) => {
      const shape = cut(r.shape);
      return shape.length ? [{ shape, seed: r.seed }] : [];
    }),
  };
}

/** Overrides of scattered objects the TV may know (E-94): of those standing or put where it was explored, outside undiscovered secret areas. */
function tvScatterOverrides(scene: Scene, o: ProjectionOptions): PlayerFrame['map']['scatterOverrides'] {
  const v = o.scatterOverrides;
  const none = { suppressed: [], moved: [], variant: [], pinned: [] };
  if (!v) return none;
  const open = openArea(scene.fog, o.visible);
  if (!open.length) return none;
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  const known = (at: readonly Point[]) => at.some((p) => isInside(open, [p.x, p.y]) && !isInside(locked, [p.x, p.y]));
  return {
    suppressed: v.suppressed.filter((x) => known(x.at)).slice(0, 5000).map((x) => x.key),
    moved: v.moved.filter((x) => known(x.at)).slice(0, 5000).map(({ key, x, y, rotation, scale }) => ({ key, x, y, rotation, scale })),
    variant: v.variant.filter((x) => known(x.at)).slice(0, 5000).map(({ key, asset }) => ({ key, asset })),
    pinned: v.pinned.filter((x) => known(x.at)).slice(0, 5000).map(({ key, x, y, rotation, scale, asset }) => ({ key, x, y, rotation, scale, asset })),
  };
}

/** Eight points round a plaza's rim (unit circle). */
const RIM = Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2), Math.sin((i / 8) * Math.PI * 2)] as const);

/** The TV's paths last cut, per sampled list: kept while the fog, the sight and the secret areas stay (the frame is made ten times a second). */
const tvPathMemo = new WeakMap<object, { revealed: object; remembered: object; visible: object; locked: string; out: Pick<PlayerFrame['map'], 'paths' | 'plazas'> }>();

/**
 * Paths as the TV may know them (E-95): cut to what was explored, outside undiscovered secret
 * areas; a plaza only where all of it is known (so it never hints at an arm still hidden).
 */
function tvPaths(scene: Scene, o: ProjectionOptions): Pick<PlayerFrame['map'], 'paths' | 'plazas'> {
  const p = o.paths;
  if (!p || !p.paths.length) return { paths: [], plazas: [] };
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  const lockedKey = JSON.stringify(locked);
  const known = tvPathMemo.get(p);
  if (known && known.revealed === scene.fog.revealed && known.remembered === scene.fog.remembered && known.visible === o.visible && known.locked === lockedKey) return known.out;
  const open = openArea(scene.fog, o.visible);
  const paths = clipPaths(p.paths, open, locked).slice(0, 2000).map((x) => ({ kind: x.kind, width: x.width, points: x.points.slice(0, 20000) }));
  const shown = (x: number, y: number) => isInside(open, [x, y]) && !isInside(locked, [x, y]);
  const plazas = p.plazas.filter((q) => shown(q.x, q.y) && RIM.every(([cx, cy]) => shown(q.x + cx * q.r, q.y + cy * q.r))).slice(0, 500);
  const out = { paths, plazas };
  tvPathMemo.set(p, { revealed: scene.fog.revealed, remembered: scene.fog.remembered, visible: o.visible, locked: lockedKey, out });
  return out;
}

/** The crossing looks the TV knows (E-95): stairs and bridges by material, a ramp by its path's kind. */
const CROSSING_STYLES: ReadonlySet<string> = new Set(['stone', 'earth', 'wood', ...PATH_KINDS]);

const tvCrossingMemo = new WeakMap<object, { revealed: object; remembered: object; visible: object; locked: string; out: PlayerFrame['map']['crossings'] }>();

/** Crossings as the TV may know them (E-95): cut to what was explored, outside undiscovered secret areas. */
function tvCrossings(scene: Scene, o: ProjectionOptions): PlayerFrame['map']['crossings'] {
  const c = o.crossings;
  if (!c?.length) return [];
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  const lockedKey = JSON.stringify(locked);
  const known = tvCrossingMemo.get(c);
  if (known && known.revealed === scene.fog.revealed && known.remembered === scene.fog.remembered && known.visible === o.visible && known.locked === lockedKey) return known.out;
  // Only looks the TV draws: anything else from a file would only make the frame invalid.
  const out = clipPaths(c, openArea(scene.fog, o.visible), locked).slice(0, 1000).map((x) => ({ kind: x.kind, ...(x.style && CROSSING_STYLES.has(x.style) ? { style: x.style } : {}), width: x.width, points: x.points.slice(0, 50) }));
  tvCrossingMemo.set(c, { revealed: scene.fog.revealed, remembered: scene.fog.remembered, visible: o.visible, locked: lockedKey, out });
  return out;
}

/** Cave mouths the TV may know (E-94): of entrances not secret or found, whose middle was explored, outside undiscovered secret areas. */
function tvCaveMouths(scene: Scene, o: ProjectionOptions): PlayerFrame['map']['caveMouths'] {
  if (!o.entrances?.length) return [];
  const open = openArea(scene.fog, o.visible);
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  return o.entrances.filter((e) => (!e.secret || e.found) && isInside(open, [e.x, e.y]) && !isInside(locked, [e.x, e.y])).slice(0, 200).map((e) => ({ x: e.x, y: e.y, width: e.width }));
}

/**
 * Water as the TV may know it (E-93): per body the first of its points inside what was explored,
 * outside undiscovered secret areas, and the arrows of its flow lying there too.
 */
function tvWater(scene: Scene, o: ProjectionOptions): PlayerFrame['map']['water'] {
  if (!o.water?.length) return [];
  const open = openArea(scene.fog, o.visible);
  const locked = [...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones].filter((z) => z.secret && !z.discovered).flatMap((z) => z.shape);
  const known = (q: Point) => isInside(open, [q.x, q.y]) && !isInside(locked, [q.x, q.y]);
  return o.water.flatMap((b) => {
    const p = b.samples.find(known);
    return p ? [{ x: p.x, y: p.y, levelFt: b.levelFt, flowing: b.flowing, kind: b.kind, flow: b.hints.filter(known).slice(0, 200).map((h) => ({ x: h.x, y: h.y, angle: h.angle })) }] : [];
  });
}

let floorsKept: { floors: unknown; fog: unknown; visible: unknown; locked: string; out: PlayerFrame['map']['floors'] } | null = null;

/**
 * Rooms' floors as the TV may know them: each outline only where it was explored, outside
 * undiscovered secret areas – it says no more than the explored floor shows; the boards run along
 * the longer side of what is shown. Cut again only when the floors, the fog or the sight changed.
 */
function tvFloors(floors: readonly FloorChoice[], fog: unknown, visible: unknown, open: readonly Polygon[], locked: readonly Polygon[]): PlayerFrame['map']['floors'] {
  const lockedKey = JSON.stringify(locked);
  if (floorsKept && floorsKept.floors === floors && floorsKept.fog === fog && floorsKept.visible === visible && floorsKept.locked === lockedKey) return floorsKept.out;
  const known = (ps: readonly Polygon[]): Polygon[] => {
    if (!open.length || !ps.length) return [];
    try {
      const shown = intersection(asGeom(ps), asGeom(open));
      return fromClip(locked.length ? difference(shown, asGeom(locked)) : shown);
    } catch {
      return [];
    }
  };
  const out = floors.flatMap((f) => {
    const polygons = known(f.polygons);
    if (!polygons.length) return [];
    const xs = polygons.flatMap((p) => p.outer.map(([x]) => x));
    const ys = polygons.flatMap((p) => p.outer.map(([, y]) => y));
    const along: 'x' | 'y' = Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs) ? 'y' : 'x';
    return [{ kind: f.kind, polygons, along }];
  });
  floorsKept = { floors, fog, visible, locked: lockedKey, out };
  return out;
}

export function buildPlayerFrame(scene: Scene, o: ProjectionOptions): PlayerFrame {
  const visibleTokens = tokensVisibleToPlayers(scene.tokens, scene.fog, o.visible, o.covers);
  const g = scene.map.grid;
  const effect = scene.fogEffect ?? { biome: scene.map.biome, strength: scene.map.biomeStrength };
  const copy = (ps: readonly Polygon[]) => ps.map((p) => ({ outer: p.outer.map(([x, y]) => [x, y] as [number, number]), holes: p.holes.map((h) => h.map(([x, y]) => [x, y] as [number, number])) }));
  return {
    version: FRAME_VERSION,
    cut: o.cut ? { ...o.cut } : { n: 0, play: 'cut', ms: 0 },
    seq: o.seq,
    issuedAt: o.now,
    blackout: scene.table.blackout,
    // The TV's turn and the map's own (E-42) together.
    rotation: (((scene.table.rotation + (scene.map.look?.rotation ?? 0)) % 360) as 0 | 90 | 180 | 270),
    zoom: o.zoom,
    display: { widthPx: scene.table.display.widthPx, heightPx: scene.table.display.heightPx },
    center: { x: scene.table.centerX, y: scene.table.centerY },
    map: {
      imageUrl: scene.map.imageUrl,
      isVideo: scene.map.isVideo,
      widthPx: scene.map.widthPx,
      heightPx: scene.map.heightPx,
      seedKey: o.seedKey,
      grid: { type: g.type, cellWidth: g.cellWidth, cellHeight: g.cellHeight, originX: g.originX, originY: g.originY, rotationDeg: g.rotationDeg, feetPerCell: g.feetPerCell },
      showGrid: o.showGrid,
      mood: { ...(o.mood ?? {}) },
      moving: scene.map.waterAnimated,
      drawnOrigin: scene.map.drawn ? { x: scene.map.origin?.x ?? 0, y: scene.map.origin?.y ?? 0 } : null,
      ...tvStructures(scene, o),
      water: tvWater(scene, o),
      caveMouths: tvCaveMouths(scene, o),
      footprints: (o.footprints ?? []).slice(0, 5000).map((f) => ({ x: f.x, y: f.y, r: f.r })),
      ...tvPaths(scene, o),
      crossings: tvCrossings(scene, o),
      scatterAreas: tvScatterAreas(scene, o),
      scatterOverrides: tvScatterOverrides(scene, o),
      raster: o.raster ? { stepFt: o.raster.stepFt, palette: [...o.raster.palette], perspective: o.raster.perspective, erosion: o.raster.erosion, lightAngle: o.raster.lightAngle, rockGround: o.raster.rockGround, rockVoid: o.raster.rockVoid, rockLook: o.raster.rockLook, blocks: { ...o.raster.blocks } } : null,
      ...(scene.map.look?.crop || scene.map.look?.adjust ? { look: { ...(scene.map.look.crop ? { crop: { ...scene.map.look.crop } } : {}), ...(scene.map.look.adjust ? { adjust: { ...scene.map.look.adjust } } : {}) } } : {}),
    },
    fog: {
      open: copy(openArea(scene.fog, o.visible)),
      clear: copy(clearArea(scene.fog, o.visible)),
      memoryOpacity: o.memoryOpacity,
      look: { ...o.look },
      effect: { biome: effect.biome, strength: effect.strength },
      quick: o.quick,
    },
    tokens: visibleTokens.map((t) => ({
      id: t.id,
      label: t.label.slice(0, 4),
      x: t.x,
      y: t.y,
      size: t.size,
      ringColor: t.ringColor,
      hpRatio: t.kind === 'pc' ? Math.max(0, Math.min(1, t.hp / Math.max(1, t.maxHp))) : null,
      down: t.hp <= 0,
      locked: o.movementLocked && t.kind === 'pc',
      active: t.id === o.activeTokenId,
    })),
    lighting: playerLighting(scene, o.lights, clearArea(scene.fog, o.visible)),
    templates: scene.templates.map((t) => ({ shape: t.shape, x: t.x, y: t.y, angle: t.angle, sizeFt: t.sizeFt, color: t.color })),
    pings: scene.pings.map((p) => ({ x: p.x, y: p.y, age: Math.max(0, o.now - p.at) })),
    ...(scene.map.stairs?.length ? { stairs: stairsOn(scene.map.stairs, scene.map.storey ?? '').map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h, dir: s.dir })) } : {}),
    assets: (o.assets ?? []).map((a) => ({ url: a.url, video: a.video, x: a.x, y: a.y, width: a.width, height: a.height, rotation: a.rotation, ...(a.once === undefined ? {} : { once: a.once }), ...(a.canopy ? { canopy: true } : {}), ...(a.shadow ? { shadow: { dx: a.shadow.dx, dy: a.shadow.dy } } : {}), ...(a.tint ? { tint: { hue: a.tint.hue, value: a.tint.value } } : {}), ...(a.flip ? { flip: true } : {}) })),
  };
}

export type FrameCheck = { ok: true; frame: PlayerFrame } | { ok: false; reason: string };

/** Validates an incoming frame on the table side. */
export function parsePlayerFrame(data: unknown, now: number, lastSeq: number): FrameCheck {
  const r = PlayerFrameSchema.safeParse(data);
  if (!r.success) return { ok: false, reason: 'invalid-frame' };
  const f = r.data;
  if (f.seq <= lastSeq) return { ok: false, reason: 'out-of-order' };
  if (now - f.issuedAt > MAX_FRAME_AGE_MS) return { ok: false, reason: 'stale' };
  return { ok: true, frame: f };
}
