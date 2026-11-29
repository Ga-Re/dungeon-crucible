/** Runtime scene model used by the DM window. Never sent to the table as a whole. */
import type { Mood } from './build/intent';
import type { Point, Segment } from './geometry';
import type { GridConfig, DisplaySpec } from './grid';
import type { FogEffect, LevelFog, Polygon } from './poly/types';
import type { Condition } from './rules/rules2024';
import type { InteriorTrigger, MapLayer, MapLook, MapStorey, MapVariant, Stair } from './sidecar';
import type { Transition } from './transition';
import type { MapIntent, MapPath } from './build/intent';

/** A cliff or gallery is one way: one sees down from its upper side, not up from below (DC-014). An arrow slit lets sight through only from right in front (E-92). */
export type WallKind = 'wall' | 'door' | 'secret-door' | 'window' | 'cliff' | 'slit';

export interface Wall extends Segment {
  id: string;
  kind: WallKind;
  /** Doors only. */
  open?: boolean;
  /** Arrow slits only: from how near (map px) one sees through. */
  reach?: number;
  /** Its layer (E-28); none: the base layer. */
  layer?: string;
  /** The storey it is on (E-40); none: the map itself. */
  storey?: string;
}


export interface Zone {
  id: string;
  name: string;
  /** Polygons with holes in map pixels, possibly several parts (DC-013). */
  shape: Polygon[];
  /** Locked in the fog until discovered. */
  secret: boolean;
  color: string;
  biome?: FogBiome;
  /** Secret areas stay locked in the fog until discovered. */
  discovered?: boolean;
  layer?: string;
  /** The storey it is on (E-40); none: the map itself. */
  storey?: string;
}

export type TokenKind = 'pc' | 'npc' | 'monster';

export interface Token {
  id: string;
  /** The storey it stands on (E-40); none: the map itself. */
  storey?: string;
  name: string;
  label: string;
  kind: TokenKind;
  x: number;
  y: number;
  /** Size in cells (Medium = 1, Large = 2 …). */
  size: number;
  ringColor: string;
  /** Darkvision in feet. 0 = cannot see in darkness without light. */
  visionFt: number;
  /** Light the token carries: bright radius in feet (dim light reaches twice as far). 0 = none. */
  lightFt?: number;
  hp: number;
  maxHp: number;
  ac: number;
  initiative: number;
  conditions: Condition[];
  exhaustion?: number;
  /** Hidden by the DM: never shown to players even when in sight. */
  hidden?: boolean;
  creatureId?: string;
}

/**
 * A sound source on the map (E-37): `sound` is a library audio file or `builtin:<key>`; heard
 * within `radiusFt` of the nearest player character, quieter towards the edge when `fade`.
 */
export interface SoundSource {
  id: string;
  sound: string;
  x: number;
  y: number;
  radiusFt: number;
  /** As built in the Map Forge. */
  volume: number;
  /** Its volume in this scene (state, like a light being on, DC-104c); none: `volume`. */
  level?: number;
  fade: boolean;
  layer?: string;
  /** The storey it is on (E-40); none: the map itself. */
  storey?: string;
}

/** A placed light source (brazier, lantern, magical light). Dim light reaches `dimFt`. */
export interface LightSource {
  id: string;
  x: number;
  y: number;
  brightFt: number;
  dimFt: number;
  color: string;
  on: boolean;
  /** How much an asset's light flickers (0–1, DC-110); placed lights do not. */
  flicker?: number;
  layer?: string;
  /** The storey it is on (E-40); none: the map itself. */
  storey?: string;
}

/** Ambient light of a map: dark (dungeon, night) or lit (daylight, well-lit hall). */
export type AmbientLight = 'dark' | 'lit';

export type TemplateShape = 'cone' | 'sphere' | 'line' | 'cube';

export interface AreaTemplate {
  id: string;
  shape: TemplateShape;
  x: number;
  y: number;
  /** Direction in radians (cone/line). */
  angle: number;
  /** Size in feet: cone/line length, sphere radius, cube side. */
  sizeFt: number;
  color: string;
}

export interface Ping {
  id: string;
  x: number;
  y: number;
  at: number;
}

/**
 * Biomes of Dungeon-Manager's living fog (`render/pixi/fog-living.ts`): Bodennebel, Schneesturm,
 * Hitzeflimmern, Glutasche, Sumpfmiasma, Seenebel, Arkaner Dunst, Finsternis.
 */
export type FogBiome = 'nebel' | 'schnee' | 'wueste' | 'asche' | 'sumpf' | 'kueste' | 'arkan' | 'dunkel';
export const FOG_BIOMES: readonly FogBiome[] = ['nebel', 'schnee', 'wueste', 'asche', 'sumpf', 'kueste', 'arkan', 'dunkel'];

export type TableRotation = 0 | 90 | 180 | 270;

export interface TableSettings {
  rotation: TableRotation;
  blackout: boolean;
  display: DisplaySpec;
  /** Physical size of one grid cell on the table glass. 1 inch fits standard miniatures. */
  inchesPerCell: number;
  /** Fine-tuning after measuring a test square with a ruler. */
  ppiCorrection: number;
  /** Map point shown at the centre of the table. */
  centerX: number;
  centerY: number;
  monitorIndex: number | null;
}

export interface MapInfo {
  id: string;
  name: string;
  /** URL the renderer can load (asset protocol in the app, object URL in dev). */
  imageUrl: string | null;
  isVideo: boolean;
  widthPx: number;
  heightPx: number;
  grid: GridConfig;
  /** The map's default fog look (sidecar); a scene may override it live (`Scene.fogEffect`). */
  biome: FogBiome;
  biomeStrength: number;
  /** Catalog data of the map (sidecar), carried so saving never loses it. */
  tags: string[];
  /** Landscape/theme, free text (sidecar `biome`, not the fog biome). */
  region: string;
  mapType: MapType;
  /** Not edited yet; kept as read. */
  pois: MapPoi[];
  assets: MapAssetPlacement[];
  /** The map's layers (E-28); the base layer is not listed. */
  layers: MapLayer[];
  /** Whether the map's water moves (E-35). */
  waterAnimated: boolean;
  /** Where the light falls towards in the 2.5D look (degrees; 45: to the lower right). */
  lightAngle: number;
  /** Top left of a drawn map's area; none: 0, 0. */
  origin?: Point;
  /** A drawn map (E-33): no picture, its drawing is its picture. */
  drawn?: boolean;
  /** The map's sound everywhere (E-37); none: silent. */
  ambientSound?: { sound: string; volume: number };
  /** How the TV changes to a scene on this map (E-38); none: the default fade. */
  transition?: Transition;
  /** How the picture is shown (E-42): turned, cut, adjusted; none: as it is. */
  look?: MapLook;
  /** Other pictures of the map (E-41). */
  variants?: MapVariant[];
  /** Storeys above or below the map itself (E-40). */
  storeys?: MapStorey[];
  /** Stairs between storeys (E-44). */
  stairs?: Stair[];
  /** The storey this view shows (E-40); none: the map itself. */
  storey?: string;
  /** The procedural Map Forge's intent (E-46 ff.), all storeys, kept as read until its tools use it. */
  intent?: MapIntent;
}

export type MapType = 'dungeon' | 'building' | 'region' | 'world' | 'arena';
export interface MapPoi {
  id: string;
  name: string;
  x: number;
  y: number;
  icon: string;
}
export interface MapAssetPlacement {
  id: string;
  assetPath: string;
  variant?: string;
  x: number;
  y: number;
  rotation: number;
  scale: number;
  /** Mirrored left–right before it is turned (E-96); none: as drawn. */
  flip?: boolean;
  layer?: string;
  /** The storey it is on (E-40); none: the map itself. */
  storey?: string;
  /** A house's own interior trigger (E-29); none: the asset's. */
  interiorTrigger?: InteriorTrigger;
}

/** Catalog defaults of a map that has none yet. */
export const EMPTY_MAP_CATALOG: Pick<MapInfo, 'tags' | 'region' | 'mapType' | 'pois' | 'assets' | 'layers' | 'waterAnimated' | 'lightAngle'> = { tags: [], region: '', mapType: 'dungeon', pois: [], assets: [], layers: [], waterAnimated: true, lightAngle: 45 };

/** Map elements hidden in a scene (DC-103): kept apart, so vision, light and the TV never see them. */
export interface HiddenElements {
  walls: Wall[];
  zones: Zone[];
  lights: LightSource[];
  sounds: SoundSource[];
  /** Placed assets of the map (DC-041). */
  assets: MapAssetPlacement[];
}

export function noHidden(): HiddenElements {
  return { walls: [], zones: [], lights: [], sounds: [], assets: [] };
}

export interface Scene {
  map: MapInfo;
  walls: Wall[];
  zones: Zone[];
  /** Map elements this scene hides (none in the Map Forge). */
  hidden: HiddenElements;
  /** Elements on layers inactive in this scene (E-28); kept apart like hidden ones, not saved as hidden. */
  inactive: HiddenElements;
  /** Layers switched in this scene (E-28), by id → active. */
  layersOn: Record<string, boolean>;
  /** Assets placed in this scene only (DC-110); none in the Map Forge. */
  ownAssets: MapAssetPlacement[];
  /** Lights of placed assets by light id (`<placement>:light`) → on. Not listed: on. */
  assetLightsOn: Record<string, boolean>;
  /** Looping effects by placement id → playing. Not listed: playing. */
  effectsOn: Record<string, boolean>;
  /** Doors of placed assets by door id (`<placement>:door`, inside `<placement>:in<n>`; E-29) → open. Not listed: closed. */
  assetDoorsOpen: Record<string, boolean>;
  /** Openings of the map's intent (E-92): `<id>` → open, `<id>:found` → a secret door found. Not listed: closed, not found. */
  openingsOpen: Record<string, boolean>;
  /** Stair id → the scene of the campaign it leads on to (E-92, A.8). Not listed: the stair's map, if it names one. */
  stairScenes: Record<string, string>;
  /** Houses showing their interior (E-29), by placement id. Not listed: outside. */
  interiorsOn: Record<string, boolean>;
  /** What this scene hides of the map's drawing (E-59): elements by id, derived objects by key; none in the Map Forge. */
  drawnHidden: string[];
  /** The scene's own paths (E-59), all storeys; none in the Map Forge. */
  ownPaths: MapPath[];
  tokens: Token[];
  templates: AreaTemplate[];
  pings: Ping[];
  lights: LightSource[];
  /** Sound sources (E-37): heard in the Orchestrator only, never sent to the TV. */
  sounds: SoundSource[];
  /** The map's variant this scene shows (E-41); none: the map's own picture. */
  variant?: string;
  /** Figures on other storeys (E-40), kept for saving. */
  offStoreyTokens?: Token[];
  /** Ids of hidden elements on other storeys (E-40), kept for saving. */
  offStoreyHidden?: string[];
  /** Fog of the other storeys by id, the map itself under "" (E-40). */
  storeyFogs?: Record<string, LevelFog>;
  /** The storey the TV shows (E-40); none: the map itself. */
  tvStorey?: string;
  /** This scene's sound everywhere instead of the map's, or "none" (E-37); missing: the map's. */
  ambientOverride?: { sound: string; volume: number } | 'none';
  /** The scene's own mood over the map's (E-97): only the fields it changes; none: the map's. */
  moodOverride?: Mood;
  /**
   * The scene's levels of sources the map makes of itself (E-72, E-97: water, wind, forest, drips,
   * rain, placed assets' sounds), by their key; 0: silent. Not listed: as worked out.
   */
  derivedLevels?: Record<string, number>;
  ambient: AmbientLight;
  /** Polygon fog in map pixels (Dungeon-Manager's model): revealed and remembered. */
  fog: LevelFog;
  /** Live change of biome/strength in this scene; `null` uses the map's setting. */
  fogEffect: FogEffect | null;
  table: TableSettings;
  /** Feet → pixel conversion uses map.grid.cellWidth / feetPerCell. */
}

export function feetToPx(scene: Pick<Scene, 'map'>, feet: number): number {
  return (feet / scene.map.grid.feetPerCell) * scene.map.grid.cellWidth;
}

/**
 * Segments that block sight (and light) from `from`: walls, closed doors (incl. secret), cliffs
 * seen from below, and arrow slits unless `from` is right in front of one (O-A2, E-92). Windows let
 * sight through.
 */
export function sightBlockers(walls: readonly Wall[], from: Point): Segment[] {
  return walls.filter((w) => w.kind === 'wall' || ((w.kind === 'door' || w.kind === 'secret-door') && !w.open) || (w.kind === 'cliff' && belowCliff(w, from)) || (w.kind === 'slit' && !nearSegment(w, from, w.reach ?? 0)));
}

/** Whether `p` is within `reach` of segment `w`. */
function nearSegment(w: Segment, p: Point, reach: number): boolean {
  const dx = w.x2 - w.x1;
  const dy = w.y2 - w.y1;
  const t = Math.max(0, Math.min(1, ((p.x - w.x1) * dx + (p.y - w.y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(w.x1 + dx * t - p.x, w.y1 + dy * t - p.y) <= reach;
}

/**
 * Whether `p` is below a cliff: its upper side is left of the drawing direction (x1, y1) → (x2, y2)
 * as seen on the map, whose y points down. A point on the edge counts as above.
 */
export function belowCliff(w: Segment, p: Point): boolean {
  return (w.x2 - w.x1) * (p.y - w.y1) - (w.y2 - w.y1) * (p.x - w.x1) > 0;
}

export const DEFAULT_TABLE: TableSettings = {
  rotation: 0,
  blackout: false,
  display: { diagonalInches: 55, widthPx: 3840, heightPx: 2160 },
  inchesPerCell: 1,
  ppiCorrection: 1,
  centerX: 0,
  centerY: 0,
  monitorIndex: null,
};
