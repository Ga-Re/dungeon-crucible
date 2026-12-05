/**
 * File-based campaign storage. Every resource is a normal file with a sidecar
 * `<file>.dm.json` holding metadata; per-session state lives in `*.scene.json`.
 */
import { z } from 'zod';
import { CHALLENGE_RATINGS, CONDITIONS } from './rules/rules2024';
import { fogEffectSchema, levelFogSchema, polygonSchema } from './poly/types';
import { idSchema } from './documents';
import { lightAnimationSchema } from './lightAnimation';

export const SIDECAR_SUFFIX = '.dm.json';
export const SCENE_SUFFIX = '.scene.json';
export const SCHEMA_VERSION = 1;
/** Version 2 (E-106, DC-171): a creature is a folder (`creature.json` / `character.json`), its token picture named in it. */
export const CREATURE_VERSION = 2;
/** Version 2 (DC-171): players live in the library; the campaign names them by id, with their character and presence. */
export const CAMPAIGN_VERSION = 2;
/** A player of the library (DC-171, L-5): `players/<spieler>/player.json`. */
export const PLAYER_VERSION = 1;

export function sidecarPathFor(resourcePath: string): string {
  return resourcePath + SIDECAR_SUFFIX;
}

export function resourcePathForSidecar(sidecarPath: string): string | null {
  return sidecarPath.endsWith(SIDECAR_SUFFIX) ? sidecarPath.slice(0, -SIDECAR_SUFFIX.length) : null;
}

/** Element ids: lowercase (they may name files; see `documents.ts`). */
const id = idSchema;
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const biome = z.enum(['nebel', 'schnee', 'wueste', 'asche', 'sumpf', 'kueste', 'arkan', 'dunkel']);

export const GridSchema = z.object({
  /** Square only (E-7). Maps saved with the removed hex grid are read as square grids. */
  type: z.preprocess((v) => (v === 'hex-pointy' || v === 'hex-flat' ? 'square' : v), z.literal('square')),
  cellWidth: z.number().positive(),
  cellHeight: z.number().positive(),
  originX: z.number(),
  originY: z.number(),
  rotationDeg: z.number(),
  feetPerCell: z.number().positive(),
});

/**
 * How the Map Forge shows an element (version 28, DC-177, E-110): a name of its own, hidden in the
 * editor (`editorHidden`), locked against changes there (`locked`). The TV pays no heed to them.
 */
const editorFlags = { name: z.string().max(120).optional(), editorHidden: z.boolean().optional(), locked: z.boolean().optional() };
const editorShowFlags = { editorHidden: editorFlags.editorHidden, locked: editorFlags.locked };

/** A wall, door, secret door, window or cliff as a segment – the flat form of the shown storey (E-102); `open` is a door's state there. */
export const mapWallSchema = z.object({ id, kind: z.enum(['wall', 'door', 'secret-door', 'window', 'cliff']), x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number(), open: z.boolean().optional() });
/** An area (DC-013): polygons with holes in map pixels, possibly several parts; secret or not. */
export const mapAreaSchema = z.object({
  id,
  name: z.string(),
  // Empty only for a room (below) that is open or switched off.
  shape: z.array(polygonSchema),
  secret: z.boolean().default(false),
  color,
  biome: biome.optional(),
  /** A room (DC-190): the shape follows the walls round this point; `off`: switched off. No new version: files without it read as before. */
  room: z.object({ x: z.number(), y: z.number(), off: z.boolean().optional() }).optional(),
  // An area has its name already.
  ...editorShowFlags,
});
/** A light source of the map; `animation` how it moves (DC-172, version 25), none: steady. */
export const mapLightSchema = z.object({ id, x: z.number(), y: z.number(), brightFt: z.number().min(0), dimFt: z.number().min(0), color, animation: lightAnimationSchema.optional(), ...editorFlags });

/** A sound: a library audio file (relative to the root folder) or a built-in one (`builtin:<key>`). */
const soundRef = z.string().min(1);
/**
 * A sound source on the map (E-37, DC-104): heard within `radiusFt` of a player character,
 * quieter towards the edge when `fade`. Plays only in the Orchestrator, never on the TV.
 */
export const mapSoundSchema = z.object({ id, sound: soundRef, x: z.number(), y: z.number(), radiusFt: z.number().positive(), volume: z.number().min(0).max(1), fade: z.boolean().default(true), ...editorFlags });
/** How the TV changes to a scene on this map (DC-105, E-38): fade, through black or a hard cut, and how long. */
export const transitionSchema = z.object({ kind: z.enum(['fade', 'black', 'cut']), seconds: z.number().min(0).max(10) });
/** A map's sound everywhere (E-37): wind, a snowstorm. */
export const ambientSoundSchema = z.object({ sound: soundRef, volume: z.number().min(0).max(1) });
/** A scene's own sound everywhere instead of the map's (E-37), or `"none"`: silent. Missing: the map's. */
const sceneAmbientSound = z.union([ambientSoundSchema, z.literal('none')]).optional();

/** Version 2: areas are polygons (DC-013); version 14: the procedural Map Forge's intent (E-46 ff.); version 15: the cliff band's width (E-87); version 16: the look of solid rock (E-92); version 17: flow hints (E-93); version 18: density by group and areas rolled anew (E-94); version 19: storeys (E-102); version 20: a wall's align; version 21: a path's smoothing, ends, order, light blocking and closing (DC-156), buildings (DC-154); version 22: water (DC-157); version 23: a map is a folder, its own picture named in it alone (E-106); version 24: an id, references by id (E-107); version 25: a light's animation (DC-172); version 26: a storey's cave (DC-155, E-108); version 27: transitions between storeys, roofs and the sun (DC-160, E-109); version 28: names, hidden and locked in the editor (DC-177, E-110); version 29: materials (DC-161, E-111). */
export const MAP_VERSION = 30;
/** Version 2: scene overrides and own areas follow the map's area format (DC-013); version 15: a scene's own mood (E-97); version 17: `map` names the map's `map.json` (E-106); version 18: references by id (E-107); version 19: a light's animation (DC-172); version 20: roofs opened or closed by hand (DC-160). */
export const SCENE_VERSION = 20;

/**
 * When a house's interior is shown (E-29): by the DM's click only, when a player character steps
 * into its footprint, or when one comes within `nearFt` of it; `confirm` asks the DM first;
 * `leaveOff` shows the outside again once no player character is inside (or near) any more.
 */
export const interiorTriggerSchema = z.object({
  mode: z.enum(['click', 'enter', 'near']).default('enter'),
  nearFt: z.number().min(0).default(10),
  confirm: z.boolean().default(false),
  leaveOff: z.boolean().default(true),
});
export type InteriorTrigger = z.infer<typeof interiorTriggerSchema>;

/**
 * An asset placed on a map or in a scene (DC-041, DC-110): its file, centre, turn and scale; a
 * house may trigger its interior differently from its asset (E-29).
 */
/**
 * What one placement does otherwise than its asset (DC-172, L-11): only the fields of its light and
 * sound that differ here; `null`: none here.
 */
export const placementOverridesSchema = z.object({
  light: z.object({ brightFt: z.number().min(0).optional(), dimFt: z.number().min(0).optional(), color: color.optional(), animation: lightAnimationSchema.nullable().optional() }).nullable().optional(),
  sound: z.object({ volume: z.number().min(0).max(1).optional(), radiusFt: z.number().positive().optional(), fade: z.boolean().optional() }).nullable().optional(),
});
export type PlacementOverrides = z.infer<typeof placementOverridesSchema>;

export const placementSchema = z.object({ id, assetPath: z.string(), variant: z.string().optional(), /** Its light and sound here (DC-172); none: the asset's. */ overrides: placementOverridesSchema.optional(), x: z.number(), y: z.number(), rotation: z.number().default(0), scale: z.number().positive().default(1), /** Mirrored left–right before it is turned (E-96); optional, so the map stays version 18. */ flip: z.boolean().optional(), interiorTrigger: interiorTriggerSchema.optional(), ...editorFlags });

export const MapSidecarSchema = z.object({
  kind: z.literal('map'),
  schemaVersion: z.literal(MAP_VERSION),
  /** The map's fixed id (E-107): scenes and maps on its picture find it by it wherever its folder lies. */
  id: id.optional(),
  name: z.string().min(1),
  /** Map image/video relative to the root folder, or `builtin:<id>`. */
  resource: z.string().min(1),
  isVideo: z.boolean().default(false),
  widthPx: z.number().positive(),
  heightPx: z.number().positive(),
  tags: z.array(z.string()).default([]),
  biome: z.string().default(''),
  mapType: z.enum(['dungeon', 'building', 'region', 'world', 'arena']).default('dungeon'),
  /** Free text within its type (E-100: a region's name, a dungeon's kind); none: none. */
  subtype: z.string().optional(),
  /** A built-in biome key (`MAP_BIOMES`) or the DM's own text (E-100); none: none. */
  mapBiome: z.string().optional(),
  fogBiome: biome.default('nebel'),
  /** Strength of the biome's wind, particles and glow, 0…1 (Dungeon-Manager T-168). */
  fogStrength: z.number().min(0).max(1).default(1),
  grid: GridSchema,
  walls: z.array(mapWallSchema).default([]),
  zones: z.array(mapAreaSchema).default([]),
  pois: z.array(z.object({ id, name: z.string(), x: z.number(), y: z.number(), icon: z.string().default('flag') })).default([]),
  /** Placed light sources; whether each is on is per scene. */
  lights: z.array(mapLightSchema).default([]),
  /** Sound sources (E-37, version 9); whether each plays is per scene. */
  sounds: z.array(mapSoundSchema).default([]),
  /** The map's sound everywhere (E-37); none: silent. */
  ambientSound: ambientSoundSchema.optional(),
  /** How the TV changes to a scene on this map (E-38, version 10); none: a one-second fade. */
  transition: transitionSchema.optional(),
  /** Where the light comes from for the roofs' shading (DC-160, E-109), degrees clockwise from north; none: north-west. */
  sun: z.number().min(0).max(360).optional(),
  /** What is revealed when a new scene starts on this map (painted in the Map Forge, E-26). */
  startFog: levelFogSchema.optional(),
  /** Dark (darkvision and light matter) or lit (daylight: line of sight is enough). */
  ambient: z.enum(['dark', 'lit']).default('dark'),
  assets: z.array(placementSchema).default([]),
});
/**
 * A map as the app works with it: the storey shown, flat (walls as segments, its picture as
 * `resource`), as up to version 18. `aside` holds what the flat form cannot show – the other
 * storeys and what the tools cannot edit yet – so it goes back to the file as it was read
 * (`core/storeys.ts`).
 */
export type MapSidecar = z.infer<typeof MapSidecarSchema> & { aside?: MapAside };

/* ---------- The map file, version 20 (E-102, docs/KARTENEDITOR-DATEIEN.md; 20: a wall's `align`) ---------- */

const pointSchema = z.object({ x: z.number(), y: z.number() });
/** A point of a line; `bend` bows the segment to the next point (Shift while drawing). */
const linePointSchema = pointSchema.extend({ bend: z.number().optional() });

/** A wall: a line of points; `style` null is a sight line without a picture. */
export const wallLineSchema = z.object({
  id,
  style: z.string().min(1).nullable().default(null),
  thickness: z.number().positive().optional(),
  color: color.optional(),
  shadow: z.boolean().optional(),
  /** How high the wall is, in feet (DC-191): its shadow falls that much further, away from the sun. None: a plain shadow all round, as before. No new version: files without it read as before. */
  height: z.number().min(0).max(200).optional(),
  rounded: z.boolean().optional(),
  /** Where the wall lies to the line drawn (E-102, DM 2026-11-30): left or right of it, or on it (none: on it). */
  align: z.enum(['left', 'center', 'right']).optional(),
  order: z.enum(['over', 'under']).optional(),
  sight: z.enum(['block', 'none']).default('block'),
  closed: z.boolean().optional(),
  points: z.array(linePointSchema).min(2),
  ...editorFlags,
});
export type WallLine = z.infer<typeof wallLineSchema>;

/** The wall an opening lies in: a wall drawn as a line, or ring `n` of a building's walls (`<building>~<n>`, DC-154). */
const wallRef = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}(~(0|[1-9][0-9]{0,3}))?$/, 'wall must be a wall id or <building id>~<ring>');

/** A door, window, secret door or hole: in a wall (`wall`, `at` px from its start) or free-standing (`from`–`to`). */
export const openingSchema = z.object({
  id,
  kind: z.enum(['door', 'window', 'secret-door', 'hole']),
  look: z.string().min(1).nullable().default(null),
  wall: wallRef.optional(),
  at: z.number().min(0).optional(),
  width: z.number().positive().optional(),
  from: pointSchema.optional(),
  to: pointSchema.optional(),
  flipped: z.boolean().optional(),
  open: z.boolean().optional(),
  ...editorFlags,
});
export type Opening = z.infer<typeof openingSchema>;

/** A path or a cliff (its upper side left of the drawing direction). */
/** How a path begins or ends (Dungeondraft's transitions): cut off, faded out, or narrowing to nothing. */
const pathEnd = z.enum(['hard', 'fade', 'grow']);

export const pathLineSchema = z.object({
  id,
  /** A cliff is a path that blocks sight from below (its higher side on the left of the line drawn). */
  kind: z.enum(['path', 'cliff']),
  /** A path strip (Dungeondraft's format: along the path, across its width); null: drawn as a line only. */
  texture: z.string().min(1).nullable().default(null),
  points: z.array(linePointSchema).min(2),
  /** Map px; none: one cell. */
  width: z.number().positive().optional(),
  /** Version 21 (DC-156): corners rounded, 0 (sharp, none set) to 1. */
  smooth: z.number().min(0).max(1).optional(),
  /** How it begins and ends; none: hard. */
  start: pathEnd.optional(),
  end: pathEnd.optional(),
  /** Over or under the other paths; none: over. */
  order: z.enum(['over', 'under']).optional(),
  /** Blocks sight and light like a wall (E-102); a cliff always blocks from below. */
  blockLight: z.boolean().optional(),
  /** Ended on its first point (Dungeondraft): a loop, rounded where it closes too; no ends. */
  closed: z.boolean().optional(),
  ...editorFlags,
});
export type PathLine = z.infer<typeof pathLineSchema>;

/** A pattern area: polygons (with holes) filled with a tiling texture. */
export const patternSchema = z.object({
  id,
  texture: z.string().min(1),
  drawLayer: z.number().int().default(100),
  shape: z.array(polygonSchema).min(1),
  rotation: z.number().default(0),
  color: color.optional(),
  opacity: z.number().min(0).max(1).default(1),
  outline: z.boolean().default(false),
  softEdge: z.number().min(0).default(0),
  ...editorFlags,
});

export type Pattern = z.infer<typeof patternSchema>;

/**
 * A building (version 21, DC-154), as Dungeondraft's: an outline (polygons with holes) with a floor
 * and walls along it – centred on its edges (DM 2026-11-30); buildings that look the same and touch
 * melt into one. No floor or no wall style: that part is not drawn.
 */
export const buildingSchema = z.object({
  id,
  shape: z.array(polygonSchema).min(1),
  /** A pattern texture; null: no floor. */
  floor: z.string().min(1).nullable(),
  /** A wall style; null: no walls (Dungeondraft's "X": the floor only). */
  wall: z.string().min(1).nullable(),
  /** Of the walls, map px; none: a quarter cell. */
  thickness: z.number().positive().optional(),
  floorRotation: z.number().optional(),
  floorColor: color.optional(),
  wallColor: color.optional(),
  rounded: z.boolean().optional(),
  shadow: z.boolean().optional(),
  /** How high its walls are, in feet (DC-191, DC-194): their shadow is cast away from the sun. None: a plain shadow all round. */
  height: z.number().min(0).max(200).optional(),
  /** The floors of one building (DC-201): entries on neighbouring storeys with the same mark. None: a building of one floor. */
  group: id.optional(),
  ...editorFlags,
});
export type Building = z.infer<typeof buildingSchema>;

/**
 * Water (version 22, DC-157, E-104), as Dungeondraft's: an outline (polygons with holes) coloured
 * shallow at its shore and deep `depth` px in, with a shore line along its edge (`null`: none);
 * or lava (`kind`). Only a look, still for now (DM 2026-12-01: no waves, bubbles or light yet).
 */
export const waterSchema = z.object({
  id,
  shape: z.array(polygonSchema).min(1),
  shallowColor: color,
  deepColor: color,
  depth: z.number().min(0),
  shore: z.object({ width: z.number().positive(), color }).nullable(),
  /** Lava (E-105): opaque, a crust for its shore line; none: water. Only the same kind melts. */
  kind: z.literal('lava').optional(),
  /** Lava only: its crust drawn with this path texture along its edge, as wide as `shore` (DM 2026-12-01); none: a colour. */
  crust: z.string().min(1).optional(),
  ...editorFlags,
});
export type Water = z.infer<typeof waterSchema>;

/**
 * The ground: a picture or video of the map (`media`: in the map's folder by its name alone, another
 * map's by its path from the root folder, E-106) and up to eight painted textures.
 */
export const groundSchema = z.object({
  media: z.object({ resource: z.string().min(1), isVideo: z.boolean().default(false) }).optional(),
  slots: z.array(z.string().min(1)).max(8).default([]),
  blend: z.enum(['organic', 'smooth']).default('organic'),
});

/**
 * A storey's cave (version 26, DC-155, E-108): the dug area is a painted mask beside the map file
 * (`<storey>.cave.png`); here how it looks. `rock`: the whole storey is rock (`all`), a band of
 * `bandCells` round the cave, or rock under the ground of the storey above (`under`, version 30, DC-205); textures are references (a pack's or the DM's own); `edgeWidth` in px;
 * `roughness`, `shadow` (into the cave) and `rim` (rock darker at the edge) 0–1.
 */
export const caveSchema = z.object({
  rock: z.enum(['all', 'band', 'under']).default('all'),
  bandCells: z.number().min(0.5).max(20).default(3),
  rockColor: color.default('#2b2723'),
  rockTexture: z.string().min(1).optional(),
  floorTexture: z.string().min(1).optional(),
  edgeTexture: z.string().min(1).optional(),
  edgeWidth: z.number().min(0).default(0),
  roughness: z.number().min(0).max(1).default(0.3),
  shadow: z.number().min(0).max(1).default(0.5),
  rim: z.number().min(0).max(1).default(0.5),
});
export type Cave = z.infer<typeof caveSchema>;

/**
 * A transition between storeys (version 27, DC-160, E-109): a point (map px) on its storey leading to
 * point `toId` on storey `to` – the other end leads back. Only the DM sees them.
 */
export const storeyTransitionSchema = z.object({ id, x: z.number(), y: z.number(), to: id, toId: id, ...editorFlags });
export type StoreyTransition = z.infer<typeof storeyTransitionSchema>;

/**
 * A material (version 29, DC-161, E-111), as Dungeondraft's: an organic area painted over the ground,
 * under the patterns – a fill texture (turned, tinted, see-through, fading out toward its edge by
 * `softEdge` px) and a strip of an edge texture along its outline, `edgeWidth` px wide, outside,
 * centred on or inside it (`edge` null: none). Shapes of the same look melt into one.
 */
export const materialSchema = z.object({
  id,
  shape: z.array(polygonSchema).min(1),
  fill: z.string().min(1),
  rotation: z.number().default(0),
  color: color.optional(),
  opacity: z.number().min(0).max(1).default(1),
  softEdge: z.number().min(0).default(0),
  edge: z.string().min(1).nullable().default(null),
  edgeWidth: z.number().min(0).default(0),
  edgeSide: z.enum(['outside', 'center', 'inside']).default('center'),
  ...editorFlags,
});
export type Material = z.infer<typeof materialSchema>;

/** The forms of a roof (DC-160, E-109). */
export const ROOF_FORMS = ['gable', 'hip', 'flat', 'cone'] as const;
export type RoofForm = (typeof ROOF_FORMS)[number];

/**
 * A roof (version 27, DC-160, E-109): over a building (`building`, its outline) or its own outline
 * (`shape`); its form, texture (a pattern texture; null: its colour) tinted with `color`, how far it
 * reaches over the walls (`overhang`, px) and – a gable roof – the ridge's direction (`ridge`, degrees).
 */
export const roofSchema = z.object({
  id,
  building: id.optional(),
  shape: z.array(polygonSchema).min(1).optional(),
  form: z.enum(ROOF_FORMS),
  texture: z.string().min(1).nullable(),
  color: color.optional(),
  overhang: z.number().min(0).default(0),
  ridge: z.number().default(0),
  /**
   * A ceiling: instead of tiles it shows the storey above. Never drawn by hand and not in the file –
   * worked out from the ground of the storey above (E-113) and from a building's floors (DC-201).
   */
  ceiling: z.boolean().optional(),
  ...editorFlags,
});
export type Roof = z.infer<typeof roofSchema>;

/**
 * A piece of a storey's ground (E-113, version 30): where the storey has ground to stand on – a rise
 * drawn from the storey below. Pieces that meet melt into one. `fill` is the texture of its surface
 * (none: only what is built on it shows). Its edge (DC-206): `rim` says what it is – a cliff or a wall
 * (seen from the storey below they block sight like a cliff: down from above, not up from below), a
 * slope or none (they do not); none set: a cliff. `rimSight` overrides whether it blocks. `rimTexture`
 * is a strip drawn along the inside of its outline, `rimWidth` px wide (none: half a cell). Its rock
 * (DM 2026-12-04), as the storey it stands on shows it – apart from the look of a cave dug into it:
 * `rockTexture` and `rockColor` (none: the storey's cave look), how rough its outline is (`roughness`),
 * the shadow it casts onto the ground round it (`shadow`) and how much darker it gets toward its
 * outline (`darken`), 0–1 each. `ways` (DC-206): the ramps, stairs and ladders at its edge – a point on its
 * outline, a kind and a width in cells each (`ways.ts`).
 */
export const landSchema = z.object({
  id,
  shape: z.array(polygonSchema).min(1),
  fill: z.string().min(1).optional(),
  rim: z.enum(['cliff', 'wall', 'slope', 'none']).optional(),
  rimTexture: z.string().min(1).optional(),
  rimWidth: z.number().positive().optional(),
  rimSight: z.boolean().optional(),
  rockTexture: z.string().min(1).optional(),
  rockColor: color.optional(),
  roughness: z.number().min(0).max(1).optional(),
  shadow: z.number().min(0).max(1).optional(),
  darken: z.number().min(0).max(1).optional(),
  ways: z.array(z.object({ id, kind: z.enum(['ramp', 'stairs', 'ladder']), x: z.number().finite(), y: z.number().finite(), width: z.number().positive() })).optional(),
  ...editorFlags,
});
export type Land = z.infer<typeof landSchema>;

export const storeySchema = z.object({
  id,
  name: z.string().min(1),
  /** How high the storey lies, in feet (DC-198); none: ten feet a storey, the first one at 0. */
  height: z.number().min(-10000).max(10000).optional(),
  /** Whether walls cast the sun's shadow here (DC-198); none: they do. */
  sunShadows: z.boolean().optional(),
  /**
   * Where the storey has ground (E-113); none: everywhere. Where it has none (and no building), it is
   * open and the storey below shows; under it, the storey below is covered.
   */
  land: z.array(landSchema).optional(),
  ground: groundSchema.default({ slots: [], blend: 'organic' }),
  patterns: z.array(patternSchema).default([]),
  buildings: z.array(buildingSchema).default([]),
  waters: z.array(waterSchema).default([]),
  materials: z.array(materialSchema).default([]),
  walls: z.array(wallLineSchema).default([]),
  openings: z.array(openingSchema).default([]),
  paths: z.array(pathLineSchema).default([]),
  zones: MapSidecarSchema.shape.zones,
  pois: MapSidecarSchema.shape.pois,
  lights: MapSidecarSchema.shape.lights,
  sounds: MapSidecarSchema.shape.sounds,
  assets: MapSidecarSchema.shape.assets,
  startFog: levelFogSchema.optional(),
  cave: caveSchema.optional(),
  transitions: z.array(storeyTransitionSchema).default([]),
  roofs: z.array(roofSchema).default([]),
});
export type Storey = z.infer<typeof storeySchema>;

/** The map file: map-wide values (name, size, grid …) and its storeys. */
export const MapFileSchema = MapSidecarSchema.omit({ resource: true, isVideo: true, walls: true, zones: true, pois: true, lights: true, sounds: true, assets: true, startFog: true }).extend({
  storeys: z.array(storeySchema).min(1),
});
export type MapFile = z.infer<typeof MapFileSchema>;

/** What the flat map keeps of its file: every storey (the shown one without the lists the flat form holds) and what the tools cannot show. */
export interface MapAside {
  readonly storey: string;
  readonly storeys: readonly Storey[];
  readonly walls: readonly WallLine[];
  readonly openings: readonly Opening[];
  readonly paths: readonly PathLine[];
}

/** What an asset is (E-27): the app treats each kind differently (editor, placing, TV). */
export const ASSET_KINDS = ['prop', 'tile', 'texture', 'effect', 'light', 'sound', 'handout'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const HANDOUT_FRAMES = ['none', 'plain', 'parchment', 'wood', 'gold'] as const;
export const HANDOUT_PAPERS = ['none', 'parchment', 'cloth'] as const;

/** Version 4 (E-96): footprint, terrain, sound, shadow, tint, placeOn, requires – all optional; only sound and tint are used since E-99; version 5: an id, its sound a reference by id (E-107); version 6: a light's animation instead of its flicker, and packages (`asset.json`, DC-172). */
export const ASSET_VERSION = 6;

/**
 * Sidecar of a library file other than a map (E-27, DC-040): props, map pieces, textures,
 * effects, light sources, sounds, handouts. `subkind` and `environments` hold a built-in key
 * (shown translated) or the DM's own text; `group` joins variants of one thing.
 */
export const AssetSidecarSchema = z.object({
  kind: z.literal('asset'),
  schemaVersion: z.literal(ASSET_VERSION),
  /** The file's fixed id (E-107): given when something first refers to it; references find it by it. */
  id: id.optional(),
  name: z.string().min(1),
  assetKind: z.enum(ASSET_KINDS),
  subkind: z.string().min(1).optional(),
  tags: z.array(z.string()).default([]),
  environments: z.array(z.string()).default([]),
  /** Footprint in grid cells (props, map pieces, effects …). */
  sizeCells: z.object({ w: z.number().positive(), h: z.number().positive() }).optional(),
  group: z.string().min(1).optional(),
  collections: z.array(z.string()).default([]),
  favorite: z.boolean().default(false),
  /**
   * Cover mask (DC-109): blocks sight and light behind it while the asset itself stays visible.
   * In cells from the footprint's top left corner, so it turns and scales with the placed asset.
   */
  cover: z
    .discriminatedUnion('shape', [
      z.object({ shape: z.literal('circle'), x: z.number(), y: z.number(), r: z.number().positive() }),
      z.object({ shape: z.literal('polygon'), points: z.array(z.tuple([z.number(), z.number()])).min(3) }),
    ])
    .optional(),
  /** The light a light source (or an effect) brings: position in cells, radii in ft, how it moves (version 6, DC-172). */
  light: z.object({ x: z.number(), y: z.number(), brightFt: z.number().min(0), dimFt: z.number().min(0), color, animation: lightAnimationSchema.optional() }).optional(),
  /**
   * Anchor (E-29, DC-042): in cells from the footprint's top left corner; the placed asset turns and
   * scales about it and it snaps to the grid – or, with `wallSnap`, onto a near wall.
   */
  anchor: z.object({ x: z.number(), y: z.number(), wallSnap: z.boolean().default(false) }).optional(),
  /**
   * Door line (E-29, DC-042), in cells like the anchor: where the asset is placed it becomes a door
   * (opened and closed in the scene) and cuts a gap into a wall it lies on.
   */
  door: z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }).optional(),
  /**
   * Interior (E-29, DC-042): another asset of its group shown instead of this one (the roof) when
   * triggered, with its walls, doors and windows in cells; while shown, the cover mask is off.
   */
  interior: z
    .object({
      asset: z.string().min(1),
      walls: z.array(z.object({ kind: z.enum(['wall', 'door', 'window']).default('wall'), x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() })).default([]),
      trigger: interiorTriggerSchema.default({ mode: 'enter', nearFt: 10, confirm: false, leaveOff: true }),
    })
    .optional(),
  /** How an effect plays: in a loop (switched on/off in the scene) and/or once on a click. */
  effect: z.object({ loop: z.boolean().default(true), trigger: z.boolean().default(false) }).optional(),
  /** The sound it makes (version 4, E-96), like a placed sound source: heard within `radiusFt`; never on the TV. */
  sound: z.object({ sound: soundRef, radiusFt: z.number().positive(), volume: z.number().min(0).max(1), fade: z.boolean().default(true) }).optional(),
  /**
   * How a handout is shown to the players (DC-212): a frame round the picture, what it lies on, a
   * title above and a caption below it, filling the screen or in its middle, turned to players
   * sitting opposite. Its type (letter, map …) is the `subkind`. An added optional field: the version stays.
   */
  handout: z
    .object({
      frame: z.enum(HANDOUT_FRAMES).default('none'),
      paper: z.enum(HANDOUT_PAPERS).default('none'),
      title: z.string().min(1).optional(),
      caption: z.string().min(1).optional(),
      size: z.enum(['full', 'centred']).default('centred'),
      rotated: z.boolean().default(false),
    })
    .optional(),
  /** How much each placement varies in colour (version 4, E-96): hue in degrees, value −0.5 … 0.5, picked per placement. */
  tint: z.object({ hue: z.tuple([z.number().min(-180), z.number().max(180)]), value: z.tuple([z.number().min(-0.5), z.number().max(0.5)]) }).optional(),
});
export type AssetSidecar = z.infer<typeof AssetSidecarSchema>;

export type HandoutLook = NonNullable<AssetSidecar['handout']>;
/** A handout nothing was set for: the bare picture in the middle of the screen. */
export const HANDOUT_DEFAULT: HandoutLook = { frame: 'none', paper: 'none', size: 'centred', rotated: false };

/** What a variant of an asset package may set for itself (DC-172); everything else is the package's. */
export const VARIANT_FIELDS = ['tags', 'cover', 'light', 'anchor', 'door', 'interior', 'effect', 'sound', 'tint'] as const;
export type VariantField = (typeof VARIANT_FIELDS)[number];

/** A file of a package's folder, by its name alone. */
const packageFile = z.string().min(1).regex(/^[^/\\]+$/).refine((n) => n !== '.' && n !== '..');
/** A pack's picture (`pack:<Pack>/<path>`, L-12): an asset of the library adjusting one of a pack. */
const packPicture = z.string().regex(/^pack:[^/\\]+(\/[^/\\]+)+$/).refine((r) => !r.split('/').some((p) => p === '.' || p === '..'));
/** A variant's file: one of the package's folder, or a pack's picture. */
const variantFile = z.union([packageFile, packPicture]);

const S = AssetSidecarSchema.shape;

/**
 * An asset package (E-106, DC-172): a folder `<asset>/` with `asset.json` and its files. The file holds
 * what an asset's sidecar holds (its main variant's values) plus its variants – each a file of the
 * folder with its name and id and only what it sets otherwise (`null`: it has none). Read here with
 * its own files as library paths; in the file a sound of the folder is `file`, an inside its name.
 */
export const AssetPackageSchema = AssetSidecarSchema.omit({ group: true }).extend({
  /** The variant shown and placed by default. */
  main: variantFile,
  variants: z
    .array(
      z.object({
        file: variantFile,
        name: z.string().min(1),
        /** The variant's fixed id (E-107): placements refer to it. */
        id: id.optional(),
        tags: z.array(z.string()).nullable().optional(),
        cover: S.cover.unwrap().nullable().optional(),
        light: S.light.unwrap().nullable().optional(),
        anchor: S.anchor.unwrap().nullable().optional(),
        door: S.door.unwrap().nullable().optional(),
        interior: S.interior.unwrap().nullable().optional(),
        effect: S.effect.unwrap().nullable().optional(),
        sound: S.sound.unwrap().nullable().optional(),
        tint: S.tint.unwrap().nullable().optional(),
      }),
    )
    .min(1),
});
export type AssetPackage = z.infer<typeof AssetPackageSchema>;
export type PackageVariant = AssetPackage['variants'][number];

const scores = z.object({ str: z.number().int().min(1).max(30), dex: z.number().int().min(1).max(30), con: z.number().int().min(1).max(30), int: z.number().int().min(1).max(30), wis: z.number().int().min(1).max(30), cha: z.number().int().min(1).max(30) });

const creatureObject = z.object({
  kind: z.literal('creature'),
  /** Fixed id that tokens and players refer to; a rename keeps it (DC-096). */
  id,
  schemaVersion: z.literal(CREATURE_VERSION),
  role: z.enum(['pc', 'npc', 'monster']),
  name: z.string().min(1),
  size: z.enum(['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan']),
  creatureType: z.string().default('humanoid'),
  alignment: z.string().default(''),
  /** PCs: species, class, subclass, background (2024). */
  species: z.string().optional(),
  classes: z.array(z.object({ name: z.string(), subclass: z.string().optional(), level: z.number().int().min(1).max(20) })).optional(),
  background: z.string().optional(),
  cr: z.enum(CHALLENGE_RATINGS).optional(),
  ac: z.number().int().min(0).max(40),
  acNote: z.string().default(''),
  hp: z.number().int().min(1),
  hpFormula: z.string().default(''),
  speed: z.object({ walk: z.number().int().min(0), fly: z.number().int().optional(), swim: z.number().int().optional(), climb: z.number().int().optional(), burrow: z.number().int().optional() }),
  abilities: scores,
  saveProficiencies: z.array(z.enum(['str', 'dex', 'con', 'int', 'wis', 'cha'])).default([]),
  skills: z.record(z.string(), z.number().int()).default({}),
  vulnerabilities: z.array(z.string()).default([]),
  resistances: z.array(z.string()).default([]),
  immunities: z.array(z.string()).default([]),
  conditionImmunities: z.array(z.enum(CONDITIONS)).default([]),
  senses: z.object({ darkvision: z.number().int().min(0).default(0), blindsight: z.number().int().min(0).default(0), truesight: z.number().int().min(0).default(0), tremorsense: z.number().int().min(0).default(0) }),
  languages: z.array(z.string()).default([]),
  weaponMasteries: z.array(z.string()).default([]),
  traits: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
  actions: z.array(z.object({ name: z.string(), text: z.string(), attackBonus: z.number().int().optional(), damage: z.string().optional() })).default([]),
  bonusActions: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
  reactions: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
  legendaryActions: z.array(z.object({ name: z.string(), text: z.string() })).default([]),
  /** `image`: its token picture in its folder (`token.webp`, DC-171); none: the ring with initials. `portrait`: likewise. */
  token: z.object({ image: z.string().optional(), portrait: z.string().optional(), ringColor: color, lightFt: z.number().int().min(0).default(0) }),
});

/**
 * 2024-style stat block, entered by the user. Files written before creatures had an id get the
 * one their tokens already use: the name as a slug.
 */
export const CreatureSchema = z.preprocess((raw) => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || 'id' in raw) return raw;
  const name = (raw as { name?: unknown }).name;
  return typeof name === 'string' ? { ...raw, id: creatureIdFromName(name) } : raw;
}, creatureObject);
export type Creature = z.infer<typeof creatureObject>;

/** The id an old creature file without one gets: its name as a slug (as its tokens refer to it). */
export function creatureIdFromName(name: string): string {
  const s = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return s || 'creature';
}

const tokenSchema = z.object({
  id,
  /** The storey the figure stands on (E-102); written by the file, none in the flat form. */
  storey: z.string().optional(),
  name: z.string(),
  label: z.string().max(4),
  kind: z.enum(['pc', 'npc', 'monster']),
  x: z.number(),
  y: z.number(),
  size: z.number().positive(),
  ringColor: color,
  visionFt: z.number().min(0),
  hp: z.number().int(),
  maxHp: z.number().int().positive(),
  ac: z.number().int(),
  initiative: z.number(),
  conditions: z.array(z.enum(CONDITIONS)).default([]),
  exhaustion: z.number().int().min(0).max(6).optional(),
  lightFt: z.number().min(0).optional(),
  hidden: z.boolean().optional(),
  creatureId: z.string().optional(),
});

/** Per-session state on top of a map: fog, doors, tokens, combat. The map itself stays untouched. */
export const SceneOverrideSchema = z.object({
  kind: z.literal('scene'),
  schemaVersion: z.literal(SCENE_VERSION),
  name: z.string().min(1),
  /** The map's file relative to the root folder (`library/maps/…/map.json`, E-106). */
  map: z.string().min(1),
  /** Polygon fog in map pixels, as in Dungeon-Manager: revealed and remembered. */
  fog: levelFogSchema,
  /** Live change of the map's biome/strength in this scene; none uses the map's. */
  fogEffect: fogEffectSchema.optional(),
  doors: z.record(z.string(), z.boolean()).default({}),
  /** Light id → on. Lights not listed are on. */
  lights: z.record(z.string(), z.boolean()).default({}),
  discoveredZones: z.array(z.string()).default([]),
  /** Map elements hidden in this scene's play state (DC-103), by id. */
  hidden: z.array(z.string()).default([]),
  /** Assets placed in this scene only, in its play state (DC-110). */
  assets: z.array(placementSchema).default([]),
  /** Looping effects (map's or scene's assets) by placement id → playing. Not listed: playing. */
  effects: z.record(z.string(), z.boolean()).default({}),
  /** Houses showing their interior in this scene's play state (E-29), by placement id. Not listed: outside. */
  interiors: z.record(z.string(), z.boolean()).default({}),
  /** Roofs opened (`true`) or closed (`false`) by hand in this scene (DC-160), by roof id. Not listed: as the figures make it. */
  roofs: z.record(z.string(), z.boolean()).default({}),
  tokens: z.array(tokenSchema).default([]),
  templates: z.array(z.object({ id, shape: z.enum(['cone', 'sphere', 'line', 'cube']), x: z.number(), y: z.number(), angle: z.number(), sizeFt: z.number().positive(), color })).default([]),
  combat: z.object({ round: z.number().int().min(1), turn: z.number().int().min(0) }).default({ round: 1, turn: 0 }),
  ambience: z.array(z.object({ path: z.string(), volume: z.number().min(0).max(1) })).default([]),
  ambientSound: sceneAmbientSound,
  /** Sound source id → its volume in this scene (DC-104c); not listed: the map's. */
  soundLevels: z.record(z.string(), z.number().min(0).max(1)).default({}),
  /** Changes of the map for this scene only, by element id: the fields that differ (E-2). Hiding is state: `hidden`. */
  overrides: z.record(z.string(), z.record(z.string(), z.unknown())).default({}),
  /**
   * The scene's start state (E-3): what "reset scene" returns to. Edited in the Orchestrator with
   * "edit start state" (E-17). Missing in older files: the play state counts as the start.
   */
  start: z.object({
    fog: levelFogSchema,
    tokens: z.array(tokenSchema).default([]),
    doors: z.record(z.string(), z.boolean()).default({}),
    lights: z.record(z.string(), z.boolean()).default({}),
    discoveredZones: z.array(z.string()).default([]),
    ambience: z.array(z.object({ path: z.string(), volume: z.number().min(0).max(1) })).default([]),
    ambientSound: sceneAmbientSound,
    soundLevels: z.record(z.string(), z.number().min(0).max(1)).default({}),
    /** Map elements hidden from the start (prepared, e.g. a buried corridor). */
    hidden: z.array(z.string()).default([]),
    /** Assets placed for the start (prepared, e.g. a campfire). */
    assets: z.array(placementSchema).default([]),
    effects: z.record(z.string(), z.boolean()).default({}),
    interiors: z.record(z.string(), z.boolean()).default({}),
    roofs: z.record(z.string(), z.boolean()).default({}),
  }).optional(),
  /** Walls, areas, lights and sound sources that exist only in this scene (E-24; sounds E-37, version 11). */
  added: z.object({ walls: z.array(mapWallSchema).default([]), zones: z.array(mapAreaSchema).default([]), lights: z.array(mapLightSchema).default([]), sounds: z.array(mapSoundSchema).default([]) }).default({ walls: [], zones: [], lights: [], sounds: [] }),
});
/**
 * A scene as the app works with it: the state of the storey shown, flat (its fog as `fog`), as up to
 * version 15. `aside` holds the other storeys' fog, figures and own elements (`core/storeys.ts`).
 */
export type SceneOverride = z.infer<typeof SceneOverrideSchema> & { aside?: SceneAside };

const sceneAddedSchema = z.object({ walls: z.array(mapWallSchema).default([]), zones: z.array(mapAreaSchema).default([]), lights: z.array(mapLightSchema).default([]), sounds: z.array(mapSoundSchema).default([]) });

/**
 * The scene file, version 16 (E-102): fog, start fog and own elements per storey, the storey on the
 * TV, figures with their storey. Changes of map walls stay segments until the new wall tool (DC-148).
 */
export const SceneFileSchema = SceneOverrideSchema.omit({ fog: true, start: true, added: true }).extend({
  fogs: z.record(z.string(), levelFogSchema).default({}),
  tvStorey: id.optional(),
  start: SceneOverrideSchema.shape.start.unwrap().omit({ fog: true }).extend({ fogs: z.record(z.string(), levelFogSchema).default({}) }).optional(),
  added: z.record(z.string(), sceneAddedSchema).default({}),
});
export type SceneFile = z.infer<typeof SceneFileSchema>;

export interface SceneAside {
  readonly storey: string;
  readonly tvStorey?: string;
  readonly fogs: Readonly<Record<string, LevelFogValue>>;
  readonly startFogs?: Readonly<Record<string, LevelFogValue>>;
  readonly added: Readonly<Record<string, z.infer<typeof sceneAddedSchema>>>;
  readonly tokens: readonly z.infer<typeof tokenSchema>[];
  readonly startTokens?: readonly z.infer<typeof tokenSchema>[];
}
type LevelFogValue = z.infer<typeof levelFogSchema>;

/** A player of the campaign, linked to a character in the library (DC-096). */
export const PlayerSchema = z.object({
  id,
  name: z.string(),
  /** Id of a library creature; none while the player has no character yet. */
  characterId: id.optional(),
  /** At the table this session: only present players' characters are placed. */
  present: z.boolean().default(true),
});
export type Player = z.infer<typeof PlayerSchema>;

/** A player of the library (DC-171): who they are, wherever the campaigns they play in are. */
export const PlayerFileSchema = z.object({
  kind: z.literal('player'),
  schemaVersion: z.literal(PLAYER_VERSION),
  id,
  name: z.string(),
});
export type PlayerFile = z.infer<typeof PlayerFileSchema>;

export const CampaignManifestSchema = z.object({
  kind: z.literal('campaign'),
  schemaVersion: z.literal(CAMPAIGN_VERSION),
  name: z.string().min(1),
  activeScene: z.string().nullable(),
  /** Who plays in it (DC-171): the player by id (their name is in the library), their character, at the table today. */
  players: z.array(PlayerSchema.omit({ name: true })).default([]),
  table: z.object({
    diagonalInches: z.number().positive(),
    widthPx: z.number().int().positive(),
    heightPx: z.number().int().positive(),
    inchesPerCell: z.number().positive(),
    ppiCorrection: z.number().positive(),
    rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
  }),
});
export type CampaignManifest = z.infer<typeof CampaignManifestSchema>;

export const CAMPAIGN_FILE = 'campaign.dm.json';

export type SidecarParse<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export function parseSidecar<T>(schema: z.ZodType<T>, json: string): SidecarParse<T> {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, errors: ['not valid JSON'] };
  }
  const r = schema.safeParse(raw);
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
}
