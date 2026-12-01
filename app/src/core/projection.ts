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
import { tokensVisibleToPlayers, type LitSource } from './vision';
import { intersection } from 'polyclip-ts';
import { asGeom, fromClip } from './poly/polygon-clip';
import { pictureCuts, tvOpenings } from './openings';
import { wallBody, wallThickness } from './wallLines';
import { pathMiddle, pathWidth } from './pathLines';
import { strokeArea } from './poly/shapes';
import { visibleWater, watersOf } from './waters';
import { riverParts } from './rivers';
// From `buildings.ts`, not `storeys.ts`: that brings the file schemas, which the table must not have.
import { allWallLines } from './buildings';

export const FRAME_VERSION = 16;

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

/** What the TV shows. */
export const PlayerFrameSchema = z.object({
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
    /**
     * The picture of what is built on the storey the TV shows (DC-152): drawn over the map's own
     * picture or video, scaled to the map. Doors and windows are not in it; a secret door is wall.
     */
    pictureUrl: z.string().nullable().default(null),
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
    glows: z.array(z.object({ x: z.number(), y: z.number(), brightPx: z.number().min(0), dimPx: z.number().min(0), color: z.string(), flicker: z.number().min(0).max(1).optional(), glow: z.number().min(0).max(1).optional(), area: z.array(polygonSchema) })),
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
  /**
   * The check square for calibrating the TV (DC-054), its side in display pixels; null: none. Sent
   * only with an empty, blacked-out scene: the TV shows the square on black and nothing else.
   */
  checkSquarePx: z.number().int().positive().nullable().default(null),
  /**
   * Door and window pictures as they are now (DC-152): an open door swung open; a secret door only
   * while open. Under the fog like the map.
   */
  openings: z.array(z.object({ url: z.string(), x: z.number(), y: z.number(), angle: z.number(), length: z.number().positive() })).default([]),
  /** Gaps of open secret doors (DC-152): cut out of the storey picture, where it shows them as wall. */
  pictureCuts: z.array(polygonSchema).default([]),
  /**
   * Where the TV puts waves over the storey picture (DC-157, E-104): moving water less what the
   * picture shows above it, how strong, and its bubbles; no ids, no colours (the picture has the still water).
   */
  water: z.array(z.object({ shape: z.array(polygonSchema), motion: z.number().min(0).max(1), effect: z.enum(['bubbles', 'boil']).optional() })).default([]),
  /** Rivers' currents (E-105): their middle downstream, width and whether they run out into a lake. */
  currents: z.array(z.object({ points: z.array(z.object({ x: z.number(), y: z.number() })), width: z.number().positive(), mouth: z.boolean() })).default([]),
  /** Placed assets (DC-041): under the fog like the map; assets a scene hides are never sent. */
  assets: z.array(z.object({ url: z.string(), video: z.boolean(), x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive(), rotation: z.number(), once: z.number().optional(), tint: z.object({ hue: z.number().min(-180).max(180), value: z.number().min(-0.5).max(0.5) }).optional(), flip: z.boolean().optional() })).default([]),
});

export type PlayerFrame = z.infer<typeof PlayerFrameSchema>;

export interface ProjectionOptions {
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
  /** Their cover masks: figures inside one stay hidden until a character is in there too. */
  covers?: readonly Polygon[];
  /** The TV's last change of picture (DC-105); none: no transition yet. */
  cut?: { n: number; play: TransitionPlay; ms: number };
  /** The check square's side while the TV is calibrated (DC-054). */
  checkSquarePx?: number | null;
  /** The URL of the storey picture of the TV's map (DC-152); none: the map has none. */
  pictureUrl?: string | null;
  /** The URL of a texture of the library (door and window pictures); none: not drawn. */
  textureUrl?: (ref: string) => string | null;
}

/** The gaps of open secret doors, cut out of the storey picture (DC-152); a closed one never goes. */
function framePictureCuts(scene: Scene): Polygon[] {
  const aside = scene.mapAside;
  if (!aside) return [];
  const cell = scene.map.grid.cellWidth;
  return pictureCuts(allWallLines(aside), aside.openings, (l) => wallThickness(l, cell), cell, (x) => scene.openingsOpen[x.id] ?? x.open ?? false);
}

let waterCache: { key: readonly unknown[]; out: Pick<PlayerFrame, 'water' | 'currents'> } | null = null;

/**
 * The waves of the TV (DC-157): only with the storey picture, which holds the still water; what the
 * picture shows over the water – textured paths, walls with a style – is left out. Worked out again
 * only when water, paths, walls or the cell change (clipping is costly; frames come often).
 */
function frameWater(scene: Scene, o: ProjectionOptions): Pick<PlayerFrame, 'water' | 'currents'> {
  const aside = scene.mapAside;
  const lakes = watersOf(aside);
  const none = { water: [], currents: [] };
  if (!o.pictureUrl || !aside || (lakes.length === 0 && !aside.paths.some((p) => p.kind === 'river'))) return none;
  const cell = scene.map.grid.cellWidth;
  const lines = allWallLines(aside);
  const key = [lakes, aside.paths, lines, cell];
  if (waterCache && waterCache.key.every((k, i) => k === key[i])) return waterCache.out;
  const covers = [
    ...aside.paths.filter((p) => p.texture).flatMap((p) => strokeArea(pathMiddle(p, cell).map((q) => [q.x, q.y] as [number, number]), pathWidth(p, cell) / 2) ?? []),
    ...lines.filter((l) => l.style).flatMap((l) => wallBody(l, wallThickness(l, cell))),
  ];
  let out: Pick<PlayerFrame, 'water' | 'currents'>;
  try {
    // Rivers (E-105) as water, their currents for the waves to follow.
    const rivers = riverParts(aside.paths, lakes, cell);
    out = { water: visibleWater([...lakes, ...rivers.waters], covers), currents: rivers.flows };
  } catch {
    // Clipping noise: no waves rather than waves over a path.
    out = none;
  }
  waterCache = { key, out };
  return out;
}

/** The door and window pictures the TV draws (DC-152), by URL; what `tvOpenings` leaves out never goes. */
function frameOpenings(scene: Scene, o: ProjectionOptions): PlayerFrame['openings'] {
  const aside = scene.mapAside;
  const url = o.textureUrl;
  if (!aside || !url) return [];
  const cell = scene.map.grid.cellWidth;
  const isOpen = (x: { id: string; open?: boolean }) => scene.openingsOpen[x.id] ?? x.open ?? false;
  return tvOpenings(allWallLines(aside), aside.openings, (l) => wallThickness(l, cell), cell, isOpen).flatMap((p) => {
    const u = url(p.look);
    return u && p.length > 0 ? [{ url: u, x: p.x, y: p.y, angle: p.angle, length: p.length }] : [];
  });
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
  const glows = lights.map((l) => ({ x: l.x, y: l.y, brightPx: l.brightPx, dimPx: l.dimPx, color: l.color, ...(l.flicker ? { flicker: l.flicker } : {}), ...(l.glow !== undefined ? { glow: l.glow } : {}), area: safeClip(l.area) })).filter((g) => g.area.length > 0);
  return { darkness: DARKNESS, lit: glows.flatMap((g) => g.area), glows };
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
    rotation: scene.table.rotation,
    zoom: o.zoom,
    display: { widthPx: scene.table.display.widthPx, heightPx: scene.table.display.heightPx },
    center: { x: scene.table.centerX, y: scene.table.centerY },
    map: {
      imageUrl: scene.map.imageUrl,
      isVideo: scene.map.isVideo,
      pictureUrl: o.pictureUrl ?? null,
      widthPx: scene.map.widthPx,
      heightPx: scene.map.heightPx,
      seedKey: o.seedKey,
      grid: { type: g.type, cellWidth: g.cellWidth, cellHeight: g.cellHeight, originX: g.originX, originY: g.originY, rotationDeg: g.rotationDeg, feetPerCell: g.feetPerCell },
      showGrid: o.showGrid,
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
    checkSquarePx: o.checkSquarePx ?? null,
    openings: frameOpenings(scene, o),
    pictureCuts: framePictureCuts(scene),
    ...frameWater(scene, o),
    assets: (o.assets ?? []).map((a) => ({ url: a.url, video: a.video, x: a.x, y: a.y, width: a.width, height: a.height, rotation: a.rotation, ...(a.once === undefined ? {} : { once: a.once }), ...(a.tint ? { tint: { hue: a.tint.hue, value: a.tint.value } } : {}), ...(a.flip ? { flip: true } : {}) })),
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
