/**
 * Fail-closed player projection.
 *
 * The table window never receives the DM scene. It receives a `PlayerFrame` built here from a
 * whitelist of fields. The table validates every frame with `parsePlayerFrame`; anything invalid,
 * stale or missing fog results in black.
 */
import { coverRoofs } from './buildingFloors';
import { handoutLookSchema } from './handout';
import { massAbove } from './terrainSteps';
import { lightAnimationSchema } from './lightAnimation';
import { z } from 'zod';
import type { AssetDraw } from './placement';
import { clearArea, openArea, seenNow } from './fogModel';
import { isInside } from './poly/fog';
import { polygonSchema, type Polygon } from './poly/types';
import type { Scene, Token } from './scene';
import type { TransitionPlay } from './transition';
import { tokensVisibleToPlayers, type LitSource } from './vision';
import { growAreas, intersectAreas, subtractAreas } from './poly/fast-clip';
import { pictureCuts, tvOpenings } from './openings';
import { wallThickness } from './wallLines';
// From `buildings.ts`, not `storeys.ts`: that brings the file schemas, which the table must not have.
import { allWallLines } from './buildings';
import { DEFAULT_SUN, inShape, roofClosed, roofFootprint, roofOutline } from './roofs';
import { sameData } from './sameData';

export const FRAME_VERSION = 25;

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

/** A placed asset as the TV draws it: a picture or video by URL, where and how. */
const frameAssetSchema = z.object({ url: z.string(), video: z.boolean(), x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive(), rotation: z.number(), tint: z.object({ hue: z.number().min(-180).max(180), value: z.number().min(-0.5).max(0.5) }).optional(), flip: z.boolean().optional() });

/** Where a storey is open (map px): how dark what lies below shows there, and how wide the edge's shadow falls on it. */
const cutoutsSchema = z.object({ areas: z.array(polygonSchema), shade: z.number().min(0).max(1), rimPx: z.number().min(0) });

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
    /**
     * The storey below (DC-160): its own picture and its built picture, shown through the holes of the
     * storey above – where nothing is built there –, under its fog. None on the lowest storey.
     */
    below: z.object({
      imageUrl: z.string().nullable(),
      pictureUrl: z.string().nullable(),
      /** Its placed assets and door pictures in a hole that players have seen (DC-179), drawn under the storey above. */
      assets: z.array(frameAssetSchema).default([]),
      openings: z.array(z.object({ url: z.string(), x: z.number(), y: z.number(), angle: z.number(), length: z.number().positive() })).default([]),
      /** Where the storey below is open itself (E-114): not drawn there, the next one down showing. */
      cutouts: cutoutsSchema.nullable().default(null),
      /**
       * The storeys further down that show through all above them (E-114), the nearest first: their
       * pictures and where each is open. Their assets and doors are among `assets` and `openings`.
       */
      under: z.array(z.object({ imageUrl: z.string().nullable(), pictureUrl: z.string().nullable(), cutouts: cutoutsSchema.nullable() })).default([]),
    }).nullable().default(null),
    /**
     * The cutouts of the storey shown (DC-199): where it is open (map px) – nothing of it is drawn
     * there, the storey below shows, darkened by `shade`, the edge's shadow `rimPx` wide on it.
     */
    cutouts: cutoutsSchema.nullable().default(null),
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
    glows: z.array(z.object({ x: z.number(), y: z.number(), brightPx: z.number().min(0), dimPx: z.number().min(0), color: z.string(), animation: lightAnimationSchema.optional(), area: z.array(polygonSchema) })),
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
      /** Its creature's token picture (DC-171): a URL of the asset protocol, nothing else of the creature. */
      image: z.string().startsWith('dc-asset://').optional(),
      /** Standing on a storey above the one shown (DM 2026-12-05): drawn over the ceilings. */
      above: z.boolean().optional(),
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
   * The handout the DM shows (DC-059): its picture and how it is shown, over everything else. Only the
   * one shown – nothing of the library's other handouts.
   */
  handout: z.object({ imageUrl: z.string().min(1), look: handoutLookSchema }).nullable().default(null),
  /**
   * Door and window pictures as they are now (DC-152): an open door swung open; a secret door only
   * while open. Under the fog like the map.
   */
  openings: z.array(z.object({ url: z.string(), x: z.number(), y: z.number(), angle: z.number(), length: z.number().positive() })).default([]),
  /** Gaps of open secret doors (DC-152): cut out of the storey picture, where it shows them as wall. */
  pictureCuts: z.array(polygonSchema).default([]),
  /**
   * Roofs (DC-160): those closed – no player character under one, or closed by hand – that players
   * have seen part of, one part each; drawn over the fog, darker where not seen now or in the dark.
   */
  roofs: z.array(z.object({
    part: polygonSchema,
    form: z.enum(['gable', 'hip', 'flat', 'cone']),
    ridge: z.number().finite(),
    color: z.string().nullable(),
    texture: z.string().nullable(),
    brightness: z.number().min(0).max(1),
    /** A ceiling (DC-200): `texture` is the picture of the storey above, stretched over the map and shown within `part`. */
    level: z.boolean().default(false),
  })).default([]),
  /** Where the light comes from for the roofs, degrees clockwise from north. */
  sun: z.number().finite().default(DEFAULT_SUN),
  /** Placed assets (DC-041): under the fog like the map; assets a scene hides are never sent. */
  assets: z.array(frameAssetSchema.extend({ once: z.number().optional() })).default([]),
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
  /** Token pictures (DC-171) by creature id: URLs of the asset protocol. */
  tokenImages?: Readonly<Record<string, string>>;
  /** Their cover masks: figures inside one stay hidden until a character is in there too. */
  covers?: readonly Polygon[];
  /** The TV's last change of picture (DC-105); none: no transition yet. */
  cut?: { n: number; play: TransitionPlay; ms: number };
  /** The check square's side while the TV is calibrated (DC-054). */
  checkSquarePx?: number | null;
  /** The handout shown on the TV (DC-059); none: the map shows. */
  handout?: PlayerFrame['handout'];
  /** The URL of the storey picture of the TV's map (DC-152); none: the map has none. */
  pictureUrl?: string | null;
  /**
   * The storey below the TV's (DC-160): its pictures, and its figures with where the storey shown has
   * holes – only those standing in a hole, and seen, go to the TV.
   */
  below?: {
    imageUrl: string | null;
    pictureUrl: string | null;
    tokens: readonly Token[];
    inHole: (p: { x: number; y: number }) => boolean;
    /** The storey below as a scene (DC-179): its doors as they are now. */
    scene?: Scene;
    /** Its placed assets as drawn. */
    assets?: readonly AssetDraw[];
    /** Its lights that are on (lit with its own walls). */
    lights?: readonly LitSource[];
    /** Its holes as areas: what of its light may show. */
    areas?: readonly Polygon[];
    /** Where the storey below is open itself (E-114). */
    cutouts?: FrameCutouts | null;
    /**
     * The storeys further down seen through all above them (E-114), the nearest first; `inHole` of
     * each: open in every storey above it.
     */
    under?: readonly BelowStorey[];
  };
  /**
   * The figures on the storeys above the TV's (DM 2026-12-05), per storey; `seen` says which of them the
   * players see from below – one near enough to the edge it stands over. A hidden figure never goes.
   */
  above?: readonly { tokens: readonly Token[]; seen: (t: Token) => boolean }[];
  /** What lies over the TV's storey (DC-200, E-114): the pictures its ceilings show and where it is hollow. */
  ceilings?: CeilingInput;
  /** The cutouts of the storey the TV shows (DC-199); none: closed everywhere. */
  cutouts?: FrameCutouts | null;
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

/** Whether `a` and `b` overlap; a failure of the clipping library counts as not (nothing more is sent). */
function overlap(a: readonly Polygon[], b: readonly Polygon[]): boolean {
  if (!a.length || !b.length) return false;
  try {
    return intersectAreas(a, b).length > 0;
  } catch {
    return false;
  }
}

/** What the ceilings over the TV's storey need (E-114). */
export interface CeilingInput {
  /** The picture of each storey above, by its id; none: only the ceiling's shape. */
  readonly urls?: Readonly<Record<string, string | null>>;
  /** The hollows of the TV's storey (each piece of its cave, map px): over the one a player character stands in, the ceilings open. */
  readonly hollows?: readonly Polygon[];
  /** What the player characters standing on a storey above see there right now, by storey id: shown as revealed is. */
  readonly seen?: Readonly<Record<string, readonly Polygon[]>>;
  /** The map's storeys with their ground as it is drawn (its rough outline, `drawnStoreys`); none: as in the file. */
  readonly storeys?: NonNullable<Scene['mapAside']>['storeys'];
}

/** How much darker a roof is that players do not see now, or that no light reaches on a dark map. */
const ROOF_UNSEEN = 0.55;

/**
 * The roofs the TV draws (DC-160): of the TV's storey, those closed – as the DM set them by hand,
 * else while no player character stands under one – that the players have seen part of (in the
 * open area: seen, remembered or revealed); a roof never seen is not sent.
 */
export function frameRoofs(scene: Scene, open: readonly Polygon[], clear: readonly Polygon[], lit: readonly Polygon[] | null, textureUrl?: (ref: string) => string | null, ceilings?: CeilingInput): PlayerFrame['roofs'] {
  const aside = scene.mapAside;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  const storey = aside?.storeys[at];
  // Its own roofs, and what covers its buildings that go on above (DC-201).
  if (!storey) return [];
  const roofs = [...(storey.roofs ?? []), ...coverRoofs(aside!.storeys, at)];
  const pcs = scene.tokens.filter((t) => t.kind === 'pc');
  const ceilingUrl = ceilings?.urls?.[aside!.storeys[at + 1]?.id ?? ''] ?? null;
  const own = roofs.flatMap((roof): PlayerFrame['roofs'] => {
    const footprint = roofFootprint(roof, storey.buildings);
    if (!footprint.length || !roofClosed(footprint, pcs, scene.roofsOpen[roof.id])) return [];
    const parts = roofOutline(roof, storey.buildings);
    if (!overlap(parts, open)) return [];
    const bright = overlap(parts, clear) && (lit === null || overlap(parts, lit)) ? 1 : ROOF_UNSEEN;
    // A ceiling (DC-200) shows the storey above: its picture, or nothing but its shape while there is none.
    if (roof.ceiling) return parts.map((part) => ({ part, form: 'flat' as const, ridge: 0, color: null, texture: ceilingUrl ?? null, brightness: bright, level: true }));
    const texture = roof.texture && textureUrl ? textureUrl(roof.texture) : null;
    return parts.map((part) => ({ part, form: roof.form, ridge: roof.ridge, color: roof.color ?? null, texture, brightness: bright, level: false }));
  });
  return [...frameCeilings(scene, at, pcs, lit, ceilings), ...own];
}

/** Whether `revealed` covers the whole map: nothing has to be explored. Worked out once per list. */
const wholeMaps = new WeakMap<readonly Polygon[], boolean>();
export function wholeRevealed(revealed: readonly Polygon[], width: number, height: number): boolean {
  let whole = wholeMaps.get(revealed);
  if (whole === undefined) {
    try {
      whole = subtractAreas([{ outer: [[0, 0], [width, 0], [width, height], [0, height]], holes: [] }], revealed).length === 0;
    } catch {
      whole = false;
    }
    wholeMaps.set(revealed, whole);
  }
  return whole;
}

/** The ceilings last made per piece of ground, kept while what they are made of is the same (clipping is not done per frame). */
const ceilingsMade = new Map<string, { inputs: readonly unknown[]; parts: Polygon[]; faded: Polygon[]; dim: boolean }>();

/**
 * The ground of the storeys above the TV's as ceilings (E-114) – the world seen from above, each showing
 * its own storey's picture, the higher over the lower:
 * - over the hollow a player character stands in they open (only there: the world round it stays, darker);
 *   a character under one but in no known hollow opens it whole;
 * - where the map has to be explored, a ceiling shows only what was explored on its own storey – higher
 *   ground stays hidden until someone has been there –, what is only remembered there darker, as memory
 *   fog is (DM 2026-12-05); on a map revealed everywhere it shows whole.
 * A failure of the clipping library shows less, never more.
 */
function frameCeilings(scene: Scene, at: number, pcs: readonly Token[], lit: readonly Polygon[] | null, ceilings?: CeilingInput): PlayerFrame['roofs'] {
  const aside = scene.mapAside!;
  // The top storey: nothing lies over it.
  if (at + 1 >= aside.storeys.length) return [];
  const { widthPx, heightPx } = scene.map;
  const hollows = ceilings?.hollows ?? NO_HOLLOWS;
  const whole = wholeRevealed(scene.fog.revealed, widthPx, heightPx);
  const out: PlayerFrame['roofs'] = [];
  const live = new Set<string>();
  for (const { roof, storey } of massAbove(ceilings?.storeys ?? aside.storeys, at, widthPx, heightPx)) {
    const manual = scene.roofsOpen[roof.id];
    if (manual === true || !roof.shape) continue;
    const under = manual === undefined ? pcs.filter((p) => inShape(roof.shape!, p)) : [];
    const fog = whole ? null : (scene.sceneAside?.fogs[storey] ?? null);
    const seen = ceilings?.seen?.[storey] ?? NO_HOLLOWS;
    const inputs = [roof.shape, hollows, fog, seen, whole, under.map((p) => `${String(p.x)},${String(p.y)}`).join(';'), scene.map.grid.cellWidth];
    live.add(roof.id);
    let made = ceilingsMade.get(roof.id);
    if (!made || made.inputs.some((x, i) => x !== inputs[i])) {
      made = { inputs, ...ceilingParts(roof.shape, under, hollows, whole ? null : seen.length ? { revealed: [...(fog ?? NO_FOG).revealed, ...seen], remembered: (fog ?? NO_FOG).remembered } : fog ?? NO_FOG, scene.map.grid.cellWidth) };
      ceilingsMade.set(roof.id, made);
    }
    const brightness = made.dim || lit !== null ? ROOF_UNSEEN : 1;
    const texture = ceilings?.urls?.[storey] ?? null;
    for (const part of made.parts) out.push({ part, form: 'flat', ridge: 0, color: null, texture, brightness, level: true });
    for (const part of made.faded) out.push({ part, form: 'flat', ridge: 0, color: null, texture, brightness: ROOF_UNSEEN, level: true });
  }
  for (const id of ceilingsMade.keys()) if (!live.has(id)) ceilingsMade.delete(id);
  return out;
}
const NO_HOLLOWS: readonly Polygon[] = Object.freeze([]);
const NO_FOG = Object.freeze({ revealed: Object.freeze([]) as readonly Polygon[], remembered: Object.freeze([]) as readonly Polygon[] });

/**
 * One ceiling's parts: opened over the hollows `under` stand in, within what is `explored` on its storey
 * (null: everywhere) – `parts` what is revealed there, `faded` what is only remembered.
 */
export function ceilingParts(shape: readonly Polygon[], under: readonly { x: number; y: number }[], hollows: readonly Polygon[], explored: { readonly revealed: readonly Polygon[]; readonly remembered: readonly Polygon[] } | null, cellPx: number): { parts: Polygon[]; faded: Polygon[]; dim: boolean } {
  const none = { parts: [], faded: [], dim: false };
  let parts: Polygon[] = [...shape];
  let faded: Polygon[] = [];
  let dim = false;
  try {
    if (under.length) {
      const stoodIn = hollows.filter((h) => under.some((p) => isInside([h], [p.x, p.y])));
      // Someone under it outside every known hollow: open as a roof is.
      if (!stoodIn.length || !under.every((p) => stoodIn.some((h) => isInside([h], [p.x, p.y])))) return none;
      parts = subtractAreas(parts, growAreas(stoodIn, cellPx / 2));
      dim = true;
    }
    if (explored) {
      const all = parts;
      parts = explored.revealed.length ? intersectAreas(all, explored.revealed) : [];
      const remembered = explored.remembered.length ? intersectAreas(all, explored.remembered) : [];
      // (What is remembered on the way may still overlap what is revealed.)
      faded = remembered.length && parts.length ? subtractAreas(remembered, parts) : remembered;
    }
  } catch {
    return none;
  }
  return { parts, faded, dim };
}

/** A light's area within one area seen, by the two objects: worked out once for as long as both are what they are. */
const lightCuts = new WeakMap<readonly Polygon[], WeakMap<Polygon, Polygon[]>>();

/**
 * `area` (a light's) within `part` (one of the areas seen now). What is seen is cut area by area:
 * those that stay from frame to frame – what the DM revealed – are cut once per light, and a step of
 * a dragged figure cuts only against its small sight. The parts may overlap; a list of areas means
 * their union. A failure of the clipping library: nothing.
 */
function lightIn(area: readonly Polygon[], part: Polygon): Polygon[] {
  let byPart = lightCuts.get(area);
  if (!byPart) lightCuts.set(area, (byPart = new WeakMap()));
  let cut = byPart.get(part);
  if (!cut) {
    try {
      cut = intersectAreas(area, [part]);
    } catch {
      cut = [];
    }
    byPart.set(part, cut);
  }
  return cut;
}

/** Light for the players: only inside what they see now, so a light in remembered or hidden areas gives nothing away. */
export function playerLighting(scene: Scene, lights: readonly LitSource[], clear: readonly Polygon[]): PlayerFrame['lighting'] {
  if (scene.ambient === 'lit') return { darkness: 0, lit: [], glows: [] };
  // A light whose clipping fails is left out: the TV stays dark there rather than showing more.
  const safeClip = (ps: readonly Polygon[]) => clear.flatMap((part) => lightIn(ps, part));
  const glows = lights.map((l) => ({ x: l.x, y: l.y, brightPx: l.brightPx, dimPx: l.dimPx, color: l.color, ...(l.animation ? { animation: { ...l.animation } } : {}), area: safeClip(l.area) })).filter((g) => g.area.length > 0);
  return { darkness: DARKNESS, lit: glows.flatMap((g) => g.area), glows };
}

/** The box round `areas`, or null for none. */
function boxOf(areas: readonly Polygon[]): { x0: number; y0: number; x1: number; y1: number } | null {
  const pts = areas.flatMap((p) => p.outer);
  if (!pts.length) return null;
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Where a storey is open, as a view draws it. */
export interface FrameCutouts {
  readonly areas: readonly Polygon[];
  readonly shade: number;
  readonly rimPx: number;
}

/** A storey further down (E-114): its pictures, its figures and assets, and where one sees down to it. */
export interface BelowStorey {
  imageUrl: string | null;
  pictureUrl: string | null;
  tokens: readonly Token[];
  inHole: (p: { x: number; y: number }) => boolean;
  scene?: Scene;
  assets?: readonly AssetDraw[];
  cutouts?: FrameCutouts | null;
  /** Where one sees down to it, as areas: its roofs show there. */
  areas?: readonly Polygon[];
}

/** The closed roofs of the storeys below: what the TV draws of them, and whether one covers a place on a storey. */
interface RoofedBelow {
  roofs: PlayerFrame['roofs'];
  covers: (level: object, p: { x: number; y: number }) => boolean;
}

/** A roof below cut to where one sees down, kept while what it is made of is the same (clipping is not done per frame). */
const roofsBelowMade = new Map<string, { inputs: readonly unknown[]; parts: Polygon[] }>();

/**
 * The roofs of the storeys below as seen from above (DM 2026-12-05): a house down there shows its roof,
 * not its rooms – closed as on its own storey (by hand, else while no player character is under it),
 * within where one sees down, and only once players have seen part of it. What stands under a closed
 * roof (figures, assets, doors) is not sent. A failure of the clipping library: the roof is not drawn,
 * what is under it stays hidden.
 */
function roofsBelow(scene: Scene, o: ProjectionOptions, open: readonly Polygon[], clear: readonly Polygon[]): RoofedBelow {
  const aside = scene.mapAside;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  const covered = new Map<object, (readonly Polygon[])[]>();
  const roofs: PlayerFrame['roofs'] = [];
  const live = new Set<string>();
  if (aside && o.below) {
    const levels = [o.below, ...(o.below.under ?? [])];
    // The deepest first: a higher roof is drawn over a lower one.
    for (let k = levels.length - 1; k >= 0; k--) {
      const level = levels[k]!;
      const storey = aside.storeys[at - 1 - k];
      if (!storey) continue;
      const pcs = level.tokens.filter((t) => t.kind === 'pc');
      const closed: (readonly Polygon[])[] = [];
      for (const roof of [...(storey.roofs ?? []), ...coverRoofs(aside.storeys, at - 1 - k)]) {
        const footprint = roofFootprint(roof, storey.buildings);
        if (!footprint.length || !roofClosed(footprint, pcs, scene.roofsOpen[roof.id])) continue;
        closed.push(footprint);
        // (A floor going on above is built on the storey above: nothing of it shows where that is open.)
        if (roof.ceiling || !level.areas?.length) continue;
        const key = `${storey.id}|${roof.id}`;
        live.add(key);
        const inputs = [roof, storey.buildings, level.areas];
        let made = roofsBelowMade.get(key);
        if (!made || made.inputs.some((x, i) => x !== inputs[i])) {
          let parts: Polygon[] = [];
          try {
            parts = intersectAreas(roofOutline(roof, storey.buildings), level.areas);
          } catch {
            parts = [];
          }
          made = { inputs, parts };
          roofsBelowMade.set(key, made);
        }
        if (!overlap(made.parts, open)) continue;
        const brightness = overlap(made.parts, clear) ? 1 : ROOF_UNSEEN;
        const texture = roof.texture && o.textureUrl ? o.textureUrl(roof.texture) : null;
        for (const part of made.parts) roofs.push({ part, form: roof.form, ridge: roof.ridge, color: roof.color ?? null, texture, brightness, level: false });
      }
      covered.set(level, closed);
    }
  }
  for (const key of roofsBelowMade.keys()) if (!live.has(key)) roofsBelowMade.delete(key);
  return { roofs, covers: (level, p) => (covered.get(level) ?? []).some((shape) => inShape(shape, p)) };
}

const wireCutouts = (c: FrameCutouts | null | undefined) => (c?.areas.length ? { areas: c.areas.map((p) => ({ outer: p.outer, holes: p.holes })), shade: c.shade, rimPx: c.rimPx } : null);

/** What of the storey below shows through the holes (DC-179): its assets and doors in a hole and seen, its light in the holes seen now. */
function belowInHoles(scene: Scene, o: ProjectionOptions, open: readonly Polygon[], clear: readonly Polygon[], roofed: RoofedBelow): { assets: NonNullable<PlayerFrame['map']['below']>['assets']; openings: PlayerFrame['openings']; lighting: PlayerFrame['lighting'] | null } {
  const b = o.below;
  if (!b) return { assets: [], openings: [], lighting: null };
  // The deepest first (E-114): what lies higher is drawn over it. Each only where one sees down to it, in the fog's open part.
  const levels = [...(b.under ?? [])].reverse().concat([b]);
  const assets = levels.flatMap((l) => (l.assets ?? []).filter((p) => l.inHole(p) && isInside(open, [p.x, p.y]) && !roofed.covers(l, p)).map((a) => ({ url: a.url, video: a.video, x: a.x, y: a.y, width: a.width, height: a.height, rotation: a.rotation, ...(a.tint ? { tint: { hue: a.tint.hue, value: a.tint.value } } : {}), ...(a.flip ? { flip: true } : {}) })));
  const openings = levels.flatMap((l) => (l.scene ? frameOpenings(l.scene, o).filter((p) => l.inHole(p) && isInside(open, [p.x, p.y]) && !roofed.covers(l, p)) : []));
  // Its light only within the holes seen now; a failure of the clipping library: none.
  let lighting: PlayerFrame['lighting'] | null = null;
  // A lit map needs no light; a light whose reach misses every hole gives none.
  const box = boxOf(b.areas ?? []);
  const reaching = scene.ambient === 'lit' || !box ? [] : (b.lights ?? []).filter((l) => l.x + l.dimPx >= box.x0 && l.x - l.dimPx <= box.x1 && l.y + l.dimPx >= box.y0 && l.y - l.dimPx <= box.y1);
  if (reaching.length && b.areas?.length && clear.length) {
    try {
      const inHoles = intersectAreas(clear, b.areas);
      if (inHoles.length) lighting = playerLighting(scene, reaching, inHoles);
    } catch {
      lighting = null;
    }
  }
  return { assets, openings, lighting };
}

export function buildPlayerFrame(scene: Scene, o: ProjectionOptions): PlayerFrame {
  const open = openArea(scene.fog, o.visible);
  const clear = clearArea(scene.fog, o.visible);
  const above = playerLighting(scene, o.lights, clear);
  const roofed = roofsBelow(scene, o, open, clear);
  const below = belowInHoles(scene, o, open, clear, roofed);
  const lighting = below.lighting ? { ...above, lit: [...above.lit, ...below.lighting.lit], glows: [...above.glows, ...below.lighting.glows] } : above;
  // Figures below (DC-160) only in a hole, seen from above.
  // Seen counts for them all – the players' own characters below too.
  const belowTokens = (o.below ? [o.below, ...(o.below.under ?? [])] : []).flatMap((l) => tokensVisibleToPlayers(l.tokens, scene.fog, o.visible, o.covers).filter((t) => l.inHole(t) && seenNow(scene.fog, o.visible, t) && !roofed.covers(l, t)));
  // Figures above (DM 2026-12-05): only those seen over the edge of their ground, never a hidden one.
  const aboveTokens = new Set((o.above ?? []).flatMap((l) => l.tokens.filter((t) => !t.hidden && l.seen(t))));
  const visibleTokens = [...tokensVisibleToPlayers(scene.tokens, scene.fog, o.visible, o.covers), ...belowTokens, ...aboveTokens];
  const g = scene.map.grid;
  const effect = scene.fogEffect ?? { biome: scene.map.biome, strength: scene.map.biomeStrength };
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
      below: o.below
        ? {
            imageUrl: o.below.imageUrl,
            pictureUrl: o.below.pictureUrl,
            assets: below.assets,
            openings: below.openings,
            cutouts: wireCutouts(o.below.cutouts),
            under: (o.below.under ?? []).map((u) => ({ imageUrl: u.imageUrl, pictureUrl: u.pictureUrl, cutouts: wireCutouts(u.cutouts) })),
          }
        : null,
      cutouts: wireCutouts(o.cutouts),
      widthPx: scene.map.widthPx,
      heightPx: scene.map.heightPx,
      seedKey: o.seedKey,
      grid: { type: g.type, cellWidth: g.cellWidth, cellHeight: g.cellHeight, originX: g.originX, originY: g.originY, rotationDeg: g.rotationDeg, feetPerCell: g.feetPerCell },
      showGrid: o.showGrid,
    },
    fog: {
      // The areas themselves, not copies (they are never changed in place): what stays the same from
      // frame to frame is the same object, told apart at a glance and not sent again (`frameWire.ts`).
      open,
      clear,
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
      ...(t.creatureId && o.tokenImages?.[t.creatureId] ? { image: o.tokenImages[t.creatureId] } : {}),
      ...(aboveTokens.has(t) ? { above: true } : {}),
    })),
    lighting,
    templates: scene.templates.map((t) => ({ shape: t.shape, x: t.x, y: t.y, angle: t.angle, sizeFt: t.sizeFt, color: t.color })),
    pings: scene.pings.map((p) => ({ x: p.x, y: p.y, age: Math.max(0, o.now - p.at) })),
    checkSquarePx: o.checkSquarePx ?? null,
    handout: o.handout ?? null,
    openings: frameOpenings(scene, o),
    pictureCuts: framePictureCuts(scene),
    // On a dark map, a roof no light reaches is darker.
    // Those of the storeys below first: what lies higher is drawn over them.
    roofs: [...roofed.roofs, ...frameRoofs(scene, open, clear, lighting.darkness > 0 ? lighting.lit : null, o.textureUrl, o.ceilings)],
    sun: scene.map.sun ?? DEFAULT_SUN,
    assets: (o.assets ?? []).map((a) => ({ url: a.url, video: a.video, x: a.x, y: a.y, width: a.width, height: a.height, rotation: a.rotation, ...(a.once === undefined ? {} : { once: a.once }), ...(a.tint ? { tint: { hue: a.tint.hue, value: a.tint.value } } : {}), ...(a.flip ? { flip: true } : {}) })),
  };
}

/** What a frame shows, without what only says when it was made: its number, its time and the age of its pings. */
const shownBy = (f: PlayerFrame) => ({ ...f, seq: 0, issuedAt: 0, pings: f.pings.map((p) => ({ x: p.x, y: p.y })) });

/** Whether two frames show the same: the later one need not be sent, a heartbeat keeps the earlier one fresh. */
export function sameFrame(a: PlayerFrame, b: PlayerFrame): boolean {
  return sameData(shownBy(a), shownBy(b));
}

/**
 * The heartbeat between frames: the frame with this number is still what the TV shows. It carries
 * nothing of the scene; the table takes it only for the frame it has.
 */
export interface FrameBeat {
  beat: number;
}

export function isFrameBeat(data: unknown): data is FrameBeat {
  return typeof data === 'object' && data !== null && Number.isInteger((data as FrameBeat).beat) && Object.keys(data).length === 1;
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
