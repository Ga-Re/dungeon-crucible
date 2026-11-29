/**
 * DM application state. A tiny external store: components subscribe via
 * `useStore`, actions mutate state and call `emit()`.
 */
import type { RescueCopy } from '../core/rescue';
import { useSyncExternalStore } from 'react';
import type { Point, Segment } from '../core/geometry';
import { fromCellSpace, gridFromBox, shiftGrid, snapToCell, tableZoomForPhysicalGrid, toCellSpace, type GridBox, type GridConfig } from '../core/grid';
import { buildPlayerFrame, type PlayerFrame, type ProjectionOptions, type StoreyFrame } from '../core/projection';
import type { AreaTemplate, FogBiome, LightSource, MapAssetPlacement, MapType, Scene, SoundSource, TableRotation, TemplateShape, Token, Wall, WallKind, Zone } from '../core/scene';
import { hearingPoints, isSoundRef } from '../core/sound';
import { findLeaks, type Leak } from '../core/leaks';
import { storeyFootprint, storeysShown, undergroundOf, UNDERGROUND_FADE_S } from '../core/storeyShape';
import { otherEnd, stairAt } from '../core/stairs';
import { DEFAULT_TRANSITION, type Transition, type TransitionKind, type TransitionPlay } from '../core/transition';
import { assetDoorId, assetDoorWalls, wallsWithAssetDoors } from '../core/assetDoors';
import type { InteriorTrigger } from '../core/sidecar';
import { randomChoices, rollPlacement, stampSteps, type PlaceOptions } from '../core/assetObjects';
import { drawnPlacements, footprintPolygon, interiorChanges, interiorOf, interiorWalls } from '../core/interiors';
import { anchorPoint, flipAboutAnchor, rotateAboutAnchor, scaleAboutAnchor, snapAnchored } from '../core/anchor';
import { assetShapes, footprintOf, hitsPlacement, nextVariant, snapPlacement, type Footprint } from '../core/placement';
import { rollDice, type RollResult } from '../core/rules/dice';
import type { Condition } from '../core/rules/rules2024';
import { litSources, updateVision, visiblePolygons, type LitSource, type ViewerVision, type VisionExtras } from '../core/vision';
import { placementCovers, placementLights } from '../core/cover';
import { effectiveMood, moodLook, moodTerrain } from '../core/mood';
import { dripSources, forestSources, rainHearing, windSources } from '../core/moodSound';
import { PREFAB_SUFFIX, instanceAnchor, instanceAssets, instanceOutline, instanceTurn, prefabFromClip, prefabRaster, withInstances, type Prefab } from '../core/prefab';
import { placementFits, placementFootprints, placementGrounds, placementSounds, withGroundDiscs, type GroundDisc, type SiteFacts } from '../core/assetEffects';
import { biomeSlot, siteAt } from '../core/build/rules/scatter';
import { resolveLocale, translate } from '../i18n/i18n';
import { rectPolygon, forgetIn, hideAll, hideIn, rememberSeen, revealAll, revealIn } from '../core/fogModel';
import { lockedAreas } from '../core/persistence';
import { newId, slugId } from '../core/documents';
import { chainOf, moveEnds, removeWalls, withoutDegenerate, type WallEnd } from '../core/walls';
import { addShape, areaContains, distanceToArea, moveVertex, normalizeShape, subtractShape, type AreaTool, type VertexRef } from '../core/areas';
import type { Polygon } from '../core/poly/types';
import { readFogLook, saveCoverFrom, saveFadeSeconds, saveFogEdge, saveFogMotion, saveFogQuality, saveFogSpeed, saveSoftEdges, type CoverFrom, type FogLook, type FogQuality } from './fog-settings';
import { lookToWire } from '../render/fogOptions';
import type { MonitorInfo } from '../platform/bridge';
import { emptyScene } from '../core/emptyScene';
import { createSampleScene } from '../sample/crypt';
import { SAMPLE_CREATURES } from '../sample/creatures';
import type { AssetKind, AssetSidecar, Creature, MapLayer, MapLook, MapStorey, MapVariant, Player, Stair } from '../core/sidecar';
import { missingPartyTokens, tokenFromCreature } from '../core/party';
import type { MessageKey } from '../i18n/en';
import { initialSoundboard, type SoundboardState } from './soundboard';
import { History } from '../core/history';
import { setTerrain, terrainBroken, terrainOf } from './terrain';
import { emptyTerrain, layerView, pointOf, shownStack, writeLayer, type TerrainState } from '../core/build/terrain/state';
import { applyStroke, brushPoints, lassoPoints, snapLasso, stepAt, strokeStep, type BrushShape, type StepMode } from '../core/build/terrain/stepTool';
import { biomeWeightsAt, brushCells, GROUND_CLASSES, brushWeights, fillPoints, paintBiome, paintGround, supportPointAt, supportPointPx, type GroundClass } from '../core/build/terrain/groundTool';
import { paintRelief, paintSlope, reliefFtAt, type ReliefMode } from '../core/build/terrain/heightTool';
import type { TerrainBiome } from '../core/build/terrainKeys';
import { CliffCache, cliffLines, cliffWalls, reliefLines } from '../core/build/terrain/cliffs';
import { materialCliffOptions } from '../core/build/terrain/cliffMaterial';
import type { TerrainShape } from '../render/pixi/terrain';
import { RASTER_TV_CAPACITY, RasterCache, tvRaster } from '../core/build/terrain/tvRaster';
import { isInside } from '../core/poly/fog';
import { strokeArea } from '../core/poly/shapes';
import { clipPaths, fitPath, pathPlazas, samplePath, type PathPoint } from '../core/build/paths';
import { combineSelection, copyRaster, pasteRaster, turnAngle, turnCells, turnPlacement, type ClipRaster } from '../core/build/clip';
import { difference, intersection } from 'polyclip-ts';
import { asGeom, fromClip } from '../core/poly/polygon-clip';
import { blockKeyOf, localPoint, pointAt, POINT_CHANNELS, SUBDIVISIONS, type RasterBlock } from '../core/build/terrain/block';
import { blockWaterRegions, type WaterRegion } from '../core/export/waterRegions';
import { activeLayers, BASE_LAYER, drawOrder, triggerChanges } from '../core/layers';
import { defaultTerrainBiome, intentIds, type Mood, ROOM_NAME_MAX, type DerivedOverrides, type Crossing, type CrossingKind, type FlowHint, type PrefabPlacement, type MapPath, type Opening, type PathKind, type Reseed, type RuleRegion, DENSITY_GROUPS, type WaterBodyEntry, type WaterKind, type RockLook, type RoomEntry, type RoomFloor, type Underground, type WallLine } from '../core/build/intent';
import { findRooms, hollowFootprint, type FoundRooms, type Room } from '../core/build/rooms';
import type { FloorChoice } from '../core/build/floors';
import { shownWallLines, snapWallPoint, WALL_LINE_LOOKS, wallPieceBarriers, wallPieceWalls, type TvWallLine } from '../core/build/wallLines';
import { cutWallLines, OPENING_LOOKS, openingWalls, placeOpenings, type PlacedOpening, type TvOpening } from '../core/build/openings';
import { findWater, FLOW_DEPTH_FT, flowArrow, paintWater, reader, WATER_ON, waterAtPx, waterfalls, winterAt, type FoundWater, type WaterBody } from '../core/build/terrain/water';
import { crossingKeepOff, crossingQuad, fitCrossing, onCrossing, openCliffs, proposeCrossings, type CrossingFit, type CrossingProbe } from '../core/build/crossings';
import type { CrossingShape } from '../render/pixi/crossingLayer';
import { waterSounds } from '../core/build/terrain/waterSound';
import { riverFrom, riverWater, type River } from '../core/build/terrain/river';
import { explainRule, fieldsGetter, keepOffOf, objectsOver, RuleCache, scatterSightWalls, type RuleExplained } from '../core/build/rules/derive';
import { applyOverrides, hasOverrides, orphanedOverrides, type ObjectOverrides } from '../core/build/rules/overrides';
import { builtinObjectInfo } from './builtinObjects';
import { BUILTIN_OBJECT, builtinObjectOf, objectGroupOf, OBJECT_GROUPS, SCATTER_ASSETS } from '../core/build/rules/assets';
import type { Placed } from '../core/build/rules/scatter';
import { applyRock, RockCache, rockLines, rockWalls, roomPoints, type RockStyle, type RoomShape } from '../core/build/terrain/rock';
import { BAND_PER_10_FT } from '../core/build/geom/band';
import { allPlacements, elementsFromSidecar, resetElement, sceneChanges, sceneIssues, withoutOrphans, type ElementChange } from '../core/persistence';
import { commitStart, layerOf, mapSidecarFromScene, mapSidecarPath, sceneFromDocuments, sceneOverrideFromScene, startOf, type ViewLayer } from '../core/persistence';
import type { MapSidecar, SceneOverride } from '../core/sidecar';
import type { CampaignInfo, RootInfo } from '../platform/bridge';
import type { RecentCampaign } from './recent';
import type { LibraryMap, MapScenes } from './library';
import type { MapFilter } from '../core/mapCatalog';
import type { VaultState } from './vault';

export type WorkspaceId = 'forge' | 'vault' | 'creatures' | 'atlas' | 'play';

export type ToolId =
  | 'select' | 'pan' | 'measure' | 'ping' | 'calibrate'
  | 'area' | 'wall' | 'hide'
  | 'fog-rect' | 'fog-ellipse' | 'fog-polygon' | 'fog-lasso' | 'fog-brush' | 'reveal-room'
  | 'cone' | 'sphere' | 'line' | 'cube' | 'light'
  | 'stair' | 'terrain' | 'wall-line' | 'opening' | 'entrance' | 'flow' | 'source' | 'water-body' | 'detail' | 'path' | 'crossing' | 'selection' | 'paste';

export interface LogEntry {
  at: number;
  key: MessageKey;
  params?: Record<string, string | number>;
}

export interface AppState {
  ws: WorkspaceId;
  tool: ToolId;
  snap: boolean;
  showGrid: boolean;
  viewAsPlayer: boolean;
  dmSeeThrough: boolean;
  /** The DM sees through houses' roofs to their interior (E-29); the TV never does. */
  roofsSeeThrough: boolean;
  /** The fog's look on this device (Dungeon-Manager's fog settings). */
  fogLook: FogLook;
  memoryOpacity: number;
  brushCells: number;
  /** "Nebel ausblenden" (key N): fog hidden in the DM window only; the TV never changes. */
  dmFogHidden: boolean;
  /** Whether fog tools reveal or hide (Alt inverts while drawing). */
  fogMode: 'reveal' | 'hide';
  /** What players see right now (fog polygons from token sight). */
  visible: Polygon[];
  /** Lights that are on, with the areas they light. */
  lights: LitSource[];
  /** The last fog change came from token movement (switches quickly, no ragged spread). */
  fogQuick: boolean;
  moveLock: boolean;
  selectedTokenId: string | null;
  selectedZoneId: string | null;
  /** "Create area" while it runs (Map Forge, DC-013). */
  areaCommand: AreaCommand | null;
  selectedLightId: string | null;
  /** The selected sound source (E-37). */
  selectedSoundId: string | null;
  /** The map's sounds silenced by "stop all" or the Map sounds panel (not saved, DC-104c). */
  mapSoundsMuted: boolean;
  /** The TV's last change of picture (DC-105, E-38): counter, what it plays, how long (ms). */
  tvCut: { n: number; play: TransitionPlay; ms: number };
  /** The transition of the next change of scene only, instead of the new map's (E-38); none: the map's. */
  nextTransition: TransitionKind | null;
  turn: number;
  round: number;
  scene: Scene;
  vision: ViewerVision[];
  /** "Calibrate grid" while it runs (Map Forge, E-7). */
  calibration: CalibrationCommand | null;
  /** "Draw walls" while it runs (Map Forge, DC-014). */
  wallCommand: WallCommand | null;
  /** "Wandlinie" (E-92): the line being drawn and its look. */
  wallLineCommand: WallLineCommand | null;
  /** A wall line selected in the Map Forge, and one of its points (E-92). */
  selectedWallLine: { id: string; point: number | null } | null;
  /** "Öffnung" (E-92): the kind and look of the next opening. */
  openingCommand: OpeningCommand | null;
  /** "Quelle" (E-93): where the river proposed starts, how wide, its meander. */
  sourceCommand: SourceCommand | null;
  /** "Weg" (E-95): the kind and width of the next path. */
  pathCommand: PathCommand | null;
  /** A path selected for editing (E-95), and one of its nodes. */
  selectedPath: { id: string; node: number | null } | null;
  /** "Übergang" (E-95): the kind (or auto) and width of the next crossing drawn by hand. */
  crossingCommand: CrossingCommand | null;
  /** A crossing selected (E-95). */
  selectedCrossing: string | null;
  /** "Auswahl" (E-96): how the next area is drawn; the area selected on the map shown (map px). */
  selectionCommand: { shape: 'rect' | 'lasso' } | null;
  selection: { mapFile: string | null; storey: string | null; shape: Polygon[] } | null;
  /** "Einfügen" (E-96): how the clipboard goes in – turned, mirrored, steps up or down, a feather (cells). */
  pasteCommand: PasteCommand | null;
  /** "Als Prefab speichern" (E-96): its name while asked for. */
  savePrefabCommand: { name: string } | null;
  /** "Dichte" and "Neu würfeln" (E-94): the tool, the group and how much, the brush's size. */
  detailCommand: DetailCommand | null;
  /** A scattered object selected with "Objekt" (E-94): its stable key. */
  selectedScatter: string | null;
  /** A water body selected in the Map Forge (E-93): the point it was clicked at (bodies are found by point). */
  selectedWater: Point | null;
  /** An opening selected in the Map Forge (E-92). */
  selectedOpening: string | null;
  /** A room selected in the Map Forge (E-92): the point it was clicked at (rooms are found by point). */
  selectedRoom: Point | null;
  /** The terrain tool "Stufe" while it runs (Map Forge, E-87). */
  terrainCommand: TerrainCommand | null;
  /** Lasso and square brush snap to quarter cells instead of cells (E-87). */
  terrainQuarter: boolean;
  /** While painting: the cliffs grow along (device setting, E-87) or only an outline shows until let go. */
  terrainPreview: TerrainPreview;
  /** The biome under the pointer while a ground tool runs (its palette shows that biome's textures, E-88). */
  terrainHover: TerrainBiome | null;
  /** Height lines of the fine height every 2 ft in the DM's view (E-89). */
  heightLines: boolean;
  /** Selected walls of the map (Map Forge): one, several (Shift) or a chain (double-click). */
  selectedWallIds: string[];
  log: LogEntry[];
  rolls: RollResult[];
  monitors: MonitorInfo[];
  tableOpen: boolean;
  tableMonitor: number | null;
  frame: PlayerFrame | null;
  frameSeq: number;
  creatures: Creature[];
  /** The open campaign's players and their characters (DC-096). */
  players: Player[];
  /** The "Map settings" dialog is open (Map Forge, DC-011). */
  mapSettingsOpen: boolean;
  selectedCreatureIdx: number;
  mapFileName: string;
  /** Map resource: path relative to the campaign folder or `builtin:<id>`. */
  mapResource: string;
  /**
   * The open map's own file (E-32): its sidecar `<picture>.dm.json`, or a map file
   * `library/<name>.map.json` on a picture other maps may share. '' without a map.
   */
  mapFile: string;
  campaign: CampaignInfo | null;
  scenePath: string | null;
  sceneName: string;
  scenes: string[];
  dirty: boolean;
  saving: boolean;
  lastSavedAt: number | null;
  canUndo: boolean;
  canRedo: boolean;
  soundboard: SoundboardState;
  /** Increments whenever a different scene is loaded (views refit). */
  sceneVersion: number;
  /** The start screen is shown (desktop app: at start and after closing a campaign). */
  home: boolean;
  /** The root folder (desktop app); null until loaded. */
  root: RootInfo | null;
  /** Maps of the library (Map Forge browser). */
  libraryMaps: LibraryMap[];
  /** The Map Forge shows the map catalog (E-32, DC-117) instead of a map. */
  forgeCatalog: boolean;
  /** The map picked in the catalog, by resource. */
  mapSelected: string | null;
  mapFilter: MapFilter;
  /** The scenes of the open campaign by the map sidecar they use. */
  mapScenes: MapScenes;
  /** The open map as in its file (the map layer), updated from the view when it changes layer or is saved. */
  mapDoc: MapSidecar | null;
  /** The open scene as in its file (its changes of the map and its state). */
  sceneDoc: SceneOverride | null;
  /** What `scene` shows: the map (Map Forge), the scene's play state, or its start state. */
  layer: ViewLayer;
  /** "Edit start state" in the Game-Orchestrator (E-17). */
  editStart: boolean;
  /** What the app knows of each library asset placed on maps (size, group, URL …), by path (DC-041). */
  assetInfo: Record<string, AssetInfo>;
  /** Prefab files of the library by path (E-96): null while unreadable or missing. */
  prefabs: Record<string, Prefab | null>;
  /** The placed asset selected in the Map Forge. */
  selectedAssetId: string | null;
  /** The prefab instance selected in the Map Forge (E-96): changed only as a whole. */
  selectedPrefab: string | null;
  /** The layer new elements go on in the Map Forge (E-28). */
  currentLayer: string;
  /** Play-once effects started in this session, by placement id → when (DC-110; not saved). */
  effectRuns: Record<string, number>;
  /** The placing mode while on (E-31, DC-116): an asset placed with each click, previewed under the pointer. */
  placing: Placing | null;
  /** The Map Forge's leak check (DC-025): open, with its test figure (not saved). */
  leakCheck: { figure: Point | null; darkvisionFt: number } | null;
  /** "Adjust picture" (DC-022): open with its preview, or not. */
  lookCommand: LookCommand | null;
  /** The storey the DM works on (E-40); "": the map itself. Not saved; the TV's is the scene's. */
  storey: string;
  /** The placing mode's options as last used (kept for the next time, this session). */
  placeOptions: Omit<PlaceOptions, 'variant'> & { snap: boolean; /** Cells between two of a Stempel stroke (E-96); 0: by the size of what is placed. */ spacing: number };
  /** Houses a player character came into whose interior waits for the DM's yes (E-29; not saved). */
  interiorAsks: { id: string; name: string }[];
  /** Figures set down on stairs, waiting for the DM's yes to change storey (E-44; not saved). */
  stairAsks: { tokenId: string; name: string; to: string; toName: string }[];
  /** Player characters on stairs leading on to another scene or map, waiting for the DM (E-92, A.8; not saved). */
  sceneAsks: { tokenId: string; name: string; stair: string; scene?: string; map?: string }[];
  /** The stair selected in the Map Forge (E-44). */
  selectedStairId: string | null;
  /** The entrance to an underground selected (E-62, A.8). */
  selectedEntrance: string | null;
  /** Open documents as tabs (E-30, DC-034), in order; the active one is what `scene` shows. */
  tabs: DocTab[];
  /** The scene or map behind the tabs: a scene's path, or `map:<resource>` for a map open on its own. */
  activeTab: string | null;
  /** The creature tab shown in the Creatures workspace (E-30, DC-034b), if any. */
  creatureTab: string | null;
  /** The asset tab shown in the Asset Vault (its editor, DC-034c), if any. */
  assetTab: string | null;
  /** Where scene and map tabs are shown: the workspace last used for them. */
  sceneWs: 'forge' | 'play';
  /** The scene on the TV (E-30): changed only by command; none: the TV is black. */
  tvScenePath: string | null;
  /** After switching tabs in the Orchestrator: "this scene on the TV?" waits for the DM's answer. */
  tvAsk: string | null;
  /** The TV is black since the campaign was opened, until the DM puts a scene there or lifts the blackout (E-30). */
  blackUntilRelease: boolean;
  /** The map of the TV's scene was changed in the Map Forge: the TV keeps the map before, until "on the TV" (E-30). */
  tvMapPending: boolean;
  /** The Asset Vault: catalog, filter, selection (E-27, DC-040). */
  vault: VaultState;
  /** Recently used campaigns (start screen). */
  recent: RecentCampaign[];
  /** A message on the start screen (e.g. why an import failed). */
  notice: { key: MessageKey; params?: Record<string, string | number> } | null;
  /** Rescue copies offered for the campaign just opened (DC-003). */
  rescueOffer: RescueCopy[];
}

function initial(): AppState {
  const scene = createSampleScene();
  scene.map.imageUrl = 'builtin:crypt';
  // Start with the entrance hall explored.
  const s: AppState = {
    ws: 'play',
    tool: 'select',
    snap: true,
    showGrid: true,
    viewAsPlayer: false,
    dmSeeThrough: true,
    roofsSeeThrough: true,
    fogLook: readFogLook(typeof localStorage === 'undefined' ? undefined : localStorage),
    memoryOpacity: 0.6,
    brushCells: 1.5,
    dmFogHidden: false,
    fogMode: 'reveal',
    visible: [],
    lights: [],
    fogQuick: false,
    moveLock: false,
    selectedTokenId: null,
    selectedZoneId: null,
    areaCommand: null,
    selectedLightId: null,
    selectedSoundId: null,
    mapSoundsMuted: false,
    tvCut: { n: 0, play: 'cut', ms: 0 },
    nextTransition: null,
    turn: 0,
    round: 1,
    scene,
    vision: [],
    calibration: null,
    wallCommand: null,
    wallLineCommand: null,
    selectedWallLine: null,
    openingCommand: null,
    sourceCommand: null,
    pathCommand: null,
    selectedPath: null,
    crossingCommand: null,
    selectedCrossing: null,
    selectionCommand: null,
    selection: null,
    pasteCommand: null,
    savePrefabCommand: null,
    detailCommand: null,
    selectedScatter: null,
    selectedWater: null,
    selectedOpening: null,
    selectedRoom: null,
    terrainCommand: null,
    terrainQuarter: false,
    terrainPreview: readTerrainPreview(),
    terrainHover: null,
    heightLines: false,
    selectedWallIds: [],
    log: [],
    rolls: [],
    monitors: [],
    tableOpen: false,
    tableMonitor: null,
    frame: null,
    frameSeq: 0,
    creatures: SAMPLE_CREATURES,
    players: [],
    mapSettingsOpen: false,
    selectedCreatureIdx: 0,
    mapFileName: 'builtin: crypt-of-vhal-durn',
    mapResource: 'builtin:crypt',
    mapFile: mapSidecarPath('builtin:crypt'),
    campaign: null,
    scenePath: null,
    sceneName: 'Session 3',
    scenes: [],
    dirty: false,
    saving: false,
    lastSavedAt: null,
    canUndo: false,
    canRedo: false,
    sceneVersion: 0,
    home: false,
    root: null,
    libraryMaps: [],
    forgeCatalog: false,
    mapSelected: null,
    mapFilter: {},
    mapScenes: {},
    mapDoc: null,
    sceneDoc: null,
    layer: 'scene',
    editStart: false,
    recent: [],
    notice: null,
    rescueOffer: [],
    assetInfo: builtinObjectInfo(),
    prefabs: {},
    selectedAssetId: null,
    selectedPrefab: null,
    currentLayer: BASE_LAYER,
    effectRuns: {},
    interiorAsks: [],
    stairAsks: [],
    sceneAsks: [],
    selectedStairId: null,
    selectedEntrance: null,
    placing: null,
    leakCheck: null,
    lookCommand: null,
    storey: '',
    placeOptions: { randomRotation: false, rotationStep: 90, rotation: 0, randomScale: false, scaleSpread: 0.1, randomFlip: false, flip: false, snap: true, spacing: 0 },
    tabs: [],
    activeTab: null,
    creatureTab: null,
    assetTab: null,
    sceneWs: 'play',
    tvScenePath: null,
    tvAsk: null,
    tvMapPending: false,
    blackUntilRelease: false,
    vault: { items: [], objects: [], object: null, objectFiles: [], filter: {}, selected: [], anchor: null, thumbPx: 120, newCollections: [], pack: null, editor: null, drafts: {} },
    soundboard: initialSoundboard(),
  };
  s.vision = updateVision(scene);
  s.visible = visiblePolygons(s.vision);
  s.lights = litSources(scene);
  scene.fog = rememberSeen(scene.fog, s.visible);
  // The sample (browser mode) is a map and a scene on it, like a campaign's.
  s.mapDoc = mapSidecarFromScene(scene, 'builtin:crypt', 'map');
  s.sceneDoc = sceneOverrideFromScene(scene, s.sceneName, mapSidecarPath('builtin:crypt'), { round: 1, turn: 0 }, s.mapDoc);
  return s;
}

export const state: AppState = initial();
let version = 0;
const listeners = new Set<() => void>();

/** Changes with every state change: views compare it to know when to push to the renderer. */
export function getVersion(): number {
  return version;
}

export function setFogMode(m: 'reveal' | 'hide'): void {
  state.fogMode = m;
  emit();
}

export function emit(): void {
  version++;
  for (const l of listeners) l();
}

/** Calls `l` after every state change (outside React). */
export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(select: (s: AppState) => T): T {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
  return select(state);
}

export function log(key: MessageKey, params?: Record<string, string | number>): void {
  state.log.unshift({ at: Date.now(), key, params });
  if (state.log.length > 200) state.log.pop();
}

/* ---------- Undo / redo & dirty tracking ---------- */

let history = new History<Snapshot>(100);
const dirtyListeners = new Set<() => void>();

export function onDirty(fn: () => void): () => void {
  dirtyListeners.add(fn);
  return () => dirtyListeners.delete(fn);
}

/** Counts changes of the view (for the TV's scene while the Map Forge shows the map). */
let viewVersion = 0;

export function markDirty(): void {
  viewVersion++;
  state.dirty = true;
  // A change of the TV scene's map waits for the DM before it reaches the TV (E-30).
  if (state.layer === 'map' && state.tvScenePath && state.mapFile === tvMapFile()) state.tvMapPending = true;
  for (const f of dirtyListeners) f();
}

/** What a view of the scene was built from: its changes of the map and the hidden ids of the layer shown. */
function previousLayer(doc: SceneOverride | null) {
  if (!doc) return undefined;
  return { ...layerOf(doc), hidden: state.layer === 'start' ? startOf(doc).hidden : doc.hidden };
}

/**
 * A step of undo: the documents as JSON, and on the map layer the map's terrain by reference – it
 * never changes, so steps share every block an edit did not touch (E-56). A scene's steps leave the
 * terrain alone, as they leave the map: it may have changed in another tab since.
 */
interface Snapshot {
  docs: string;
  terrain?: TerrainState | null;
  /** What the step after it did (Verlauf, E-96). */
  label?: MessageKey;
}

function snapshot(): Snapshot {
  const docs = JSON.stringify(docsFromView());
  return state.layer === 'map' && state.mapFile ? { docs, terrain: terrainOf(state.mapFile) } : { docs };
}

/** What a step does, by the tool it is made with (Verlauf, E-96). */
const STEP_LABELS: Partial<Record<ToolId, MessageKey>> = {
  area: 'tool.createArea', wall: 'tool.drawWalls', light: 'tool.light', stair: 'tool.stair', entrance: 'tool.entrance', 'wall-line': 'tool.wallLine', opening: 'tool.opening',
  flow: 'tool.flow', source: 'tool.source', 'water-body': 'tool.waterBody', path: 'tool.path', crossing: 'tool.crossing', paste: 'tool.paste', calibrate: 'tool.calibrate',
};
const TERRAIN_LABELS: Record<TerrainTool, MessageKey> = { step: 'tool.terrainStep', ground: 'tool.terrainGround', biome: 'tool.terrainBiome', fill: 'tool.terrainFill', relief: 'tool.terrainRelief', slope: 'tool.terrainSlope', carve: 'tool.rockCarve', rockFill: 'tool.rockFill', room: 'tool.rockRoom', water: 'tool.water' };
const DETAIL_LABELS: Record<DetailTool, MessageKey> = { density: 'tool.density', reroll: 'tool.reroll', object: 'tool.scatterObject' };

function stepLabel(): MessageKey {
  if (state.tool === 'terrain' && state.terrainCommand) return TERRAIN_LABELS[state.terrainCommand.tool];
  if (state.tool === 'detail' && state.detailCommand) return DETAIL_LABELS[state.detailCommand.tool];
  return STEP_LABELS[state.tool] ?? 'history.change';
}

/** Call before every undoable change; `label` names the step (none: by the tool in use). */
export function checkpoint(label: MessageKey = stepLabel()): void {
  history.push({ ...snapshot(), label });
  state.canUndo = history.canUndo;
  state.canRedo = history.canRedo;
  markDirty();
}

function restore(snap: Snapshot): void {
  const { map, ov } = JSON.parse(snap.docs) as { map: MapSidecar; ov: SceneOverride | null };
  if (state.mapFile && snap.terrain !== undefined) setTerrain(state.mapFile, snap.terrain);
  // The scene file too: it holds what the view does not show (orphaned changes, the other state).
  if (ov) state.sceneDoc = ov;
  const keepTable = state.scene.table;
  state.scene = sceneFromDocuments(map, ov, state.scene.map.imageUrl, keepTable, state.layer, state.storey);
  state.scene.table = keepTable;
  if (ov) {
    state.round = ov.combat.round;
    state.turn = ov.combat.turn;
  }
  // Selected walls that the step back (or forward) took away are no longer selected.
  const walls = new Set(state.scene.walls.map((w) => w.id));
  state.selectedWallIds = state.selectedWallIds.filter((id) => walls.has(id));
  if (state.selectedAssetId && !editableAssets().some((a) => a.id === state.selectedAssetId)) state.selectedAssetId = null;
  if (state.selectedPrefab && !state.scene.map.intent?.prefabs?.some((x) => x.id === state.selectedPrefab)) state.selectedPrefab = null;
  // Stairs (E-44): a selection or a question that this step took away goes too.
  if (state.selectedStairId && !state.scene.map.stairs?.some((s) => s.id === state.selectedStairId)) state.selectedStairId = null;
  // A path (E-95) or a node of it that this step took away is no longer selected.
  const sp = state.selectedPath;
  const path = sp ? state.scene.map.intent?.paths?.find((p) => p.id === sp.id) : undefined;
  if (sp && !path) state.selectedPath = null;
  else if (sp && path && sp.node !== null && sp.node >= path.nodes.length) state.selectedPath = { id: sp.id, node: null };
  if (state.selectedCrossing && !state.scene.map.intent?.crossings?.some((c) => c.id === state.selectedCrossing)) state.selectedCrossing = null;
  state.stairAsks = state.stairAsks.filter((a) => stairAskStands(a));
  // Who is in which house as of this step (E-29): stepping back into a house is no new entering.
  interiorInside = charactersInHouses();
  recomputeVision();
  state.canUndo = history.canUndo;
  state.canRedo = history.canRedo;
  markDirty();
  emit();
}

/** A step undone or redone keeps its name the other way (Verlauf, E-96). */
const carryLabel = (current: Snapshot, restored: Snapshot): Snapshot => ({ ...current, ...(restored.label ? { label: restored.label } : {}) });

export function undo(): void {
  const prev = history.undo(snapshot(), carryLabel);
  if (prev) restore(prev);
}

export function redo(): void {
  const next = history.redo(snapshot(), carryLabel);
  if (next) restore(next);
}

/** The steps of the tab shown (Verlauf, E-96): those done, oldest first, and those undone that can be redone, next first. */
export function historySteps(): { done: MessageKey[]; undone: MessageKey[] } {
  const s = history.steps;
  return { done: s.undo.map((x) => x.label ?? 'history.change'), undone: s.redo.map((x) => x.label ?? 'history.change') };
}

/** Back (negative) or forward by `n` steps at once – as often undo or redo. */
export function jumpHistory(n: number): void {
  // Each step restored in turn: the next one is taken from the state it left.
  const step = n < 0 ? undo : redo;
  for (let i = 0; i < Math.abs(n); i++) step();
}

export function clearHistory(): void {
  history.clear();
  state.canUndo = state.canRedo = false;
}

/** Replaces the whole scene (open campaign, switch scene, import map). */
/** A new element id that no wall, area, light, sound source, template or token of the scene has (lowercase, random). */
export function freshId(prefix: string): string {
  const sc = state.scene;
  const taken = new Set<string>([...[...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.hidden.sounds, ...sc.templates, ...sc.tokens, ...sc.map.assets, ...sc.ownAssets, ...sc.hidden.assets, ...sc.ownPaths].map((x) => x.id), ...intentIds(sc.map.intent ?? {})]);
  return newId(slugId(prefix, 'el').slice(0, 40), (id) => taken.has(id));
}

/**
 * Replaces the whole view (open campaign, switch scene, import map). `scene` must show
 * `layerFor(state.ws)`; `docs` are the map and scene as in their files (none: no map open).
 */
export function replaceScene(scene: Scene, opts: { resource: string; fileName: string; scenePath: string | null; sceneName: string; round?: number; turn?: number; docs?: { map: MapSidecar | null; scene: SceneOverride | null }; mapTab?: boolean; mapFile?: string }): void {
  // The map's own file (E-32): given, else the scene's, else its picture's sidecar.
  const mapFile = opts.mapFile ?? opts.docs?.scene?.mapSidecar ?? (opts.resource ? mapSidecarPath(opts.resource) : '');
  // The document shown so far stays open in its tab (E-30).
  const tabId = opts.scenePath ?? (opts.mapTab ? mapTabId(mapFile) : null);
  if (state.activeTab && state.activeTab !== tabId) stashSession();
  state.activeTab = tabId;
  // Another document: no draft of the old one carries over, the DM works on its map itself (E-40).
  dropMapDrafts();
  state.storey = '';
  // A map or scene opened: the Map Forge shows it, not the catalog (E-32); none: the catalog.
  state.forgeCatalog = tabId === null;
  state.scene = scene;
  state.mapDoc = opts.docs?.map ?? null;
  state.sceneDoc = opts.docs?.scene ?? null;
  state.editStart = false;
  state.layer = layerFor(state.ws);
  viewVersion++;
  state.mapResource = opts.resource;
  state.mapFile = mapFile;
  state.mapFileName = opts.fileName;
  state.scenePath = opts.scenePath;
  state.sceneName = opts.sceneName;
  state.round = opts.round ?? 1;
  state.turn = opts.turn ?? 0;
  state.selectedTokenId = null;
  state.selectedZoneId = null;
  clearWallEditing();
  recomputeVision();
  layerInside = charactersInTriggers();
  interiorInside = charactersInHouses();
  state.interiorAsks = [];
  state.stairAsks = [];
  state.sceneAsks = [];
  state.selectedStairId = null;
  state.selectedEntrance = null;
  state.effectRuns = {};
  // A scene of its own: its own undo history; the one before keeps its history in its tab.
  history = new History<Snapshot>(100);
  clearHistory();
  if (tabId && !state.tabs.some((x) => x.id === tabId)) state.tabs = [...state.tabs, { id: tabId, kind: opts.scenePath ? 'scene' : 'map', name: opts.sceneName }];
  state.sceneVersion++;
  emit();
}

/* ---------- Document tabs (E-30, DC-034) ---------- */

/** An open document: a scene of the campaign (by its path) or a library map on its own (`map:<resource>`). */
export interface DocTab {
  id: string;
  kind: 'scene' | 'map' | 'creature' | 'asset';
  name: string;
  /** Put away with changes not saved yet (the tab shown tells by `dirty`). */
  unsaved?: boolean;
}

export function creatureTabId(creatureId: string): string {
  return `creature:${creatureId}`;
}

/**
 * Opens a library creature as a tab (E-30, DC-034b), shown in the Creatures workspace. The scene
 * or map open stays as it is behind it, the TV too.
 */
export function openCreatureTab(creatureId: string): void {
  const i = state.creatures.findIndex((c) => c.id === creatureId);
  if (i < 0) return;
  const id = creatureTabId(creatureId);
  if (!state.tabs.some((x) => x.id === id)) state.tabs = [...state.tabs, { id, kind: 'creature', name: state.creatures[i].name }];
  state.selectedCreatureIdx = i;
  state.creatureTab = id;
  if (state.ws !== 'creatures') setWorkspace('creatures');
  emit();
}

/** Closes a creature's tab; the one shown gives way to its neighbour (the caller shows that). */
export function closeCreatureTab(id: string): DocTab | null {
  const i = state.tabs.findIndex((x) => x.id === id);
  if (i < 0) return null;
  state.tabs = state.tabs.filter((x) => x.id !== id);
  if (state.creatureTab !== id || state.ws !== 'creatures') {
    if (state.creatureTab === id) state.creatureTab = null;
    emit();
    return null;
  }
  state.creatureTab = null;
  emit();
  // The nearest creature tab takes its place – only in the Creatures workspace (nothing else changes).
  if (state.ws !== 'creatures') return null;
  const creatures = state.tabs.filter((x) => x.kind === 'creature');
  const before = state.tabs.slice(0, i).filter((x) => x.kind === 'creature').length;
  return creatures[Math.min(before, creatures.length - 1)] ?? null;
}

/** The tab of a map open on its own, by its map file (E-32). */
export function mapTabId(mapFile: string): string {
  return `map:${mapFile}`;
}

/** What an open document keeps while another tab is shown: its files, its undo history and its unsaved state. */
interface Session {
  scenePath: string | null;
  sceneName: string;
  mapResource: string;
  mapFile: string;
  mapFileName: string;
  imageUrl: string | null;
  sceneDoc: SceneOverride | null;
  mapDoc: MapSidecar | null;
  round: number;
  turn: number;
  editStart: boolean;
  history: History<Snapshot>;
  dirty: boolean;
  effectRuns: Record<string, number>;
  interiorAsks: { id: string; name: string }[];
  /** Where the TV is centred on this scene's map (the other table settings belong to the TV). */
  center: { x: number; y: number };
  /** The layer its undo history was recorded in: shown in another one, the history starts anew. */
  layer: ViewLayer;
}

const sessions = new Map<string, Session>();
/** The maps of open scenes by resource: scenes on the same map share its latest edits. */
const openMaps = new Map<string, MapSidecar>();

/** Puts the scene shown away into its tab (its view becomes its files again). */
function stashSession(): void {
  if (!state.activeTab) return;
  dropCalibration();
  commitView();
  if (state.mapDoc) openMaps.set(state.mapFile, state.mapDoc);
  sessions.set(state.activeTab, {
    scenePath: state.scenePath, sceneName: state.sceneName, mapResource: state.mapResource, mapFile: state.mapFile, mapFileName: state.mapFileName, imageUrl: state.scene.map.imageUrl,
    sceneDoc: state.sceneDoc, mapDoc: state.mapDoc, round: state.round, turn: state.turn, editStart: state.editStart, history, dirty: state.dirty,
    effectRuns: state.effectRuns, interiorAsks: state.interiorAsks, center: { x: state.scene.table.centerX, y: state.scene.table.centerY }, layer: state.layer,
  });
  if (state.dirty) {
    const id = state.activeTab;
    state.tabs = state.tabs.map((x) => (x.id === id ? { ...x, unsaved: true } : x));
  }
}

/** The open documents put away with changes not saved yet: their files to write (E-30). */
export function unsavedSessions(): { id: string; mapFile: string; mapDoc: MapSidecar | null; scenePath: string | null; sceneDoc: SceneOverride | null }[] {
  return [...sessions.entries()].filter(([, s]) => s.dirty).map(([id, s]) => ({ id, mapFile: s.mapFile, mapDoc: openMaps.get(s.mapFile) ?? s.mapDoc, scenePath: s.scenePath, sceneDoc: s.sceneDoc }));
}

/** A document put away was saved. */
export function sessionSaved(id: string): void {
  const s = sessions.get(id);
  if (s) s.dirty = false;
  state.tabs = state.tabs.map((x) => (x.id === id && x.unsaved ? { id: x.id, kind: x.kind, name: x.name } : x));
}

/** The newest state of map file `mapFile` among the open documents (the one shown first), if one is open. */
export function latestMap(mapFile: string): MapSidecar | null {
  if (mapFile === state.mapFile && state.mapDoc) {
    commitView();
    return state.mapDoc;
  }
  return openMaps.get(mapFile) ?? null;
}

/** Whether a document is open in a tab (shown or not), by tab id. */
export function isSceneOpen(tabId: string): boolean {
  return state.tabs.some((x) => x.id === tabId);
}

/**
 * Shows the open document of tab `tabId` (put away by `stashSession`), in the current workspace's
 * layer; a map on its own always in the Map Forge (E-30).
 */
export function activateSession(tabId: string): boolean {
  const s = sessions.get(tabId);
  if (!s || tabId === state.activeTab) return false;
  stashSession();
  sessions.delete(tabId);
  state.activeTab = tabId;
  state.forgeCatalog = false;
  if (!s.scenePath && state.ws !== 'forge') {
    state.ws = 'forge';
    state.areaCommand = null;
    state.wallCommand = null;
    state.wallLineCommand = null;
    state.openingCommand = null;
    state.sourceCommand = null;
    state.terrainCommand = null;
    state.tool = 'select';
  }
  const mapDoc = openMaps.get(s.mapFile) ?? s.mapDoc;
  state.mapDoc = mapDoc;
  state.sceneDoc = s.sceneDoc;
  state.scenePath = s.scenePath;
  state.sceneName = s.sceneName;
  state.mapResource = s.mapResource;
  state.mapFile = s.mapFile;
  state.mapFileName = s.mapFileName;
  state.round = s.round;
  state.turn = s.turn;
  state.editStart = s.editStart;
  state.layer = layerFor(state.ws);
  state.effectRuns = s.effectRuns;
  state.interiorAsks = s.interiorAsks;
  // Undo stays in the layer it was recorded in (as when switching layers): a map edit is not undone in a scene.
  history = s.layer === state.layer ? s.history : new History<Snapshot>(100);
  state.canUndo = history.canUndo;
  state.canRedo = history.canRedo;
  const table = { ...state.scene.table, centerX: s.center.x, centerY: s.center.y };
  // Another tab: the DM works on its map itself first (E-40), with no draft of the tab before.
  state.storey = '';
  dropMapDrafts();
  if (mapDoc) {
    state.scene = sceneFromDocuments(mapDoc, s.sceneDoc, s.imageUrl, table, state.layer);
    state.scene.table = table;
  }
  viewVersion++;
  state.selectedTokenId = null;
  state.selectedZoneId = null;
  state.selectedLightId = null;
  state.selectedSoundId = null;
  state.selectedAssetId = null;
  clearWallEditing();
  recomputeVision();
  layerInside = charactersInTriggers();
  interiorInside = charactersInHouses();
  state.dirty = s.dirty;
  state.tabs = state.tabs.map((x) => (x.id === tabId && x.unsaved ? { id: x.id, kind: x.kind, name: x.name } : x));
  state.sceneVersion++;
  // What was put away unsaved gets saved soon (autosave).
  if (sessions.size && [...sessions.values()].some((x) => x.dirty)) for (const f of dirtyListeners) f();
  emit();
  return true;
}

/**
 * Closes the tab of `scenePath`: a tab in the background is just dropped (it was saved when it was
 * put away); the one shown gives way to its neighbour, or to no scene. The caller saves first.
 */
export function closeSessionTab(tabId: string): void {
  const i = state.tabs.findIndex((x) => x.id === tabId);
  if (i < 0) return;
  state.tabs = state.tabs.filter((x) => x.id !== tabId);
  // The TV's scene closed: the TV is black until another scene is put there.
  if (tabId === state.tvScenePath) setTvScene(null);
  if (state.tvAsk === tabId) state.tvAsk = null;
  if (tabId !== state.activeTab) {
    sessions.delete(tabId);
    emit();
    return;
  }
  // The nearest scene or map takes its place (a creature or asset tab shows no scene).
  const isDoc = (x: DocTab) => x.kind === 'scene' || x.kind === 'map';
  const docs = state.tabs.filter(isDoc);
  const before = state.tabs.slice(0, i).filter(isDoc).length;
  const next = docs[Math.min(before, docs.length - 1)];
  // Nothing of the closed document is kept: activating the next must not put it away again.
  state.activeTab = null;
  state.scenePath = null;
  if (next && activateSession(next.id)) return;
  replaceScene(emptyScene(state.scene.table), { resource: '', fileName: '', scenePath: null, sceneName: '' });
}

/** All tabs closed (the campaign closes). */
export function clearTabs(): void {
  sessions.clear();
  openMaps.clear();
  state.tabs = [];
  state.activeTab = null;
  state.creatureTab = null;
  state.assetTab = null;
  // Asset drafts belong to the campaign's tabs.
  state.vault.editor = null;
  state.vault.drafts = {};
  state.tvScenePath = null;
  state.tvAsk = null;
  state.nextTransition = null;
}

/**
 * Puts scene `scenePath` on the TV (an open tab), or none (black). The TV changes with the new
 * map's transition, or the one chosen for this change (E-38); from black it fades in, to none out.
 * `fromBlack`: the TV was black until now (released with this scene).
 */
export function setTvScene(scenePath: string | null, fromBlack = false): void {
  if (scenePath && !isSceneOpen(scenePath)) return;
  const before = state.tvScenePath;
  // Fading out to nothing goes as the map leaving says.
  const leaving = tvTransition();
  state.tvScenePath = scenePath;
  state.tvAsk = null;
  snapshotTvMap();
  if (scenePath !== before || fromBlack) {
    if (!scenePath) cutTv('out', leaving);
    else if (!before || fromBlack) cutTv('in');
    else cutTv(state.nextTransition ?? tvTransition().kind);
    state.nextTransition = null;
  }
  emit();
}

/** The TV, black until now, fades in on the scene it has (E-38) – its map stays as the TV has it (E-30). */
export function fadeTvIn(): void {
  cutTv('in');
  emit();
}

/** The transition of the TV scene's map (E-38), or the default. */
function tvTransition(): Transition {
  return tvView()?.scene.map.transition ?? DEFAULT_TRANSITION;
}

/**
 * The TV changes its picture: `play` (a cut: at once) for as long as `t` – the TV scene's map –
 * says. A fade chosen for this change only also plays on a map that cuts, at the default length.
 */
function cutTv(play: TransitionPlay, t: Transition = tvTransition()): void {
  const seconds = t.kind === 'cut' ? (play === 'fade' || play === 'black' ? DEFAULT_TRANSITION.seconds : 0) : t.seconds;
  const ms = play === 'cut' ? 0 : Math.round(seconds * 1000);
  state.tvCut = { n: state.tvCut.n + 1, play: ms === 0 ? 'cut' : play, ms };
}

/** The transition of the next change of scene only (E-38); null: the new map's. */
export function setNextTransition(kind: TransitionKind | null): void {
  state.nextTransition = kind;
  emit();
}

/** The map the TV shows (E-30): the TV scene's map as when it went there or was last taken over. */
let tvMap: MapSidecar | null = null;

/** The map file of the TV's scene. */
function tvMapFile(): string | null {
  if (!state.tvScenePath) return null;
  if (state.tvScenePath === state.scenePath) return state.mapFile;
  return sessions.get(state.tvScenePath)?.mapFile ?? null;
}

/** The latest map of an open scene: as being edited if it is shown (its own tab or a tab of the same map). */
function currentMapOf(scenePath: string): MapSidecar | null {
  const file = scenePath === state.scenePath ? state.mapFile : sessions.get(scenePath)?.mapFile;
  if (!file) return null;
  if (file === state.mapFile && state.mapDoc) return state.layer === 'map' ? mapSidecarFromScene(state.scene, state.mapResource, 'map', state.mapDoc) : state.mapDoc;
  const s = sessions.get(scenePath);
  return s ? (openMaps.get(s.mapFile) ?? s.mapDoc) : null;
}

/** The TV takes its scene's map as it is now. */
function snapshotTvMap(): void {
  const map = state.tvScenePath ? currentMapOf(state.tvScenePath) : null;
  tvMap = map ? structuredClone(map) : null;
  // Its terrain is held with it: the TV shows it until the next "on the TV" too.
  const file = tvMapFile();
  tvTerrain = file ? terrainOf(file) : null;
  tvMapVersion++;
  state.tvMapPending = false;
  tvCache = null;
  backgroundTv = null;
}

/** Counts the maps the TV took over: what is drawn from them is rebuilt then. */
let tvMapVersion = 0;

/** "On the TV": the changes of the TV scene's map go there (E-30). */
export function applyMapToTv(): void {
  if (!state.tvMapPending) return;
  snapshotTvMap();
  log('log.mapToTv');
  emit();
}

/** The DM's answer to "this scene on the TV?". */
export function answerTvAsk(yes: boolean): void {
  if (yes && state.tvAsk) setTvScene(state.tvAsk);
  state.tvAsk = null;
  emit();
}

/** The scene the soundboard plays (E-30): the TV's, else – with nothing on the TV – the scene shown. */
export function soundScene(): string | null {
  return state.tvScenePath ?? state.scenePath;
}

/** The scene file of an open scene, shown or in its tab. */
export function openSceneDoc(scenePath: string): SceneOverride | null {
  if (scenePath === state.scenePath) return state.sceneDoc;
  return sessions.get(scenePath)?.sceneDoc ?? null;
}


/* ---------- Workspace & tools ---------- */

/** The Map Forge edits the map; every other workspace the scene (E-16). */
export function layerFor(ws: WorkspaceId): ViewLayer {
  if (ws === 'forge') return 'map';
  return ws === 'play' && state.editStart ? 'start' : 'scene';
}

/** The ambience playing now, as a scene file stores it. */
function playingAmbience(): { path: string; volume: number }[] {
  return state.soundboard.ambience.filter((a) => a.playing).map((a) => ({ path: a.id, volume: a.volume }));
}

/**
 * Takes what the view shows into the document of its layer: the map, the scene's play state, or
 * its start state. The ambience playing belongs to the start while "edit start state" is on,
 * else to the play state.
 */
export function commitView(): void {
  if (!state.mapDoc) return;
  const { map, ov } = docsFromView();
  if (state.sceneDoc) state.sceneDoc = ov;
  state.mapDoc = map;
}

/**
 * The files for what the view shows, as saving writes them – the map's and the scene's; undo
 * snapshots are taken the same way. A view without a scene file gives one from the view alone.
 */
function docsFromView(): { map: MapSidecar; ov: SceneOverride | null } {
  // A grid being calibrated is only a preview until OK.
  const cal = state.calibration;
  const s = cal ? { ...state.scene, map: { ...state.scene.map, grid: cal.before } } : state.scene;
  const map = mapSidecarFromScene(s, state.mapResource, state.layer, state.mapDoc);
  const doc = state.sceneDoc;
  // The soundboard plays the TV's scene (E-30): another scene shown keeps its own ambience.
  const live = state.scenePath !== null && state.scenePath === soundScene();
  if (state.layer !== 'map') {
    const fromView = sceneOverrideFromScene(s, state.sceneName, state.mapFile, { round: state.round, turn: state.turn }, map, previousLayer(doc));
    if (!doc) return { map, ov: fromView };
    if (state.layer === 'start') return { map, ov: commitStart(doc, fromView, live ? playingAmbience() : startOf(doc).ambience) };
    return { map, ov: { ...fromView, ambience: state.editStart || !live ? doc.ambience : playingAmbience(), ...(doc.start ? { start: doc.start } : {}) } };
  }
  if (!doc) return { map, ov: null };
  if (!live) return { map, ov: doc };
  return { map, ov: state.editStart ? { ...doc, start: { ...startOf(doc), ambience: playingAmbience() } } : { ...doc, ambience: playingAmbience() } };
}

/** Builds the view of the current layer from the documents (after a reset, a new start …). */
export function refreshView(): void {
  if (!state.mapDoc) return;
  viewVersion++;
  const table = state.scene.table;
  state.scene = sceneFromDocuments(state.mapDoc, state.sceneDoc, state.scene.map.imageUrl, table, state.layer, state.storey);
  state.scene.table = table;
  if (state.sceneDoc && state.layer === 'scene') {
    state.round = state.sceneDoc.combat.round;
    state.turn = state.sceneDoc.combat.turn;
  }
  state.selectedTokenId = null;
  state.selectedZoneId = null;
  state.selectedLightId = null;
  state.selectedSoundId = null;
  state.selectedStairId = null;
  state.selectedEntrance = null;
  // Another storey or view: open questions about stairs are moot (E-44).
  state.stairAsks = [];
  state.sceneAsks = [];
  clearWallEditing();
  recomputeVision();
}

/** Shows another layer: the map alone (Map Forge), the scene's play state, or its start state. */
export function showLayer(layer: ViewLayer): void {
  if (layer === state.layer) return;
  dropCalibration();
  commitView();
  state.layer = layer;
  viewVersion++;
  if (!state.mapDoc) return;
  const table = state.scene.table;
  state.scene = sceneFromDocuments(state.mapDoc, state.sceneDoc, state.scene.map.imageUrl, table, layer, state.storey);
  state.scene.table = table;
  state.selectedTokenId = null;
  state.selectedZoneId = null;
  state.selectedLightId = null;
  state.selectedSoundId = null;
  clearWallEditing();
  recomputeVision();
  layerInside = charactersInTriggers();
  interiorInside = charactersInHouses();
  state.interiorAsks = [];
  state.stairAsks = [];
  state.sceneAsks = [];
  state.selectedStairId = null;
  state.selectedEntrance = null;
  clearHistory();
}

/** Drafts and checks of the Map Forge that belong to the map shown (DC-022, DC-025). */
function dropMapDrafts(): void {
  state.lookCommand = null;
  state.leakCheck = null;
}

export function setWorkspace(ws: WorkspaceId): void {
  if (ws !== state.ws) dropMapDrafts();
  // The Map Forge or the Orchestrator was the last place for scenes and maps (tabs go back there).
  if (ws === 'forge' || ws === 'play') state.sceneWs = ws;
  // A map on its own is edited in the Map Forge only (E-30): the Orchestrator shows a scene – the
  // TV's, else the last scene tab.
  const tab = state.tabs.find((x) => x.id === state.activeTab);
  if (ws === 'play' && tab?.kind === 'map') {
    const scene = state.tabs.find((x) => x.id === state.tvScenePath) ?? [...state.tabs].reverse().find((x) => x.kind === 'scene');
    state.ws = ws;
    state.areaCommand = null;
    state.wallCommand = null;
    state.wallLineCommand = null;
    state.openingCommand = null;
    state.sourceCommand = null;
    state.terrainCommand = null;
    state.tool = 'select';
    if (!(scene && activateSession(scene.id))) {
      // No scene open: nothing to show there; the map stays in its tab.
      replaceScene(emptyScene(state.scene.table), { resource: '', fileName: '', scenePath: null, sceneName: '' });
    }
    emit();
    return;
  }
  state.ws = ws;
  state.areaCommand = null;
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  state.tool = 'select';
  // Placing goes on in the Map Forge and the Orchestrator only (DC-116).
  if (ws !== 'forge' && ws !== 'play') state.placing = null;
  // The Map Forge without a map or scene open shows the map catalog (E-32).
  if (ws === 'forge' && !state.activeTab) state.forgeCatalog = true;
  showLayer(layerFor(ws));
  emit();
}

export function setTool(tool: ToolId): void {
  // Another tool ends the placing mode (DC-116); a map open behind the catalog comes to the front.
  state.placing = null;
  if (state.forgeCatalog && state.activeTab) state.forgeCatalog = false;
  // One command at a time: another tool ends "create area" and "draw walls".
  if (tool !== 'area') state.areaCommand = null;
  if (tool !== 'wall') state.wallCommand = null;
  if (tool !== 'wall-line') state.wallLineCommand = null;
  if (tool !== 'opening') state.openingCommand = null;
  if (tool !== 'source') state.sourceCommand = null;
  if (tool !== 'water-body') state.selectedWater = null;
  if (tool !== 'path') {
    state.pathCommand = null;
    state.selectedPath = null;
  }
  if (tool !== 'crossing') {
    state.crossingCommand = null;
    state.selectedCrossing = null;
  }
  if (tool !== 'selection') state.selectionCommand = null;
  if (tool !== 'paste') state.pasteCommand = null;
  if (tool !== 'detail') {
    state.detailCommand = null;
    state.selectedScatter = null;
  }
  if (tool !== 'terrain') endTerrainCommand();
  if (tool !== 'calibrate') dropCalibration();
  state.tool = tool;
  emit();
}

export function toggle(key: 'snap' | 'showGrid' | 'viewAsPlayer' | 'dmSeeThrough' | 'roofsSeeThrough' | 'moveLock'): void {
  state[key] = !state[key];
  emit();
}

export function setFogOption(key: 'memoryOpacity' | 'brushCells', v: number): void {
  state[key] = v;
  emit();
}

/** Device fog settings, stored like in Dungeon-Manager (`dm.fog.*` keys in local storage). */
export function setFogLook(patch: Partial<FogLook>): void {
  const st = typeof localStorage === 'undefined' ? undefined : localStorage;
  if (patch.softEdges !== undefined) saveSoftEdges(st, patch.softEdges);
  if (patch.fadeSeconds !== undefined) saveFadeSeconds(st, patch.fadeSeconds);
  if (patch.quality !== undefined) saveFogQuality(st, patch.quality as FogQuality);
  if (patch.edge !== undefined) saveFogEdge(st, patch.edge);
  if (patch.motion !== undefined) saveFogMotion(st, patch.motion);
  if (patch.speed !== undefined) saveFogSpeed(st, patch.speed);
  if (patch.coverFrom !== undefined) saveCoverFrom(st, patch.coverFrom as CoverFrom);
  state.fogLook = readFogLook(st);
  emit();
}

export function toggleDmFog(): void {
  state.dmFogHidden = !state.dmFogHidden;
  emit();
}

/* ---------- Scene edits ---------- */

let lastRemember = 0;
/**
 * Recomputes token sight. What players see becomes memory fog once they leave it; the union is
 * throttled while dragging and always done for a final position.
 */
let visionCost = 0;
let visionAt = 0;

export function recomputeVision(final = true): void {
  // While dragging, a slow computation (many masks) runs less often; the final position always.
  if (!final && Date.now() - visionAt < visionCost * 2) return;
  const started = performance.now();
  const extras = assetExtras(state.scene);
  const seen = withAssetDoors(state.scene, ownTerrain());
  state.vision = updateVision(seen, extras);
  state.visible = visiblePolygons(state.vision);
  state.lights = litSources(seen, extras);
  visionCost = performance.now() - started;
  visionAt = Date.now();
  const now = Date.now();
  if (final || now - lastRemember > 150) {
    state.scene.fog = rememberSeen(state.scene.fog, state.visible);
    lastRemember = now;
  }
  state.fogQuick = true;
}

export function snapPoint(p: Point): Point {
  return state.snap ? snapToCell(state.scene.map.grid, p) : p;
}

export function moveToken(id: string, p: Point, final: boolean): void {
  const t = state.scene.tokens.find((x) => x.id === id);
  if (!t) return;
  const q = final ? snapPoint(p) : p;
  t.x = q.x;
  t.y = q.y;
  if (t.kind === 'pc') recomputeVision(final);
  // A character that stepped into or out of a trigger area switches its layer (E-28).
  if (final && t.kind === 'pc') applyLayerTriggers();
  // Likewise a house with an interior (E-29).
  if (final && t.kind === 'pc') applyInteriorTriggers();
  // Set down on stairs in a scene (E-44): the DM is asked whether it goes to the other storey.
  if (final) askStairs(t);
  emit();
}

/** A figure set down on stairs asks the DM (E-44); off them again, the question goes. */
function askStairs(t: Token): void {
  if (state.layer === 'map') return;
  state.stairAsks = state.stairAsks.filter((a) => a.tokenId !== t.id);
  state.sceneAsks = state.sceneAsks.filter((a) => a.tokenId !== t.id);
  // Stairs leading on to another scene or map (A.8): a player character there offers the change.
  const link = t.kind === 'pc' ? stairLink(t) : null;
  if (link) {
    state.sceneAsks = [...state.sceneAsks, { tokenId: t.id, name: t.name, ...link }];
    return;
  }
  const to = passageTo(t);
  if (to === null) return;
  const toName = to ? (state.scene.map.storeys?.find((s) => s.id === to)?.name ?? to) : '';
  state.stairAsks = [...state.stairAsks, { tokenId: t.id, name: t.name, to, toName }];
}

/**
 * The DM's answer for a figure on stairs (E-44): yes puts it on the other storey; with all player
 * characters there now, the TV follows them there (with its transition).
 */
export function answerStairAsk(tokenId: string, yes: boolean): void {
  const ask = state.stairAsks.find((a) => a.tokenId === tokenId);
  state.stairAsks = state.stairAsks.filter((a) => a.tokenId !== tokenId);
  // Only while it still stands: the figure here, on stairs leading there (not removed, undone, moved off).
  if (!ask || !yes || !stairAskStands(ask)) {
    emit();
    return;
  }
  const t = state.scene.tokens.find((x) => x.id === tokenId)!;
  // One undoable step: the figure over, and the TV after it.
  checkpoint();
  putOnStorey(tokenId, ask.to);
  log('log.tookStairs', { name: ask.name });
  // The TV follows the player characters (not other figures): when all of them are there now.
  const pcs = [...state.scene.tokens, ...(state.scene.offStoreyTokens ?? [])].filter((x) => x.kind === 'pc');
  const allThere = t.kind === 'pc' && pcs.length > 0 && pcs.every((x) => (x.storey ?? '') === ask.to);
  if (allThere && state.scenePath && state.scenePath === state.tvScenePath && (state.scene.tvStorey ?? '') !== ask.to) {
    const from = state.scene.tvStorey ?? '';
    if (ask.to) state.scene.tvStorey = ask.to;
    else delete state.scene.tvStorey;
    if (state.layer === 'scene') cutTvStorey(from, ask.to);
    else state.nextTransition = null;
  }
  markDirty();
  recomputeVision();
  emit();
}

/** Whether a question about stairs still stands: its figure on this storey, on stairs leading there. */
function stairAskStands(a: { tokenId: string; to: string }): boolean {
  const t = state.scene.tokens.find((x) => x.id === a.tokenId);
  if (!t) return false;
  if (a.to && !state.scene.map.storeys?.some((s) => s.id === a.to)) return false;
  return passageTo(t) === a.to;
}

/** Where the stairs at `p` lead on to (A.8): the scene this scene names for them, else their map; none: nowhere beyond this map. */
function stairLink(p: Point): { stair: string; scene?: string; map?: string } | null {
  const stair = stairAt(state.scene.map.stairs ?? [], state.scene.map.storey ?? '', p);
  if (!stair) return null;
  const scene = state.scene.stairScenes[stair.id];
  if (scene) return { stair: stair.id, scene };
  return stair.toMap ? { stair: stair.id, map: stair.toMap } : null;
}

/** Drops the offer for figure `tokenId` (it stays here). */
export function dismissSceneAsk(tokenId: string): void {
  state.sceneAsks = state.sceneAsks.filter((a) => a.tokenId !== tokenId);
  emit();
}

/** Takes the offer for figure `tokenId` off the list and returns it, if it still stands (the figure on those stairs). */
export function takeSceneAsk(tokenId: string): AppState['sceneAsks'][number] | null {
  const ask = state.sceneAsks.find((a) => a.tokenId === tokenId) ?? null;
  state.sceneAsks = state.sceneAsks.filter((a) => a.tokenId !== tokenId);
  const t = state.scene.tokens.find((x) => x.id === tokenId);
  const now = t ? stairLink(t) : null;
  emit();
  return ask && now && now.stair === ask.stair && now.scene === ask.scene && now.map === ask.map ? ask : null;
}

/** The scene stair `id` leads on to in this scene (A.8; null: none, the stair's map counts). One undoable step. */
export function setStairScene(id: string, scenePath: string | null): void {
  // A link is the scene's, not its start state's: set in play only.
  if (state.layer !== 'scene' || !state.scene.map.stairs?.some((s) => s.id === id) || (state.scene.stairScenes[id] ?? null) === scenePath) return;
  checkpoint();
  const { [id]: _was, ...rest } = state.scene.stairScenes;
  state.scene.stairScenes = scenePath ? { ...rest, [id]: scenePath } : rest;
  markDirty();
  emit();
}

/**
 * Where a figure at `p` on the storey shown may go (E-44, A.8): along the stairs it stands on, or
 * through the entrance of an underground – down from the map itself, up from the underground – a
 * secret one only once found. Null: nowhere.
 */
function passageTo(p: Point): string | null {
  const here = state.scene.map.storey ?? '';
  const stair = stairAt(state.scene.map.stairs ?? [], here, p);
  if (stair) return otherEnd(stair, here);
  const hit = entrancesHere().find(({ e }) => isInside([e.area], [p.x, p.y]) && (!e.secret || entranceFound(e.id)));
  return hit ? (here ? '' : hit.ug.storey) : null;
}

/* ---------- Entrances to an underground (E-62, A.8, DC-129e) ---------- */

/** The entrances on the storey shown, each with its underground: all on the map itself, its own on an underground. */
function entrancesHere(): { ug: Underground; e: Underground['entrances'][number] }[] {
  const m = state.scene.map;
  const here = m.storey ?? '';
  return (m.intent?.undergrounds ?? [])
    .filter((ug) => undergroundNow(ug.storey) && (here === '' || ug.storey === here))
    .flatMap((ug) => ug.entrances.map((e) => ({ ug, e })));
}

/** Whether the secret entrance `id` has been found in this scene (its state, like a secret door's). */
function entranceFound(id: string): boolean {
  return !!state.scene.openingsOpen[`${id}:found`];
}

/** The entrance under `p` on the storey shown, if any. */
export function entranceUnder(p: Point): string | null {
  return entrancesHere().find(({ e }) => isInside([e.area], [p.x, p.y]))?.e.id ?? null;
}

/** What the DM's overlay marks of the entrances on the storey shown: where, whether secret and found, selected, and where they lead. */
export function entranceMarks(): { id: string; area: Polygon; secret: boolean; found: boolean; selected: boolean; down: boolean }[] {
  const down = !state.scene.map.storey;
  return entrancesHere().map(({ e }) => ({ id: e.id, area: e.area, secret: e.secret, found: entranceFound(e.id), selected: e.id === state.selectedEntrance, down }));
}

/**
 * A new entrance over whole cells `rect` (Map Forge): to the underground worked on, or – on the map
 * itself – to the one whose carved rooms lie under it (else the first). One undoable step.
 */
export function addEntrance(rect: { x: number; y: number; w: number; h: number }): string | null {
  const m = state.scene.map;
  const here = m.storey ?? '';
  if (state.layer !== 'map' || (here && !undergroundNow(here))) return null;
  const all = (m.intent?.undergrounds ?? []).filter((u) => undergroundNow(u.storey));
  if (!all.length) {
    log('log.entranceNeedsUnderground');
    emit();
    return null;
  }
  const mid = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const t = ownTerrain();
  const under = (u: Underground) => {
    const sc = { ...state.scene, map: { ...m, storey: u.storey } };
    return !!t && isInside([...storeyHollows(sc, shownTerrain(sc, t), false)], [mid.x, mid.y]);
  };
  const ug = here ? all.find((u) => u.storey === here)! : (all.find(under) ?? all[0]!);
  checkpoint();
  const id = freshId('en');
  const area = rectPolygon(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
  m.intent = { ...m.intent, undergrounds: (m.intent?.undergrounds ?? []).map((u) => (u.id === ug.id ? { ...u, entrances: [...u.entrances, { id, x: mid.x, y: mid.y, area, secret: false }] } : u)) };
  state.selectedEntrance = id;
  markDirty();
  emit();
  return id;
}

export function selectEntrance(id: string | null): void {
  state.selectedEntrance = id;
  if (id) {
    state.selectedStairId = null;
    state.selectedLightId = null;
    state.selectedTokenId = null;
    state.selectedWallIds = [];
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedRoom = null;
    state.selectedZoneId = null;
    state.selectedAssetId = null;
    state.selectedSoundId = null;
  }
  emit();
}

/** The entrance `id` with its underground. */
export function entranceOf(id: string): { ug: Underground; e: Underground['entrances'][number]; found: boolean } | null {
  for (const ug of state.scene.map.intent?.undergrounds ?? []) {
    const e = ug.entrances.find((x) => x.id === id);
    if (e) return { ug, e, found: entranceFound(id) };
  }
  return null;
}

/** Makes the entrance `id` secret or not, or leads it to another underground (Map Forge). One undoable step. */
export function updateEntrance(id: string, patch: { secret?: boolean; underground?: string }): void {
  const m = state.scene.map;
  const hit = entranceOf(id);
  if (state.layer !== 'map' || !hit) return;
  const target = patch.underground ?? hit.ug.id;
  if (!(m.intent?.undergrounds ?? []).some((u) => u.id === target)) return;
  checkpoint();
  const e = { ...hit.e, ...(patch.secret !== undefined ? { secret: patch.secret } : {}) };
  m.intent = {
    ...m.intent,
    undergrounds: (m.intent?.undergrounds ?? []).map((u) => {
      const rest = u.entrances.filter((x) => x.id !== id);
      return { ...u, entrances: u.id === target ? [...rest, e] : rest };
    }),
  };
  markDirty();
  emit();
}

export function removeEntrance(id: string): void {
  const m = state.scene.map;
  if (state.layer !== 'map' || !entranceOf(id)) return;
  checkpoint();
  m.intent = { ...m.intent, undergrounds: (m.intent?.undergrounds ?? []).map((u) => ({ ...u, entrances: u.entrances.filter((x) => x.id !== id) })) };
  if (state.selectedEntrance === id) state.selectedEntrance = null;
  markDirty();
  emit();
}

/** A secret entrance found in play, or hidden again (scene state, like a secret door's). One undoable step. */
export function setEntranceFound(id: string, found: boolean): void {
  const hit = entranceOf(id);
  if (state.layer === 'map' || !hit?.e.secret || hit.found === found) return;
  checkpoint();
  const { [`${id}:found`]: _was, ...rest } = state.scene.openingsOpen;
  state.scene.openingsOpen = found ? { ...rest, [`${id}:found`]: true } : rest;
  if (found) log('log.entranceFound');
  markDirty();
  emit();
}

export function toggleDoor(id: string): void {
  if (assetDoors(state.scene).some((d) => d.id === id)) {
    // An asset's door (E-29): scene state.
    checkpoint();
    const open = !state.scene.assetDoorsOpen[id];
    state.scene.assetDoorsOpen = { ...state.scene.assetDoorsOpen, [id]: open };
    log(open ? 'log.doorOpened' : 'log.doorClosed');
    recomputeVision();
    emit();
    return;
  }
  const w = state.scene.walls.find((x) => x.id === id);
  if (!w || (w.kind !== 'door' && w.kind !== 'secret-door')) return;
  checkpoint();
  w.open = !w.open;
  log(w.open ? 'log.doorOpened' : 'log.doorClosed');
  recomputeVision();
  emit();
}

/* ---------- "Draw walls" command and editing walls (DC-014) ---------- */

/** The running "draw walls" command: options and the walls drawn so far (not saved yet). */
export interface WallCommand {
  kind: WallKind;
  /** Each click continues from the last point; off: two clicks per piece. */
  chain: boolean;
  /** Cliffs: saved the other way round, so the upper side is right of the drawing direction. */
  flip: boolean;
  /** Drawn pieces; they get their ids on OK. */
  walls: Omit<Wall, 'id'>[];
  /** Where the next piece starts, if one was begun. */
  start: Point | null;
}

/** Walls, windows and cliffs run on; doors are placed one by one. */
function chainsByDefault(kind: WallKind): boolean {
  return kind === 'wall' || kind === 'window' || kind === 'cliff';
}

function reversed<T extends Pick<Wall, 'x1' | 'y1' | 'x2' | 'y2'>>(w: T): T {
  return { ...w, x1: w.x2, y1: w.y2, x2: w.x1, y2: w.y1 };
}

/** A different scene or layer is shown: running Map Forge commands and the wall selection end. */
function clearWallEditing(): void {
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  state.selectedWallIds = [];
  state.selectedWallLine = null;
  state.selectedOpening = null;
  state.selectedRoom = null;
  state.selectedAssetId = null;
  state.calibration = null;
}

/* ---------- The terrain tool "Stufe" (E-87) ---------- */

export type TerrainPreview = 'live' | 'outline';
/** The terrain tools: steps, ground classes, biomes, filling ground, fine height, slopes (E-87 – E-89) and rock: carving, filling, rooms (E-92). */
export type TerrainTool = 'step' | 'ground' | 'biome' | 'fill' | 'relief' | 'slope' | 'carve' | 'rockFill' | 'room' | 'water';

export interface TerrainCommand {
  /** Which terrain tool (E-87, E-88): steps, ground classes, biomes, or filling ground. */
  tool: TerrainTool;
  mode: StepMode;
  shape: BrushShape;
  /** Brush size in cells (round: diameter; square: side). */
  sizeCells: number;
  /** The ground class painted or filled. */
  groundClass: GroundClass;
  /** The biome painted. */
  biome: TerrainBiome;
  /** How strongly a stroke paints (0…1). */
  strength: number;
  /** Share of the brush's radius that fades out (0…1). */
  softness: number;
  /** How different ground filling still takes (0…1). */
  tolerance: number;
  /** What "Feinhöhe" does (E-89). */
  reliefMode: ReliefMode;
  /** Raise, lower, roughen: by how many ft where the brush is full. */
  amountFt: number;
  /** The step "set" sets. */
  picked: number;
  /** The style rock is carved in (E-92): a cave or built walls. */
  rockStyle: RockStyle;
  /** The shape the room tool cuts. */
  roomShape: RoomShape;
  /** The next click on the map picks `picked` from the ground there. */
  picking: boolean;
  /** The terrain when the command started: Cancel goes back to it. */
  readonly before: TerrainState | null;
}

const TERRAIN_PREVIEW_KEY = 'dc.terrain.preview';

function readTerrainPreview(): TerrainPreview {
  try {
    return localStorage.getItem(TERRAIN_PREVIEW_KEY) === 'outline' ? 'outline' : 'live';
  } catch {
    return 'live';
  }
}

/** Whether painting shows the cliffs as they grow or an outline until let go – stored on this device. */
export function setTerrainPreview(preview: TerrainPreview): void {
  state.terrainPreview = preview;
  try {
    localStorage.setItem(TERRAIN_PREVIEW_KEY, preview);
  } catch {
    // Without storage it holds until the app closes.
  }
  emit();
}

/** Whether the terrain tools can work here: a map in the Map Forge – drawn or a picture (E-60, E-90) – its terrain readable (E-87). */
export function terrainEditable(): boolean {
  return state.layer === 'map' && !!state.mapFile && !terrainBroken(state.mapFile);
}

type TerrainOptions = Omit<TerrainCommand, 'tool' | 'picking' | 'before'>;
const TERRAIN_OPTION_KEYS = ['mode', 'shape', 'sizeCells', 'picked', 'groundClass', 'biome', 'strength', 'softness', 'tolerance', 'reliefMode', 'amountFt', 'rockStyle', 'roomShape'] as const;
let lastTerrainOptions: TerrainOptions = { mode: 'raise', shape: 'round', sizeCells: 2, picked: 1, groundClass: 'grass', biome: 'temperate', strength: 1, softness: 0.5, tolerance: 0.2, reliefMode: 'raise', amountFt: 3, rockStyle: 'built', roomShape: 'rect' };

/** Starts a terrain tool (one command at a time: another tool ends it). */
export function startTerrainCommand(tool: TerrainTool = 'step'): void {
  if (!terrainEditable()) {
    if (state.mapFile && terrainBroken(state.mapFile)) log('log.terrainReadOnly');
    return;
  }
  stroke = null;
  roomCorners = null;
  // Another terrain tool while one runs: the strokes so far stay, Cancel still goes back to before them.
  const before = state.terrainCommand ? state.terrainCommand.before : ownTerrain();
  state.terrainCommand = { ...lastTerrainOptions, tool, picking: false, before };
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.areaCommand = null;
  dropCalibration();
  state.tool = 'terrain';
  emit();
}

export function updateTerrainCommand(patch: Partial<Omit<TerrainCommand, 'tool' | 'before'>>): void {
  const c = state.terrainCommand;
  if (!c) return;
  const next = { ...c, ...patch };
  state.terrainCommand = next;
  lastTerrainOptions = Object.fromEntries(TERRAIN_OPTION_KEYS.map((k) => [k, next[k]])) as TerrainOptions;
  emit();
}

/** The biome of the ground at map point `p` (the palette's first where none is painted). */
export function terrainBiomeAt(p: Point): TerrainBiome {
  const sc = state.scene;
  const t = ownTerrain();
  const palette = t?.biomePalette ?? [defaultTerrainBiome(sc.map.mapType, sc.map.biome)];
  if (!t) return palette[0]!;
  const c = toCellSpace(sc.map.grid, p);
  const w = biomeWeightsAt(t, sc.map.storey ?? 'map', Math.floor(c.x), Math.floor(c.y));
  return palette[w.indexOf(Math.max(...w))] ?? palette[0]!;
}

/** The pointer moved over the map with a ground tool: the palette follows the biome there. */
export function hoverTerrainBiome(p: Point): void {
  const biome = terrainBiomeAt(p);
  if (biome === state.terrainHover) return;
  state.terrainHover = biome;
  emit();
}

/** The map's biomes (its terrain's palette; the default one before anything is painted). */
export function terrainPalette(): readonly TerrainBiome[] {
  return ownTerrain()?.biomePalette ?? [defaultTerrainBiome(state.scene.map.mapType, state.scene.map.biome)];
}

/** The map's area in support points (filling stays inside it). */
function areaPoints(): { x0: number; y0: number; x1: number; y1: number } {
  const m = state.scene.map;
  const o = m.origin ?? { x: 0, y: 0 };
  const corners = [o, { x: o.x + m.widthPx, y: o.y }, { x: o.x, y: o.y + m.heightPx }, { x: o.x + m.widthPx, y: o.y + m.heightPx }].map((p) => supportPointAt(m.grid, p));
  return { x0: Math.min(...corners.map((c) => c[0])), y0: Math.min(...corners.map((c) => c[1])), x1: Math.max(...corners.map((c) => c[0])), y1: Math.max(...corners.map((c) => c[1])) };
}

export function setHeightLines(on: boolean): void {
  state.heightLines = on;
  emit();
}

const linesMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { grid: string; lines: Point[][] }>();

/** The height lines the DM's view shows (none when switched off or without terrain). */
export function terrainHeightLines(): readonly Point[][] {
  const t = ownTerrain();
  if (!state.heightLines || !t) return [];
  const blocks = shownTerrain(state.scene, t);
  const grid = JSON.stringify(state.scene.map.grid);
  const hit = linesMemo.get(blocks);
  if (hit?.grid === grid) return hit.lines;
  const lines = reliefLines(blocks, state.scene.map.grid);
  linesMemo.set(blocks, { grid, lines });
  return lines;
}

export function setTerrainQuarter(on: boolean): void {
  state.terrainQuarter = on;
  emit();
}

/** OK: the strokes stay (each one a step of undo). */
export function finishTerrainCommand(): void {
  endTerrainCommand();
  if (state.tool === 'terrain') state.tool = 'select';
  emit();
}

/** Cancel: the terrain goes back to how it was when the command started – undoable as one step. */
export function cancelTerrainCommand(): void {
  const c = state.terrainCommand;
  if (c && state.mapFile && ownTerrain() !== c.before) {
    checkpoint();
    setTerrain(state.mapFile, c.before);
    terrainChanged(true);
  }
  finishTerrainCommand();
}

function endTerrainCommand(): void {
  stroke = null;
  roomCorners = null;
  state.terrainCommand = null;
  state.terrainHover = null;
}

/** A stroke being painted: the terrain it started from, the stack and the step it sets. */
let stroke: {
  /** The map it paints: a stroke never outlives its map or its command. */
  readonly mapFile: string;
  /** The terrain before it (null: none yet) and the one it paints on (with a layer chosen: as shown with it on top). */
  readonly before: TerrainState | null;
  readonly base: TerrainState;
  /** The terrain to keep for what was painted on `base` (into the layer chosen, E-96). */
  readonly commit: (next: TerrainState) => TerrainState;
  readonly stack: string;
  readonly startStep: number;
  /** The fine height at its start (ft): "flatten" pulls to it. */
  readonly startRelief: number;
  path: Point[];
  /**
   * What the brush covered so far, with the strongest touch: support points (biome: cells).
   * A lasso works its points out from its path each time.
   */
  covered: Map<string, readonly [number, number, number]>;
  /** Its step of undo is taken with its first change, so a stroke changing nothing leaves none. */
  undoTaken: boolean;
} | null = null;

/** The layer the terrain tools paint in (E-58, E-96): the drawing layer chosen while the map is edited; none: the base. */
function paintLayer(): string | null {
  const id = state.currentLayer;
  // Only with a map file open: without one the TV may be shown the very same scene, and must not get the layer.
  return state.layer === 'map' && !!state.mapFile && id !== BASE_LAYER && state.scene.map.layers.some((l) => l.id === id) ? id : null;
}

/** The name of the layer the terrain tools paint in (E-96); none: they paint the base. */
export function paintLayerName(): string | null {
  const id = paintLayer();
  return id ? (state.scene.map.layers.find((l) => l.id === id)?.name ?? null) : null;
}

/**
 * Where the terrain tools paint (E-58, E-96): on `own`, or with a layer chosen on the terrain as
 * shown with that layer on top – what they change there is kept as the layer's patches.
 */
function paintTarget(own: TerrainState, layer: string | null = paintLayer()): { view: TerrainState; commit: (next: TerrainState) => TerrainState } {
  if (!layer) return { view: own, commit: (next) => next };
  const stack = state.scene.map.storey ?? 'map';
  const view = layerView(own, stack, layer, terrainView(state.scene).activeLayers);
  return { view, commit: (next) => (next === view ? own : writeLayer(own, stack, layer, view, next)) };
}

/** The stroke if it belongs to the command running on the map shown. */
function liveStroke(): NonNullable<typeof stroke> | null {
  return stroke && state.terrainCommand && stroke.mapFile === state.mapFile ? stroke : null;
}

/**
 * A press on the map with "Stufe": with the pipette armed, picks the step there; else starts a
 * stroke (one step of undo) – the step it sets comes from where it starts (plateau logic). True if
 * a stroke started.
 */
export function beginTerrainStroke(p: Point): boolean {
  stroke = null;
  const c = state.terrainCommand;
  if (!c || !terrainEditable() || !state.mapFile) return false;
  const stack = state.scene.map.storey ?? 'map';
  const own = ownTerrain();
  if (c.picking) {
    updateTerrainCommand({ picked: stepAt(own ? paintTarget(own).view : own, stack, state.scene.map.grid, p), picking: false, mode: 'set' });
    return false;
  }
  const { view: base, commit } = paintTarget(own ?? emptyTerrain([defaultTerrainBiome(state.scene.map.mapType, state.scene.map.biome)]));
  if (c.tool === 'fill') {
    // One click, one step of undo: the connected ground of the same mix on the same step (E-88).
    const [x, y] = supportPointAt(state.scene.map.grid, p);
    const points = fillPoints(base, stack, x, y, c.tolerance, areaPoints());
    const next = paintGround(base, stack, points.map(([px, py]) => [px, py, 1] as const), c.groundClass);
    if (next !== base) {
      checkpoint();
      setTerrain(state.mapFile, commit(next));
      terrainChanged(true);
    }
    return false;
  }
  // A polygon room: each press a corner; a double-click or Enter cuts it.
  if (c.tool === 'room' && c.roomShape === 'polygon') {
    const corner = snapLasso(p, state.scene.map.grid, state.terrainQuarter);
    roomCorners = { mapFile: state.mapFile, corners: [...(roomCorners?.mapFile === state.mapFile ? roomCorners.corners : []), corner] };
    emit();
    return false;
  }
  const [sx, sy] = supportPointAt(state.scene.map.grid, p);
  stroke = { mapFile: state.mapFile, before: own, base, commit, stack, startStep: stepAt(base, stack, state.scene.map.grid, p), startRelief: reliefFtAt(base, stack, sx, sy), path: [p], covered: new Map(), undoTaken: false };
  cover(c, stroke, [p]);
  return true;
}

/** Adds what the brush covers along `path` (map px) to the stroke, keeping each place's strongest touch. */
function cover(c: TerrainCommand, s: NonNullable<typeof stroke>, path: readonly Point[]): void {
  const grid = state.scene.map.grid;
  // A lasso and a room are worked out from the path each time.
  if (((c.tool === 'step' || c.tool === 'carve' || c.tool === 'rockFill') && c.shape === 'lasso') || c.tool === 'room') return;
  const touched =
    c.tool === 'ground' || c.tool === 'relief' || c.tool === 'slope' || c.tool === 'water' ? brushWeights(path, c.sizeCells, c.softness, grid)
    : c.tool === 'biome' ? brushCells(path, c.sizeCells, c.softness, grid)
    : brushPoints(path, c.shape === 'square' ? 'square' : 'round', c.sizeCells, grid, state.terrainQuarter).map(([x, y]) => [x, y, 1] as [number, number, number]);
  for (const pt of touched) {
    const key = `${pt[0]},${pt[1]}`;
    const had = s.covered.get(key);
    if (!had || had[2] < pt[2]) s.covered.set(key, pt);
  }
}

/** The stroke's terrain: `base` painted with what it covered, the way its tool paints (null: refused). */
function painted(c: TerrainCommand, s: NonNullable<typeof stroke>, invert: boolean): TerrainState | null {
  const grid = state.scene.map.grid;
  const scaled = [...s.covered.values()].map(([x, y, w]) => [x, y, w * c.strength] as const);
  if (c.tool === 'ground') return paintGround(s.base, s.stack, scaled, invert ? 'auto' : c.groundClass);
  // Water (E-93): painted up to full where the brush is; Alt takes it away.
  if (c.tool === 'water') return paintWater(s.base, s.stack, scaled, invert);
  // Alt takes cells back to the map's first biome.
  if (c.tool === 'biome') return paintBiome(s.base, s.stack, scaled, invert ? s.base.biomePalette[0]! : c.biome);
  // Fine height (E-89): Alt lowers instead of raising and the other way round; strength is the mode's own.
  if (c.tool === 'relief') {
    const mode = invert && c.reliefMode === 'raise' ? 'lower' : invert && c.reliefMode === 'lower' ? 'raise' : c.reliefMode;
    const a = supportPointAt(grid, s.path[0]!);
    const b = supportPointAt(grid, s.path[s.path.length - 1]!);
    // A gradient on level ground falls with Alt instead of rising.
    const amountFt = invert && c.reliefMode === 'gradient' ? -c.amountFt : c.amountFt;
    return paintRelief(s.base, s.stack, [...s.covered.values()], mode, { amountFt, strength: c.strength, startFt: s.startRelief, a, b });
  }
  if (c.tool === 'slope') return paintSlope(s.base, s.stack, scaled, invert);
  // Rock (E-92): carving and filling, Alt the other way round; a room carves its shape (Alt fills it).
  if (c.tool === 'room') return applyRock(s.base, s.stack, roomFromPath(c.roomShape, s.path), invert ? 'fill' : 'carve', c.rockStyle);
  if (c.tool === 'carve' || c.tool === 'rockFill') {
    const pts = c.shape === 'lasso' ? lassoPoints(s.path.map((q) => snapLasso(q, grid, state.terrainQuarter)), grid) : [...s.covered.values()].map(([x, y]) => [x, y] as const);
    return applyRock(s.base, s.stack, pts, (c.tool === 'carve') !== invert ? 'carve' : 'fill', c.rockStyle);
  }
  const points = c.shape === 'lasso' ? lassoPoints(s.path.map((q) => snapLasso(q, grid, state.terrainQuarter)), grid) : [...s.covered.values()].map(([x, y]) => [x, y] as const);
  const mode = invert && c.mode !== 'set' ? (c.mode === 'raise' ? 'lower' : 'raise') : c.mode;
  return applyStroke(s.base, s.stack, points, mode, strokeStep(mode, s.startStep, c.picked));
}

/**
 * The stroke goes on to `p` (`straight`: only from its start to `p`; `invert`: lowering instead
 * of raising and the other way round). Live, the terrain changes at once; with the outline
 * preview only when `final`. Only the new piece of the path is brushed: raising and lowering
 * give the same however often a point is covered.
 */
export function moveTerrainStroke(p: Point, opts: { straight: boolean; invert: boolean }, final: boolean): void {
  const c = state.terrainCommand;
  const s = liveStroke();
  if (!c || !s) return;
  // A gradient always runs straight from A to B.
  // A rectangle or circle room is spanned from where the press began; a lasso or a freehand room follows the pointer even with Shift.
  const spanned = c.tool === 'room' && (c.roomShape === 'rect' || c.roomShape === 'circle');
  const traced = (c.shape === 'lasso' && (c.tool === 'step' || c.tool === 'carve' || c.tool === 'rockFill')) || (c.tool === 'room' && !spanned);
  if (spanned || ((opts.straight || (c.tool === 'relief' && c.reliefMode === 'gradient')) && !traced)) {
    s.path = [s.path[0]!, p];
    s.covered = new Map();
    cover(c, s, s.path);
  } else {
    cover(c, s, [s.path[s.path.length - 1]!, p]);
    s.path.push(p);
  }
  if (final) stroke = null;
  // The outline preview is for steps (their cliffs are what costs); ground and biomes paint at once.
  if (!final && state.terrainPreview === 'outline' && c.tool === 'step') return emit();
  const next = painted(c, s, opts.invert);
  if (!next) {
    // A fifth biome: the palette holds four (E-88).
    stroke = null;
    log('log.biomePaletteFull');
    if (s.undoTaken) {
      setTerrain(s.mapFile, s.before);
      terrainChanged(true);
    }
    return emit();
  }
  // Nothing painted yet and nothing to paint: no change, no step of undo.
  if (next === s.base && !s.undoTaken) return emit();
  if (!s.undoTaken) {
    checkpoint();
    s.undoTaken = true;
  }
  setTerrain(s.mapFile, next === s.base ? s.before : s.commit(next));
  terrainChanged(final);
}

/** The corners of a polygon room being set (map px, snapped), on the map they were set on. */
let roomCorners: { readonly mapFile: string; readonly corners: readonly Point[] } | null = null;

/** The support points a room's path cuts: a rectangle or circle spanned from its first to its last point, a freehand path closed. */
function roomFromPath(shape: RoomShape, path: readonly Point[]): [number, number][] {
  const grid = state.scene.map.grid;
  const a = path[0]!;
  const b = path[path.length - 1]!;
  if (shape === 'rect') return roomPoints('rect', [snapLasso(a, grid, state.terrainQuarter), snapLasso(b, grid, state.terrainQuarter)], grid);
  if (shape === 'circle') return roomPoints('circle', [snapLasso(a, grid, state.terrainQuarter), b], grid);
  return roomPoints('freehand', path, grid);
}

/** The polygon room's corners so far (map px), for the preview; none: not setting one. */
export function roomPolygonCorners(): readonly Point[] | null {
  return roomCorners && state.terrainCommand?.tool === 'room' && roomCorners.mapFile === state.mapFile ? roomCorners.corners : null;
}

/** Cuts the polygon room set so far (`fill`: fills it with rock instead) – one step of undo. */
export function finishRoomPolygon(fill: boolean): void {
  const c = state.terrainCommand;
  const corners = roomPolygonCorners();
  roomCorners = null;
  if (!c || !corners || corners.length < 3 || !state.mapFile || !terrainEditable()) return emit();
  const { view: base, commit } = paintTarget(ownTerrain() ?? emptyTerrain([defaultTerrainBiome(state.scene.map.mapType, state.scene.map.biome)]));
  const next = applyRock(base, state.scene.map.storey ?? 'map', roomPoints('polygon', corners, state.scene.map.grid), fill ? 'fill' : 'carve', c.rockStyle);
  if (next === base) return emit();
  checkpoint();
  setTerrain(state.mapFile, commit(next));
  terrainChanged(true);
}

/** Escape while setting a polygon room: its last corner goes (true), or there was none (false). */
export function dropRoomCorner(): boolean {
  const corners = roomPolygonCorners();
  if (!corners?.length) return false;
  roomCorners = corners.length > 1 ? { mapFile: state.mapFile!, corners: corners.slice(0, -1) } : null;
  emit();
  return true;
}

/** Escape while painting: the stroke goes, the terrain is as before it. */
export function abortTerrainStroke(): void {
  const s = liveStroke();
  stroke = null;
  if (s?.undoTaken) {
    setTerrain(s.mapFile, s.before);
    terrainChanged(true);
  } else emit();
}

/** The stroke being painted, for the outline preview (map px), or null. */
export function terrainStrokePath(): readonly Point[] | null {
  return liveStroke()?.path ?? null;
}

/** After the terrain changed: the map is unsaved, the TV's map waits (E-30), sight sees the new cliffs. */
function terrainChanged(final: boolean): void {
  markDirty();
  recomputeVision(final);
  emit();
}

/* ---------- Wall lines (E-92, DC-129b) ---------- */

export interface WallLineCommand {
  style: WallLine['style'];
  /** A castle wall: battlements and towers. */
  fortified: boolean;
  /** The line being drawn (map px, snapped). */
  points: Point[];
}

let lastWallLineLook: Pick<WallLineCommand, 'style' | 'fortified'> = { style: 'stone', fortified: false };

/** The map's wall lines (all storeys). */
function wallLinesNow(): WallLine[] {
  return [...(state.scene.map.intent?.wallLines ?? [])];
}

/** Sets the map's wall lines: unsaved, sight sees them. Take a step of undo before, where it is one. */
function setWallLines(lines: readonly WallLine[]): void {
  const m = state.scene.map;
  const { wallLines: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(lines.length ? { wallLines: [...lines] } : {}) };
  markDirty();
  recomputeVision();
  emit();
}

/** Starts "Wandlinie" in the Map Forge (one command at a time: another tool ends it). */
export function startWallLineCommand(): void {
  if (state.layer !== 'map') return;
  endTerrainCommand();
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.areaCommand = null;
  dropCalibration();
  state.wallLineCommand = { ...lastWallLineLook, points: [] };
  state.tool = 'wall-line';
  emit();
}

export function updateWallLineCommand(patch: Partial<Pick<WallLineCommand, 'style' | 'fortified'>>): void {
  const c = state.wallLineCommand;
  if (!c) return;
  state.wallLineCommand = { ...c, ...patch };
  lastWallLineLook = { style: state.wallLineCommand.style, fortified: state.wallLineCommand.fortified };
  emit();
}

/** Where the next point would go for the pointer at `p` (`free`: any angle, Alt). */
export function nextWallLinePoint(p: Point, free: boolean): Point {
  const pts = state.wallLineCommand?.points ?? [];
  return snapWallPoint(pts[pts.length - 1] ?? null, p, state.scene.map.grid, free);
}

/** A click with "Wandlinie": the next point; on the first point again the line closes and is drawn. */
export function addWallLinePoint(p: Point, free: boolean): void {
  const c = state.wallLineCommand;
  if (!c) return;
  const first = c.points[0];
  // On the first point (on the grid, whatever the angle) the line closes.
  const onGrid = snapWallPoint(null, p, state.scene.map.grid, true);
  if (first && c.points.length >= 3 && Math.hypot(first.x - onGrid.x, first.y - onGrid.y) < 1e-6) return finishWallLine(true);
  const q = nextWallLinePoint(p, free);
  const last = c.points[c.points.length - 1];
  if (last && Math.hypot(last.x - q.x, last.y - q.y) < 1e-6) return;
  state.wallLineCommand = { ...c, points: [...c.points, q] };
  emit();
}

/** Draws the line so far (two points at least) – one step of undo – and starts the next. */
export function finishWallLine(closed = false): void {
  const c = state.wallLineCommand;
  if (!c) return;
  if (c.points.length >= 2) {
    checkpoint();
    const line: WallLine = {
      id: freshId('wl'),
      points: c.points,
      closed,
      style: c.style,
      thickness: WALL_LINE_LOOKS[c.style].thickness,
      ...(c.fortified ? { fortified: true } : {}),
      seed: Math.floor(Math.random() * 1e9),
      ...(state.scene.map.storey ? { storey: state.scene.map.storey } : {}),
    };
    state.wallLineCommand = { ...c, points: [] };
    setWallLines([...wallLinesNow(), line]);
    return;
  }
  state.wallLineCommand = { ...c, points: [] };
  emit();
}

/** Escape while drawing a wall line: its last point goes (true), or there was none (false). */
export function dropWallLinePoint(): boolean {
  const c = state.wallLineCommand;
  if (!c?.points.length) return false;
  state.wallLineCommand = { ...c, points: c.points.slice(0, -1) };
  emit();
  return true;
}

/** OK: the line being drawn is drawn, the command ends. */
export function finishWallLineCommand(): void {
  finishWallLine();
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  if (state.tool === 'wall-line') state.tool = 'select';
  emit();
}

/** Cancel: the line being drawn goes; lines drawn before stay (each its own step of undo). */
export function cancelWallLineCommand(): void {
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  if (state.tool === 'wall-line') state.tool = 'select';
  emit();
}

/** The wall line on the storey shown nearest to `p` within `tol` px, with the point or segment hit; none: null. */
export function wallLineAt(p: Point, tol: number): { id: string; point: number | null; segment: number | null } | null {
  let best: { id: string; point: number | null; segment: number | null; d: number } | null = null;
  const storey = state.scene.map.storey;
  for (const line of wallLinesNow()) {
    if ((line.storey ?? undefined) !== storey) continue;
    const reach = tol + ((line.fortified ? 1 : line.thickness) * state.scene.map.grid.cellWidth) / 2;
    line.points.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= tol && (!best || d < best.d)) best = { id: line.id, point: i, segment: null, d };
    });
    const n = line.closed ? line.points.length : line.points.length - 1;
    for (let i = 0; i < n; i++) {
      const a = line.points[i]!;
      const b = line.points[(i + 1) % line.points.length]!;
      const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len2));
      const d = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.y);
      // Points win over the segment they end.
      if (d <= reach && (!best || (best.point === null && d < best.d))) best = { id: line.id, point: null, segment: i, d };
    }
  }
  return best ? { id: best.id, point: best.point, segment: best.segment } : null;
}

export function selectWallLine(id: string | null, point: number | null = null): void {
  state.selectedWallLine = id ? { id, point } : null;
  emit();
}

/** The selected wall line (none: null). */
export function selectedWallLineNow(): WallLine | null {
  const sel = state.selectedWallLine;
  return sel ? (wallLinesNow().find((l) => l.id === sel.id) ?? null) : null;
}

/** Changes a wall line's look (style, thickness, castle wall) – one step of undo. */
export function updateWallLine(id: string, patch: Partial<Pick<WallLine, 'style' | 'thickness' | 'fortified'>>): void {
  const lines = wallLinesNow();
  const i = lines.findIndex((l) => l.id === id);
  if (i < 0) return;
  checkpoint();
  const next = { ...lines[i]!, ...patch };
  // A new style brings its own thickness unless one was given.
  if (patch.style && patch.thickness === undefined) next.thickness = WALL_LINE_LOOKS[patch.style].thickness;
  if (!next.fortified) delete next.fortified;
  lines[i] = next;
  setWallLines(lines);
}

/** Moves point `index` of a wall line to `p` (snapped: to the grid, from its neighbour at 0/45/90° unless `free`). `undo`: take a step of undo first. */
export function moveWallLinePoint(id: string, index: number, p: Point, free: boolean, undo: boolean): void {
  const lines = wallLinesNow();
  const i = lines.findIndex((l) => l.id === id);
  const line = lines[i];
  if (!line || !line.points[index]) return;
  if (undo) checkpoint();
  const q = snapWallPoint(null, p, state.scene.map.grid, free);
  lines[i] = { ...line, points: line.points.map((x, k) => (k === index ? q : x)) };
  setWallLines(lines);
}

/** A point into segment `segment` of a wall line at `p` (snapped) – one step of undo; it is selected. */
export function insertWallLinePoint(id: string, segment: number, p: Point): void {
  const lines = wallLinesNow();
  const i = lines.findIndex((l) => l.id === id);
  const line = lines[i];
  if (!line) return;
  checkpoint();
  const q = snapWallPoint(null, p, state.scene.map.grid, false);
  const points = [...line.points.slice(0, segment + 1), q, ...line.points.slice(segment + 1)];
  lines[i] = { ...line, points };
  state.selectedWallLine = { id, point: segment + 1 };
  setWallLines(lines);
}

/** Delete: the selected point of a wall line (a line keeps two at least, else it goes), or the whole line – one step of undo. */
export function deleteSelectedWallLine(): boolean {
  const sel = state.selectedWallLine;
  const lines = wallLinesNow();
  const i = lines.findIndex((l) => l.id === sel?.id);
  const line = lines[i];
  if (!sel || !line) return false;
  checkpoint();
  if (sel.point !== null && line.points.length > (line.closed ? 3 : 2)) {
    lines[i] = { ...line, points: line.points.filter((_, k) => k !== sel.point) };
    state.selectedWallLine = { id: line.id, point: null };
  } else {
    lines.splice(i, 1);
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedRoom = null;
  }
  setWallLines(lines);
  return true;
}

/* ---------- Openings (E-92, DC-129c) ---------- */

export interface OpeningCommand {
  kind: Opening['kind'];
  material: NonNullable<Opening['material']>;
  secret: boolean;
  hinge: NonNullable<Opening['hinge']>;
  opensTo: NonNullable<Opening['opensTo']>;
}

let lastOpeningLook: OpeningCommand = { kind: 'door', material: 'wood', secret: false, hinge: 'start', opensTo: 'left' };

function openingsNow(): Opening[] {
  return [...(state.scene.map.intent?.openings ?? [])];
}

/** Sets the map's openings: unsaved, sight sees them. Take a step of undo before. */
function setOpenings(list: readonly Opening[]): void {
  const m = state.scene.map;
  const { openings: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(list.length ? { openings: [...list] } : {}) };
  markDirty();
  recomputeVision();
  emit();
}

/** Starts "Öffnung" in the Map Forge (one command at a time: another tool ends it). */
export function startOpeningCommand(): void {
  if (state.layer !== 'map') return;
  setTool('opening');
  state.openingCommand = { ...lastOpeningLook };
  emit();
}

export function updateOpeningCommand(patch: Partial<OpeningCommand>): void {
  const c = state.openingCommand;
  if (!c) return;
  const next = { ...c, ...patch };
  // Only doors can be secret; a new kind brings its usual material.
  if (patch.kind) next.material = patch.material ?? OPENING_LOOKS[patch.kind].material;
  if (next.kind !== 'door' && next.kind !== 'double-door') next.secret = false;
  state.openingCommand = next;
  lastOpeningLook = next;
  emit();
}

export function endOpeningCommand(): void {
  state.openingCommand = null;
  state.sourceCommand = null;
  if (state.tool === 'opening') state.tool = 'select';
  emit();
}

/** Where an opening put at `p` would sit: in the wall line near it, else across the passage there; none: nowhere. */
export function openingGhost(p: Point): { a: Point; b: Point; wall?: string } | null {
  const c = state.openingCommand;
  if (!c) return null;
  const o = draftOpening(c, p);
  if (!o) return null;
  const [placed] = placeOpenings([o], state.scene.map.intent?.wallLines ?? [], openingRock(), state.scene.map.grid, state.scene.map.storey, {});
  return placed ? { a: placed.a, b: placed.b, ...(placed.wall ? { wall: placed.wall } : {}) } : null;
}

/** The rock the openings of the shown storey sit in. */
function openingRock(): { source: { blocks: ReadonlyMap<string, RasterBlock>; missingIsUnknown: boolean }; rockGround: boolean } {
  const t = ownTerrain();
  return { source: { blocks: t ? shownTerrain(state.scene, t) : NO_BLOCKS, missingIsUnknown: false }, rockGround: rockOf(state.scene).rockGround };
}

/** The opening a click at `p` would put: in a wall line within reach, else in the rock. */
function draftOpening(c: OpeningCommand, p: Point): Opening | null {
  const grid = state.scene.map.grid;
  const line = wallLineAt(p, grid.cellWidth * 0.35);
  const width = OPENING_LOOKS[c.kind].width * grid.cellWidth;
  return {
    id: 'draft', x: p.x, y: p.y, width, kind: c.kind, secret: c.secret, material: c.material, hinge: c.hinge, opensTo: c.opensTo,
    ...(line ? { wall: line.id } : {}),
    ...(state.scene.map.storey ? { storey: state.scene.map.storey } : {}),
  };
}

/** A click with "Öffnung": the opening goes where its ghost shows – one step of undo. */
export function placeOpening(p: Point): void {
  const c = state.openingCommand;
  const draft = c ? draftOpening(c, p) : null;
  if (!draft || !openingGhost(p)) return;
  checkpoint();
  const id = freshId('op');
  setOpenings([...openingsNow(), { ...draft, id }]);
  state.selectedOpening = id;
  emit();
}

/* ---------------------------------------------------------------- paths (E-63, E-95) */

export interface PathCommand {
  kind: PathKind;
  /** The width of the next path (cells). */
  widthCells: number;
}

let lastPath: PathCommand = { kind: 'trail', widthCells: 1 };

/** How finely paths are sampled (cells). */
const PATH_STEP_CELLS = 0.25;
/** Within how far (cells) a path's end snaps onto another path. */
const PATH_SNAP_CELLS = 0.5;

/** The paths on the storey `sc` shows, of the base and the layers it shows (E-28, E-96). */
function pathsOf(sc: Scene): MapPath[] {
  return (sc.map.intent?.paths ?? []).filter((p) => (p.storey ?? null) === (sc.map.storey ?? null) && shownOnLayer(sc, p.layer));
}

/** Whether an element of `layer` (none: the base) shows in `sc`: its layer is on, or painted in (E-96). */
function shownOnLayer(sc: Scene, layer: string | undefined): boolean {
  return !layer || terrainView(sc).activeLayers.includes(layer);
}

/** The paths of `sc` sampled for drawing, and the plazas where they meet (kept per list, storey and cell while they stay). */
function sampledPathsOf(sc: Scene): SampledPaths {
  const all = sc.map.intent?.paths;
  if (!all?.length) return NO_SAMPLED_PATHS;
  const key = `${sc.map.storey ?? ''}|${sc.map.grid.cellWidth}|${terrainView(sc).activeLayers.join(',')}`;
  const memo = sampledMemo.get(all) ?? new Map<string, SampledPaths>();
  sampledMemo.set(all, memo);
  const known = memo.get(key);
  if (known) return known;
  const cell = sc.map.grid.cellWidth;
  const paths = pathsOf(sc).map((p) => ({ kind: p.kind, width: p.width, points: samplePath(p, cell * PATH_STEP_CELLS) }));
  const out = { paths, plazas: pathPlazas(paths, cell * PATH_SNAP_CELLS) };
  memo.set(key, out);
  return out;
}
type SampledPaths = { paths: { kind: PathKind; width: number; points: PathPoint[] }[]; plazas: { x: number; y: number; r: number }[] };
const NO_SAMPLED_PATHS: SampledPaths = { paths: [], plazas: [] };
const sampledMemo = new WeakMap<readonly MapPath[], Map<string, SampledPaths>>();

/** Sets the map's paths: unsaved. Take a step of undo before. */
function setPaths(list: readonly MapPath[]): void {
  const m = state.scene.map;
  const { paths: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(list.length ? { paths: [...list] } : {}) };
  markDirty();
  recomputeVision();
  emit();
}

/** Starts "Weg" in the Map Forge (E-95): draw freehand, or click a path to edit it. */
export function startPathCommand(): void {
  if (state.layer !== 'map') return;
  setTool('path');
  // Delete and the properties act on the path now, never on something selected before.
  state.selectedAssetId = null;
  state.selectedWallIds = [];
  state.selectedWallLine = null;
  state.selectedOpening = null;
  state.selectedStairId = null;
  state.selectedEntrance = null;
  state.selectedSoundId = null;
  state.pathCommand = { ...lastPath };
  emit();
}

export function updatePathCommand(patch: Partial<PathCommand>): void {
  const c = state.pathCommand;
  if (!c) return;
  state.pathCommand = { ...c, ...patch, ...(patch.widthCells !== undefined ? { widthCells: Math.max(0.25, Math.min(6, patch.widthCells)) } : {}) };
  lastPath = state.pathCommand;
  emit();
}

export function endPathCommand(): void {
  state.pathCommand = null;
  state.selectedPath = null;
  if (state.tool === 'path') state.tool = 'select';
  emit();
}

/** The nearest point on another path within the snapping distance of `p` (map px); none: `p`. */
function snapToPaths(p: Point, except?: string): Point {
  const tol = state.scene.map.grid.cellWidth * PATH_SNAP_CELLS;
  let best: { p: Point; d: number } | null = null;
  const cell = state.scene.map.grid.cellWidth;
  for (const path of pathsOf(state.scene)) {
    if (path.id === except) continue;
    const pts = samplePath(path, cell * PATH_STEP_CELLS);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const q = { x: a.x + dx * t, y: a.y + dy * t };
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d <= tol && (!best || d < best.d)) best = { p: q, d };
    }
  }
  return best?.p ?? p;
}

/** A path along the freehand `stroke` (map px), its ends snapped onto paths near them – one step of undo. */
export function addPath(stroke: readonly Point[]): string | null {
  const c = state.pathCommand;
  if (!c || stroke.length < 2) return null;
  const cell = state.scene.map.grid.cellWidth;
  const pts = [snapToPaths(stroke[0]!), ...stroke.slice(1, -1), snapToPaths(stroke[stroke.length - 1]!)];
  const nodes = fitPath(pts, cell * 0.15);
  // A slip of the pointer is no path; a loop whose ends meet is one (a ring road).
  const length = pts.reduce((sum, q, i) => (i ? sum + Math.hypot(q.x - pts[i - 1]!.x, q.y - pts[i - 1]!.y) : 0), 0);
  if (nodes.length < 2 || length < cell * 0.5) return null;
  checkpoint();
  const id = freshId('pa');
  setPaths([...(state.scene.map.intent?.paths ?? []), { id, kind: c.kind, nodes, width: c.widthCells * cell, seed: Math.floor(Math.random() * 1e6), ...onCurrentLayer() }]);
  state.selectedPath = { id, node: null };
  emit();
  return id;
}

/** The path under `p` (within its half width, at least `tol` px) on the storey shown; none: null. */
export function pathAt(p: Point, tol: number): string | null {
  const cell = state.scene.map.grid.cellWidth;
  let best: { id: string; d: number } | null = null;
  for (const path of pathsOf(state.scene)) {
    const pts = samplePath(path, cell * PATH_STEP_CELLS);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
      if (d <= Math.max(tol, (a.w + (b.w - a.w) * t) / 2) && (!best || d < best.d)) best = { id: path.id, d };
    }
  }
  return best?.id ?? null;
}

export function selectPath(id: string | null, node: number | null = null): void {
  state.selectedPath = id ? { id, node } : null;
  emit();
}

/** The selected path (none: null). */
export function selectedPathNow(): MapPath | null {
  const s = state.selectedPath;
  return s ? (state.scene.map.intent?.paths ?? []).find((p) => p.id === s.id) ?? null : null;
}

/** Changes the selected path – one step of undo unless `undo` is false (dragging). */
function changePath(change: (p: MapPath) => MapPath | null, undo = true): void {
  const s = state.selectedPath;
  const list = [...(state.scene.map.intent?.paths ?? [])];
  const i = s ? list.findIndex((p) => p.id === s.id) : -1;
  if (i < 0) return;
  const next = change(structuredClone(list[i]!));
  if (undo) checkpoint();
  if (next) list[i] = next;
  else {
    list.splice(i, 1);
    state.selectedPath = null;
  }
  setPaths(list);
}

/** The selected path's kind or width (cells). */
export function updateSelectedPath(patch: { kind?: PathKind; widthCells?: number }): void {
  changePath((p) => ({ ...p, ...(patch.kind ? { kind: patch.kind } : {}), ...(patch.widthCells ? { width: Math.max(0.25, Math.min(6, patch.widthCells)) * state.scene.map.grid.cellWidth } : {}) }));
}

/** Moves node `i` of the selected path (an end snaps onto other paths); or, with `handle`, its out handle to `p` (the in handle mirrors it). */
export function movePathNode(i: number, p: Point, handle: boolean, undo: boolean): void {
  const s = state.selectedPath;
  if (!s) return;
  changePath((path) => {
    const n = path.nodes[i];
    if (!n) return path;
    if (handle) {
      n.outX = p.x - n.x;
      n.outY = p.y - n.y;
      n.inX = -n.outX;
      n.inY = -n.outY;
    } else {
      const end = i === 0 || i === path.nodes.length - 1;
      const at = end ? snapToPaths(p, path.id) : p;
      n.x = at.x;
      n.y = at.y;
    }
    return path;
  }, undo);
  state.selectedPath = { id: s.id, node: i };
}

/**
 * A node inserted in the selected path where its curve passes nearest `p` – the segment split
 * there (de Casteljau), so the curve keeps its shape – one step of undo.
 */
export function insertPathNode(p: Point): void {
  changePath((path) => {
    const lerp = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const controls = (i: number) => {
      const a = path.nodes[i - 1]!;
      const b = path.nodes[i]!;
      return [a, { x: a.x + a.outX, y: a.y + a.outY }, { x: b.x + b.inX, y: b.y + b.inY }, b] as const;
    };
    let best = { i: 1, t: 0.5, d: Infinity };
    for (let i = 1; i < path.nodes.length; i++) {
      const [p0, p1, p2, p3] = controls(i);
      for (let k = 1; k < 64; k++) {
        const t = k / 64;
        const q = lerp(lerp(lerp(p0, p1, t), lerp(p1, p2, t), t), lerp(lerp(p1, p2, t), lerp(p2, p3, t), t), t);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best.d) best = { i, t, d };
      }
    }
    const { i, t } = best;
    const [p0, p1, p2, p3] = controls(i);
    const a = path.nodes[i - 1]!;
    const b = path.nodes[i]!;
    const p01 = lerp(p0, p1, t);
    const p12 = lerp(p1, p2, t);
    const p23 = lerp(p2, p3, t);
    const p012 = lerp(p01, p12, t);
    const p123 = lerp(p12, p23, t);
    const at = lerp(p012, p123, t);
    a.outX = p01.x - a.x;
    a.outY = p01.y - a.y;
    b.inX = p23.x - b.x;
    b.inY = p23.y - b.y;
    const own = a.w !== undefined || b.w !== undefined ? { w: (a.w ?? path.width) + ((b.w ?? path.width) - (a.w ?? path.width)) * t } : {};
    path.nodes.splice(i, 0, { x: at.x, y: at.y, inX: p012.x - at.x, inY: p012.y - at.y, outX: p123.x - at.x, outY: p123.y - at.y, ...own });
    return path;
  });
}

/** Deletes the selected node – the whole path when only two are left – or the selected path; one step of undo. */
export function deleteSelectedPathPart(): boolean {
  const s = state.selectedPath;
  const path = selectedPathNow();
  if (!s || !path) return false;
  if (s.node !== null && !path.nodes[s.node]) return false;
  changePath((p) => {
    if (s.node === null || p.nodes.length <= 2) return null;
    p.nodes.splice(s.node, 1);
    return p;
  });
  if (state.selectedPath) state.selectedPath = { id: s.id, node: null };
  emit();
  return true;
}

/** The selected node's width (cells; none: the path's) – Alt+wheel. */
export function setPathNodeWidth(i: number, widthCells: number | null, undo: boolean): void {
  changePath((path) => {
    const n = path.nodes[i];
    if (!n) return path;
    if (widthCells === null) delete n.w;
    else n.w = Math.max(0.25, Math.min(6, widthCells)) * state.scene.map.grid.cellWidth;
    return path;
  }, undo);
}

/** What the overlay shows of the selected path: its nodes and handles. */
export function pathEditMarks(): { nodes: { x: number; y: number; outX: number; outY: number; selected: boolean }[] } | null {
  const p = selectedPathNow();
  if (!p || state.tool !== 'path') return null;
  return { nodes: p.nodes.map((n, i) => ({ x: n.x, y: n.y, outX: n.outX, outY: n.outY, selected: state.selectedPath?.node === i })) };
}

/* ---------------------------------------------------------------- crossings (E-63, E-95) */

export interface CrossingCommand {
  kind: 'auto' | CrossingKind;
  /** The width of the next crossing (cells). */
  widthCells: number;
}

let lastCrossing: CrossingCommand = { kind: 'auto', widthCells: 1 };

/** A crossing of the storey shown, fitted to the terrain. */
interface FittedCrossing {
  readonly id: string;
  readonly fit: CrossingFit;
}

/** The crossings on the storey `sc` shows, of the base and the layers it shows (E-28, E-96). */
function crossingsOf(sc: Scene): Crossing[] {
  return (sc.map.intent?.crossings ?? []).filter((c) => (c.storey ?? null) === (sc.map.storey ?? null) && shownOnLayer(sc, c.layer));
}

type CrossingTerrain = { probe: CrossingProbe; bandCells: (steps: number) => number };
/** Per blocks, by the water settings and look: the DM's and the TV's scene may differ while changes wait for the TV, so two are kept. */
const probeMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, Map<string, CrossingTerrain>>();

/** What crossings read of the terrain `sc` shows: terraces and water (depth, current); the face width of cliffs. Kept while blocks and water settings stay. */
function crossingTerrainOf(sc: Scene, terrain: TerrainState | null): { probe: CrossingProbe; bandCells: (steps: number) => number } | null {
  if (!terrain) return null;
  const blocks = shownTerrain(sc, terrain);
  const perspective = sc.map.intent?.cliffPerspective ?? BAND_PER_10_FT;
  const key = JSON.stringify([sc.map.grid, terrain.stepFt, perspective, flowHintsOf(sc), waterSettingsOf(sc), terrain.biomePalette]);
  const memo = probeMemo.get(blocks) ?? new Map<string, CrossingTerrain>();
  probeMemo.set(blocks, memo);
  const hit = memo.get(key);
  if (hit) return hit;
  const grid = sc.map.grid;
  const read = reader({ blocks, missingIsUnknown: false }, terrain.stepFt);
  let found: FoundWater | null = null;
  const probe: CrossingProbe = (p) => {
    const [px, py] = supportPointAt(grid, p);
    const r = read(px, py);
    if (!r) return null;
    if (r.water < WATER_ON) return { step: r.step, water: null };
    // The water's bodies only once a crossing meets water.
    found ??= foundWaterOf(sc, terrain, blocks);
    const body = found.at(px, py);
    const depthFt = !body || body.flowing || body.levelFt === null ? FLOW_DEPTH_FT : Math.max(0, body.levelFt - r.h);
    return { step: r.step, water: { depthFt, speed: found.flow(px, py)?.[2] ?? 0 } };
  };
  const out = { probe, bandCells: (steps: number) => Math.min(2.5, ((steps * terrain.stepFt) / 10) * perspective) };
  if (memo.size >= 2) memo.delete(memo.keys().next().value!);
  memo.set(key, out);
  return out;
}

const NO_FITTED: readonly FittedCrossing[] = [];
const FLAT: CrossingProbe = () => ({ step: 0, water: null });
const fittedMemo = new WeakMap<readonly Crossing[], Map<string, { sampled: SampledPaths; terrain: object | null; out: readonly FittedCrossing[] }>>();

/** The crossings of `sc` fitted to its `terrain` (E-95): one made from a path follows it. Kept while crossings, paths and terrain stay. */
function fittedCrossingsOf(sc: Scene, terrain: TerrainState | null): readonly FittedCrossing[] {
  const all = sc.map.intent?.crossings;
  if (!all?.length) return NO_FITTED;
  const t = crossingTerrainOf(sc, terrain);
  const sampled = sampledPathsOf(sc);
  const key = `${sc.map.storey ?? ''}|${sc.map.grid.cellWidth}|${terrainView(sc).activeLayers.join(',')}`;
  const memo = fittedMemo.get(all) ?? new Map();
  fittedMemo.set(all, memo);
  const hit = memo.get(key);
  if (hit && hit.sampled === sampled && hit.terrain === t) return hit.out;
  const cell = sc.map.grid.cellWidth;
  const paths = pathsOf(sc);
  const byId = new Map(paths.map((p, i) => [p.id, sampled.paths[i]!]));
  const o = { cell, bandCells: t?.bandCells ?? ((steps: number) => 0.5 * steps) };
  const out = crossingsOf(sc).map((c) => ({ id: c.id, fit: fitCrossing(c, c.path ? byId.get(c.path) ?? null : null, t?.probe ?? FLAT, o) }));
  memo.set(key, { sampled, terrain: t, out });
  return out;
}

const shapeMemo = new WeakMap<readonly FittedCrossing[], CrossingShape[]>();

function crossingShapesOf(sc: Scene, terrain: TerrainState | null): CrossingShape[] {
  const fitted = fittedCrossingsOf(sc, terrain);
  const hit = shapeMemo.get(fitted);
  if (hit) return hit;
  const out = fitted.map(({ fit: f }) => ({ kind: f.kind, ...(f.style ? { style: f.style } : {}), width: f.width, points: [{ x: f.a.x, y: f.a.y, w: f.width, d: 0 }, { x: f.b.x, y: f.b.y, w: f.width, d: Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) }] }));
  shapeMemo.set(fitted, out);
  return out;
}

const proposalMemo = new WeakMap<SampledPaths, { terrain: object; fitted: readonly FittedCrossing[]; out: { path: string; fit: CrossingFit }[] }>();

/**
 * Where the paths shown cross a cliff or water without a crossing there yet (E-95): the crossings
 * proposed, as ghosts in the Map Forge; a click takes one. Kept while paths, terrain and crossings stay.
 */
export function crossingProposals(): { path: string; fit: CrossingFit }[] {
  const sc = state.scene;
  const terrain = ownTerrain();
  const t = crossingTerrainOf(sc, terrain);
  if (!t) return [];
  const sampled = sampledPathsOf(sc);
  const fitted = fittedCrossingsOf(sc, terrain);
  const hit = proposalMemo.get(sampled);
  if (hit && hit.terrain === t && hit.fitted === fitted) return hit.out;
  const cell = sc.map.grid.cellWidth;
  const mid = (f: CrossingFit) => ({ x: (f.a.x + f.b.x) / 2, y: (f.a.y + f.b.y) / 2 });
  const out = pathsOf(sc).flatMap((p, i) =>
    proposeCrossings(sampled.paths[i]!, t.probe, { cell, bandCells: t.bandCells })
      .filter((f) => !fitted.some((h) => Math.hypot(mid(h.fit).x - mid(f).x, mid(h.fit).y - mid(f).y) <= cell * 1.5))
      .map((fit) => ({ path: p.id, fit })),
  );
  proposalMemo.set(sampled, { terrain: t, fitted, out });
  return out;
}

/** Sets the map's crossings: unsaved. Take a step of undo before. */
function setCrossings(list: readonly Crossing[]): void {
  const m = state.scene.map;
  const { crossings: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(list.length ? { crossings: [...list] } : {}) };
  markDirty();
  recomputeVision();
  emit();
}

/** Adds `c` (a fresh id, on the storey shown) – one step of undo – selected if `select`. */
function addCrossingEntry(c: Omit<Crossing, 'id' | 'storey'>, select: boolean): string {
  checkpoint();
  const id = freshId('cx');
  if (select) state.selectedCrossing = id;
  setCrossings([...(state.scene.map.intent?.crossings ?? []), { ...c, id, ...onCurrentLayer() }]);
  return id;
}

/** The proposal under `p` taken (E-95): a crossing of kind auto made from its path – one step of undo; none there: null. */
export function acceptProposalAt(p: Point): string | null {
  const grow = state.scene.map.grid.cellWidth * 0.2;
  const hit = crossingProposals().find((x) => onCrossing(x.fit, p, grow));
  if (!hit) return null;
  const { a, b, width } = hit.fit;
  // Selected with "Übergang"; with "Weg" the path stays what is edited.
  return addCrossingEntry({ kind: 'auto', a, b, width, path: hit.path }, state.tool === 'crossing');
}

/** Starts "Übergang" in the Map Forge (E-95): drag one from end to end, click one to select it, click a proposal to take it. */
export function startCrossingCommand(): void {
  if (state.layer !== 'map') return;
  setTool('crossing');
  state.selectedAssetId = null;
  state.selectedWallIds = [];
  state.selectedWallLine = null;
  state.selectedOpening = null;
  state.selectedStairId = null;
  state.selectedEntrance = null;
  state.selectedSoundId = null;
  state.crossingCommand = { ...lastCrossing };
  emit();
}

export function updateCrossingCommand(patch: Partial<CrossingCommand>): void {
  const c = state.crossingCommand;
  if (!c) return;
  state.crossingCommand = { ...c, ...patch, ...(patch.widthCells !== undefined ? { widthCells: Math.max(0.25, Math.min(6, patch.widthCells)) } : {}) };
  lastCrossing = state.crossingCommand;
  emit();
}

export function endCrossingCommand(): void {
  state.crossingCommand = null;
  state.selectedCrossing = null;
  if (state.tool === 'crossing') state.tool = 'select';
  emit();
}

/** A crossing by hand from `a` to `b` (lower → upper, bank → bank): the command's kind and width – one step of undo; too short: null. */
export function addCrossing(a: Point, b: Point): string | null {
  const c = state.crossingCommand;
  const cell = state.scene.map.grid.cellWidth;
  if (!c || Math.hypot(b.x - a.x, b.y - a.y) < cell * 0.3) return null;
  return addCrossingEntry({ kind: c.kind, a, b, width: c.widthCells * cell }, true);
}

/** The crossing under `p` on the storey shown; none: null. */
export function crossingAt(p: Point): string | null {
  return fittedCrossingsOf(state.scene, ownTerrain()).find((c) => onCrossing(c.fit, p, state.scene.map.grid.cellWidth * 0.1))?.id ?? null;
}

export function selectCrossing(id: string | null): void {
  state.selectedCrossing = id;
  emit();
}

/** The selected crossing and how it is fitted now (none: null). */
export function selectedCrossingNow(): { crossing: Crossing; fit: CrossingFit } | null {
  const id = state.selectedCrossing;
  const crossing = id ? state.scene.map.intent?.crossings?.find((c) => c.id === id) : undefined;
  const fit = crossing ? fittedCrossingsOf(state.scene, ownTerrain()).find((c) => c.id === id)?.fit : undefined;
  return crossing && fit ? { crossing, fit } : null;
}

/** The selected crossing's kind (or auto) or width (cells) – one step of undo. */
export function updateSelectedCrossing(patch: { kind?: 'auto' | CrossingKind; widthCells?: number }): void {
  const id = state.selectedCrossing;
  const list = state.scene.map.intent?.crossings ?? [];
  const i = list.findIndex((c) => c.id === id);
  if (i < 0) return;
  checkpoint();
  const next = [...list];
  next[i] = { ...list[i]!, ...(patch.kind ? { kind: patch.kind } : {}), ...(patch.widthCells ? { width: Math.max(0.25, Math.min(6, patch.widthCells)) * state.scene.map.grid.cellWidth } : {}) };
  setCrossings(next);
}

/** Deletes the selected crossing – one step of undo. */
export function deleteSelectedCrossing(): boolean {
  const id = state.selectedCrossing;
  const list = state.scene.map.intent?.crossings ?? [];
  if (!id || !list.some((c) => c.id === id)) return false;
  checkpoint();
  state.selectedCrossing = null;
  setCrossings(list.filter((c) => c.id !== id));
  return true;
}

/** What the overlay shows of crossings in the Map Forge (with "Weg" or "Übergang"): proposals as ghosts, the selected one's outline. */
export function crossingMarks(): { ghosts: { quad: Point[]; kind: CrossingKind }[]; selected: Point[] | null } | null {
  if (state.ws !== 'forge' || (state.tool !== 'path' && state.tool !== 'crossing')) return null;
  const sel = selectedCrossingNow();
  return { ghosts: crossingProposals().map((x) => ({ quad: crossingQuad(x.fit), kind: x.fit.kind })), selected: sel ? crossingQuad(sel.fit, state.scene.map.grid.cellWidth * 0.08) : null };
}

/* ---------------------------------------------------------------- selection, copy and paste (E-96) */

export interface PasteCommand {
  rotation: 0 | 90 | 180 | 270;
  flip: boolean;
  /** Steps the paste goes up (+) or down (−) against where it lands. */
  stepOffset: number;
  /** Cells over which soft things blend in at the edge; 0: hard. */
  featherCells: number;
}

/** A thing copied: positions and lengths in cells relative to the anchor (a cell corner), ids kept only to link copies. */
interface Clip {
  readonly raster: ClipRaster | null;
  /** The selection's outline (cells relative to the anchor), for the ghost. */
  readonly outline: readonly Point[][];
  readonly wallLines: readonly WallLine[];
  readonly openings: readonly Opening[];
  readonly paths: readonly MapPath[];
  readonly crossings: readonly Crossing[];
  readonly rooms: readonly RoomEntry[];
  readonly waterBodies: readonly WaterBodyEntry[];
  readonly flowHints: readonly FlowHint[];
  readonly prefabs: readonly PrefabPlacement[];
  readonly assets: readonly MapAssetPlacement[];
  readonly lights: readonly LightSource[];
  readonly sounds: readonly SoundSource[];
  readonly zones: readonly Zone[];
  readonly walls: readonly Wall[];
}

/** The clipboard (E-96): in memory only, for every map tab. */
let clipboard: Clip | null = null;

/** Starts "Auswahl" (rectangle or lasso) in the Map Forge. */
export function startSelectionCommand(shape: 'rect' | 'lasso'): void {
  if (state.layer !== 'map') return;
  setTool('selection');
  state.selectionCommand = { shape };
  emit();
}

/** The area selected on the map and storey shown (map px); none: nothing selected. */
export function selectionNow(): readonly Polygon[] | null {
  const s = state.selection;
  return s && s.mapFile === state.mapFile && s.storey === (state.scene.map.storey ?? null) && s.shape.length ? s.shape : null;
}

/** An area drawn with "Auswahl" (map px): it takes the selection's place, or is added (Shift) or taken away (Alt). */
export function selectArea(shape: readonly Polygon[], mode: 'replace' | 'add' | 'subtract'): void {
  const next = combineSelection(selectionNow() ?? [], shape, mode);
  state.selection = next.length ? { mapFile: state.mapFile, storey: state.scene.map.storey ?? null, shape: next } : null;
  emit();
}

export function clearSelection(): void {
  state.selection = null;
  emit();
}

/** Whether there is something to paste. */
export function canPaste(): boolean {
  return !!clipboard;
}

/** The anchor of a selection: the cell corner at its top left (cells). */
function anchorOf(shape: readonly Polygon[], grid: GridConfig): Point {
  const cs = shape.flatMap((p) => p.outer.map(([x, y]) => toCellSpace(grid, { x, y })));
  return { x: Math.floor(Math.min(...cs.map((c) => c.x))), y: Math.floor(Math.min(...cs.map((c) => c.y))) };
}

/**
 * Copies what lies in the selection (E-96, Teil B §19.3): the raster as shown (with the layers on),
 * and of the storey shown what can be edited – wall lines, paths and areas cut at its edge, the
 * rest by its anchor; an opening only with its wall. True if something was selected.
 */
export function copySelection(): boolean {
  const shape = selectionNow();
  if (!shape) {
    log('log.noSelection');
    emit();
    return false;
  }
  const sc = state.scene;
  const grid = sc.map.grid;
  const cell = grid.cellWidth;
  const anchor = anchorOf(shape, grid);
  const rel = (p: Point): Point => {
    const c = toCellSpace(grid, p);
    return { x: c.x - anchor.x, y: c.y - anchor.y };
  };
  const inside = (p: Point) => isInside(shape, [p.x, p.y]);
  const here = (el: { storey?: string; layer?: string }) => (el.storey ?? null) === (sc.map.storey ?? null) && editableInForge(el);
  const terrain = ownTerrain();
  // What is painted, not what placed things lay over it: they come along themselves.
  const raster = terrain ? copyRaster(layeredTerrain(sc, terrain), terrain.biomePalette, grid, shape, anchor) : null;
  const intent = sc.map.intent ?? {};
  // Lines cut at the selection's edge: each piece its own line; a closed line wholly inside stays whole.
  const wallLines: WallLine[] = [];
  const pieceOf = new Map<string, Piece[]>();
  for (const l of (intent.wallLines ?? []).filter(here)) {
    const whole = l.points.every(inside);
    const pieces = whole ? [{ id: `${l.id}~0`, points: [...l.points] }] : piecesIn(lineRing(l.points, l.closed), shape).map((points, i) => ({ id: `${l.id}~${i}`, points }));
    pieceOf.set(l.id, pieces);
    for (const piece of pieces) wallLines.push({ ...l, id: piece.id, closed: whole && l.closed, points: piece.points.map(rel) });
  }
  const openings = (intent.openings ?? []).filter(here).flatMap((o) => {
    if (!inside(o)) return [];
    // A door only with its wall (none: the rock's edge, which comes with the raster).
    const line = o.wall ? intent.wallLines?.find((l) => l.id === o.wall) : undefined;
    const wall = line ? nearestPiece(o, pieceOf.get(line.id) ?? [], doorReach(line, cell)) : undefined;
    if (o.wall && !wall) return [];
    return [{ ...o, ...rel(o), width: o.width / cell, ...(wall ? { wall: wall.id } : {}) }];
  });
  const paths: MapPath[] = [];
  const pathPieces = new Map<string, Piece[]>();
  for (const p of (intent.paths ?? []).filter(here)) {
    const pieces = clipPaths([{ points: samplePath(p, cell * PATH_STEP_CELLS) }], shape, []).map((piece, i) => ({ id: `${p.id}~${i}`, points: piece.points }));
    pathPieces.set(p.id, pieces);
    for (const piece of pieces) {
      const nodes = refit(piece.points, p.width, cell);
      if (nodes.length < 2) continue;
      paths.push({ ...p, id: piece.id, width: p.width / cell, nodes: nodes.map((n) => ({ ...n, ...rel(n), inX: n.inX / cell, inY: n.inY / cell, outX: n.outX / cell, outY: n.outY / cell, ...(n.w ? { w: n.w / cell } : {}) })) });
    }
  }
  const crossings = (intent.crossings ?? []).filter(here).flatMap((c) => {
    const mid = { x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 };
    if (!inside(mid)) return [];
    // It follows the piece of its path it lies on; without one it stays where it is.
    const piece = c.path ? nearestPiece(mid, pathPieces.get(c.path) ?? [], cell) : undefined;
    const { path: _path, ...rest } = c;
    return [{ ...rest, a: rel(c.a), b: rel(c.b), width: c.width / cell, ...(piece ? { path: piece.id } : {}) }];
  });
  const anchored = <T extends { x: number; y: number; storey?: string; layer?: string }>(list: readonly T[] | undefined) => (list ?? []).filter((x) => here(x) && inside(x)).map((x) => ({ ...x, ...rel(x) }));
  const zones = sc.zones.filter(here).flatMap((z) => {
    const part = fromClip(intersection(asGeom(z.shape), asGeom(shape)));
    return part.length ? [{ ...z, shape: part.map((poly) => ({ outer: poly.outer.map(([x, y]) => toXY(rel({ x, y }))), holes: poly.holes.map((h) => h.map(([x, y]) => toXY(rel({ x, y })))) })) }] : [];
  });
  const walls = sc.walls.filter(here).flatMap((w) => piecesIn([{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }], shape).map((pts, i) => {
    const a = rel(pts[0]!);
    const b = rel(pts[pts.length - 1]!);
    return { ...w, id: `${w.id}~${i}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }));
  clipboard = {
    raster,
    outline: shape.map((poly) => poly.outer.map(([x, y]) => rel({ x, y }))),
    wallLines,
    openings,
    paths,
    crossings,
    rooms: anchored(intent.rooms),
    waterBodies: anchored(intent.waterBodies),
    flowHints: anchored(intent.flowHints),
    prefabs: anchored(intent.prefabs),
    assets: anchored(sc.map.assets),
    lights: anchored(sc.lights),
    sounds: anchored(sc.sounds),
    zones,
    walls,
  };
  emit();
  return true;
}

/** A piece of a line cut at a selection's edge. */
type Piece = { readonly id: string; readonly points: readonly Point[] };

const toXY = (p: Point): [number, number] => [p.x, p.y];

/** A line's points as a run (a closed one back to its start). */
const lineRing = (points: readonly Point[], closed: boolean): Point[] => (closed ? [...points, points[0]!] : [...points]);

/** The pieces of the run `points` inside `inside` and outside `outside` (map px). */
function piecesIn(points: readonly Point[], inside: readonly Polygon[], outside: readonly Polygon[] = []): Point[][] {
  return clipPaths([{ points: points.map((p) => ({ x: p.x, y: p.y, w: 1, d: 0 })) }], inside, outside).map((piece) => piece.points.map((p) => ({ x: p.x, y: p.y })));
}

/** How far from its wall line's middle a door may lie (as one is placed: a little beyond the wall's half thickness). */
const doorReach = (line: Pick<WallLine, 'thickness' | 'fortified'>, cell: number) => cell * 0.4 + ((line.fortified ? 1 : line.thickness) * cell) / 2;

/** The piece whose line passes nearest `p`, within `reach` px; none: no piece so near. */
function nearestPiece<T extends Piece>(p: Point, pieces: readonly T[], reach: number): T | undefined {
  let best: { piece: T; d: number } | undefined;
  for (const piece of pieces) {
    for (let i = 1; i < piece.points.length; i++) {
      const d = segmentDistance(p, piece.points[i - 1]!, piece.points[i]!);
      if (d <= reach && (!best || d < best.d)) best = { piece, d };
    }
  }
  return best?.piece;
}

/** A sampled piece of a path as nodes again, each with the width sampled there where it differs from the path's. */
function refit(points: readonly PathPoint[], width: number, cell: number): MapPath['nodes'] {
  return fitPath(points, cell * 0.15).map((n) => {
    const at = points.reduce((b, q) => (Math.hypot(q.x - n.x, q.y - n.y) < Math.hypot(b.x - n.x, b.y - n.y) ? q : b), points[0]!);
    return Math.abs(at.w - width) > 0.5 ? { ...n, w: at.w } : n;
  });
}

/** How far `p` lies from segment a–b. */
function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
}

/**
 * Cuts the selection (E-96): copies it, then takes it away – one step of undo. The raster there
 * goes back to plain ground (in the layer painted in, if one is chosen); lines and areas lose the
 * piece inside – a door or crossing outside then goes with the piece it lies on – and the rest
 * copied goes. What the selection does not touch stays as it is.
 */
export function cutSelection(): boolean {
  const shape = selectionNow();
  if (!copySelection() || !shape || !state.mapFile) return false;
  checkpoint('tool.cut');
  const sc = state.scene;
  const grid = sc.map.grid;
  const cell = grid.cellWidth;
  const inside = (p: Point) => isInside(shape, [p.x, p.y]);
  const here = (el: { storey?: string; layer?: string }) => (el.storey ?? null) === (sc.map.storey ?? null) && editableInForge(el);
  const own = ownTerrain();
  if (own && clipboard?.raster) {
    const { view, commit } = paintTarget(own);
    const anchor = anchorOf(shape, grid);
    const plain: ClipRaster = {
      points: clipboard.raster.points.map((p) => ({ ...p, v: POINT_CHANNELS.map((ch) => (ch === 'densityPlants' || ch === 'densityRocks' ? 128 : 0)) })),
      cells: clipboard.raster.cells.map((c) => ({ ...c, w: { [view.biomePalette[0]!]: 255 } })),
    };
    // Steps go to the anchor's own (relative 0 at the anchor: plain ground at its height).
    setTerrain(state.mapFile, commit(pasteRaster(view, sc.map.storey ?? 'map', plain, anchor, { rotation: 0, flip: false }, 0, 0).terrain));
    terrainChanged(true);
  }
  const keep = <T extends { storey?: string; layer?: string }>(list: readonly T[] | undefined, gone: (x: T) => boolean) => (list ?? []).filter((x) => !(here(x) && gone(x)));
  const everywhere = [rectPolygon(-1e7, -1e7, 1e7, 1e7)];
  const ids = idMaker();
  const intent = sc.map.intent ?? {};
  // Lines the selection touches: what is left outside it, each piece its own line (the first keeps the id).
  const linePieces = new Map<string, Piece[]>();
  const wallLines = (intent.wallLines ?? []).flatMap((l) => {
    const ring = lineRing(l.points, l.closed);
    if (!here(l) || !piecesIn(ring, shape).length) return [l];
    const pieces = piecesIn(ring, everywhere, shape).filter((pts) => pts.length >= 2).map((points, i) => ({ id: i ? ids('wl') : l.id, points }));
    linePieces.set(l.id, pieces);
    return pieces.map((piece) => ({ ...l, id: piece.id, closed: false, points: [...piece.points] }));
  });
  const pathPieces = new Map<string, Piece[]>();
  const paths = (intent.paths ?? []).flatMap((p) => {
    const pts = samplePath(p, cell * PATH_STEP_CELLS);
    if (!here(p) || !clipPaths([{ points: pts }], shape, []).length) return [p];
    const pieces = clipPaths([{ points: pts }], everywhere, shape).flatMap((piece) => {
      const nodes = refit(piece.points, p.width, cell);
      return nodes.length >= 2 ? [{ nodes, points: piece.points }] : [];
    }).map((piece, i) => ({ ...piece, id: i ? ids('pa') : p.id }));
    pathPieces.set(p.id, pieces);
    return pieces.map((piece) => ({ ...p, id: piece.id, nodes: piece.nodes }));
  });
  const mid = (c: Crossing) => ({ x: (c.a.x + c.b.x) / 2, y: (c.a.y + c.b.y) / 2 });
  // Doors and crossings outside go with the piece they lie on.
  const openings = keep(intent.openings, (o) => inside(o)).map((o) => {
    const line = o.wall && linePieces.has(o.wall) ? intent.wallLines?.find((l) => l.id === o.wall) : undefined;
    const piece = line ? nearestPiece(o, linePieces.get(line.id)!, doorReach(line, cell)) : undefined;
    return piece ? { ...o, wall: piece.id } : o;
  });
  const crossings = keep(intent.crossings, (c) => inside(mid(c))).map((c) => {
    if (!c.path || !pathPieces.has(c.path)) return c;
    const piece = nearestPiece(mid(c), pathPieces.get(c.path)!, cell * 2);
    const { path: _old, ...rest } = c;
    return piece ? { ...rest, path: piece.id } : rest;
  });
  sc.map.intent = {
    ...intent,
    ...listOrNone('wallLines', wallLines),
    ...listOrNone('openings', openings),
    ...listOrNone('paths', paths),
    ...listOrNone('crossings', crossings),
    ...listOrNone('rooms', keep(intent.rooms, inside)),
    ...listOrNone('waterBodies', keep(intent.waterBodies, inside)),
    ...listOrNone('flowHints', keep(intent.flowHints, inside)),
    ...listOrNone('prefabs', keep(intent.prefabs, inside)),
  };
  sc.map.assets = keep(sc.map.assets, inside);
  sc.lights = keep(sc.lights, inside);
  sc.sounds = keep(sc.sounds, inside);
  sc.zones = sc.zones.flatMap((z) => {
    if (!here(z)) return [z];
    const rest = fromClip(difference(asGeom(z.shape), asGeom(shape)));
    return rest.length ? [{ ...z, shape: rest }] : [];
  });
  sc.walls = sc.walls.flatMap((w) => {
    const run = [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];
    if (!here(w) || !piecesIn(run, shape).length) return [w];
    return piecesIn(run, everywhere, shape).map((pts, i) => ({ ...w, id: i ? ids('w') : w.id, x1: pts[0]!.x, y1: pts[0]!.y, x2: pts[pts.length - 1]!.x, y2: pts[pts.length - 1]!.y }));
  });
  state.selection = null;
  markDirty();
  recomputeVision();
  emit();
  return true;
}

/** `{ [key]: list }` if it has entries, else nothing (an empty list is left out of the file). */
function listOrNone<K extends string, T>(key: K, list: readonly T[]): Partial<Record<K, T[] | undefined>> {
  // An empty list is undefined, not left out: spread over an intent, it takes the old list away.
  return { [key]: list.length ? [...list] : undefined } as Partial<Record<K, T[] | undefined>>;
}

/** New ids, none taken in the scene or by one made before. */
function idMaker(): (prefix: string) => string {
  const sc = state.scene;
  const taken = new Set<string>([...[...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.hidden.sounds, ...sc.templates, ...sc.tokens, ...sc.map.assets, ...sc.ownAssets, ...sc.hidden.assets, ...sc.ownPaths].map((x) => x.id), ...intentIds(sc.map.intent ?? {})]);
  return (prefix) => {
    const id = newId(slugId(prefix, 'el').slice(0, 40), (x) => taken.has(x));
    taken.add(id);
    return id;
  };
}

/** Starts "Einfügen": the clipboard follows the pointer as a ghost; a click puts it down. */
/** "Als Prefab speichern" (E-96): asks for a name while something is selected. */
export function startSavePrefab(): boolean {
  if (state.layer !== 'map' || !selectionNow()) {
    log('log.noSelection');
    emit();
    return false;
  }
  state.savePrefabCommand = { name: '' };
  emit();
  return true;
}

export function updateSavePrefab(name: string): void {
  if (!state.savePrefabCommand) return;
  state.savePrefabCommand = { name };
  emit();
}

export function endSavePrefab(): void {
  state.savePrefabCommand = null;
  emit();
}

export function startPasteCommand(): boolean {
  if (state.layer !== 'map') return false;
  if (!clipboard) {
    log('log.clipboardEmpty');
    emit();
    return false;
  }
  setTool('paste');
  state.pasteCommand = { rotation: 0, flip: false, stepOffset: 0, featherCells: 0 };
  emit();
  return true;
}

export function updatePasteCommand(patch: Partial<PasteCommand>): void {
  const c = state.pasteCommand;
  if (!c) return;
  state.pasteCommand = { ...c, ...patch, ...(patch.featherCells !== undefined ? { featherCells: Math.max(0, Math.min(10, patch.featherCells)) } : {}) };
  emit();
}

export function endPasteCommand(): void {
  state.pasteCommand = null;
  if (state.tool === 'paste') state.tool = 'select';
  emit();
}

/** The cell corner a paste lands on for the pointer at `p`. */
function pasteAnchor(p: Point): Point {
  const c = toCellSpace(state.scene.map.grid, p);
  return { x: Math.round(c.x), y: Math.round(c.y) };
}

/** The ghost of a paste at `p` (map px): the outline and the lines, turned. */
export function pasteGhost(p: Point | null): { outline: Point[][]; lines: Point[][] } | null {
  const c = state.pasteCommand;
  if (!c || !clipboard || !p || state.tool !== 'paste') return null;
  const grid = state.scene.map.grid;
  const at = pasteAnchor(p);
  const place = (q: Point) => {
    const r = turnCells(q, c);
    return fromCellSpace(grid, { x: at.x + r.x, y: at.y + r.y });
  };
  return {
    outline: clipboard.outline.map((ring) => ring.map(place)),
    lines: [...clipboard.wallLines.map((l) => l.points.map(place)), ...clipboard.walls.map((w) => [place({ x: w.x1, y: w.y1 }), place({ x: w.x2, y: w.y2 })])],
  };
}

/**
 * Puts the clipboard down with its anchor on the cell corner nearest `p` (E-96) – one step of
 * undo: the raster into the layer painted in (or the base), everything else on the current layer
 * and storey with new ids, turned and mirrored as the command says.
 */
export function pasteAt(p: Point): boolean {
  const c = state.pasteCommand;
  const clip = clipboard;
  if (!c || !clip || !state.mapFile) return false;
  checkpoint('tool.paste');
  const sc = state.scene;
  const grid = sc.map.grid;
  const cell = grid.cellWidth;
  const at = pasteAnchor(p);
  const place = (q: Point): Point => {
    const r = turnCells(q, c);
    return fromCellSpace(grid, { x: at.x + r.x, y: at.y + r.y });
  };
  // Vectors (handles) turn without moving.
  const vec = (x: number, y: number) => {
    const r = turnCells({ x, y }, c);
    return { x: r.x * cell, y: r.y * cell };
  };
  if (clip.raster && terrainEditable()) {
    const { view, commit } = paintTarget(ownTerrain() ?? emptyTerrain([defaultTerrainBiome(sc.map.mapType, sc.map.biome)]));
    const pasted = pasteRaster(view, sc.map.storey ?? 'map', clip.raster, at, c, c.stepOffset, c.featherCells);
    if (pasted.paletteFull) log('log.biomePaletteFull');
    setTerrain(state.mapFile, commit(pasted.terrain));
    terrainChanged(true);
  }
  const ids = idMaker();
  // On the current layer and storey whatever the copy came from (the base: none).
  const where = onCurrentLayer();
  const plain = <T extends { storey?: string; layer?: string }>(x: T): Omit<T, 'storey' | 'layer'> => {
    const { storey: _s, layer: _l, ...rest } = x;
    return rest;
  };
  const fresh = new Map<string, string>();
  const idFor = (old: string, prefix: string) => {
    const id = ids(prefix);
    fresh.set(old, id);
    return id;
  };
  const intent = sc.map.intent ?? {};
  const wallLines = clip.wallLines.map((l) => ({ ...plain(l), ...where, id: idFor(l.id, 'wl'), points: l.points.map(place) }));
  const openings = clip.openings.flatMap((o) => {
    const wall = o.wall ? fresh.get(o.wall) : undefined;
    if (o.wall && !wall) return [];
    const { wall: _w, ...rest } = plain(o);
    const opensTo = c.flip && o.opensTo ? (o.opensTo === 'left' ? 'right' : 'left') : o.opensTo;
    return [{ ...rest, ...where, ...place(o), id: ids('op'), width: o.width * cell, ...(wall ? { wall } : {}), ...(opensTo ? { opensTo } : {}) } as Opening];
  });
  const paths = clip.paths.map((pa) => ({
    ...plain(pa),
    ...where,
    id: idFor(pa.id, 'pa'),
    width: pa.width * cell,
    nodes: pa.nodes.map((n) => {
      const q = place(n);
      const i = vec(n.inX, n.inY);
      const o = vec(n.outX, n.outY);
      return { x: q.x, y: q.y, inX: i.x, inY: i.y, outX: o.x, outY: o.y, ...(n.w ? { w: n.w * cell } : {}) };
    }),
  }));
  const crossings = clip.crossings.map((x) => {
    const { path: old, ...rest } = plain(x);
    const path = old ? fresh.get(old) : undefined;
    return { ...rest, ...where, id: ids('cx'), a: place(x.a), b: place(x.b), width: x.width * cell, ...(path ? { path } : {}) };
  });
  const anchored = <T extends { id: string; x: number; y: number; storey?: string; layer?: string }>(list: readonly T[], prefix: string, own: { storey?: string; layer?: string } = where) => list.map((x) => ({ ...plain(x), ...own, ...place(x), id: ids(prefix) }));
  // Rooms and water bodies have a storey, no layer.
  const storeyOnly = onCurrentStorey();
  const prefabs = anchored(clip.prefabs, 'pf').map((pf) => {
    const rotation = ((c.flip ? c.rotation - pf.rotation : c.rotation + pf.rotation) + 720) % 360;
    return { ...pf, rotation: rotation as PrefabPlacement['rotation'], flip: c.flip ? !pf.flip : !!pf.flip };
  });
  sc.map.intent = {
    ...intent,
    ...listOrNone('wallLines', [...(intent.wallLines ?? []), ...wallLines]),
    ...listOrNone('openings', [...(intent.openings ?? []), ...openings]),
    ...listOrNone('paths', [...(intent.paths ?? []), ...paths]),
    ...listOrNone('crossings', [...(intent.crossings ?? []), ...crossings]),
    ...listOrNone('rooms', [...(intent.rooms ?? []), ...anchored(clip.rooms, 'rm', storeyOnly)]),
    ...listOrNone('waterBodies', [...(intent.waterBodies ?? []), ...anchored(clip.waterBodies, 'wb', storeyOnly)]),
    ...listOrNone('flowHints', [...(intent.flowHints ?? []), ...anchored(clip.flowHints, 'fh').map((h) => ({ ...h, angle: turnAngle(h.angle, c) }))]),
    ...listOrNone('prefabs', [...(intent.prefabs ?? []), ...prefabs]),
  };
  sc.map.assets = [...sc.map.assets, ...anchored(clip.assets, 'as').map((a) => {
    // Mirrored pictures are mirrored (E-96), not only turned.
    const { flip: _was, ...rest } = a;
    const t = turnPlacement(a.rotation, !!a.flip, c);
    return { ...rest, rotation: t.rotation, ...(t.flip ? { flip: true } : {}) };
  })];
  sc.lights = [...sc.lights, ...anchored(clip.lights, 'li')];
  sc.sounds = [...sc.sounds, ...anchored(clip.sounds, 'so')];
  sc.zones = [...sc.zones, ...clip.zones.map((z) => ({ ...plain(z), ...where, id: ids('ar'), shape: z.shape.map((poly) => ({ outer: poly.outer.map(([x, y]) => toXY(place({ x, y }))), holes: poly.holes.map((h) => h.map(([x, y]) => toXY(place({ x, y })))) })) }))];
  sc.walls = [...sc.walls, ...clip.walls.map((w) => {
    const a = place({ x: w.x1, y: w.y1 });
    const b = place({ x: w.x2, y: w.y2 });
    // A cliff's wall has its higher side on the left: mirrored, its ends swap.
    const [p1, p2] = c.flip && w.kind === 'cliff' ? [b, a] : [a, b];
    return { ...plain(w), ...where, id: ids('w'), x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  })];
  markDirty();
  recomputeVision();
  emit();
  return true;
}

/* ---------------------------------------------------------------- details: density and rolling anew (E-94) */

export type DetailTool = 'density' | 'reroll' | 'object';
export type DensityGroup = (typeof DENSITY_GROUPS)[number];

export interface DetailCommand {
  tool: DetailTool;
  /** Which group the density brush steers. */
  group: DensityGroup;
  /** How much denser (0: none … 4); Alt paints the inverse. */
  factor: number;
  /** The brush's size (cells). */
  sizeCells: number;
}

let lastDetail: Omit<DetailCommand, 'tool'> = { group: 'all', factor: 2, sizeCells: 3 };

/** Starts "Dichte" or "Neu würfeln" in the Map Forge (E-94). */
export function startDetailCommand(tool: DetailTool): void {
  if (state.layer !== 'map') return;
  setTool('detail');
  state.detailCommand = { tool, ...lastDetail };
  emit();
}

export function updateDetailCommand(patch: Partial<DetailCommand>): void {
  const c = state.detailCommand;
  if (!c) return;
  const next = { ...c, ...patch };
  next.factor = Math.max(0, Math.min(4, next.factor));
  next.sizeCells = Math.max(0.5, Math.min(20, next.sizeCells));
  state.detailCommand = next;
  const { tool: _t, ...rest } = next;
  lastDetail = rest;
  emit();
}

export function endDetailCommand(): void {
  state.detailCommand = null;
  if (state.tool === 'detail') state.tool = 'select';
  emit();
}

/** Sets the derived overrides' areas: unsaved. Take a step of undo before. */
function setScatterAreas(patch: Partial<DerivedOverrides>): void {
  const m = state.scene.map;
  const d: DerivedOverrides = { pinned: {}, suppressed: {}, moved: {}, variant: {}, regions: [], reseeds: [], ...(m.intent?.derived ?? {}), ...patch };
  const empty = !Object.keys(d.pinned).length && !Object.keys(d.suppressed).length && !Object.keys(d.moved).length && !Object.keys(d.variant).length && !d.regions.length && !d.reseeds.length;
  const { derived: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(empty ? {} : { derived: d }) };
  markDirty();
  recomputeVision();
  emit();
}

/** A stroke of "Dichte" along `path` (map px): the group that much denser there (Alt: the inverse) – one step of undo. */
export function addDensityStroke(path: readonly Point[], invert: boolean): string | null {
  const c = state.detailCommand;
  if (!c || c.tool !== 'density' || !path.length) return null;
  const shape = strokeArea(path.map((p) => [p.x, p.y] as [number, number]), (c.sizeCells / 2) * state.scene.map.grid.cellWidth);
  if (!shape) return null;
  checkpoint();
  const id = freshId('rg');
  const factor = invert ? (c.factor > 0 ? Math.min(4, 1 / c.factor) : 4) : c.factor;
  const storey = state.scene.map.storey;
  setScatterAreas({ regions: [...(state.scene.map.intent?.derived?.regions ?? []), { id, shape: [shape], group: c.group, factor: Math.round(factor * 100) / 100, ...(storey ? { storey } : {}) }] });
  return id;
}

/** "Neu würfeln" over the rectangle from `a` to `b` (map px): its scattering mixed anew – one step of undo. */
export function addReseed(a: Point, b: Point): string | null {
  const c = state.detailCommand;
  if (!c || c.tool !== 'reroll' || Math.abs(a.x - b.x) < 2 || Math.abs(a.y - b.y) < 2) return null;
  checkpoint();
  const id = freshId('rs');
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  const storey = state.scene.map.storey;
  const shape = { outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] };
  setScatterAreas({ reseeds: [...(state.scene.map.intent?.derived?.reseeds ?? []), { id, shape: [shape], seed: Math.floor(Math.random() * 2 ** 31), ...(storey ? { storey } : {}) }] });
  return id;
}

/** Alt+click with a detail tool: the last of its areas at `p` goes – one step of undo. */
export function removeScatterAreaAt(p: Point): boolean {
  const c = state.detailCommand;
  if (!c) return false;
  const a = scatterAreasOf(state.scene);
  const list = c.tool === 'density' ? a.density : a.reseeds;
  const hit = [...list].reverse().find((r) => isInside(r.shape, [p.x, p.y]));
  if (!hit) return false;
  checkpoint();
  const d = state.scene.map.intent?.derived;
  if (c.tool === 'density') setScatterAreas({ regions: (d?.regions ?? []).filter((r) => r.id !== hit.id) });
  else setScatterAreas({ reseeds: (d?.reseeds ?? []).filter((r) => r.id !== hit.id) });
  return true;
}

/* ---------------------------------------------------------------- single scattered objects (E-51, E-94) */

/** The scattered objects shown in the DM window (after the overrides), with their keys. */
function shownScatter(): Placed[] {
  const s = scatterOf(state.scene, ownTerrain());
  return s ? [...s.shown.values()].flat() : [];
}

/** "Objekt": the scattered object at `p` – the smallest under the pointer –, selected; none there: none. */
export function selectScatterAt(p: Point): string | null {
  const hit = shownScatter()
    .filter((o) => Math.hypot(o.x - p.x, o.y - p.y) < Math.max(o.size * 0.4, state.scene.map.grid.cellWidth * 0.2))
    .sort((a, b) => a.size - b.size)[0];
  state.selectedScatter = hit?.key ?? null;
  emit();
  return state.selectedScatter;
}

/** The selected scattered object as shown, what overrides it, and why its rule put it there. */
export function selectedScatterNow(): { object: Placed; pinned: boolean; moved: boolean; variant: boolean; explained: RuleExplained | null; variants: number } | null {
  const key = state.selectedScatter;
  if (!key) return null;
  const object = shownScatter().find((o) => o.key === key);
  if (!object) return null;
  const d = state.scene.map.intent?.derived;
  const t = ownTerrain();
  const s = scatterOf(state.scene, t);
  const raw = s ? [...s.raw.values()].flat().find((o) => o.key === key) : undefined;
  const view = JSON.stringify(terrainView(state.scene));
  const cache = scatterCaches.get(view);
  const explained = t && cache && raw ? explainRule({ blocks: shownTerrain(state.scene, t), grid: state.scene.map.grid, palette: t.biomePalette, stepFt: t.stepFt, rockGround: rockOf(state.scene).rockGround, seed: 1 }, cache, raw.rule, raw) : null;
  const group = objectGroupOf(object.asset);
  return { object, pinned: !!d?.pinned[key], moved: !!d?.moved[key], variant: !!d?.variant[key], explained, variants: group ? OBJECT_GROUPS[group]!.length : 1 };
}

/** Changes the overrides of the selected object: `change` gets them and the object – one step of undo unless `undo` is false (dragging). */
function changeScatter(change: (d: DerivedOverrides, o: Placed) => void, undo = true): void {
  const key = state.selectedScatter;
  const object = key ? shownScatter().find((o) => o.key === key) : null;
  if (!key || !object) return;
  if (undo) checkpoint();
  const m = state.scene.map;
  const d: DerivedOverrides = structuredClone({ pinned: {}, suppressed: {}, moved: {}, variant: {}, regions: [], reseeds: [], ...(m.intent?.derived ?? {}) });
  change(d, object);
  setScatterAreas(d);
}

/** Deletes the selected scattered object: it stays gone, also when the ground changes (E-51). */
export function deleteSelectedScatter(): boolean {
  const key = state.selectedScatter;
  if (!key) return false;
  changeScatter((d) => {
    delete d.pinned[key];
    delete d.moved[key];
    delete d.variant[key];
    d.suppressed[key] = true;
  });
  state.selectedScatter = null;
  emit();
  return true;
}

/** Moves the selected scattered object to `p`, still bound to its rule (pinned: frozen there). */
export function moveSelectedScatter(p: Point, undo: boolean): void {
  const key = state.selectedScatter;
  if (!key) return;
  changeScatter((d, o) => {
    const pin = d.pinned[key];
    if (pin) d.pinned[key] = { ...pin, x: p.x, y: p.y };
    else d.moved[key] = { x: p.x, y: p.y, rotation: d.moved[key]?.rotation ?? o.rotation, scale: d.moved[key]?.scale ?? 1 };
  }, undo);
}

/** Pins the selected scattered object as it is now – the rules no longer touch it – or lets it go again. */
export function pinSelectedScatter(on: boolean): void {
  const key = state.selectedScatter;
  if (!key) return;
  // The size as its rule made it (and as moved).
  const raw = [...(scatterOf(state.scene, ownTerrain())?.raw.values() ?? [])].flat().find((x) => x.key === key);
  const movedScale = state.scene.map.intent?.derived?.moved[key]?.scale ?? 1;
  changeScatter((d, o) => {
    if (!on) {
      delete d.pinned[key];
      return;
    }
    const asset = SCATTER_ASSETS.find((a) => a.id === o.asset);
    const size = raw ? (raw.size * o.size) / Math.max(1, o.size) : o.size;
    const before = raw ? SCATTER_ASSETS.find((a) => a.id === raw.asset) : undefined;
    const rawScale = raw && before ? raw.size / (before.cells * state.scene.map.grid.cellWidth) : asset ? size / (asset.cells * state.scene.map.grid.cellWidth) : 1;
    d.pinned[key] = { x: o.x, y: o.y, rotation: o.rotation, scale: rawScale * movedScale, assetPath: `${BUILTIN_OBJECT}${o.asset}` };
    delete d.moved[key];
    delete d.variant[key];
  });
}

/** The next variant of the selected scattered object's group (V). */
export function cycleScatterVariant(): void {
  const key = state.selectedScatter;
  if (!key) return;
  changeScatter((d, o) => {
    const group = objectGroupOf(o.asset);
    if (!group) return;
    const ids = OBJECT_GROUPS[group]!;
    const next = ids[(ids.indexOf(o.asset) + 1) % ids.length]!;
    const pin = d.pinned[key];
    if (pin) d.pinned[key] = { ...pin, assetPath: `${BUILTIN_OBJECT}${next}`, variant: undefined };
    else d.variant[key] = next;
  });
}

/** The selected scattered object back as the rules put it. */
export function resetSelectedScatter(): void {
  const key = state.selectedScatter;
  if (!key) return;
  changeScatter((d) => {
    delete d.pinned[key];
    delete d.moved[key];
    delete d.variant[key];
    delete d.suppressed[key];
  });
}

/**
 * Overrides whose object the rules no longer put anywhere (E-51): they stay in the file and are
 * not applied – how many there are, for the DM to see.
 */
export function orphanedScatterOverrides(): string[] {
  const s = scatterOf(state.scene, ownTerrain());
  return s ? orphanedOverrides(s.raw, objectOverridesOf(state.scene) ?? undefined) : [];
}

/** Removes the orphaned overrides (the DM's choice; they otherwise stay) – one step of undo. */
export function dropOrphanedScatterOverrides(): void {
  const keys = orphanedScatterOverrides();
  if (!keys.length) return;
  checkpoint();
  const d: DerivedOverrides = structuredClone({ pinned: {}, suppressed: {}, moved: {}, variant: {}, regions: [], reseeds: [], ...(state.scene.map.intent?.derived ?? {}) });
  for (const k of keys) {
    delete d.suppressed[k];
    delete d.moved[k];
    delete d.variant[k];
  }
  setScatterAreas(d);
}

/** The selected scattered object for the overlay: where and how large. */
export function selectedScatterMark(): { x: number; y: number; r: number } | null {
  const key = state.selectedScatter;
  const o = key ? shownScatter().find((x) => x.key === key) : null;
  return o ? { x: o.x, y: o.y, r: Math.max(o.size * 0.4, state.scene.map.grid.cellWidth * 0.25) } : null;
}

/** What the DM's overlay outlines of the detail tool's areas on the storey shown. */
export function scatterAreaMarks(): { shape: readonly Polygon[]; group?: DensityGroup; rule?: string; factor?: number }[] {
  const c = state.detailCommand;
  if (!c) return [];
  const a = scatterAreasOf(state.scene);
  return c.tool === 'density' ? a.density.map((r) => ({ shape: r.shape, factor: r.factor, ...(r.group ? { group: r.group } : {}), ...(r.rule ? { rule: r.rule } : {}) })) : a.reseeds.map((r) => ({ shape: r.shape }));
}

/* ---------------------------------------------------------------- water bodies by hand (E-93) */

/** The kinds and levels set by hand on the storey `sc` shows (E-93). */
function waterSettingsOf(sc: Scene): WaterBodyEntry[] {
  return (sc.map.intent?.waterBodies ?? []).filter((e) => (e.storey ?? null) === (sc.map.storey ?? null));
}

/** The water of `sc`'s terrain as the DM works it out: its arrows, its settings, frozen where Winter is. */
function foundWaterOf(sc: Scene, terrain: TerrainState, blocks: ReadonlyMap<string, RasterBlock>): FoundWater {
  const grid = sc.map.grid;
  const settings = waterSettingsOf(sc).map((e) => {
    const [px, py] = supportPointAt(grid, e);
    return { px, py, ...(e.kind ? { kind: e.kind } : {}), ...(e.levelFt !== undefined ? { levelFt: e.levelFt } : {}) };
  });
  const cold = winterAt(blocks, grid, terrain.biomePalette, shownMoodOf(sc).season);
  return findWater({ blocks, missingIsUnknown: false }, terrain.stepFt, flowHintsOf(sc).map((h) => flowArrow(grid, h)), { settings, ...(cold ? { cold } : {}) });
}

/** The deep and rushing water `sc` shows, as outlines for an export's regions (E-98); none without terrain. */
export function waterRegionsOf(sc: Scene, terrain: TerrainState | null): WaterRegion[] {
  if (!terrain) return [];
  const blocks = shownTerrain(sc, terrain);
  return blockWaterRegions(blocks, terrain.stepFt, foundWaterOf(sc, terrain, blocks), sc.map.grid);
}

let bodyMemo: { blocks: ReadonlyMap<string, RasterBlock>; key: string; found: FoundWater } | null = null;

/** The water of the storey shown in the DM window (kept while blocks and settings stay). */
function ownWater(): FoundWater | null {
  const t = ownTerrain();
  if (!t) return null;
  const blocks = shownTerrain(state.scene, t);
  const key = JSON.stringify([t.stepFt, state.scene.map.grid, flowHintsOf(state.scene), waterSettingsOf(state.scene), t.biomePalette, shownMoodOf(state.scene).season ?? null]);
  if (bodyMemo?.blocks !== blocks || bodyMemo.key !== key) bodyMemo = { blocks, key, found: foundWaterOf(state.scene, t, blocks) };
  return bodyMemo.found;
}

/** "Wasserkörper" in the Map Forge (E-93): a click on water selects its body. */
export function startWaterBodyTool(): void {
  if (state.layer !== 'map') return;
  setTool('water-body');
}

/** Selects the body at `p` (none there: no selection). */
export function selectWaterAt(p: Point | null): void {
  const found = ownWater();
  state.selectedWater = p && found?.at(...supportPointAt(state.scene.map.grid, p)) ? p : null;
  emit();
}

/** The selected body as worked out now, with the entry set by hand for it (none: null). */
export function selectedWaterNow(): { body: WaterBody; entry: WaterBodyEntry | null; points: [number, number][] } | null {
  const p = state.selectedWater;
  const found = ownWater();
  if (!p || !found) return null;
  const grid = state.scene.map.grid;
  const body = found.at(...supportPointAt(grid, p));
  if (!body) return null;
  const entry = waterSettingsOf(state.scene).find((e) => found.at(...supportPointAt(grid, e)) === body) ?? null;
  return { body, entry, points: found.points(body.index) };
}

/** Sets the selected body's kind or level (null: as found; an entry with neither goes) – one step of undo. */
export function updateSelectedWater(patch: { kind?: WaterKind | null; levelFt?: number | null }): void {
  const p = state.selectedWater;
  const sel = selectedWaterNow();
  if (!p || !sel) return;
  const m = state.scene.map;
  const base: WaterBodyEntry = sel.entry ?? { id: freshId('wb'), x: p.x, y: p.y, ...(m.storey ? { storey: m.storey } : {}) };
  const next: WaterBodyEntry = { ...base };
  if (patch.kind !== undefined) {
    if (patch.kind) next.kind = patch.kind;
    else delete next.kind;
  }
  if (patch.levelFt !== undefined) {
    if (patch.levelFt !== null && Number.isFinite(patch.levelFt)) next.levelFt = Math.max(-1000, Math.min(1000, Math.round(patch.levelFt * 4) / 4));
    else delete next.levelFt;
  }
  if (JSON.stringify(next) === JSON.stringify(sel.entry)) return;
  checkpoint();
  const list = (m.intent?.waterBodies ?? []).filter((e) => e.id !== base.id);
  if (next.kind || next.levelFt !== undefined) list.push(next);
  const { waterBodies: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(list.length ? { waterBodies: list } : {}) };
  markDirty();
  emit();
}

/* ---------------------------------------------------------------- flow hints (E-93) */

/** The arrows for the flow on the storey `sc` shows (E-93). */
function flowHintsOf(sc: Scene): FlowHint[] {
  return (sc.map.intent?.flowHints ?? []).filter((h) => (h.storey ?? null) === (sc.map.storey ?? null));
}

/** Sets the map's arrows for the flow: unsaved. Take a step of undo before. */
function setFlowHints(list: readonly FlowHint[]): void {
  const m = state.scene.map;
  const { flowHints: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(list.length ? { flowHints: [...list] } : {}) };
  markDirty();
  emit();
}

/** Starts "Fließrichtung" in the Map Forge (E-93): a drag on water puts an arrow, Alt removes one. */
export function startFlowCommand(): void {
  if (state.layer !== 'map') return;
  setTool('flow');
}

/** The arrow of the storey shown nearest to `p` within `tol` px; none: null. */
export function flowHintAt(p: Point, tol: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const h of flowHintsOf(state.scene)) {
    const d = Math.hypot(h.x - p.x, h.y - p.y);
    if (d <= tol && (!best || d < best.d)) best = { id: h.id, d };
  }
  return best?.id ?? null;
}

/** Puts an arrow at `at` pointing `angle` degrees (map coordinates) on the storey shown – one step of undo; none off water. */
export function addFlowHint(at: Point, angle: number): string | null {
  const t = ownTerrain();
  if (!t || !waterAtPx({ blocks: shownTerrain(state.scene, t), missingIsUnknown: false }, state.scene.map.grid, at)) return null;
  checkpoint();
  const id = freshId('fl');
  const storey = state.scene.map.storey;
  setFlowHints([...(state.scene.map.intent?.flowHints ?? []), { id, x: at.x, y: at.y, angle: Math.round(angle), ...(storey ? { storey } : {}) }]);
  return id;
}

/** Turns an arrow to `angle` degrees – one step of undo unless `undo` is false (dragging). */
export function aimFlowHint(id: string, angle: number, undo: boolean): void {
  const list = [...(state.scene.map.intent?.flowHints ?? [])];
  const i = list.findIndex((h) => h.id === id);
  if (i < 0) return;
  if (undo) checkpoint();
  list[i] = { ...list[i]!, angle: Math.round(angle) };
  setFlowHints(list);
}

/** Removes an arrow – one step of undo. */
export function removeFlowHint(id: string): void {
  const list = state.scene.map.intent?.flowHints ?? [];
  if (!list.some((h) => h.id === id)) return;
  checkpoint();
  setFlowHints(list.filter((h) => h.id !== id));
}

/** What the DM's overlay draws of the arrows on the storey shown. */
export function flowHintMarks(): { id: string; x: number; y: number; angle: number }[] {
  return flowHintsOf(state.scene).map((h) => ({ id: h.id, x: h.x, y: h.y, angle: h.angle }));
}

/* ---------------------------------------------------------------- the source tool (E-93) */

export interface SourceCommand {
  /** Where the river starts (map px); none: not clicked yet. */
  at: Point | null;
  /** Its width at the source (cells). */
  widthCells: number;
  /** Picks its meander ("Neu würfeln"). */
  seed: number;
}

/** The last width chosen, for the next time the tool starts. */
let lastSourceWidth = 1;
let riverMemo: { key: string; blocks: ReadonlyMap<string, RasterBlock>; river: River } | null = null;

const newSeed = () => Math.floor(Math.random() * 1_000_000);

/** Starts "Quelle" in the Map Forge (E-93): a click proposes a river as a ghost, OK takes it. */
export function startSourceCommand(): void {
  if (state.layer !== 'map') return;
  // Terrain that could not be read stays as it is (E-55): no river is put into it.
  if (!terrainEditable()) {
    if (state.mapFile && terrainBroken(state.mapFile)) log('log.terrainReadOnly');
    return;
  }
  setTool('source');
  state.sourceCommand = { at: null, widthCells: lastSourceWidth, seed: newSeed() };
  emit();
}

export function updateSourceCommand(patch: Partial<SourceCommand>): void {
  const c = state.sourceCommand;
  if (!c) return;
  state.sourceCommand = { ...c, ...patch, ...(patch.widthCells !== undefined ? { widthCells: Math.max(0.5, Math.min(6, patch.widthCells)) } : {}) };
  lastSourceWidth = state.sourceCommand.widthCells;
  emit();
}

/** "Neu würfeln": the same river meandering otherwise. */
export function rerollSource(): void {
  updateSourceCommand({ seed: newSeed() });
}

/** The river proposed from where the DM clicked (a ghost); none: no click yet. */
export function sourceGhost(): River | null {
  const c = state.sourceCommand;
  if (!c?.at) return null;
  // Outside the map's area no river starts.
  const a = mapArea(state.scene);
  if (c.at.x < a.x || c.at.y < a.y || c.at.x > a.x + a.width || c.at.y > a.y + a.height) return null;
  const t = ownTerrain();
  const blocks = t ? shownTerrain(state.scene, t) : NO_BLOCKS;
  const sc = state.scene;
  const key = JSON.stringify([c, sc.map.grid, mapArea(sc), t?.stepFt ?? 10]);
  if (riverMemo?.key === key && riverMemo.blocks === blocks) return riverMemo.river;
  const river = riverFrom({ blocks, missingIsUnknown: false }, c.at, { grid: sc.map.grid, stepFt: t?.stepFt ?? 10, widthCells: c.widthCells, seed: c.seed, area: mapArea(sc) });
  riverMemo = { key, blocks, river };
  return river;
}

/** OK: the river proposed becomes water (and its source is noted) – one step of undo; the tool stays for the next one. */
export function acceptSource(): boolean {
  const c = state.sourceCommand;
  const river = sourceGhost();
  if (!c?.at || !river || !state.mapFile || !terrainEditable()) return false;
  const sc = state.scene;
  const { view: base, commit } = paintTarget(ownTerrain() ?? emptyTerrain([defaultTerrainBiome(sc.map.mapType, sc.map.biome)]));
  const stack = sc.map.storey ?? 'map';
  checkpoint();
  setTerrain(state.mapFile, commit(paintWater(base, stack, riverWater(river, sc.map.grid), false)));
  const storey = sc.map.storey;
  const sourceEntry = { id: freshId('src'), x: c.at.x, y: c.at.y, width: c.widthCells * sc.map.grid.cellWidth, seed: c.seed, ...(storey ? { storey } : {}) };
  const { waterSources: old, ...intent } = sc.map.intent ?? {};
  sc.map.intent = { ...intent, waterSources: [...(old ?? []), sourceEntry] };
  state.sourceCommand = { ...c, at: null, seed: newSeed() };
  terrainChanged(true);
  return true;
}

/** Cancel: the ghost goes; with none, the tool ends. */
export function cancelSource(): void {
  const c = state.sourceCommand;
  if (c?.at) state.sourceCommand = { ...c, at: null };
  else {
    state.sourceCommand = null;
    if (state.tool === 'source') state.tool = 'select';
  }
  emit();
}

/** The opening of the storey shown whose gap `p` lies in (within `tol` px); none: null. */
export function openingAt(p: Point, tol: number): string | null {
  let best: { id: string; d: number } | null = null;
  for (const o of structuresOf(state.scene, ownTerrain()).placed) {
    const dx = o.b.x - o.a.x;
    const dy = o.b.y - o.a.y;
    const t = Math.max(0, Math.min(1, ((p.x - o.a.x) * dx + (p.y - o.a.y) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(o.a.x + dx * t - p.x, o.a.y + dy * t - p.y);
    if (d <= tol && (!best || d < best.d)) best = { id: o.id, d };
  }
  return best?.id ?? null;
}

/**
 * What the DM's overlay marks of the openings shown (E-92): secret doors, the selected one, and
 * round a breach its rubble as difficult terrain – a cell to either side (DM only; the app does not
 * charge movement, E-34).
 */
export function openingMarks(): { a: Point; b: Point; secret: boolean; found: boolean; selected: boolean; rough?: Point[] }[] {
  const cell = state.scene.map.grid.cellWidth;
  return structuresOf(state.scene, ownTerrain()).placed.map((o) => ({ a: o.a, b: o.b, secret: o.secret, found: o.found, selected: o.id === state.selectedOpening, ...(o.kind === 'breach' ? { rough: roughAround(o.a, o.b, cell) } : {}) }));
}

/** The difficult ground round a breach from `a` to `b`: a cell to either side, a quarter beyond its ends. */
function roughAround(a: Point, b: Point, cell: number): Point[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  const n = { x: -u.y * cell, y: u.x * cell };
  const s = { x: a.x - u.x * cell * 0.25, y: a.y - u.y * cell * 0.25 };
  const e = { x: b.x + u.x * cell * 0.25, y: b.y + u.y * cell * 0.25 };
  return [{ x: s.x + n.x, y: s.y + n.y }, { x: e.x + n.x, y: e.y + n.y }, { x: e.x - n.x, y: e.y - n.y }, { x: s.x - n.x, y: s.y - n.y }];
}

export function selectOpening(id: string | null): void {
  state.selectedOpening = id;
  emit();
}

/** Changes an opening (kind, look, width, place) – one step of undo unless `undo` is false (dragging). */
export function updateOpening(id: string, patch: Partial<Omit<Opening, 'id'>>, undo = true): void {
  const list = openingsNow();
  const i = list.findIndex((o) => o.id === id);
  if (i < 0) return;
  if (undo) checkpoint();
  const next = { ...list[i]!, ...patch };
  if (patch.kind && !patch.width) next.width = OPENING_LOOKS[patch.kind].width * state.scene.map.grid.cellWidth;
  if (next.kind !== 'door' && next.kind !== 'double-door') next.secret = false;
  list[i] = next;
  setOpenings(list);
}

/** Deletes the selected opening – one step of undo. */
export function deleteSelectedOpening(): boolean {
  const id = state.selectedOpening;
  const list = openingsNow();
  if (!id || !list.some((o) => o.id === id)) return false;
  checkpoint();
  state.selectedOpening = null;
  state.selectedRoom = null;
  setOpenings(list.filter((o) => o.id !== id));
  return true;
}

/**
 * In play, a click on an opening (E-92): a secret door not found is found (it stays shut); else
 * it opens or shuts – a door, a double door, a found secret door, a portcullis. One step of undo.
 */
export function toggleOpening(id: string): boolean {
  const placed = structuresOf(state.scene, ownTerrain()).placed.find((o) => o.id === id);
  if (!placed || !['door', 'double-door', 'portcullis'].includes(placed.kind)) return false;
  checkpoint();
  if (placed.secret && !placed.found) {
    state.scene.openingsOpen = { ...state.scene.openingsOpen, [`${id}:found`]: true };
    log('log.secretDoorFound');
  } else {
    state.scene.openingsOpen = { ...state.scene.openingsOpen, [id]: !placed.open };
    log(placed.open ? 'log.doorClosed' : 'log.doorOpened');
  }
  markDirty();
  recomputeVision();
  emit();
  return true;
}

/** Starts "draw walls" in the Map Forge (one command at a time: another tool ends it). */
export function startWallCommand(): void {
  if (state.layer !== 'map') return;
  const kind = state.wallCommand?.kind ?? 'wall';
  state.wallCommand = { kind, chain: chainsByDefault(kind), flip: false, walls: [], start: null };
  state.areaCommand = null;
  dropCalibration();
  state.tool = 'wall';
  emit();
}

/** Changes the command's options; a new kind brings its own chain default unless `chain` is given. */
export function updateWallCommand(patch: Partial<Pick<WallCommand, 'kind' | 'chain' | 'flip'>>): void {
  const c = state.wallCommand;
  if (!c) return;
  const chain = patch.chain ?? (patch.kind && patch.kind !== c.kind ? chainsByDefault(patch.kind) : c.chain);
  state.wallCommand = { ...c, ...patch, chain, start: chain ? c.start : null };
  emit();
}

/** A click on the map: starts a piece, or ends it there (and goes on from there in a chain). */
export function addWallPoint(p: Point): void {
  const c = state.wallCommand;
  if (!c) return;
  if (!c.start) {
    state.wallCommand = { ...c, start: p };
  } else if (Math.hypot(c.start.x - p.x, c.start.y - p.y) >= 2) {
    const piece: Omit<Wall, 'id'> = { kind: c.kind, x1: c.start.x, y1: c.start.y, x2: p.x, y2: p.y, ...(c.kind === 'door' || c.kind === 'secret-door' ? { open: false } : {}) };
    state.wallCommand = { ...c, walls: [...c.walls, piece], start: c.chain ? p : null };
  }
  emit();
}

/** Esc, double-click: the chain ends; the next click starts a new one. */
export function endWallChain(): void {
  const c = state.wallCommand;
  if (!c?.start) return;
  state.wallCommand = { ...c, start: null };
  emit();
}

/** Takes the last drawn piece back (its start is where drawing goes on). */
export function undoWallPoint(): void {
  const c = state.wallCommand;
  if (!c) return;
  const last = c.walls.at(-1);
  if (!last) {
    state.wallCommand = { ...c, start: null };
  } else {
    state.wallCommand = { ...c, walls: c.walls.slice(0, -1), start: c.chain ? { x: last.x1, y: last.y1 } : null };
  }
  emit();
}

/** OK: adds the drawn walls to the map under new random ids, as one undoable step. */
export function finishWallCommand(): boolean {
  const c = state.wallCommand;
  if (!c || state.layer !== 'map') return false;
  if (c.walls.length > 0) {
    checkpoint();
    const ids: string[] = [];
    for (const w of c.walls) {
      const id = freshId('wall');
      // Pieces are kept in click order while drawing; "flip" applies to the cliffs on OK.
      state.scene.walls.push({ ...(c.flip && w.kind === 'cliff' ? reversed(w) : w), id, ...onCurrentLayer() });
      ids.push(id);
    }
    state.selectedWallIds = ids;
    log('log.wallsAdded', { n: ids.length });
    recomputeVision();
  }
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  state.tool = 'select';
  emit();
  return true;
}

export function cancelWallCommand(): void {
  if (!state.wallCommand) return;
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  if (state.tool === 'wall') state.tool = 'select';
  emit();
}

/** Selects a wall of the map; `toggle` (Shift) adds it to the selection or takes it out. */
export function selectWall(id: string | null, toggle = false): void {
  if (state.layer !== 'map') return;
  const sel = state.selectedWallIds;
  if (id !== null) state.selectedAssetId = null;
  if (id !== null) state.selectedSoundId = null;
  if (id !== null) {
    state.selectedStairId = null;
    state.selectedEntrance = null;
  }
  if (id === null) state.selectedWallIds = toggle ? sel : [];
  else if (toggle) state.selectedWallIds = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
  else state.selectedWallIds = [id];
  emit();
}

/** Selects every wall joined to `id` end to end (double-click). */
export function selectWallChain(id: string): void {
  if (state.layer !== 'map') return;
  state.selectedWallIds = chainOf(state.scene.walls, id);
  emit();
}

/**
 * Moves wall ends (a joint) live while dragging; `done` drops walls whose ends met. The caller
 * sets a checkpoint when the drag starts, so the whole drag is one undoable step.
 */
export function moveWallEnds(ends: readonly WallEnd[], to: Point, done: boolean): void {
  if (state.layer !== 'map' || ends.length === 0) return;
  const moved = moveEnds(state.scene.walls, ends, to);
  state.scene.walls = done ? withoutDegenerate(moved) : moved;
  if (done) {
    const left = new Set(state.scene.walls.map((w) => w.id));
    state.selectedWallIds = state.selectedWallIds.filter((id) => left.has(id));
  }
  markDirty();
  recomputeVision(done);
  emit();
}

/** Changes the kind of the selected walls (one step); doors start closed. */
export function setWallKind(kind: WallKind): void {
  const sel = new Set(state.selectedWallIds);
  if (state.layer !== 'map' || sel.size === 0) return;
  checkpoint();
  state.scene.walls = state.scene.walls.map((w) => {
    if (!sel.has(w.id)) return w;
    const { open: _open, ...rest } = w;
    return kind === 'door' || kind === 'secret-door' ? { ...rest, kind, open: false } : { ...rest, kind };
  });
  recomputeVision();
  emit();
}

/** Turns the selected cliffs round (one step): their upper and lower sides swap. */
export function flipSelectedCliffs(): void {
  const sel = new Set(state.selectedWallIds);
  if (state.layer !== 'map' || !state.scene.walls.some((w) => sel.has(w.id) && w.kind === 'cliff')) return;
  checkpoint();
  state.scene.walls = state.scene.walls.map((w) => (sel.has(w.id) && w.kind === 'cliff' ? reversed(w) : w));
  recomputeVision();
  emit();
}

/** Deletes the selected walls (one step). Scene overrides of them stay in their files, orphaned. */
export function deleteSelectedWalls(): void {
  const sel = new Set(state.selectedWallIds);
  if (state.layer !== 'map' || sel.size === 0) return;
  checkpoint();
  state.scene.walls = removeWalls(state.scene.walls, sel);
  state.selectedWallIds = [];
  state.selectedWallLine = null;
  state.selectedOpening = null;
  state.selectedRoom = null;
  log('log.wallsDeleted', { n: sel.size });
  recomputeVision();
  emit();
}

/* ---------- "Create area" command (DC-013) ---------- */

/** The running "create area" or "edit area" command: options and shape so far (not saved yet). */
export interface AreaCommand {
  /** The area being edited; `null` creates a new one. */
  areaId: string | null;
  tool: AreaTool;
  /** Whether a drawn part is added to the shape or cut out of it. */
  op: 'add' | 'subtract';
  name: string;
  secret: boolean;
  /** The area's own fog look; none uses the map's. */
  biome: FogBiome | null;
  color: string;
  shape: Polygon[];
}

const AREA_COLOR = '#7fd9cf';

/**
 * Starts "create area" – or "edit area" for `areaId` – in the Map Forge (one command at a time:
 * another tool ends it).
 */
export function startAreaCommand(areaId?: string): void {
  if (state.layer !== 'map') return;
  const z = areaId ? state.scene.zones.find((q) => q.id === areaId) : undefined;
  if (areaId && !z) return;
  state.areaCommand = z
    ? { areaId: z.id, tool: 'rect', op: 'add', name: z.name, secret: z.secret, biome: z.biome ?? null, color: z.color, shape: z.shape }
    : { areaId: null, tool: 'rect', op: 'add', name: '', secret: false, biome: null, color: AREA_COLOR, shape: [] };
  if (z) state.selectedZoneId = z.id;
  state.tool = 'area';
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  dropCalibration();
  emit();
}

export function updateAreaCommand(patch: Partial<Omit<AreaCommand, 'shape'>>): void {
  if (!state.areaCommand) return;
  state.areaCommand = { ...state.areaCommand, ...patch };
  emit();
}

/** A part drawn on the map: added to the shape or cut out of it (not undoable step by step: OK saves all). */
export function drawAreaPart(part: Polygon | null): void {
  const c = state.areaCommand;
  if (!c || !part) return;
  state.areaCommand = { ...c, shape: c.op === 'add' ? addShape(c.shape, part) : subtractShape(c.shape, part) };
  emit();
}

/** Why OK is not possible yet, if so. */
export function areaCommandProblem(c: AreaCommand): 'name' | 'shape' | null {
  if (!c.name.trim()) return 'name';
  if (c.shape.length === 0) return 'shape';
  return null;
}

/** A corner of the shape moved (live while dragging; `done` cleans the shape up at the end). */
export function moveAreaCorner(at: VertexRef, to: Point, done: boolean): void {
  const c = state.areaCommand;
  if (!c) return;
  const moved = moveVertex(c.shape, at, to);
  state.areaCommand = { ...c, shape: done ? normalizeShape(moved) : moved };
  emit();
}

/** OK: saves the new area under a new random id, or the edited one, as one undoable step. */
export function finishAreaCommand(): boolean {
  const c = state.areaCommand;
  if (!c || areaCommandProblem(c) || state.layer !== 'map') return false;
  const fields = { name: c.name.trim(), shape: c.shape, secret: c.secret, color: c.color };
  const existing = c.areaId ? state.scene.zones.find((z) => z.id === c.areaId) : undefined;
  if (c.areaId && !existing) return false;
  checkpoint();
  let id: string;
  if (existing) {
    id = existing.id;
    Object.assign(existing, fields, { discovered: !c.secret || existing.discovered });
    if (c.biome) existing.biome = c.biome;
    else delete existing.biome;
    log('log.areaChanged', { name: fields.name });
  } else {
    id = freshId('area');
    state.scene.zones.push({ id, ...fields, ...(c.biome ? { biome: c.biome } : {}), discovered: !c.secret, ...onCurrentLayer() });
    log('log.areaCreated', { name: fields.name });
  }
  state.selectedZoneId = id;
  state.areaCommand = null;
  state.tool = 'select';
  recomputeVision();
  emit();
  return true;
}

/* ---------- Layers in the Map Forge (E-28, DC-101) ---------- */

/** New elements of the Map Forge go on the current layer (none: the base layer). */
function onCurrentLayer(): { layer?: string; storey?: string } {
  const layer = state.layer === 'map' && state.currentLayer !== BASE_LAYER && state.scene.map.layers.some((l) => l.id === state.currentLayer) ? { layer: state.currentLayer } : {};
  // New elements go on the storey the DM works on (E-40).
  return { ...layer, ...onCurrentStorey() };
}

/** The storey new elements and figures go on (E-40). */
function onCurrentStorey(): { storey?: string } {
  return state.scene.map.storey ? { storey: state.scene.map.storey } : {};
}

/** Whether an element can be seen and changed in the Map Forge: its layer is neither hidden in the editor nor locked. */
export function editableInForge(el: { layer?: string }): boolean {
  if (!el.layer) return true;
  const l = state.scene.map.layers.find((x) => x.id === el.layer);
  return !l || (!l.editorHidden && !l.locked);
}

/** Whether a click may pick the element here: in the Map Forge only on layers neither hidden nor locked. */
export function editableHere(el: { layer?: string }): boolean {
  return state.layer !== 'map' || editableInForge(el);
}

/** Whether an element is drawn in the Map Forge (its layer not hidden in the editor). */
export function shownInForge(el: { layer?: string }): boolean {
  if (!el.layer) return true;
  return !state.scene.map.layers.find((x) => x.id === el.layer)?.editorHidden;
}

/** A new layer on top of the others, made current (one undoable step). */
export function createLayer(name: string): string | null {
  if (state.layer !== 'map' || !name.trim()) return null;
  checkpoint();
  const layers = state.scene.map.layers;
  const taken = new Set([BASE_LAYER, ...layers.map((l) => l.id)]);
  const id = newId(slugId(name, 'layer').slice(0, 40), (x) => taken.has(x));
  layers.push({ id, name: name.trim(), height: Math.max(0, ...layers.map((l) => l.height)) + 1, defaultActive: true, editorHidden: false, locked: false });
  state.currentLayer = id;
  emit();
  return id;
}

export function setCurrentLayer(id: string): void {
  state.currentLayer = id === BASE_LAYER || state.scene.map.layers.some((l) => l.id === id) ? id : BASE_LAYER;
  emit();
}

export type LayerPatch = Partial<Pick<MapLayer, 'name' | 'height' | 'defaultActive' | 'trigger' | 'counter' | 'editorHidden' | 'locked'>>;

/**
 * Changes a layer (one undoable step). A counter layer is mutual: setting one links both ways and
 * unlinks what either was linked to before; `undefined` in the patch removes a setting.
 */
export function updateLayer(id: string, patch: LayerPatch): void {
  if (state.layer !== 'map') return;
  const layers = state.scene.map.layers;
  const l = layers.find((x) => x.id === id);
  if (!l) return;
  checkpoint();
  const { counter, ...rest } = patch;
  if ('counter' in patch) {
    const byId = (x: string | undefined) => layers.find((y) => y.id === x);
    // Unlink this layer and the new partner from whatever they were paired with.
    for (const one of [l, byId(counter)]) {
      if (!one) continue;
      const old = byId(one.counter);
      if (old?.counter === one.id) delete old.counter;
      delete one.counter;
    }
    const partner = counter !== id ? byId(counter) : undefined;
    if (partner) {
      l.counter = partner.id;
      partner.counter = id;
    }
  }
  for (const [k, v] of Object.entries(rest) as [keyof LayerPatch, unknown][]) {
    if (v === undefined) delete l[k];
    else (l as Record<string, unknown>)[k] = v;
  }
  emit();
}

/** Swaps a layer's height with its neighbour above or below. */
export function moveLayer(id: string, dir: 'up' | 'down'): void {
  if (state.layer !== 'map') return;
  const sorted = [...state.scene.map.layers].sort((a, b) => a.height - b.height);
  const i = sorted.findIndex((l) => l.id === id);
  const j = dir === 'up' ? i + 1 : i - 1;
  if (i < 0 || j < 0 || j >= sorted.length) return;
  checkpoint();
  [sorted[i].height, sorted[j].height] = [sorted[j].height, sorted[i].height];
  if (sorted[i].height === sorted[j].height) sorted[dir === 'up' ? i : j].height += 1;
  emit();
}

/** Deletes a layer: its elements go on the base layer; links to it as counter layer go too. */
export function deleteLayer(id: string): void {
  if (state.layer !== 'map' || !state.scene.map.layers.some((l) => l.id === id)) return;
  checkpoint();
  const sc = state.scene;
  sc.map.layers = sc.map.layers.filter((l) => l.id !== id);
  for (const l of sc.map.layers) if (l.counter === id) delete l.counter;
  for (const el of [...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.map.assets]) if (el.layer === id) delete el.layer;
  if (state.currentLayer === id) state.currentLayer = BASE_LAYER;
  recomputeVision();
  emit();
}

/** Moves map elements (walls, areas, lights, sound sources, placed assets) onto a layer (one undoable step). */
export function setElementsLayer(ids: readonly string[], layerId: string): void {
  if (state.layer !== 'map') return;
  const want = new Set(ids);
  const sc = state.scene;
  const target = layerId !== BASE_LAYER && sc.map.layers.some((l) => l.id === layerId) ? layerId : null;
  checkpoint();
  for (const el of [...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.map.assets]) {
    if (!want.has(el.id)) continue;
    if (target) el.layer = target;
    else delete el.layer;
  }
  emit();
}

/* ---------- Layers in a scene (E-28, DC-101) ---------- */

/** Layers whose trigger area has a living character in it now: switching happens on entering and leaving. */
let layerInside = new Set<string>();

function triggerAreas(): Map<string, Polygon[]> {
  // The map's areas, also those a scene hides: a trigger is the DM's tool, not something players see.
  return new Map((state.mapDoc?.zones ?? []).map((z) => [z.id, z.shape]));
}

function characters(): Point[] {
  return state.scene.tokens.filter((t) => t.kind === 'pc' && t.hp > 0);
}

function charactersInTriggers(): Set<string> {
  if (state.layer === 'map') return new Set();
  return triggerChanges(state.scene.map.layers, triggerAreas(), characters(), new Set()).inside;
}

function layerActive(id: string): boolean {
  return activeLayers(state.scene.map.layers, state.scene.layersOn).has(id);
}

/**
 * Switches a layer in this scene (its counter layer goes the other way), one undoable step: while
 * editing the start state for the start, else for the play state.
 */
export function setLayerActive(id: string, on: boolean): void {
  const l = state.scene.map.layers.find((x) => x.id === id);
  if (state.layer === 'map' || !state.sceneDoc || !l) return;
  checkpoint();
  commitView();
  const doc = state.sceneDoc;
  const change: Record<string, boolean> = { [id]: on, ...(l.counter ? { [l.counter]: !on } : {}) };
  if (state.layer === 'start') {
    const start = startOf(doc);
    state.sceneDoc = { ...doc, start: { ...start, layers: { ...start.layers, ...change } } };
  } else {
    state.sceneDoc = { ...doc, layers: { ...doc.layers, ...change } };
  }
  // The view is rebuilt from the files; the selected token stays selected.
  const selected = state.selectedTokenId;
  refreshView();
  state.selectedTokenId = selected;
  log(on ? 'log.layerOn' : 'log.layerOff', { name: l.name });
  emit();
}

function applyLayerTriggers(): void {
  if (state.layer === 'map' || !state.scene.map.layers.some((l) => l.trigger)) return;
  const r = triggerChanges(state.scene.map.layers, triggerAreas(), characters(), layerInside);
  layerInside = r.inside;
  for (const id of r.on) if (!layerActive(id)) setLayerActive(id, true);
  for (const id of r.off) if (layerActive(id)) setLayerActive(id, false);
}

/* ---------- Assets placed on the map (DC-041) ---------- */

/** A library asset as placements need it: its size, variant group, picture (URL) and what it brings. */
export interface AssetInfo {
  name: string;
  kind: AssetKind;
  sizeCells?: { w: number; h: number };
  group?: string;
  /** Asset-protocol URL of the file; null until known or when the file is gone. */
  url: string | null;
  /** A tree's crown (E-94, built-in objects): drawn over the figures. */
  canopy?: boolean;
  video: boolean;
  cover?: AssetSidecar['cover'];
  light?: AssetSidecar['light'];
  effect?: AssetSidecar['effect'];
  anchor?: AssetSidecar['anchor'];
  door?: AssetSidecar['door'];
  interior?: AssetSidecar['interior'];
  /** What Asset-Sidecar v4 adds (E-96). */
  footprint?: AssetSidecar['footprint'];
  terrain?: AssetSidecar['terrain'];
  sound?: AssetSidecar['sound'];
  shadow?: AssetSidecar['shadow'];
  tint?: AssetSidecar['tint'];
  placeOn?: AssetSidecar['placeOn'];
  requires?: AssetSidecar['requires'];
}

/* ---------- Mood (E-71, E-97) ---------- */

/** The mood `scene` shows: the map's, the scene's own fields over it. */
export function moodOf(scene: Scene): Mood {
  return effectiveMood(scene.map.intent?.mood, scene.moodOverride);
}

/**
 * The mood `scene` is drawn and heard with (E-97): under the ground no weather, clouds or season
 * (no sky there); the haze stays, as a cave's mist. The panel edits `moodOf`.
 */
export function shownMoodOf(scene: Scene): Mood {
  const m = moodOf(scene);
  if (!undergroundScene(scene)) return m;
  const { weather: _w, clouds: _c, season: _s, ...rest } = m;
  return rest;
}

/**
 * Changes the mood (E-97): in the Map Forge the map's, in a scene its own over the map's (only the
 * fields it sets). `undefined` for a field takes it out (the map's or the default counts again).
 * `final` false while a slider moves: no step of undo yet.
 */
export function setMood(patch: Partial<Record<keyof Mood, Mood[keyof Mood] | undefined>>, final = true): void {
  const sc = state.scene;
  if (final) checkpoint('history.mood');
  const merge = (m: Mood | undefined): Mood | undefined => {
    const next: Record<string, unknown> = { ...(m ?? {}) };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete next[k];
      else next[k] = v;
    }
    return Object.keys(next).length ? (next as Mood) : undefined;
  };
  if (state.layer === 'map') {
    const mood = merge(sc.map.intent?.mood);
    const { mood: _old, ...rest } = sc.map.intent ?? {};
    sc.map.intent = { ...rest, ...(mood ? { mood } : {}) };
  } else {
    const mood = merge(sc.moodOverride);
    if (mood) sc.moodOverride = mood;
    else delete sc.moodOverride;
  }
  viewVersion++;
  markDirty();
  emit();
}

/** "Wie Karte" (E-97): the scene's own mood goes, the map's counts. */
export function resetSceneMood(): void {
  const sc = state.scene;
  if (state.layer === 'map' || !sc.moodOverride) return;
  checkpoint('history.mood');
  delete sc.moodOverride;
  viewVersion++;
  markDirty();
  emit();
}

/** The map's light direction (E-35, E-71): where the light falls towards, in degrees; one step of undo when `final`. */
export function setLightAngle(deg: number, final = true): void {
  if (state.layer !== 'map') return;
  if (final) checkpoint('history.mood');
  state.scene.map.lightAngle = ((Math.round(deg) % 360) + 360) % 360;
  viewVersion++;
  markDirty();
  emit();
}

/* ---------- Prefab instances (E-65, E-96) ---------- */

/** The instances on the storey shown that the Map Forge may change (their layer neither hidden nor locked). */
function editablePrefabs(): PrefabPlacement[] {
  const sc = state.scene;
  return (sc.map.intent?.prefabs ?? []).filter((x) => (x.storey ?? null) === (sc.map.storey ?? null) && editableInForge(x));
}

/** The instance at `p` (map px) in the Map Forge: inside its outline or on one of its assets; the topmost. */
export function prefabAt(p: Point): string | null {
  if (state.layer !== 'map') return null;
  const sc = state.scene;
  const grid = sc.map.grid;
  const mine = new Set(editablePrefabs().map((x) => x.id));
  const hit = [...instancesOf(sc)].reverse().find(({ prefab, placement }) => {
    if (!mine.has(placement.id)) return false;
    if (isInside(instanceOutline(prefab, placement, grid), [p.x, p.y])) return true;
    return instanceAssets(prefab, placement, grid).some((a) => hitsPlacement(footprint(a), p));
  });
  return hit?.placement.id ?? null;
}

export function selectPrefab(id: string | null): void {
  if (id && !editablePrefabs().some((x) => x.id === id)) return;
  state.selectedPrefab = id;
  if (id) {
    state.selectedAssetId = null;
    state.selectedWallIds = [];
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedZoneId = null;
  }
  emit();
}

/** The selected instance, with its file (null when it cannot be read), its name and its outline on the map. */
export function selectedPrefabNow(): { placement: PrefabPlacement; prefab: Prefab | null; name: string; outline: Polygon[] } | null {
  const placement = editablePrefabs().find((x) => x.id === state.selectedPrefab);
  if (!placement) return null;
  const prefab = state.prefabs[placement.prefab] ?? null;
  return { placement, prefab, name: prefab?.name ?? placement.prefab.slice('library/'.length), outline: prefab ? instanceOutline(prefab, placement, state.scene.map.grid) : [] };
}

/** The anchor's cell corner nearest `p` (map px): an instance's raster lies exactly on the grid. */
function cornerAt(p: Point): Point {
  const grid = state.scene.map.grid;
  const c = toCellSpace(grid, p);
  return fromCellSpace(grid, { x: Math.round(c.x), y: Math.round(c.y) });
}

/** After an instance changed: what it brings is shown anew (sight, light, the TV). */
function prefabsChanged(): void {
  viewVersion++;
  recomputeVision();
  emit();
}

/** Moves an instance's anchor to the cell corner nearest `p` (live while dragging; the caller sets the checkpoint). */
export function movePrefabTo(id: string, p: Point): void {
  const x = editablePrefabs().find((q) => q.id === id);
  if (!x) return;
  const at = cornerAt(p);
  if (at.x === x.x && at.y === x.y) return;
  x.x = at.x;
  x.y = at.y;
  prefabsChanged();
}

/**
 * Turns or mirrors an instance in place: its middle stays where it was (as near as a cell corner
 * allows for its anchor), so it does not swing round its anchor. One step of undo.
 */
function reorientPrefab(id: string, label: MessageKey, change: (x: PrefabPlacement) => void): void {
  const x = editablePrefabs().find((q) => q.id === id);
  if (!x) return;
  checkpoint(label);
  const prefab = state.prefabs[x.prefab];
  const box = prefab ? instanceOutline(prefab, x, state.scene.map.grid).flatMap((poly) => poly.outer) : [];
  change(x);
  if (prefab && box.length) {
    const xs = box.map(([px]) => px);
    const ys = box.map(([, py]) => py);
    const at = prefabAnchorFor(prefab, { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }, x);
    x.x = at.x;
    x.y = at.y;
  }
  prefabsChanged();
}

/** Turns an instance a quarter clockwise (counter-clockwise with `back`) in place; one step of undo. */
export function turnPrefab(id: string, back = false): void {
  reorientPrefab(id, 'history.turnPrefab', (x) => {
    x.rotation = ((x.rotation + (back ? 270 : 90)) % 360) as PrefabPlacement['rotation'];
  });
}

/** Mirrors an instance left–right in place; one step of undo. */
export function flipPrefab(id: string): void {
  reorientPrefab(id, 'history.flipPrefab', (x) => {
    if (x.flip) delete x.flip;
    else x.flip = true;
  });
}

export function deletePrefab(id: string): void {
  const intent = state.scene.map.intent;
  if (!intent?.prefabs || !editablePrefabs().some((q) => q.id === id)) return;
  checkpoint('history.deletePrefab');
  state.scene.map.intent = { ...intent, ...listOrNone('prefabs', intent.prefabs.filter((q) => q.id !== id)) };
  if (state.selectedPrefab === id) state.selectedPrefab = null;
  prefabsChanged();
}

/**
 * "Auflösen" (E-65): the instance becomes part of the map – its raster painted into its layer (or
 * the base), its assets placed with new ids – and the link to its file goes. One step of undo.
 */
export function dissolvePrefab(id: string): boolean {
  const sc = state.scene;
  const intent = sc.map.intent;
  const placement = editablePrefabs().find((q) => q.id === id);
  const prefab = placement && state.prefabs[placement.prefab];
  if (!intent?.prefabs || !placement || !prefab) {
    if (placement) log('log.prefabMissing', { file: placement.prefab.slice('library/'.length) });
    emit();
    return false;
  }
  checkpoint('history.dissolvePrefab');
  const raster = prefabRaster(prefab);
  if (raster && state.mapFile) {
    const layer = placement.layer && sc.map.layers.some((l) => l.id === placement.layer) ? placement.layer : null;
    const own = ownTerrain() ?? emptyTerrain([defaultTerrainBiome(sc.map.mapType, sc.map.biome)]);
    const { view, commit } = paintTarget(own, layer);
    const stack = sc.map.storey ?? 'map';
    const anchor = instanceAnchor(placement, sc.map.grid);
    // Its steps were shown relative to the step under its anchor with every layer on: baked in, they stay as shown.
    const ax = anchor.x * SUBDIVISIONS;
    const ay = anchor.y * SUBDIVISIONS;
    const shownBlockThere = layeredTerrain(sc, own).get(blockKeyOf(ax, ay));
    const shownStep = shownBlockThere ? pointAt(shownBlockThere, 'step', localPoint(ax, ay).x, localPoint(ax, ay).y) : 0;
    const pasted = pasteRaster(view, stack, raster, anchor, instanceTurn(placement), shownStep - pointOf(view, stack, 'step', ax, ay), prefab.featherCells);
    if (pasted.paletteFull) log('log.biomePaletteFull');
    setTerrain(state.mapFile, commit(pasted.terrain));
  }
  for (const a of instanceAssets(prefab, placement, sc.map.grid)) sc.map.assets.push({ ...a, id: freshId('asset') });
  state.scene.map.intent = { ...intent, ...listOrNone('prefabs', intent.prefabs.filter((q) => q.id !== id)) };
  state.selectedPrefab = null;
  log('log.prefabDissolved', { name: prefab.name });
  prefabsChanged();
  return true;
}

/** Places an instance of the prefab file `path` with its middle near `p` (map px), on the current layer and storey; one step of undo. */
export function placePrefab(path: string, p: Point, turn: Pick<PrefabPlacement, 'rotation' | 'flip'> = { rotation: 0 }, quiet = false): string | null {
  const prefab = state.prefabs[path];
  if (state.layer !== 'map' || !prefab) {
    if (!prefab) log('log.prefabMissing', { file: path.slice('library/'.length) });
    emit();
    return null;
  }
  if (!quiet) checkpoint('history.placePrefab');
  const id = freshId('prefab');
  const at = prefabAnchorFor(prefab, p, turn);
  const placement: PrefabPlacement = { id, prefab: path, x: at.x, y: at.y, rotation: turn.rotation, ...(turn.flip ? { flip: true } : {}), params: {}, ...onCurrentLayer() };
  const intent = state.scene.map.intent ?? {};
  state.scene.map.intent = { ...intent, prefabs: [...(intent.prefabs ?? []), placement] };
  if (!quiet) log('log.prefabPlaced', { name: prefab.name });
  prefabsChanged();
  return id;
}

/**
 * The outlines the Map Forge draws for prefab instances (E-96): every instance on the storey
 * shown (faint: what is linked), the selected one, and where the placing mode would put one.
 */
export function prefabMarks(): { outline: Polygon[]; kind: 'instance' | 'selected' | 'ghost' }[] {
  if (state.ws !== 'forge' || state.layer !== 'map') return [];
  const grid = state.scene.map.grid;
  const out: { outline: Polygon[]; kind: 'instance' | 'selected' | 'ghost' }[] = instancesOf(state.scene).map(({ prefab, placement }) => ({ outline: instanceOutline(prefab, placement, grid), kind: placement.id === state.selectedPrefab ? ('selected' as const) : ('instance' as const) }));
  const g = placingPrefab();
  if (g) out.push({ outline: instanceOutline(g.prefab, g.placement, grid), kind: 'ghost' });
  return out;
}

/** The instance the placing mode would place where its preview is: its file and placement. */
export function placingPrefab(): { prefab: Prefab; placement: PrefabPlacement } | null {
  const pl = state.placing;
  const prefab = pl && isPrefabPath(pl.path) ? state.prefabs[pl.path] : null;
  if (!pl?.at || !prefab) return null;
  return { prefab, placement: { id: 'placing', prefab: pl.path, x: pl.at.x, y: pl.at.y, rotation: pl.next.rotation as PrefabPlacement['rotation'], ...(pl.next.flip ? { flip: true } : {}), params: {} } };
}

/** Where a prefab's anchor goes so that its middle lies near `p` (map px): on a cell corner. */
export function prefabAnchorFor(prefab: Prefab, p: Point, turn: Pick<PrefabPlacement, 'rotation' | 'flip'>): Point {
  const xs = prefab.outline.flatMap((r) => r.map(([x]) => x));
  const ys = prefab.outline.flatMap((r) => r.map(([, y]) => y));
  const mid = xs.length ? turnCells({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }, { rotation: turn.rotation, flip: !!turn.flip }) : { x: 0, y: 0 };
  const c = toCellSpace(state.scene.map.grid, p);
  return fromCellSpace(state.scene.map.grid, { x: Math.round(c.x - mid.x), y: Math.round(c.y - mid.y) });
}

/**
 * A prefab of what the selection holds (E-96): its raster as painted (with the layers shown) and
 * the assets in it, relative to its anchor. Other things (wall lines, paths, areas …) stay out,
 * and the log says so. None without a selection.
 */
export function prefabFromSelection(name: string): Prefab | null {
  const shape = selectionNow();
  if (!shape) {
    log('log.noSelection');
    emit();
    return null;
  }
  const sc = state.scene;
  const grid = sc.map.grid;
  const anchor = anchorOf(shape, grid);
  const rel = (p: Point): Point => {
    const c = toCellSpace(grid, p);
    return { x: c.x - anchor.x, y: c.y - anchor.y };
  };
  const inside = (p: Point) => isInside(shape, [p.x, p.y]);
  const here = (el: { storey?: string; layer?: string }) => (el.storey ?? null) === (sc.map.storey ?? null) && editableInForge(el);
  const terrain = ownTerrain();
  const raster = terrain ? copyRaster(layeredTerrain(sc, terrain), terrain.biomePalette, grid, shape, anchor) : null;
  const assets = sc.map.assets.filter((a) => here(a) && inside(a)).map((a, i) => ({ id: `a${i + 1}`, assetPath: a.assetPath, ...(a.variant ? { variant: a.variant } : {}), ...rel(a), rotation: a.rotation, ...(a.flip ? { flip: true } : {}), scale: a.scale }));
  const intent = sc.map.intent ?? {};
  const anyAt = (list: readonly ({ storey?: string; layer?: string } & Point)[] | undefined) => (list ?? []).some((el) => here(el) && inside(el));
  const left =
    anyAt(intent.rooms) || anyAt(intent.waterBodies) || anyAt(intent.flowHints) || anyAt(sc.lights) || anyAt(sc.sounds) ||
    (intent.wallLines ?? []).some((l) => here(l) && l.points.some(inside)) ||
    (intent.paths ?? []).some((q) => here(q) && q.nodes.some(inside)) ||
    (intent.crossings ?? []).some((c) => here(c) && (inside(c.a) || inside(c.b))) ||
    sc.walls.some((w) => here(w) && (inside({ x: w.x1, y: w.y1 }) || inside({ x: w.x2, y: w.y2 }))) ||
    sc.zones.some((z) => here(z) && z.shape.some((poly) => poly.outer.some(([x, y]) => inside({ x, y }))));
  if (left) log('log.prefabOnlyTerrainAssets');
  return prefabFromClip(name, raster, assets, shape.map((poly) => poly.outer.map(([x, y]) => {
    const q = rel({ x, y });
    return [q.x, q.y] as [number, number];
  })));
}

/** The prefab instances `sc` shows – on its storey, on the base or an active layer – with their files (those read). */
function instancesOf(sc: Scene): { prefab: Prefab; placement: PrefabPlacement }[] {
  const list = sc.map.intent?.prefabs;
  if (!list?.length) return [];
  return list.flatMap((placement) => {
    const prefab = state.prefabs[placement.prefab];
    return prefab && (placement.storey ?? null) === (sc.map.storey ?? null) && shownOnLayer(sc, placement.layer) ? [{ prefab, placement }] : [];
  });
}

/**
 * Every placed asset `scene` shows: the map's and the scene's own (`allPlacements`), then those its
 * prefab instances bring (E-96) – not editable one by one, only with their instance.
 */
export function shownPlacements(scene: Scene): MapAssetPlacement[] {
  const own = allPlacements(scene);
  const instances = instancesOf(scene);
  return instances.length ? [...own, ...instances.flatMap((i) => instanceAssets(i.prefab, i.placement, scene.map.grid))] : own;
}

export function setAssetInfo(info: Record<string, AssetInfo>): void {
  // The built-in objects are always there (E-94).
  state.assetInfo = { ...builtinObjectInfo(), ...info };
  // Who is in which house needs the houses' sizes and triggers: a campaign opened before the
  // library was read would otherwise count everyone inside as just entered on the first move.
  interiorInside = charactersInHouses();
  // Masks and lights of placed assets may have changed (DC-108) – here and in the TV's view.
  viewVersion++;
  recomputeVision();
  emit();
}

/** A placed asset's file URL became known: only drawing changes, not sight. */
export function setAssetUrl(path: string, url: string): void {
  const cur = state.assetInfo[path];
  if (!cur) return;
  state.assetInfo = { ...state.assetInfo, [path]: { ...cur, url } };
  emit();
}

/** What the scene's shown placed assets add to sight and light: their masks and lights (DC-108). */
export function assetExtras(scene: Scene): VisionExtras {
  const placed = shownPlacements(scene);
  if (!placed.length) return {};
  // The same lists while nothing changed: sight and light keep what they built for them.
  const g = scene.map.grid;
  const key = `${g.cellWidth},${g.cellHeight}|${placed.map((a) => `${a.assetPath},${a.x},${a.y},${a.rotation},${a.scale}`).join(';')}|${JSON.stringify(scene.assetLightsOn)}|${JSON.stringify(scene.interiorsOn)}`;
  if (extrasCache && extrasCache.key === key && extrasCache.info === state.assetInfo) return extrasCache.extras;
  // An asset's light may be switched off in the scene (DC-110).
  const lights = placementLights(placed, state.assetInfo, g).map((l) => ({ ...l, on: scene.assetLightsOn[l.id] ?? true }));
  // A house showing its interior has no cover mask: its inner walls count instead (E-29).
  const covered = placed.filter((a) => !(scene.interiorsOn[a.id] && state.assetInfo[a.assetPath]?.interior));
  const extras = { covers: placementCovers(covered, state.assetInfo, g), lights };
  extrasCache = { key, info: state.assetInfo, extras };
  return extras;
}

let extrasCache: { key: string; info: Record<string, AssetInfo>; extras: VisionExtras } | null = null;

/* ---------- Interiors (E-29, DC-042) ---------- */

let interiorInside = new Set<string>();

function charactersInHouses(): Set<string> {
  if (state.layer === 'map') return new Set();
  return interiorChanges(shownPlacements(state.scene), state.assetInfo, state.scene.map.grid, characters(), new Set()).inside;
}

/** Shows a house's interior or its outside, one undoable step (scene state; the Map Forge shows outsides). */
export function setInterior(id: string, on: boolean): void {
  const a = shownPlacements(state.scene).find((x) => x.id === id);
  const info = a && state.assetInfo[a.assetPath];
  if (state.layer === 'map' || !a || !info?.interior || !!state.scene.interiorsOn[id] === on) return;
  checkpoint();
  state.scene.interiorsOn = { ...state.scene.interiorsOn, [id]: on };
  // Inside is unexplored until seen from inside (DM decision 2026-11-25): seeing the roof from
  // outside remembered the whole footprint, which would show the floor plan dimmed on the TV.
  if (on) state.scene.fog = forgetIn(state.scene.fog, footprintPolygon(a, info.sizeCells, state.scene.map.grid));
  state.interiorAsks = state.interiorAsks.filter((x) => x.id !== id);
  log(on ? 'log.interiorOn' : 'log.interiorOff', { name: info.name });
  recomputeVision();
  emit();
}

/** A placed house's own interior trigger, or none for its asset's (one undoable step). */
export function setPlacementInteriorTrigger(id: string, trigger: InteriorTrigger | undefined): void {
  const a = placed(id);
  if (!a) return;
  checkpoint();
  if (trigger) a.interiorTrigger = { ...trigger };
  else delete a.interiorTrigger;
  markDirty();
  emit();
}

/** The DM's answer to "show the interior?" after a player character came in. */
export function answerInteriorAsk(id: string, yes: boolean): void {
  if (yes) setInterior(id, true);
  state.interiorAsks = state.interiorAsks.filter((x) => x.id !== id);
  emit();
}

/** After a player character moved: houses they came into show their interior (or ask first), houses all left their outside. */
function applyInteriorTriggers(): void {
  if (state.layer === 'map') return;
  const placed = shownPlacements(state.scene);
  const r = interiorChanges(placed, state.assetInfo, state.scene.map.grid, characters(), interiorInside);
  interiorInside = r.inside;
  for (const id of r.entered) {
    const p = placed.find((x) => x.id === id)!;
    const i = interiorOf(p, state.assetInfo)!;
    if (state.scene.interiorsOn[id]) continue;
    if (i.trigger.confirm) {
      if (!state.interiorAsks.some((x) => x.id === id)) state.interiorAsks = [...state.interiorAsks, { id, name: state.assetInfo[p.assetPath]?.name ?? id }];
    } else setInterior(id, true);
  }
  for (const id of r.left) {
    const p = placed.find((x) => x.id === id);
    state.interiorAsks = state.interiorAsks.filter((x) => x.id !== id);
    if (p && interiorOf(p, state.assetInfo)?.trigger.leaveOff) setInterior(id, false);
  }
}

/**
 * The walls sight and light use: the scene's, cut open where placed assets bring doors, plus those
 * doors (E-29), and the walls of the terrain: one way at cliffs, both ways at rock (E-92).
 */
export function sightWalls(scene: Scene, terrain: TerrainState | null = null): readonly Wall[] {
  const placed = shownPlacements(scene);
  const inner = interiorWalls(placed, state.assetInfo, scene.map.grid, scene.interiorsOn, scene.assetDoorsOpen);
  return withCliffs(wallsWithAssetDoors(scene.walls, placed, state.assetInfo, scene.map.grid, scene.assetDoorsOpen, inner), joinWalls(terrainWallsOf(scene, terrain), placedObjectWalls(placed)));
}

/**
 * What an export of `scene` takes of its walls (E-98): the walls sight uses with every secret door
 * counted as found (a VTT keeps it secret itself), the ids of those that block sight only (trunks,
 * boulders), and what blocks movement only: portcullises, fences, dry-stone walls.
 */
export function exportWallsOf(scene: Scene, terrain: TerrainState | null): { walls: readonly Wall[]; sightOnly: ReadonlySet<string>; moveOnly: Segment[] } {
  const found: Record<string, boolean> = {};
  for (const o of scene.map.intent?.openings ?? []) if (o.secret) found[`${o.id}:found`] = true;
  const all = { ...scene, openingsOpen: { ...scene.openingsOpen, ...found } };
  const sightOnly = new Set([...scatterWallsOf(all, terrain), ...placedObjectWalls(shownPlacements(all))].map((w) => w.id));
  const placed = structuresOf(all, terrain).placed;
  const lines = (all.map.intent?.wallLines ?? []).filter((l) => (l.storey ?? undefined) === all.map.storey);
  const moveOnly = [
    ...placed.filter((o) => o.kind === 'portcullis').map((o) => ({ x1: o.a.x, y1: o.a.y, x2: o.b.x, y2: o.b.y })),
    // Fences and dry-stone walls: no wall of sight, but they block movement.
    ...wallPieceBarriers(cutWallLines(lines, placed, true)),
  ];
  return { walls: sightWalls(all, terrain), sightOnly, moveOnly };
}

let placedObjectMemo: { key: string; walls: readonly Wall[] } = { key: '', walls: [] };

/**
 * The walls of sight round built-in trunks and boulders placed by hand (E-94, DM 2026-11-29): as
 * a scattered one's – a hexagon of the object's `sight` round its centre; the same list while
 * they stay.
 */
function placedObjectWalls(placed: readonly MapAssetPlacement[]): readonly Wall[] {
  const objects = placed.flatMap((p) => {
    const o = builtinObjectOf(p.assetPath);
    return o?.sight ? [{ p, r: o.sight * p.scale }] : [];
  });
  if (!objects.length) return NO_WALLS;
  const cell = state.scene.map.grid.cellWidth;
  const key = JSON.stringify([cell, objects.map(({ p, r }) => [p.id, p.x, p.y, r])]);
  if (placedObjectMemo.key === key) return placedObjectMemo.walls;
  const walls = scatterSightWalls(new Map([['placed', objects.map(({ p, r }) => ({ key: p.id, x: p.x, y: p.y, sight: r * cell }) as Placed)]]));
  placedObjectMemo = { key, walls };
  return walls;
}

/**
 * The scene with the walls sight and light use (itself if nothing adds any): drawn walls, asset
 * doors and, with its map's `terrain`, the one-way walls of its cliffs (E-87).
 */
export function withAssetDoors(scene: Scene, terrain: TerrainState | null = null): Scene {
  const walls = sightWalls(scene, terrain);
  // The list itself, not a copy: sight and light keep what they computed for the same list.
  return walls === scene.walls ? scene : { ...scene, walls: walls as Wall[] };
}

/** The stack (`map` or a storey) and the active layers, lowest first, a scene shows of its terrain. */
function terrainView(scene: Scene): { stack: string; activeLayers: string[] } {
  const active = activeLayers(scene.map.layers, scene.layersOn);
  const shown = scene.map.layers.filter((l) => active.has(l.id)).sort((a, b) => a.height - b.height).map((l) => l.id);
  // The layer painted in shows on top in the DM's view (E-96), on or off in the scene.
  const painting = scene === state.scene ? paintLayer() : null;
  return { stack: scene.map.storey ?? 'map', activeLayers: painting ? [...shown.filter((id) => id !== painting), painting] : shown };
}

/**
 * The blocks of `terrain` as `scene` shows them, kept per terrain state and view: the same map
 * while nothing changed (layers' patches make new blocks). Kept with the state itself, so the
 * DM's view and the TV's never push each other out; gone with the state.
 */
const shownMemo = new WeakMap<TerrainState, Map<string, ReadonlyMap<string, RasterBlock>>>();

/** The blocks of `terrain` with the layers `scene` shows – what is painted, as copying takes it. */
function layeredTerrain(scene: Scene, terrain: TerrainState): ReadonlyMap<string, RasterBlock> {
  const v = terrainView(scene);
  const key = JSON.stringify(v);
  let views = shownMemo.get(terrain);
  if (!views) shownMemo.set(terrain, (views = new Map()));
  let blocks = views.get(key);
  if (!blocks) views.set(key, (blocks = shownStack(terrain, v.stack, v.activeLayers)));
  return blocks;
}

/**
 * What lies over the painted blocks, by them: the ground placed assets bring (E-96), a few views
 * at a time (the DM's and the TV's scene may differ in their own assets).
 */
const derivedMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, Map<string, ReadonlyMap<string, RasterBlock>>>();
const DERIVED_KEPT = 4;

/**
 * The ground placed assets lay in `scene` (E-96), in drawing order. Asked many times a frame: only
 * the few assets that bring ground are sorted and turned into circles.
 */
function groundsOf(scene: Scene): GroundDisc[] {
  const info = state.assetInfo;
  const has = (a: { assetPath: string }) => !!info[a.assetPath]?.terrain;
  const own = scene.map.assets.some(has) || scene.ownAssets.some(has) ? allPlacements(scene).filter(has) : [];
  const brought = instancesOf(scene).flatMap((i) => (i.prefab.assets.some(has) ? instanceAssets(i.prefab, i.placement, scene.map.grid).filter(has) : []));
  return own.length || brought.length ? placementGrounds([...own, ...brought], info, scene.map.grid) : [];
}

/** Each prefab file read gets a number, so a view knows when one changed. */
const prefabRevisions = new WeakMap<Prefab, number>();
let prefabRevision = 0;
const revisionOf = (p: Prefab) => {
  let n = prefabRevisions.get(p);
  if (n === undefined) prefabRevisions.set(p, (n = ++prefabRevision));
  return n;
};

/**
 * The blocks `scene` shows: painted with its layers, then the rasters of its prefab instances, then
 * the ground of its placed assets (theirs included; E-96).
 */
function shownTerrain(scene: Scene, terrain: TerrainState): ReadonlyMap<string, RasterBlock> {
  const layered = layeredTerrain(scene, terrain);
  const instances = instancesOf(scene).filter((i) => i.prefab.raster);
  const grounds = groundsOf(scene);
  if (!grounds.length && !instances.length) return layered;
  const key = JSON.stringify([grounds, instances.map((i) => [revisionOf(i.prefab), i.placement.x, i.placement.y, i.placement.rotation, !!i.placement.flip])]);
  let kept = derivedMemo.get(layered);
  if (!kept) derivedMemo.set(layered, (kept = new Map()));
  let blocks = kept.get(key);
  if (!blocks) {
    blocks = withGroundDiscs(withInstances(layered, terrain, instances, scene.map.grid), grounds, scene.map.grid);
    if (kept.size >= DERIVED_KEPT) kept.delete(kept.keys().next().value!);
    kept.set(key, blocks);
  }
  return blocks;
}

const NO_BLOCKS: ReadonlyMap<string, RasterBlock> = new Map();

/**
 * What the map view draws of the terrain (E-87): on a drawn map its biome's ground, and its cliffs
 * once painted; over a picture or video only once there is terrain, and only what is painted (E-60).
 */
/** Wall lines and openings of a scene as worked out: drawn, for sight, placed (E-92). */
interface Structures {
  /** What is drawn: the storey's lines with the openings cut out (a secret door not found stays wall), the towers. */
  readonly shown: { lines: TvWallLine[]; towers: Point[] };
  /** The openings placed with their state. */
  readonly placed: readonly PlacedOpening[];
  /** Walls of sight: the lines with every opening cut out, and the openings' own. */
  readonly walls: readonly Wall[];
}

const structuresMemo = new WeakMap<object, { refs: readonly unknown[]; out: Structures }>();
const NO_STRUCTURES: Structures = { shown: { lines: [], towers: [] }, placed: [], walls: [] };

/** The wall lines and openings `sc` shows (its storey's), kept while the lines, openings, their state and the rock stay (E-92). */
function structuresOf(sc: Scene, terrain: TerrainState | null): Structures {
  const intent = sc.map.intent;
  const lines = intent?.wallLines ?? [];
  const openings = intent?.openings ?? [];
  if (!lines.length && !openings.length) return NO_STRUCTURES;
  const blocks = terrain ? shownTerrain(sc, terrain) : NO_BLOCKS;
  const refs = [lines, openings, sc.openingsOpen, blocks, JSON.stringify([sc.map.storey ?? null, sc.map.grid, rockOf(sc).rockGround])];
  const owner = intent ?? NO_STRUCTURES;
  const hit = structuresMemo.get(owner);
  if (hit && hit.refs.every((r, i) => r === refs[i])) return hit.out;
  const storey = sc.map.storey;
  const placed = placeOpenings(openings, lines, { source: { blocks, missingIsUnknown: false }, rockGround: rockOf(sc).rockGround }, sc.map.grid, storey, sc.openingsOpen);
  const here = lines.filter((l) => (l.storey ?? undefined) === storey);
  const out: Structures = {
    shown: { lines: cutWallLines(here, placed), towers: shownWallLines(here, storey, sc.map.grid).towers },
    placed,
    walls: [...wallPieceWalls(cutWallLines(here, placed, true)), ...openingWalls(placed, sc.map.grid)],
  };
  structuresMemo.set(owner, { refs, out });
  return out;
}

/** The openings the DM sees drawn: all placed, a secret door not found drawn as the wall it looks like. */
const shownOpenings = (s: Structures): TvOpening[] => s.placed.filter((o) => !(o.secret && !o.found)).map((o) => ({ kind: o.kind, a: o.a, b: o.b, open: o.open, hinge: o.hinge, opensTo: o.opensTo, material: o.material }));

/** The rooms' own floors of a scene (E-92): per room with a floor chosen, its outline and the way boards run (its longer side). */
const floorsMemo = new WeakMap<FoundRooms, { entries: unknown; storey: string | undefined; out: FloorChoice[] }>();
const NO_FLOORS: FloorChoice[] = [];

function floorChoicesOf(sc: Scene, terrain: TerrainState | null): FloorChoice[] {
  if (!sc.map.intent?.rooms?.some((e) => e.floor)) return NO_FLOORS;
  const rooms = roomsOf(sc, terrain);
  // The same while the rooms and their entries stay: the TV cuts them only when they change.
  const hit = floorsMemo.get(rooms);
  if (hit && hit.entries === sc.map.intent.rooms && hit.storey === sc.map.storey) return hit.out;
  const out = rooms.rooms.flatMap((r) => {
    const floor = roomEntryOf(sc, rooms, r)?.floor;
    if (!floor) return [];
    const xs = r.outline.flatMap((p) => p.outer.map(([x]) => x));
    const ys = r.outline.flatMap((p) => p.outer.map(([, y]) => y));
    return [{ kind: floor, polygons: r.outline, along: Math.max(...ys) - Math.min(...ys) > Math.max(...xs) - Math.min(...xs) ? ('y' as const) : ('x' as const) }];
  });
  floorsMemo.set(rooms, { entries: sc.map.intent.rooms, storey: sc.map.storey, out });
  return out;
}

function floorShapes(sc: Scene, terrain: TerrainState | null): Pick<TerrainShape, 'floors'> {
  const floors = floorChoicesOf(sc, terrain);
  return floors.length ? { floors } : {};
}

/** The wall lines and openings of a terrain view (none: the fields are left out). */
function structureShapes(s: Structures): Pick<TerrainShape, 'walls' | 'openings'> {
  return s === NO_STRUCTURES ? {} : { walls: s.shown, openings: shownOpenings(s) };
}

/** The scene's map area (map px). */
function mapArea(sc: Scene): { x: number; y: number; width: number; height: number } {
  return { x: sc.map.origin?.x ?? 0, y: sc.map.origin?.y ?? 0, width: sc.map.widthPx, height: sc.map.heightPx };
}

/**
 * Whether untouched ground is rock on the scene's map, and how rock looks there (E-92). On a storey
 * untouched is nothing: it closes the rooms carved into it like rock, shows only behind their walls.
 */
function rockOf(sc: Scene): { rockGround: boolean; rockVoid: boolean; rockLook: RockLook } {
  const storey = !!sc.map.storey;
  return { rockGround: storey || (sc.map.intent?.rockGround ?? false), rockVoid: storey, rockLook: sc.map.intent?.rockLook ?? 'rock' };
}

export function terrainShape(): TerrainShape | null {
  return terrainShapeOf(state.scene, ownTerrain());
}

/** What `sc` shows of `terrain` (see `terrainShape`); the catalog preview draws a map's own so (E-90). */
export function terrainShapeOf(sc: Scene, terrain: TerrainState | null): TerrainShape | null {
  if (!sc.map.drawn && !terrain) return null;
  return {
    source: { blocks: terrain ? shownTerrain(sc, terrain) : NO_BLOCKS, missingIsUnknown: false },
    grid: sc.map.grid,
    palette: terrain?.biomePalette ?? [defaultTerrainBiome(sc.map.mapType, sc.map.biome)],
    stepFt: terrain?.stepFt ?? 10,
    perspective: sc.map.intent?.cliffPerspective ?? BAND_PER_10_FT,
    erosion: sc.map.intent?.erosionEdges ?? true,
    lightAngle: sc.map.lightAngle,
    ...moodTerrain(moodLook(shownMoodOf(sc))),
    ...rockOf(sc),
    ...structureShapes(structuresOf(sc, terrain)),
    ...floorShapes(sc, terrain),
    ...flowShapes(sc),
    ...crossingShapes(sc, terrain),
    ...footprintShapes(sc),
    area: mapArea(sc),
    overPicture: !sc.map.drawn,
  };
}

/** Where the placed assets `sc` shows keep the scatter off (E-96; map px). */
function footprintsOf(sc: Scene): { x: number; y: number; r: number }[] {
  return placementFootprints(shownPlacements(sc), state.assetInfo, sc.map.grid);
}

function footprintShapes(sc: Scene): Pick<TerrainShape, 'footprints'> {
  const footprints = footprintsOf(sc);
  return footprints.length ? { footprints } : {};
}

/** The crossings `sc` shows of `terrain`, for drawing (E-95). */
function crossingShapes(sc: Scene, terrain: TerrainState | null): Pick<TerrainShape, 'crossings'> {
  const crossings = crossingShapesOf(sc, terrain);
  return crossings.length ? { crossings } : {};
}

/**
 * The entrances to undergrounds on the map itself in `sc` (E-94): where a cave mouth would show on a
 * cliff – the middle of each entrance's area, its narrower side as the width –, whether secret and
 * found. None on a storey.
 */
function caveEntrancesOf(sc: Scene): NonNullable<ProjectionOptions['entrances']> {
  const m = sc.map;
  if (m.storey) return [];
  return (m.intent?.undergrounds ?? [])
    .filter((ug) => undergroundOf(m.storeys ?? [], m.intent?.undergrounds ?? [], ug.storey))
    .flatMap((ug) => ug.entrances)
    .map((e) => {
      const xs = e.area.outer.map(([x]) => x);
      const ys = e.area.outer.map(([, y]) => y);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      return { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, width: Math.max(m.grid.cellWidth, Math.min(w, h)), secret: e.secret, found: !!sc.openingsOpen[`${e.id}:found`] };
    });
}

/** The density brush's areas and the areas rolled anew on the storey `sc` shows (E-94). */
function scatterAreasOf(sc: Scene): { density: RuleRegion[]; reseeds: Reseed[] } {
  const here = (x: { storey?: string | undefined }) => (x.storey ?? null) === (sc.map.storey ?? null);
  const d = sc.map.intent?.derived;
  return { density: (d?.regions ?? []).filter(here), reseeds: (d?.reseeds ?? []).filter(here) };
}

/** As the rules read them. */
function scatterAreaShapes(sc: Scene): NonNullable<TerrainShape['scatterAreas']> | null {
  const a = scatterAreasOf(sc);
  if (!a.density.length && !a.reseeds.length) return null;
  return { density: a.density.map((r) => ({ shape: r.shape, factor: r.factor, ...(r.group ? { group: r.group } : {}), ...(r.rule ? { rule: r.rule } : {}) })), reseeds: a.reseeds.map((r) => ({ shape: r.shape, seed: r.seed })) };
}

/** The arrows for the flow the terrain of `sc` is drawn with (E-93). */
function flowShapes(sc: Scene): Pick<TerrainShape, 'flowHints' | 'waterSettings' | 'caveMouths' | 'scatterAreas' | 'scatterOverrides' | 'scatterKeyPrefix' | 'paths' | 'plazas'> {
  const areas = scatterAreaShapes(sc);
  const hints = flowHintsOf(sc);
  const settings = waterSettingsOf(sc);
  // A secret entrance not found shows no mouth, as a secret door shows none.
  const mouths = caveEntrancesOf(sc).filter((e) => !e.secret || e.found);
  const overrides = objectOverridesOf(sc);
  const sampled = sampledPathsOf(sc);
  return {
    ...(sampled.paths.length ? { paths: sampled.paths, plazas: sampled.plazas } : {}),
    ...(sc.map.storey ? { scatterKeyPrefix: scatterKeyPrefix(sc) } : {}),
    ...(overrides ? { scatterOverrides: overrides } : {}),
    ...(areas ? { scatterAreas: areas } : {}),
    ...(mouths.length ? { caveMouths: mouths.map((e) => ({ x: e.x, y: e.y, width: e.width })) } : {}),
    ...(hints.length ? { flowHints: hints.map((h) => ({ x: h.x, y: h.y, angle: h.angle })) } : {}),
    ...(settings.length ? { waterSettings: settings.map((e) => ({ x: e.x, y: e.y, ...(e.kind ? { kind: e.kind } : {}), ...(e.levelFt !== undefined ? { levelFt: e.levelFt } : {}) })) } : {}),
  };
}

const NO_WALLS: readonly Wall[] = [];
const scatterMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { look: string; raw: ReadonlyMap<string, readonly Placed[]>; shown: ReadonlyMap<string, readonly Placed[]>; walls: readonly Wall[] }>();
const scatterCaches = new Map<string, RuleCache>();

/**
 * The walls of sight round trunks and boulders the rules scatter (E-94) on the terrain `scene`
 * shows – drawn maps only; the same list while blocks and look stay.
 */
function scatterWallsOf(scene: Scene, terrain: TerrainState | null): readonly Wall[] {
  const s = scatterOf(scene, terrain);
  return s ? s.walls : NO_WALLS;
}

/**
 * What the rules scatter on the terrain `scene` shows (E-94) – drawn maps only: by block before
 * the DM's overrides (`raw`) and after (`shown`), and the walls of sight of what is shown. Kept
 * while blocks and look stay.
 */
function scatterOf(scene: Scene, terrain: TerrainState | null): { raw: ReadonlyMap<string, readonly Placed[]>; shown: ReadonlyMap<string, readonly Placed[]>; walls: readonly Wall[] } | null {
  if (!terrain || !scene.map.drawn) return null;
  const blocks = shownTerrain(scene, terrain);
  const area = mapArea(scene);
  const rock = rockOf(scene).rockGround;
  const lines = structureShapes(structuresOf(scene, terrain)).walls;
  const areas = scatterAreaShapes(scene);
  const overrides = objectOverridesOf(scene);
  const crossings = crossingShapesOf(scene, terrain);
  const footprints = footprintsOf(scene);
  const season = moodTerrain(moodLook(shownMoodOf(scene))).season;
  const look = JSON.stringify([scene.map.grid, terrain.biomePalette, terrain.stepFt, area, rock, lines ?? null, areas, overrides ?? null, pathsOf(scene), crossings, footprints, season ?? null]);
  const hit = scatterMemo.get(blocks);
  if (hit?.look === look) return hit;
  const view = JSON.stringify(terrainView(scene));
  let cache = scatterCaches.get(view);
  if (!cache) scatterCaches.set(view, (cache = new RuleCache()));
  const input = { blocks, grid: scene.map.grid, palette: terrain.biomePalette, stepFt: terrain.stepFt, rockGround: rock, seed: 1, keepOff: keepOffOf(scene.map.grid, lines, [...sampledPathsOf(scene).paths, ...crossings.map(crossingKeepOff)], footprints), keyPrefix: scatterKeyPrefix(scene), ...(season ? { season } : {}), ...(areas ? { regions: areas.density, reseeds: areas.reseeds } : {}) };
  const raw = objectsOver(input, cache, area, false);
  const shown = applyOverrides(raw, overrides ?? undefined, scene.map.grid);
  const out = { look, raw, shown, walls: scatterSightWalls(shown) };
  scatterMemo.set(blocks, out);
  return out;
}

/** The overrides of the TV's scene (E-94) with where each object stands – before and after – for the projection to cut them to what was explored. */
function tvScatterOverridesOf(sc: Scene): ProjectionOptions['scatterOverrides'] {
  const o = objectOverridesOf(sc);
  const s = o ? scatterOf(sc, tvTerrainNow()) : null;
  if (!o || !s) return null;
  const at = new Map<string, Placed>();
  for (const objects of s.raw.values()) for (const x of objects) at.set(x.key, x);
  // Where it is known from: its middle and a ring round it – a trunk's own middle lies inside its walls and is never seen.
  const reach = sc.map.grid.cellWidth * 0.6;
  const ring = (p: { x: number; y: number }, r: number) => [p, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: p.x + Math.cos((i * Math.PI) / 4) * r, y: p.y + Math.sin((i * Math.PI) / 4) * r }))];
  const where = (key: string, also?: { x: number; y: number }) => {
    const x = at.get(key);
    return [...(x ? ring(x, (x.sight ?? 0) + reach) : []), ...(also ? ring(also, reach) : [])];
  };
  // The TV's own keys carry no storey: it shows one at a time.
  const bare = (key: string) => key.replace(/^scatter~[^:]+:/, 'scatter:');
  return {
    suppressed: Object.keys(o.suppressed).map((key) => ({ key: bare(key), at: where(key) })),
    moved: Object.entries(o.moved).map(([key, m]) => ({ key: bare(key), x: m.x, y: m.y, rotation: m.rotation, scale: m.scale, at: where(key, m) })),
    variant: Object.entries(o.variant).map(([key, asset]) => ({ key: bare(key), asset, at: where(key) })),
    pinned: Object.entries(o.pinned).map(([key, p]) => ({ key: bare(key), x: p.x, y: p.y, rotation: p.rotation, scale: p.scale, asset: p.variant ?? p.assetPath.replace(BUILTIN_OBJECT, ''), at: ring(p, reach) })),
  };
}

/** How scattered objects' keys begin on the storey `scene` shows (E-94): `scatter`, or `scatter~<storey>`. */
function scatterKeyPrefix(scene: Scene): string {
  return scene.map.storey ? `scatter~${scene.map.storey}` : 'scatter';
}

/** The DM's overrides of single scattered objects on the storey `scene` shows (E-51, E-94): by their keys' beginning; none: null. */
function objectOverridesOf(scene: Scene): ObjectOverrides | null {
  const d = scene.map.intent?.derived;
  if (!d) return null;
  const mine = `${scatterKeyPrefix(scene)}:`;
  const here = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith(mine))) as Record<string, T>;
  const o = { pinned: here(d.pinned), suppressed: here(d.suppressed), moved: here(d.moved), variant: here(d.variant) };
  return hasOverrides(o) ? o : null;
}

/** One-way walls per shown blocks and grid (kept with the blocks); segments per view, so storeys never push each other out. */
const cliffMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { look: string; walls: readonly Wall[] }>();
const cliffCaches = new Map<string, CliffCache>();

const rockMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { look: string; walls: readonly Wall[] }>();
const rockCaches = new Map<string, RockCache>();
const terrainWallsMemo = new WeakMap<readonly Wall[], { rock: readonly Wall[]; all: readonly Wall[] }>();

/** The walls of the terrain `scene` shows: its cliffs' one-way walls and its rock's (E-92); the same list while they stay. */
function terrainWallsOf(scene: Scene, terrain: TerrainState | null): readonly Wall[] {
  const cliffs = openedCliffsOf(scene, terrain);
  const rock = joinWalls(joinWalls(rockWallsOf(scene, terrain), structuresOf(scene, terrain).walls), scatterWallsOf(scene, terrain));
  if (!rock.length) return cliffs;
  if (!cliffs.length) return rock;
  const hit = terrainWallsMemo.get(cliffs);
  if (hit?.rock === rock) return hit.all;
  const all = [...cliffs, ...rock];
  terrainWallsMemo.set(cliffs, { rock, all });
  return all;
}

const openedMemo = new WeakMap<readonly Wall[], { fitted: readonly FittedCrossing[]; out: readonly Wall[] }>();

/** The cliffs' one-way walls of `scene`, open where stairs or a ramp cross them (E-95); the same list while both stay. */
function openedCliffsOf(scene: Scene, terrain: TerrainState | null): readonly Wall[] {
  const cliffs = cliffWallsOf(scene, terrain);
  const fitted = fittedCrossingsOf(scene, terrain);
  if (!cliffs.length || !fitted.length) return cliffs;
  const hit = openedMemo.get(cliffs);
  if (hit?.fitted === fitted) return hit.out;
  const out = openCliffs(cliffs, fitted.map((c) => c.fit));
  openedMemo.set(cliffs, { fitted, out });
  return out;
}

const joinedMemo = new WeakMap<readonly Wall[], { b: readonly Wall[]; all: readonly Wall[] }>();

/** `a` and `b` as one list – the same list again for the same two. */
function joinWalls(a: readonly Wall[], b: readonly Wall[]): readonly Wall[] {
  if (!b.length) return a;
  if (!a.length) return b;
  const hit = joinedMemo.get(a);
  if (hit?.b === b) return hit.all;
  const all = [...a, ...b];
  joinedMemo.set(a, { b, all });
  return all;
}

/** The walls of the rock `scene` shows of `terrain`: they block sight both ways (E-92). */
function rockWallsOf(scene: Scene, terrain: TerrainState | null): readonly Wall[] {
  if (!terrain) return [];
  const blocks = shownTerrain(scene, terrain);
  const opts = { grid: scene.map.grid, area: mapArea(scene), rockGround: rockOf(scene).rockGround };
  const look = JSON.stringify(opts);
  const hit = rockMemo.get(blocks);
  if (hit?.look === look) return hit.walls;
  const view = JSON.stringify(terrainView(scene));
  let cache = rockCaches.get(view);
  if (!cache) rockCaches.set(view, (cache = new RockCache()));
  const walls = rockWalls(rockLines({ blocks, missingIsUnknown: false }, opts, cache), scene.map.grid);
  rockMemo.set(blocks, { look, walls });
  return walls;
}

/** The one-way walls of the cliffs `scene` shows of `terrain` (E-87); the same list while they stay. */
function cliffWallsOf(scene: Scene, terrain: TerrainState | null): readonly Wall[] {
  if (!terrain) return [];
  const blocks = shownTerrain(scene, terrain);
  // The materials on top set how the edges wander (E-90): palette and step height count too.
  const look = JSON.stringify([scene.map.grid, terrain.biomePalette, terrain.stepFt]);
  const hit = cliffMemo.get(blocks);
  if (hit?.look === look) return hit.walls;
  const view = JSON.stringify(terrainView(scene));
  let cache = cliffCaches.get(view);
  if (!cache) cliffCaches.set(view, (cache = new CliffCache()));
  const walls = cliffWalls(cliffLines({ blocks, missingIsUnknown: false }, materialCliffOptions(blocks, scene.map.grid, terrain.biomePalette, terrain.stepFt), cache), scene.map.grid);
  cliffMemo.set(blocks, { look, walls });
  return walls;
}

const joined = new WeakMap<readonly Wall[], { cliffs: readonly Wall[]; all: readonly Wall[] }>();

/** `walls` and `cliffs` as one list – the same list again for the same two. */
function withCliffs(walls: readonly Wall[], cliffs: readonly Wall[]): readonly Wall[] {
  if (!cliffs.length) return walls;
  const hit = joined.get(walls);
  if (hit?.cliffs === cliffs) return hit.all;
  const all = [...walls, ...cliffs];
  joined.set(walls, { cliffs, all });
  return all;
}

/** The terrain of the map shown in the DM window, if any. */
function ownTerrain(): TerrainState | null {
  return state.mapFile ? terrainOf(state.mapFile) : null;
}

/** The terrain of the map shown in the DM window, for the map view's own use. */
export const ownTerrainShown = ownTerrain;

/** The terrain the TV shows: held with its map while the map's changes wait (E-30), else its map's. */
function tvTerrainNow(): TerrainState | null {
  const file = tvMapFile();
  return state.tvMapPending && tvTerrain !== undefined ? tvTerrain : file ? terrainOf(file) : null;
}

/** The doors placed assets bring – door assets and shown interiors – as walls. */
export function assetDoors(scene: Scene): Wall[] {
  const placed = shownPlacements(scene);
  const inner = interiorWalls(placed, state.assetInfo, scene.map.grid, scene.interiorsOn, scene.assetDoorsOpen).filter((w) => w.kind === 'door');
  return [...assetDoorWalls(placed, state.assetInfo, scene.map.grid, scene.assetDoorsOpen), ...inner];
}

function footprint(a: MapAssetPlacement) {
  return footprintOf(a, state.assetInfo[a.assetPath]?.sizeCells, state.scene.map.grid);
}

/** The placed asset at `p` (the topmost), if any. */
export function placedAssetAt(p: Point): string | null {
  const hit = [...drawOrder(editableAssets(), state.scene.map.layers)].reverse().find((a) => editableHere(a) && hitsPlacement(footprint(a), p));
  return hit?.id ?? null;
}

/**
 * Where a placement dropped with its centre at `p` comes to lie: an anchored asset (E-29) snaps
 * its anchor – onto a near wall if the asset says so, turned along it – else the footprint snaps.
 */
function snappedPlace(a: Pick<MapAssetPlacement, 'assetPath' | 'scale' | 'rotation'>, p: Point): { x: number; y: number; rotation: number } {
  return placedAt(a, p, state.snap);
}

function placedAt(a: Pick<MapAssetPlacement, 'assetPath' | 'scale' | 'rotation'>, p: Point, snap: boolean): { x: number; y: number; rotation: number } {
  if (!snap) return { ...p, rotation: a.rotation };
  const info = state.assetInfo[a.assetPath];
  const walls = state.scene.walls.filter((w) => w.kind !== 'cliff');
  return snapAnchored({ ...p, rotation: a.rotation, scale: a.scale }, info ?? {}, state.scene.map.grid, walls)
    ?? { ...snapPlacement(state.scene.map.grid, p, info?.sizeCells, a.scale, a.rotation), rotation: a.rotation };
}

/**
 * The placed assets this view edits: the map's in the Map Forge, the scene's own elsewhere – while
 * editing the start state those of the start, else those of the play state (DC-110).
 */
export function editableAssets(): MapAssetPlacement[] {
  return state.layer === 'map' ? state.scene.map.assets : state.scene.ownAssets;
}

function setEditableAssets(list: MapAssetPlacement[]): void {
  if (state.layer === 'map') state.scene.map.assets = list;
  else state.scene.ownAssets = list;
}

/**
 * Places a library asset at `p` (snapped to the grid unless `snap` is off), turned and sized as
 * given, as one undoable step: on the map in the Map Forge, else in the scene.
 */
export function placeAsset(assetPath: string, p: Point, how: { rotation?: number; scale?: number; snap?: boolean; flip?: boolean; quiet?: boolean } = {}): string | null {
  // A sound is placed as a sound source (E-37).
  if (isSoundRef(assetPath)) return addSound(how.snap ?? state.snap ? snapPoint(p) : p, assetPath);
  const scale = how.scale ?? 1;
  const at = placedAt({ assetPath, scale, rotation: how.rotation ?? 0 }, p, how.snap ?? state.snap);
  // Where it may stand and what it needs there (E-96): the place it would stand on is checked.
  const info = state.assetInfo[assetPath];
  if (info && !fitsAt(info, at)) {
    if (!how.quiet) {
      log('log.assetDoesNotFit', { name: info.name, needs: fitNeeds(info) });
      emit();
    }
    return null;
  }
  // A Stempel stroke's further placements belong to the step its first one began.
  if (!how.quiet) checkpoint('history.placeAsset');
  const id = freshId('asset');
  editableAssets().push({ id, assetPath, x: at.x, y: at.y, rotation: at.rotation, scale, ...(how.flip ? { flip: true } : {}), ...onCurrentLayer() });
  state.selectedAssetId = id;
  state.selectedWallIds = [];
  state.selectedWallLine = null;
  state.selectedOpening = null;
  state.selectedRoom = null;
  state.selectedZoneId = null;
  rememberRecentAsset(assetPath);
  if (!how.quiet) log(state.layer === 'map' ? 'log.assetPlaced' : 'log.assetPlacedScene', { name: state.assetInfo[assetPath]?.name ?? assetPath });
  recomputeVision();
  emit();
  return id;
}

/**
 * What the place at `p` (map px) offers an asset (E-96), read from the terrain shown: water, a
 * shore or cliff within a cell, a wall line within half a cell, the biome, the ground painted,
 * the slope. None without terrain: there nothing is checked.
 */
function siteFactsAt(p: Point): SiteFacts | null {
  const t = ownTerrain();
  const sc = state.scene;
  if (!t) return null;
  const grid = sc.map.grid;
  const blocks = shownTerrain(sc, t);
  const view = JSON.stringify(terrainView(sc));
  let cache = scatterCaches.get(view);
  if (!cache) scatterCaches.set(view, (cache = new RuleCache()));
  const c = toCellSpace(grid, p);
  const site = siteAt({ blocks, fieldsOf: fieldsGetter({ blocks, grid, palette: t.biomePalette, stepFt: t.stepFt, rockGround: rockOf(sc).rockGround, seed: 1 }, cache) }, c.x, c.y);
  const f = site.fields;
  const o = site.o;
  const water = !!site.block && site.block.planes.water[o]! >= WATER_ON;
  const cls = site.block && site.block.planes.ground1Weight[o]! >= 128 ? GROUND_CLASSES[site.block.planes.ground1Class[o]! - 1] : undefined;
  const reach = grid.cellWidth;
  const nearWall = (sc.map.intent?.wallLines ?? []).some((l) => (l.storey ?? undefined) === sc.map.storey && shownOnLayer(sc, l.layer) && l.points.some((q, i) => {
    const r = q;
    const b = l.points[(i + 1) % l.points.length]!;
    if (i === l.points.length - 1 && !l.closed) return false;
    return segmentDistance(p, r, b) <= (l.thickness / 2 + 0.5) * reach;
  })) || sc.walls.some((w) => w.kind !== 'cliff' && segmentDistance(p, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }) <= reach / 2);
  return {
    water,
    shore: !water && f.distWater[o]! <= 1,
    cliffTop: f.distCliffTop[o]! <= 1,
    cliffFoot: f.distCliffFoot[o]! <= 1,
    wall: nearWall,
    biome: t.biomePalette[biomeSlot(site)] ?? null,
    ground: cls ?? null,
    slope: f.slope[o]!,
  };
}

/** Whether an asset may stand at `p` (E-96); without terrain, or asking nothing, anywhere. */
function fitsAt(info: Pick<AssetInfo, 'placeOn' | 'requires'>, p: Point): boolean {
  if (!info.placeOn && !info.requires) return true;
  const facts = siteFactsAt(p);
  return !facts || placementFits(info, facts);
}

/** What an asset needs where it stands, in words (E-96): for the message when it does not fit. */
function fitNeeds(info: Pick<AssetInfo, 'placeOn' | 'requires'>): string {
  const locale = resolveLocale('system');
  const t = (key: MessageKey) => translate(locale, key);
  const or = t('fit.or');
  const parts: string[] = [];
  if (info.placeOn) parts.push(info.placeOn.map((x) => t(`placeOn.${x}` as MessageKey)).join(or));
  const r = info.requires;
  if (r?.biomes?.length) parts.push(translate(locale, 'fit.biome', { list: r.biomes.map((b) => t(`terrain.biome.${b}` as MessageKey)).join(or) }));
  if (r?.grounds?.length) parts.push(translate(locale, 'fit.ground', { list: r.grounds.map((g) => t(`terrain.class.${g}` as MessageKey)).join(or) }));
  if (r?.flat) parts.push(t('fit.flat'));
  return parts.join(', ');
}

/* ---------- Placing mode (E-31, DC-116) ---------- */

export interface Placing {
  /** What is placed: an object's main variant or a single asset (as the catalog lists it). */
  path: string;
  name: string;
  /** Its variants (an object's, else the asset alone) and those "random" chooses from (no house's inside). */
  variants: string[];
  random: string[];
  variant: string | 'random';
  /** What the next click places (already rolled, so the preview shows it). */
  next: { path: string; rotation: number; scale: number; flip: boolean };
  /** Where the preview is (snapped as it will be placed); null: the pointer is off the map. */
  at: { x: number; y: number; rotation: number } | null;
}

function placeOptions(): PlaceOptions {
  const o = state.placeOptions;
  return { variant: state.placing?.variant ?? 'random', randomRotation: o.randomRotation, rotationStep: o.rotationStep, rotation: o.rotation, randomScale: o.randomScale, scaleSpread: o.scaleSpread, randomFlip: !!o.randomFlip, flip: !!o.flip };
}

/** Whether a path names a prefab file (E-96): placed as an instance, turned in quarter turns. */
export const isPrefabPath = (path: string) => path.endsWith(PREFAB_SUFFIX);

function rollNext(): void {
  const p = state.placing;
  if (!p) return;
  const next = rollPlacement(placeOptions(), p.random, Math.random);
  // A prefab turns in quarter turns only (its raster stays exact) and keeps its size.
  p.next = isPrefabPath(p.path) ? { ...next, rotation: (Math.round(next.rotation / 90) % 4) * 90, scale: 1 } : next;
}

/**
 * Starts placing `path` (a catalog entry: an object's main variant or a single asset) with each
 * click; an object starts with a random variant, a single asset as it is.
 */
export function startPlacing(path: string, name: string): void {
  const o = state.vault.objects.find((x) => x.doc.variants.some((v) => `library/${v.file}` === path));
  // A built-in object's group (E-94) is its variants, as a library object's are (the Stempel's random variant, E-96).
  const group = path.startsWith(BUILTIN_OBJECT) ? objectGroupOf(path.slice(BUILTIN_OBJECT.length)) : null;
  const builtinVariants = group ? OBJECT_GROUPS[group]!.map((id) => `${BUILTIN_OBJECT}${id}`) : null;
  const variants = o ? o.doc.variants.map((v) => `library/${v.file}`).filter((v) => state.vault.items.some((i) => i.relPath === v)) : (builtinVariants ?? [path]);
  state.areaCommand = null;
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  state.placing = { path, name, variants, random: builtinVariants ?? randomChoices(path, state.vault.items, state.vault.objects), variant: variants.length > 1 ? 'random' : path, next: { path, rotation: 0, scale: 1, flip: false }, at: null };
  rollNext();
  emit();
}

/** Changes the placing mode's options; what is placed next is rolled anew. */
export function setPlacing(patch: Partial<Omit<PlaceOptions, 'variant'> & { snap: boolean; spacing: number }> & { variant?: string }): void {
  if (!state.placing) return;
  const { variant, ...rest } = patch;
  state.placeOptions = { ...state.placeOptions, ...rest };
  if (variant !== undefined) state.placing.variant = variant;
  rollNext();
  emit();
}

/** The preview follows the pointer (snapped as it will be placed); null: off the map. */
export function previewPlacing(p: Point | null): void {
  const pl = state.placing;
  if (!pl) return;
  const prefab = isPrefabPath(pl.path) ? state.prefabs[pl.path] : null;
  const turn = { rotation: pl.next.rotation as PrefabPlacement['rotation'], ...(pl.next.flip ? { flip: true } : {}) };
  const at = !p ? null : prefab ? { ...prefabAnchorFor(prefab, p, turn), rotation: pl.next.rotation } : placedAt({ assetPath: pl.next.path, scale: pl.next.scale, rotation: pl.next.rotation }, p, state.placeOptions.snap);
  // Redrawn only when the preview moves (snapped, most pointer moves change nothing).
  if (at?.x === pl.at?.x && at?.y === pl.at?.y && at?.rotation === pl.at?.rotation) return;
  pl.at = at;
  emit();
}

/** A click: places what the preview shows there, and rolls the next. */
export function placeHere(p: Point): void {
  placeNext(p, false);
  if (state.placing) previewPlacing(p);
}

/** Places what the placing mode shows next at `p` and rolls the one after; true if it was placed. */
function placeNext(p: Point, quiet: boolean): boolean {
  const pl = state.placing;
  if (!pl) return false;
  const placed = isPrefabPath(pl.path)
    ? placePrefab(pl.path, p, { rotation: pl.next.rotation as PrefabPlacement['rotation'], ...(pl.next.flip ? { flip: true } : {}) }, quiet)
    : placeAsset(pl.next.path, p, { rotation: pl.next.rotation, scale: pl.next.scale, snap: state.placeOptions.snap, flip: pl.next.flip, quiet });
  state.selectedPrefab = null;
  // Placing a row: the one just placed is not selected (no frame or handle in the way).
  state.selectedAssetId = null;
  rollNext();
  return placed !== null;
}

/* ---------- The Stempel (E-96) ---------- */

/** The stroke being stamped: where the last one went, how many were placed or did not fit, whether its step began. */
let stamp: { last: Point; placed: number; skipped: number; begun: boolean } | null = null;

/** The spacing of a stroke (map px): as set, or by the size of what is placed. */
function stampSpacing(): number {
  const pl = state.placing;
  const grid = state.scene.map.grid;
  const set = state.placeOptions.spacing;
  if (set > 0 || !pl) return Math.max(0.25, set || 1) * grid.cellWidth;
  const prefab = isPrefabPath(pl.path) ? state.prefabs[pl.path] : null;
  const box = prefab ? Math.max(1, ...prefab.outline.flatMap((r) => r.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))))) : Math.max(state.assetInfo[pl.next.path]?.sizeCells?.w ?? 1, state.assetInfo[pl.next.path]?.sizeCells?.h ?? 1) * pl.next.scale;
  return box * grid.cellWidth;
}

/**
 * A press in the placing mode: places one there – a click is one placement – and starts a stroke:
 * dragging places more every spacing along the way, all one step of undo.
 */
export function beginStamp(p: Point): void {
  if (!state.placing) return;
  // A sound source (E-37) is placed by a click only: a stroke of them would be a row of sources.
  if (isSoundRef(state.placing.path)) {
    placeHere(p);
    return;
  }
  const placed = placeNext(p, false);
  stamp = { last: p, placed: placed ? 1 : 0, skipped: 0, begun: placed };
  previewPlacing(p);
}

/** The pointer moved while pressed: one more every spacing from the last; places that do not suit it are left out. */
export function moveStamp(p: Point): void {
  if (!stamp || !state.placing) return;
  for (const q of stampSteps(stamp.last, p, stampSpacing())) {
    stamp.last = q;
    const pl = state.placing;
    const info = isPrefabPath(pl.path) ? null : state.assetInfo[pl.next.path];
    if (info && !fitsAt(info, placedAt({ assetPath: pl.next.path, scale: pl.next.scale, rotation: pl.next.rotation }, q, state.placeOptions.snap))) {
      stamp.skipped++;
      rollNext();
      continue;
    }
    // The first one of the stroke did not fit: its step begins here.
    if (!stamp.begun) {
      checkpoint(isPrefabPath(pl.path) ? 'history.placePrefab' : 'history.placeAsset');
      stamp.begun = true;
    }
    if (placeNext(q, true)) stamp.placed++;
  }
  previewPlacing(p);
}

/** Let go: the stroke ends; the log says how many it placed and how many places did not suit. */
export function endStamp(): void {
  const s = stamp;
  stamp = null;
  if (!s || !state.placing || (s.placed <= 1 && !s.skipped)) return;
  if (s.placed > 1) log('log.stamped', { n: s.placed, name: state.placing.name });
  const info = state.assetInfo[state.placing.next.path];
  if (s.skipped && info) log('log.stampSkipped', { n: s.skipped, needs: fitNeeds(info) });
  emit();
}

/** Esc, a right click or ✕: the placing mode ends. */
export function stopPlacing(): void {
  if (!state.placing) return;
  state.placing = null;
  emit();
}

export function selectPlacedAsset(id: string | null): void {
  if (id && !editableAssets().some((a) => a.id === id)) return;
  state.selectedAssetId = id;
  if (id) {
    state.selectedPrefab = null;
    state.selectedSoundId = null;
    state.selectedStairId = null;
    state.selectedEntrance = null;
    state.selectedWallIds = [];
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedRoom = null;
    state.selectedZoneId = null;
  }
  emit();
}

function placed(id: string): MapAssetPlacement | undefined {
  return editableAssets().find((a) => a.id === id);
}

/** Moves a placed asset (live while dragging; `final` snaps it). The caller sets the checkpoint for a drag. */
export function moveAssetTo(id: string, p: Point, final: boolean): void {
  const a = placed(id);
  if (!a) return;
  const at = final ? snappedPlace(a, p) : { ...p, rotation: a.rotation };
  a.x = at.x;
  a.y = at.y;
  a.rotation = at.rotation;
  markDirty();
  // Its mask and light move with it (DC-108).
  recomputeVision(final);
  emit();
}

export function rotatePlacedAsset(id: string, delta: number): void {
  const a = placed(id);
  if (!a) return;
  checkpoint();
  // About the anchor (E-29); without one about the centre.
  Object.assign(a, rotateAboutAnchor(a, state.assetInfo[a.assetPath] ?? {}, state.scene.map.grid, delta));
  recomputeVision();
  emit();
}

/** Mirrors a placed asset left–right about its anchor (E-96, F); one step of undo. */
export function flipPlacedAsset(id: string): void {
  const a = placed(id);
  if (!a) return;
  checkpoint();
  const next = flipAboutAnchor(a, state.assetInfo[a.assetPath] ?? {}, state.scene.map.grid);
  a.x = next.x;
  a.y = next.y;
  if (next.flip) a.flip = true;
  else delete a.flip;
  recomputeVision();
  emit();
}

/** The point a placed asset turns about: its anchor (E-29), else its centre. */
export function placedPivot(id: string): Point | null {
  const a = placed(id);
  return a ? anchorPoint(a, state.assetInfo[a.assetPath] ?? {}, state.scene.map.grid) : null;
}

/** The footprint of a placed asset the DM edits here, if any. */
export function placedFootprint(id: string): Footprint | null {
  const a = placed(id);
  return a ? footprint(a) : null;
}

/** Turns a placed asset to `rotation` about its anchor (live while dragging the handle, DC-113; the caller sets the checkpoint). */
export function turnPlacedAssetTo(id: string, rotation: number, final: boolean): void {
  const a = placed(id);
  if (!a) return;
  Object.assign(a, rotateAboutAnchor(a, state.assetInfo[a.assetPath] ?? {}, state.scene.map.grid, rotation - a.rotation));
  markDirty();
  recomputeVision(final);
  emit();
}

export function scalePlacedAsset(id: string, factor: number): void {
  const a = placed(id);
  if (!a) return;
  checkpoint();
  Object.assign(a, scaleAboutAnchor(a, state.assetInfo[a.assetPath] ?? {}, state.scene.map.grid, factor));
  recomputeVision();
  emit();
}

/** The next variant of the asset's group (same place, turn and scale). */
export function cycleAssetVariant(id: string): void {
  const a = placed(id);
  const group = a && state.assetInfo[a.assetPath]?.group;
  if (!a || !group) return;
  const files = Object.entries(state.assetInfo).filter(([, i]) => i.group === group).map(([path]) => path);
  const next = nextVariant(files, a.assetPath);
  if (next === a.assetPath) return;
  checkpoint();
  a.assetPath = next;
  rememberRecentAsset(next);
  recomputeVision();
  emit();
}

export function deletePlacedAsset(id: string): void {
  const a = placed(id);
  if (!a) return;
  checkpoint();
  setEditableAssets(editableAssets().filter((x) => x.id !== id));
  if (state.selectedAssetId === id) state.selectedAssetId = null;
  recomputeVision();
  emit();
}

/**
 * A click on a placed asset in a scene (DC-110): a play-once effect plays, a looping effect is
 * switched on or off, a light switched on or off (each undoable; playing once is not saved).
 * Whether the asset had something to switch.
 */
export function activateAsset(id: string): boolean {
  if (state.layer === 'map') return false;
  const a = shownPlacements(state.scene).find((x) => x.id === id);
  const info = a && state.assetInfo[a.assetPath];
  if (!a || !info) return false;
  // A house shows its interior or its outside (E-29).
  if (info.interior) {
    setInterior(id, !state.scene.interiorsOn[id]);
    return true;
  }
  // A door asset opens and closes (E-29).
  if (info.door) {
    toggleDoor(assetDoorId(id));
    return true;
  }
  if (info.effect && !info.effect.loop && info.effect.trigger) {
    state.effectRuns = { ...state.effectRuns, [id]: Date.now() };
    log('log.effectPlayed', { name: info.name });
    emit();
    return true;
  }
  if (info.effect?.loop) {
    checkpoint();
    const on = state.scene.effectsOn[id] === false;
    state.scene.effectsOn = { ...state.scene.effectsOn, [id]: on };
    log(on ? 'log.effectOn' : 'log.effectOff', { name: info.name });
    emit();
    return true;
  }
  if (info.light) {
    checkpoint();
    const key = `${id}:light`;
    const on = state.scene.assetLightsOn[key] === false;
    state.scene.assetLightsOn = { ...state.scene.assetLightsOn, [key]: on };
    log(on ? 'log.lightOn' : 'log.lightOff');
    recomputeVision();
    emit();
    return true;
  }
  return false;
}

/** The shown placed asset (the map's or the scene's own) at `p`, the topmost. */
export function anyAssetAt(p: Point): string | null {
  const hit = [...shownPlacements(state.scene)].reverse().find((a) => hitsPlacement(footprint(a), p));
  return hit?.id ?? null;
}

const RECENT_KEY = 'dc.recentAssets';
const RECENT_MAX = 12;

/** "Recently used" assets: a device setting (E-27), newest first. */
export function recentAssets(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

function rememberRecentAsset(path: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([path, ...recentAssets().filter((p) => p !== path)].slice(0, RECENT_MAX)));
  } catch {
    /* a device setting only: no storage, no list */
  }
}

/* ---------- Hiding map elements in a scene (DC-103) ---------- */

/**
 * Hides a map element in the scene, or shows it again: while preparing ("edit start state") for
 * the start, else for the play state. Not in the Map Forge, which edits the map itself.
 */
export function toggleHidden(id: string): void {
  if (state.layer === 'map') return;
  const sc = state.scene;
  const h = sc.hidden;
  const hide = [...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.map.assets, ...sc.ownAssets].some((x) => x.id === id);
  if (!hide && ![...h.walls, ...h.zones, ...h.lights, ...h.sounds, ...h.assets].some((x) => x.id === id)) return;
  checkpoint();
  // Moves the element (whichever kind it is) from one list to the other.
  const split = <T extends { id: string }>(from: T[], to: T[]): [T[], T[]] => [from.filter((x) => x.id !== id), [...to, ...from.filter((x) => x.id === id)]];
  if (hide) {
    [sc.walls, h.walls] = split(sc.walls, h.walls);
    [sc.zones, h.zones] = split(sc.zones, h.zones);
    [sc.lights, h.lights] = split(sc.lights, h.lights);
    [sc.sounds, h.sounds] = split(sc.sounds, h.sounds);
    [sc.map.assets, h.assets] = split(sc.map.assets, h.assets);
    [sc.ownAssets, h.assets] = split(sc.ownAssets, h.assets);
    if (state.selectedAssetId === id) state.selectedAssetId = null;
    state.selectedWallIds = state.selectedWallIds.filter((x) => x !== id);
    if (state.selectedZoneId === id) state.selectedZoneId = null;
    if (state.selectedLightId === id) state.selectedLightId = null;
    if (state.selectedSoundId === id) state.selectedSoundId = null;
  } else {
    [h.walls, sc.walls] = split(h.walls, sc.walls);
    [h.zones, sc.zones] = split(h.zones, sc.zones);
    [h.lights, sc.lights] = split(h.lights, sc.lights);
    [h.sounds, sc.sounds] = split(h.sounds, sc.sounds);
    // A placed asset goes back where it belongs: the map's, or the scene's own.
    const mapIds = new Set(state.mapDoc?.assets.map((a) => a.id) ?? []);
    const back = h.assets.filter((a) => a.id === id);
    h.assets = h.assets.filter((a) => a.id !== id);
    if (back.length && mapIds.has(id)) sc.map.assets = [...sc.map.assets, ...back];
    else sc.ownAssets = [...sc.ownAssets, ...back];
  }
  log(hide ? 'log.elementHidden' : 'log.elementShown');
  recomputeVision();
  emit();
}

/** "Reset to map": the element takes the map's fields again (its state stays). */
export function resetToMap(id: string): void {
  if (state.layer === 'map' || !state.mapDoc) return;
  checkpoint();
  state.scene = resetElement(state.scene, elementsFromSidecar(state.mapDoc), id);
  log('log.elementReset');
  recomputeVision();
  emit();
}

/** "Clean up": removes the scene's changes that no longer fit the map (one undoable step). */
export function cleanUpOrphans(): void {
  if (state.layer === 'map' || !state.mapDoc) return;
  commitView();
  const doc = state.sceneDoc;
  if (!doc) return;
  const { orphaned, invalid } = sceneIssues(state.mapDoc, doc);
  if (orphaned.length + invalid.length === 0) return;
  checkpoint();
  state.sceneDoc = withoutOrphans(doc, state.mapDoc);
  log('log.orphansCleaned', { n: orphaned.length + invalid.length });
  emit();
}

let changesCache: { version: number; changes: ElementChange[] } | null = null;

/** How the elements of the scene shown differ from the map (none in the Map Forge); cached per state. */
export function currentChanges(): ElementChange[] {
  if (state.layer === 'map' || !state.mapDoc) return [];
  if (changesCache?.version !== version) changesCache = { version, changes: sceneChanges(elementsFromSidecar(state.mapDoc), state.scene) };
  return changesCache.changes;
}

/** Deletes an area of the map (undoable). Scene overrides of it stay in their files, orphaned. */
export function deleteArea(id: string): void {
  const z = state.scene.zones.find((q) => q.id === id);
  if (!z || state.layer !== 'map') return;
  checkpoint();
  state.scene.zones = state.scene.zones.filter((q) => q.id !== id);
  if (state.selectedZoneId === id) state.selectedZoneId = null;
  if (state.areaCommand?.areaId === id) state.areaCommand = null;
  if (state.tool === 'area') state.tool = 'select';
  log('log.areaDeleted', { name: z.name });
  recomputeVision();
  emit();
}

export function cancelAreaCommand(): void {
  if (!state.areaCommand) return;
  state.areaCommand = null;
  if (state.tool === 'area') state.tool = 'select';
  emit();
}

export function zoneAt(p: Point): string | null {
  const z = [...state.scene.zones].reverse().find((z) => editableHere(z) && areaContains(z.shape, p));
  return z?.id ?? null;
}

function locked(): Polygon[] {
  // A hidden secret area stays locked: hiding it must not let the fog reveal it.
  return lockedAreas([...state.scene.zones, ...state.scene.hidden.zones]);
}

/** A DM fog tool: reveals or hides `area` (it spreads at the device's speed). */
export function applyFogArea(area: Polygon | null, mode: 'reveal' | 'hide'): void {
  if (!area) return;
  checkpoint();
  // Aimed on purpose, so it may reveal a secret room too.
  state.scene.fog = mode === 'reveal' ? revealIn(state.scene.fog, area, locked(), true) : hideIn(state.scene.fog, area, false);
  state.fogQuick = false;
  emit();
}

/* ---------- Rooms (E-92, DC-129d) ---------- */

const roomsMemo = new WeakMap<object, { refs: readonly unknown[]; out: FoundRooms }>();

/**
 * The rooms of the storey `sc` shows: the hollows of its rock, parted by its wall lines and by
 * openings that close (doors shut, secret doors not found, windows, arrow slits, portcullises down).
 */
export function roomsOf(sc: Scene, terrain: TerrainState | null): FoundRooms {
  const s = structuresOf(sc, terrain);
  const blocks = terrain ? shownTerrain(sc, terrain) : NO_BLOCKS;
  const refs = [s, blocks, JSON.stringify([sc.map.grid, mapArea(sc), rockOf(sc).rockGround])];
  const owner = sc.map.intent ?? NO_STRUCTURES;
  const hit = roomsMemo.get(owner);
  if (hit && hit.refs.every((r, i) => r === refs[i])) return hit.out;
  const lines = cutWallLines((sc.map.intent?.wallLines ?? []).filter((l) => (l.storey ?? undefined) === sc.map.storey), s.placed, true);
  const barriers = [
    ...lines.flatMap((l) => l.points.slice(1).map((q, i) => ({ x1: l.points[i]!.x, y1: l.points[i]!.y, x2: q.x, y2: q.y }))),
    ...s.placed.filter((o) => !(o.kind === 'archway' || o.kind === 'breach' || (o.open && (o.kind === 'door' || o.kind === 'double-door' || o.kind === 'portcullis')) || (o.secret && o.found && o.open))).map((o) => ({ x1: o.a.x, y1: o.a.y, x2: o.b.x, y2: o.b.y })),
  ];
  const out = findRooms({ source: { blocks, missingIsUnknown: false }, rockGround: rockOf(sc).rockGround, grid: sc.map.grid, area: mapArea(sc), barriers });
  roomsMemo.set(owner, { refs, out });
  return out;
}

/** A room's name and floor: of the first entry anchored in it (none: no entry). */
export function roomEntryOf(sc: Scene, rooms: FoundRooms, room: Room): RoomEntry | null {
  return (sc.map.intent?.rooms ?? []).find((e) => (e.storey ?? undefined) === sc.map.storey && rooms.at(e) === room) ?? null;
}

/** The room selected in the Map Forge (none: null). */
export function selectedRoomNow(): Room | null {
  const p = state.selectedRoom;
  return p ? roomsOf(state.scene, ownTerrain()).at(p) : null;
}

export function selectRoom(p: Point | null): void {
  state.selectedRoom = p;
  emit();
}

/** Names the selected room or sets its floor (empty name, no floor: the entry goes) – one step of undo. */
export function updateSelectedRoom(patch: { name?: string; floor?: RoomFloor | null }): void {
  const p = state.selectedRoom;
  const rooms = roomsOf(state.scene, ownTerrain());
  const room = p ? rooms.at(p) : null;
  if (!p || !room) return;
  const old = roomEntryOf(state.scene, rooms, room);
  // Unchanged: no step of undo (a field left as it was).
  if (patch.name !== undefined && patch.floor === undefined && (old?.name ?? '') === patch.name.trim().slice(0, ROOM_NAME_MAX)) return;
  checkpoint();
  const m = state.scene.map;
  const list = [...(m.intent?.rooms ?? [])];
  const base: RoomEntry = old ?? { id: freshId('rm'), x: p.x, y: p.y, ...(m.storey ? { storey: m.storey } : {}) };
  const next: RoomEntry = { ...base };
  if (patch.name !== undefined) {
    // Never longer than a map file takes: the map stays readable.
    const name = patch.name.trim().slice(0, ROOM_NAME_MAX);
    if (name) next.name = name;
    else delete next.name;
  }
  if (patch.floor !== undefined) {
    if (patch.floor) next.floor = patch.floor;
    else delete next.floor;
  }
  const keep = next.name !== undefined || next.floor !== undefined;
  const others = list.filter((e) => e.id !== base.id);
  const { rooms: _old, ...intent } = m.intent ?? {};
  const all = keep ? [...others, next] : others;
  m.intent = { ...intent, ...(all.length ? { rooms: all } : {}) };
  markDirty();
  emit();
}

/** Entries of the storey shown whose point lies in no room (rock, a wall): orphaned (E-92). */
export function orphanedRoomEntries(): RoomEntry[] {
  const rooms = roomsOf(state.scene, ownTerrain());
  return (state.scene.map.intent?.rooms ?? []).filter((e) => (e.storey ?? undefined) === state.scene.map.storey && !rooms.at(e));
}

/** "Raum aufdecken" on a room found where no area is (E-92): its outline revealed, as an area's would be. */
export function revealRoomAt(p: Point): boolean {
  const room = roomsOf(state.scene, ownTerrain()).at(p);
  if (!room) return false;
  checkpoint();
  for (const part of room.outline) state.scene.fog = revealIn(state.scene.fog, part, locked(), true);
  state.fogQuick = false;
  emit();
  return true;
}

export function revealZone(id: string): void {
  const z = state.scene.zones.find((q) => q.id === id);
  if (!z || (z.secret && !z.discovered)) return;
  checkpoint();
  // Aimed on purpose: every part of the area.
  for (const part of z.shape) state.scene.fog = revealIn(state.scene.fog, part, locked(), true);
  state.fogQuick = false;
  emit();
}

/** Discovering a secret zone unlocks it, opens secret doors touching it and reveals it. */
export function discoverZone(id: string): void {
  const z = state.scene.zones.find((q) => q.id === id);
  if (!z) return;
  checkpoint();
  z.discovered = true;
  for (const w of state.scene.walls) {
    if (w.kind !== 'secret-door') continue;
    const touches = [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }].some((p) => distanceToArea(z.shape, p) <= 1);
    if (touches) w.open = true;
  }
  recomputeVision();
  for (const part of z.shape) state.scene.fog = revealIn(state.scene.fog, part, [], true);
  state.fogQuick = false;
  emit();
}

export function fogAll(reveal: boolean): void {
  checkpoint();
  const m = state.scene.map;
  state.scene.fog = reveal ? revealAll(state.scene.fog, m.widthPx, m.heightPx, locked(), m.origin) : hideAll();
  state.fogQuick = false;
  recomputeVision();
  state.fogQuick = false;
  emit();
}

/** In the Map Forge the map's default; while playing a live change for this scene. */
export function setBiome(b: FogBiome): void {
  checkpoint();
  if (state.ws === 'forge') state.scene.map.biome = b;
  else state.scene.fogEffect = { biome: b, strength: state.scene.fogEffect?.strength ?? state.scene.map.biomeStrength };
  emit();
}

export function setBiomeStrength(v: number): void {
  if (state.ws === 'forge') state.scene.map.biomeStrength = v;
  else state.scene.fogEffect = { biome: state.scene.fogEffect?.biome ?? state.scene.map.biome, strength: v };
  markDirty();
  emit();
}

/** "Reset scene": the scene takes the map's fog look again. */
export function resetSceneFogEffect(): void {
  checkpoint();
  state.scene.fogEffect = null;
  emit();
}

/* ---------- "Calibrate grid" command (E-7, DC-021) ---------- */

/** The running "calibrate grid" command; the map's grid shows its result live until OK. */
export interface CalibrationCommand {
  /** How many cells the box spans in each direction (1–10). */
  cells: number;
  /** The box laid over the printed grid; none before one is dragged or after typing values. */
  box: GridBox | null;
  /** The grid before the command, for Cancel and for saving while it runs. */
  before: GridConfig;
}

export const CALIBRATION_CELLS = { min: 1, max: 10, default: 3 };

export function startCalibration(): void {
  if (state.layer !== 'map') return;
  state.areaCommand = null;
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  if (!state.calibration) state.calibration = { cells: CALIBRATION_CELLS.default, box: null, before: { ...state.scene.map.grid } };
  state.tool = 'calibrate';
  emit();
}

function previewGrid(grid: GridConfig): void {
  state.scene.map.grid = grid;
  emit();
}

/** A box dragged over the printed grid (live while dragging). */
export function setCalibrationBox(box: GridBox): void {
  const c = state.calibration;
  if (!c) return;
  state.calibration = { ...c, box };
  previewGrid(gridFromBox(state.scene.map.grid, box, c.cells));
}

export function setCalibrationCells(cells: number): void {
  const c = state.calibration;
  if (!c || !Number.isInteger(cells) || cells < CALIBRATION_CELLS.min || cells > CALIBRATION_CELLS.max) return;
  state.calibration = { ...c, cells };
  if (c.box) previewGrid(gridFromBox(state.scene.map.grid, c.box, cells));
  else emit();
}

/** Fine adjustment (arrow keys, dragging the box): moves the box and the grid together. */
export function moveCalibration(dx: number, dy: number): void {
  const c = state.calibration;
  if (!c) return;
  if (c.box) state.calibration = { ...c, box: { ...c.box, x: c.box.x + dx, y: c.box.y + dy } };
  previewGrid(shiftGrid(state.scene.map.grid, dx, dy));
}

/** Values typed in the panel; the box no longer matches them and goes away. */
export function setCalibrationGrid(patch: { cellWidth?: number; originX?: number; originY?: number }): void {
  const c = state.calibration;
  if (!c) return;
  const g = state.scene.map.grid;
  const cell = patch.cellWidth !== undefined && patch.cellWidth >= 4 ? patch.cellWidth : g.cellWidth;
  state.calibration = { ...c, box: null };
  previewGrid({ ...g, cellWidth: cell, cellHeight: cell, rotationDeg: 0, originX: patch.originX ?? g.originX, originY: patch.originY ?? g.originY });
}

/** OK: the previewed grid becomes the map's, as one undoable step. */
export function finishCalibration(): boolean {
  const c = state.calibration;
  if (!c || state.layer !== 'map') return false;
  const grid = state.scene.map.grid;
  // The undo step must hold the grid from before the preview.
  state.scene.map.grid = c.before;
  checkpoint();
  state.scene.map.grid = grid;
  state.calibration = null;
  state.tool = 'select';
  log('log.calibrated');
  recomputeVision();
  emit();
  return true;
}

/** Cancel: the grid from before the command comes back. */
export function cancelCalibration(): void {
  if (!dropCalibration()) return;
  if (state.tool === 'calibrate') state.tool = 'select';
  emit();
}

/** Ends a running calibration without saving it; whether one ran. */
function dropCalibration(): boolean {
  const c = state.calibration;
  if (!c) return false;
  state.scene.map.grid = c.before;
  state.calibration = null;
  return true;
}

const TPL_COLORS: Record<TemplateShape, string> = { cone: '#e2554c', sphere: '#e2a03c', line: '#3f9de2', cube: '#a77bf3' };
export function addTemplate(shape: TemplateShape, origin: Point, to: Point): AreaTemplate | null {
  const g = state.scene.map.grid;
  const lenPx = Math.hypot(to.x - origin.x, to.y - origin.y);
  const sizeFt = Math.max(g.feetPerCell, Math.round(lenPx / g.cellWidth) * g.feetPerCell);
  if (lenPx < g.cellWidth * 0.4) return null;
  checkpoint();
  const t: AreaTemplate = { id: freshId('tpl'), shape, x: origin.x, y: origin.y, angle: Math.atan2(to.y - origin.y, to.x - origin.x), sizeFt, color: TPL_COLORS[shape] };
  state.scene.templates.push(t);
  emit();
  return t;
}

export function clearTemplates(): void {
  checkpoint();
  state.scene.templates = [];
  emit();
}

export function addPing(p: Point): void {
  state.scene.pings.push({ id: String(Date.now()), x: p.x, y: p.y, at: Date.now() });
  emit();
}

/* ---------- Combat ---------- */

export function initiativeOrder(): Token[] {
  return [...state.scene.tokens].sort((a, b) => b.initiative - a.initiative || (a.kind === 'pc' ? -1 : 1));
}

export function nextTurn(): void {
  markDirty();
  const order = initiativeOrder();
  state.turn++;
  if (state.turn >= order.length) {
    state.turn = 0;
    state.round++;
    log('log.round', { n: state.round });
  }
  log('log.turn', { name: order[state.turn].name });
  emit();
}

export function changeHp(id: string, delta: number): void {
  const t = state.scene.tokens.find((x) => x.id === id);
  if (!t) return;
  checkpoint();
  t.hp = Math.max(0, Math.min(t.maxHp, t.hp + delta));
  if (t.kind === 'pc') recomputeVision();
  emit();
}

export function toggleCondition(id: string, c: Condition): void {
  const t = state.scene.tokens.find((x) => x.id === id);
  if (!t) return;
  checkpoint();
  t.conditions = t.conditions.includes(c) ? t.conditions.filter((x) => x !== c) : [...t.conditions, c];
  if (c === 'exhaustion') t.exhaustion = t.conditions.includes('exhaustion') ? Math.max(1, t.exhaustion ?? 1) : 0;
  emit();
}

export function selectToken(id: string | null): void {
  state.selectedTokenId = id;
  if (id) state.selectedSoundId = null;
  if (id) {
    state.selectedStairId = null;
    state.selectedEntrance = null;
  }
  emit();
}

/* ---------- Lights ---------- */

export function addLight(p: Point): void {
  checkpoint();
  const id = freshId('light');
  // A torch by default (2024: bright 20 ft, dim 20 ft further).
  state.scene.lights.push({ id, x: p.x, y: p.y, brightFt: 20, dimFt: 40, color: '#ffb14a', on: true, ...onCurrentLayer() });
  state.selectedLightId = id;
  recomputeVision();
  emit();
}

export function lightAt(p: Point): string | null {
  const r = state.scene.map.grid.cellWidth * 0.45;
  return state.scene.lights.find((l) => editableHere(l) && Math.hypot(l.x - p.x, l.y - p.y) < r)?.id ?? null;
}

export function toggleLight(id: string): void {
  const l = state.scene.lights.find((x) => x.id === id);
  if (!l) return;
  checkpoint();
  l.on = !l.on;
  log(l.on ? 'log.lightOn' : 'log.lightOff');
  recomputeVision();
  emit();
}

export function updateLight(id: string, patch: Partial<Omit<Scene['lights'][number], 'id'>>): void {
  const l = state.scene.lights.find((x) => x.id === id);
  if (!l) return;
  Object.assign(l, patch);
  markDirty();
  recomputeVision();
  emit();
}

export function removeLight(id: string): void {
  checkpoint();
  state.scene.lights = state.scene.lights.filter((l) => l.id !== id);
  if (state.selectedLightId === id) state.selectedLightId = null;
  recomputeVision();
  emit();
}

export function selectLight(id: string | null): void {
  state.selectedLightId = id;
  if (id) state.selectedSoundId = null;
  if (id) {
    state.selectedStairId = null;
    state.selectedEntrance = null;
  }
  emit();
}

/* ---------- Storeys (DC-020, E-40) ---------- */

/** Works on storey `id` ("": the map itself) – in the Map Forge and in scenes alike. Nothing is changed. */
export function setWorkingStorey(id: string): void {
  if (!state.mapDoc || (state.storey === id && (state.scene.map.storey ?? '') === id)) return;
  commitView();
  state.storey = id;
  refreshView();
  emit();
}

/** A new storey above the highest (`up`) or below the lowest, worked on at once (Map Forge, one undoable step). */
export function addStorey(name: string, up: boolean): void {
  if (state.layer !== 'map') return;
  checkpoint();
  const storeys = state.scene.map.storeys ?? [];
  const levels = storeys.map((s) => s.level);
  const level = up ? Math.max(0, ...levels) + 1 : Math.min(0, ...levels) - 1;
  const id = newId('storey', (x) => storeys.some((s) => s.id === x));
  state.scene.map.storeys = [...storeys, { id, name: name.trim() || (up ? `+${level}` : `${level}`), level, footprint: [] }];
  commitView();
  state.storey = id;
  refreshView();
  markDirty();
  emit();
}

export function renameStorey(id: string, name: string): void {
  const s = state.scene.map.storeys?.find((x) => x.id === id);
  if (state.layer !== 'map' || !s || !name.trim() || s.name === name.trim()) return;
  checkpoint();
  s.name = name.trim();
  markDirty();
  emit();
}

/** Removes a storey and everything on it (Map Forge, one undoable step); the DM works on the map itself then. */
export function deleteStorey(id: string): void {
  if (state.layer !== 'map' || !state.scene.map.storeys?.some((x) => x.id === id)) return;
  checkpoint();
  commitView();
  const doc = state.mapDoc!;
  const keep = <T extends { storey?: string }>(xs: T[]) => xs.filter((x) => x.storey !== id);
  state.mapDoc = {
    ...doc,
    storeys: doc.storeys.filter((x) => x.id !== id),
    walls: keep(doc.walls), zones: keep(doc.zones), lights: keep(doc.lights), sounds: keep(doc.sounds), assets: keep(doc.assets),
    // Stairs to or from it lead nowhere now (E-44).
    stairs: doc.stairs.filter((x) => x.from !== id && x.to !== id),
    // Its wall lines, openings and rooms, and the underground it was with its entrances (E-92).
    ...(doc.wallLines ? { wallLines: keep(doc.wallLines) } : {}),
    ...(doc.openings ? { openings: keep(doc.openings) } : {}),
    ...(doc.rooms ? { rooms: keep(doc.rooms) } : {}),
    ...(doc.undergrounds ? { undergrounds: doc.undergrounds.filter((u) => u.storey !== id) } : {}),
  };
  state.storey = '';
  refreshView();
  markDirty();
  emit();
}

/**
 * Shows storey `id` ("": the map itself) on the TV (E-40): for the start while preparing, else for
 * the play state; on the TV it changes with a transition. One undoable step.
 */
export function setTvStorey(id: string): void {
  if (state.layer === 'map' || !state.mapDoc || (state.scene.tvStorey ?? '') === id) return;
  if (id && !state.scene.map.storeys?.some((x) => x.id === id)) return;
  checkpoint();
  const from = state.scene.tvStorey ?? '';
  if (id) state.scene.tvStorey = id;
  else delete state.scene.tvStorey;
  markDirty();
  if (state.layer === 'scene' && state.scenePath && state.scenePath === state.tvScenePath) cutTvStorey(from, id);
  emit();
}

/**
 * The TV changes from storey `from` to `to` (E-40): with the transition chosen for this change,
 * else into or out of an underground with its own fade (O-A3), else with the map's.
 */
function cutTvStorey(from: string, to: string): void {
  const m = state.scene.map;
  const ug = undergroundOf(m.storeys ?? [], m.intent?.undergrounds ?? [], to) ?? undergroundOf(m.storeys ?? [], m.intent?.undergrounds ?? [], from);
  if (state.nextTransition || !ug) cutTv(state.nextTransition ?? tvTransition().kind);
  else cutTv('fade', { kind: 'fade', seconds: Math.min(10, ug.fade ?? UNDERGROUND_FADE_S) });
  state.nextTransition = null;
}

/** The underground the cellar `id` is (E-62, A.8); none: not one. */
export function undergroundNow(id: string): Underground | null {
  const m = state.scene.map;
  return undergroundOf(m.storeys ?? [], m.intent?.undergrounds ?? [], id);
}

/**
 * Makes the cellar `id` (level −1) an underground seen through the surface, or an ordinary cellar
 * again – its entrances go with it (E-62, A.8). One undoable step.
 */
export function setUnderground(id: string, on: boolean): void {
  const m = state.scene.map;
  if (state.layer !== 'map' || m.storeys?.find((s) => s.id === id)?.level !== -1 || !!undergroundNow(id) === on) return;
  checkpoint();
  const list = m.intent?.undergrounds ?? [];
  const next = on ? [...list, { id: freshId('ug'), storey: id, entrances: [], confirm: false, leaveOff: true }] : list.filter((u) => u.storey !== id);
  const { undergrounds: _old, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(next.length ? { undergrounds: next } : {}) };
  markDirty();
  emit();
}

/** How long the TV fades into and out of the underground `id` (seconds, O-A3). One undoable step. */
export function setUndergroundFade(id: string, seconds: number): void {
  const m = state.scene.map;
  const ug = undergroundNow(id);
  if (state.layer !== 'map' || !ug || !Number.isFinite(seconds)) return;
  const fade = Math.min(10, Math.max(0, Math.round(seconds * 10) / 10));
  if ((ug.fade ?? UNDERGROUND_FADE_S) === fade) return;
  checkpoint();
  const { fade: _f, ...rest } = ug;
  m.intent = { ...m.intent, undergrounds: (m.intent?.undergrounds ?? []).map((u) => (u.id === ug.id ? { ...rest, ...(fade === UNDERGROUND_FADE_S ? {} : { fade }) } : u)) };
  markDirty();
  emit();
}

/** Puts a figure of this storey on storey `id` (E-40); it leaves the view of this one. One undoable step. */
export function moveTokenToStorey(tokenId: string, id: string): void {
  const t = state.scene.tokens.find((x) => x.id === tokenId);
  if (!t || (state.scene.map.storey ?? '') === id) return;
  if (id && !state.scene.map.storeys?.some((x) => x.id === id)) return;
  checkpoint();
  putOnStorey(tokenId, id);
  markDirty();
  recomputeVision();
  emit();
}

/** Moves a figure of this storey onto storey `id` (no undo step of its own). */
function putOnStorey(tokenId: string, id: string): void {
  const t = state.scene.tokens.find((x) => x.id === tokenId);
  if (!t) return;
  const moved = { ...t, ...(id ? { storey: id } : {}) };
  if (!id) delete moved.storey;
  state.scene.tokens = state.scene.tokens.filter((x) => x.id !== tokenId);
  state.scene.offStoreyTokens = [...(state.scene.offStoreyTokens ?? []), moved];
  if (state.selectedTokenId === tokenId) state.selectedTokenId = null;
  state.stairAsks = state.stairAsks.filter((a) => a.tokenId !== tokenId);
  state.sceneAsks = state.sceneAsks.filter((a) => a.tokenId !== tokenId);
}

/**
 * Adds area `zoneId` to the footprint of the storey worked on (E-40) and removes the area – it was
 * drawn for that (Map Forge, one undoable step).
 */
export function areaToFootprint(zoneId: string): void {
  const m = state.scene.map;
  const def = m.storey ? m.storeys?.find((x) => x.id === m.storey) : undefined;
  const zone = state.scene.zones.find((z) => z.id === zoneId);
  if (state.layer !== 'map' || !def || !zone) return;
  checkpoint();
  def.footprint = [...def.footprint, ...structuredClone(zone.shape)];
  state.scene.zones = state.scene.zones.filter((z) => z.id !== zoneId);
  if (state.selectedZoneId === zoneId) state.selectedZoneId = null;
  markDirty();
  recomputeVision();
  emit();
}

/** Sets (or, with null, removes) the picture of storey `id` (Map Forge, one undoable step). */
export function setStoreyImage(id: string, image: string | null): void {
  const def = state.scene.map.storeys?.find((x) => x.id === id);
  if (state.layer !== 'map' || !def || (def.image ?? null) === image) return;
  checkpoint();
  if (image) def.image = image;
  else delete def.image;
  markDirty();
  emit();
}

/** Clears the hand-drawn part of the footprint of the storey worked on (Map Forge, one undoable step). */
export function clearFootprint(): void {
  const m = state.scene.map;
  const def = m.storey ? m.storeys?.find((x) => x.id === m.storey) : undefined;
  if (state.layer !== 'map' || !def || !def.footprint.length) return;
  checkpoint();
  def.footprint = [];
  markDirty();
  emit();
}

/* ---------- Stairs (DC-026, E-44) ---------- */

/**
 * New stairs over `rect` (Map Forge) from the storey worked on to the nearest storey above it
 * (else below); selected at once. None without another storey to lead to.
 */
export function addStair(rect: { x: number; y: number; w: number; h: number }): string | null {
  if (state.layer !== 'map') return null;
  const storeys = state.scene.map.storeys ?? [];
  const here = state.scene.map.storey ?? '';
  const level = here ? (storeys.find((s) => s.id === here)?.level ?? 0) : 0;
  const all = [{ id: '', level: 0 }, ...storeys].filter((s) => s.id !== here);
  const above = all.filter((s) => s.level > level).sort((a, b) => a.level - b.level)[0];
  const below = all.filter((s) => s.level < level).sort((a, b) => b.level - a.level)[0];
  const target = above ?? below;
  if (!target) {
    log('log.stairNeedsStorey');
    emit();
    return null;
  }
  checkpoint();
  const id = newId('stair', (x) => (state.scene.map.stairs ?? []).some((s) => s.id === x));
  // The way up points towards the higher storey: from the lower end, "up" is north as drawn.
  const [from, to] = target.level > level ? [here, target.id] : [target.id, here];
  state.scene.map.stairs = [...(state.scene.map.stairs ?? []), { id, ...rect, ...(from ? { from } : {}), ...(to ? { to } : {}), dir: 'n' }];
  state.selectedStairId = id;
  markDirty();
  emit();
  return id;
}

/** The stair under `p` on the storey worked on (Map Forge). */
export function stairUnder(p: Point): string | null {
  return stairAt(state.scene.map.stairs ?? [], state.scene.map.storey ?? '', p)?.id ?? null;
}

export function selectStair(id: string | null): void {
  state.selectedStairId = id;
  if (id) {
    state.selectedLightId = null;
    state.selectedTokenId = null;
    state.selectedWallIds = [];
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedRoom = null;
    state.selectedZoneId = null;
    state.selectedAssetId = null;
    state.selectedSoundId = null;
  }
  emit();
}

/** Changes a stair (Map Forge, one undoable step): its way up, or the storey at its other end. */
export function updateStair(id: string, patch: Partial<Pick<Stair, 'dir' | 'from' | 'to'>> & { toMap?: string | null }): void {
  const s = state.scene.map.stairs?.find((x) => x.id === id);
  if (state.layer !== 'map' || !s) return;
  checkpoint();
  const { toMap, ...rest } = patch;
  Object.assign(s, rest);
  // The map further down (A.8): none removes it.
  if (toMap !== undefined) {
    if (toMap) s.toMap = toMap;
    else delete s.toMap;
  }
  // "from" stays the lower end; turned round, the way up turns with it.
  const level = (id2: string | undefined) => (id2 ? (state.scene.map.storeys?.find((x) => x.id === id2)?.level ?? 0) : 0);
  if (patch.dir === undefined && level(s.from) > level(s.to)) {
    [s.from, s.to] = [s.to, s.from];
    s.dir = ({ n: 's', s: 'n', e: 'w', w: 'e' } as const)[s.dir];
  }
  if (!s.from) delete s.from;
  if (!s.to) delete s.to;
  markDirty();
  emit();
}

export function removeStair(id: string): void {
  if (state.layer !== 'map' || !state.scene.map.stairs?.some((x) => x.id === id)) return;
  checkpoint();
  state.scene.map.stairs = state.scene.map.stairs.filter((x) => x.id !== id);
  if (state.selectedStairId === id) state.selectedStairId = null;
  markDirty();
  emit();
}

/* ---------- Map variants (DC-023, E-41) ---------- */

/** Library pictures by path → their URL (null: cannot be shown); looked up once. */
const pictures = new Map<string, string | null>();
let resolvePicture: ((path: string) => Promise<string | null>) | null = null;

/** How a library picture becomes a URL the renderer loads (set by the campaign layer). */
export function setPictureResolver(fn: (path: string) => Promise<string | null>): void {
  resolvePicture = fn;
}

const VIDEO_FILE = /\.(mp4|webm|m4v|mov)$/i;

/**
 * The picture a scene shows: its variant's (E-41) or the map's own. A variant's picture not looked
 * up yet shows nothing (black) until it is – never the other picture for a moment.
 */
export function pictureOf(scene: Pick<Scene, 'map' | 'variant'>): { url: string | null; isVideo: boolean } {
  // A storey (E-40) shows its own picture, if it has one – never the map's beneath it.
  const storey = scene.map.storey ? scene.map.storeys?.find((x) => x.id === scene.map.storey) : undefined;
  if (scene.map.storey) return storey?.image ? libraryPicture(storey.image) : { url: null, isVideo: false };
  const v = scene.variant ? scene.map.variants?.find((x) => x.id === scene.variant) : undefined;
  if (!v) return { url: scene.map.imageUrl, isVideo: scene.map.isVideo };
  return libraryPicture(v.image);
}

/** A library picture's URL once looked up (none until then, never another picture meanwhile). */
function libraryPicture(image: string): { url: string | null; isVideo: boolean } {
  const isVideo = VIDEO_FILE.test(image);
  if (pictures.has(image)) return { url: pictures.get(image) ?? null, isVideo };
  if (resolvePicture) {
    pictures.set(image, null);
    const path = image;
    void resolvePicture(path)
      .catch(() => null)
      .then((url) => {
        pictures.set(path, url);
        if (!url) log('log.variantMissing', { file: path });
        emit();
      });
  }
  return { url: null, isVideo };
}

/** The scene with the picture it shows in place of the map's (for the TV's frame). */
function withPicture(scene: Scene): Scene {
  if (!scene.variant && !scene.map.storey) return scene;
  const p = pictureOf(scene);
  return { ...scene, map: { ...scene.map, imageUrl: p.url, isVideo: p.isVideo } };
}

/**
 * Shows a variant of the map in this scene, or the map's own picture (null): for the start while
 * preparing, else for the play state. Its light counts; on the TV it changes with a transition.
 */
export function setSceneVariant(id: string | null): void {
  if (state.layer === 'map' || !state.mapDoc) return;
  const v = id ? state.scene.map.variants?.find((x) => x.id === id) : undefined;
  if ((v?.id ?? undefined) === state.scene.variant) return;
  checkpoint();
  if (v) state.scene.variant = v.id;
  else delete state.scene.variant;
  state.scene.ambient = v?.ambient ?? state.mapDoc.ambient;
  markDirty();
  recomputeVision();
  if (state.layer === 'scene' && state.scenePath && state.scenePath === state.tvScenePath) {
    cutTv(state.nextTransition ?? tvTransition().kind);
    state.nextTransition = null;
  }
  emit();
}

/* ---------- The picture's look (DC-022, E-42) ---------- */

/** "Adjust picture": the look as edited (a preview until OK) and as it was. */
export interface LookCommand {
  draft: MapLook;
  /** A cut is being dragged on the map. */
  cropping?: boolean;
}

/** The look the DM window shows: the one being edited, else the map's. */
export function shownLook(): MapLook | undefined {
  return state.lookCommand?.draft ?? state.scene.map.look;
}

export function startLookCommand(): void {
  if (state.layer !== 'map') return;
  state.areaCommand = null;
  state.wallCommand = null;
  state.wallLineCommand = null;
  state.openingCommand = null;
  state.sourceCommand = null;
  state.terrainCommand = null;
  state.placing = null;
  state.lookCommand = { draft: structuredClone(state.scene.map.look ?? { rotation: 0 }) };
  emit();
}

/** Changes the preview (nothing saved yet). */
export function updateLook(patch: Partial<MapLook>): void {
  if (!state.lookCommand) return;
  state.lookCommand = { draft: { ...state.lookCommand.draft, ...patch } };
  emit();
}

/** Starts (or ends) dragging a cut on the map. */
export function setCropping(on: boolean): void {
  if (!state.lookCommand) return;
  state.lookCommand = { ...state.lookCommand, cropping: on };
  emit();
}

/** OK: the look as one undoable step; unchanged parts (no turn, no cut, no adjustment) are left out. */
export function finishLookCommand(): void {
  const c = state.lookCommand;
  if (!c) return;
  if (state.layer !== 'map') {
    state.lookCommand = null;
    emit();
    return;
  }
  state.lookCommand = null;
  checkpoint();
  const plain = c.draft.rotation === 0 && !c.draft.crop && !c.draft.adjust;
  if (plain) delete state.scene.map.look;
  else state.scene.map.look = structuredClone(c.draft);
  markDirty();
  emit();
}

export function cancelLookCommand(): void {
  state.lookCommand = null;
  emit();
}

/* ---------- Leak check (DC-025, E-43) ---------- */

/** Opens or closes the leak check (Map Forge). */
export function setLeakCheck(open: boolean): void {
  state.leakCheck = open ? (state.leakCheck ?? { figure: null, darkvisionFt: 60 }) : null;
  emit();
}

/** Puts the test figure at `p` (none: away) or changes its darkvision. Nothing of it is saved. */
export function updateLeakCheck(patch: Partial<NonNullable<AppState['leakCheck']>>): void {
  if (!state.leakCheck) return;
  state.leakCheck = { ...state.leakCheck, ...patch };
  emit();
}

let leaksCache: { walls: readonly Wall[]; cell: number; leaks: Leak[] } | null = null;

/** The leaks of the walls sight uses (drawn walls and asset doors included); computed when they change. */
export function currentLeaks(): Leak[] {
  const walls = sightWalls(state.scene, ownTerrain());
  const cell = state.scene.map.grid.cellWidth;
  if (leaksCache?.walls !== walls || leaksCache.cell !== cell) leaksCache = { walls, cell, leaks: findLeaks(walls, cell / 2) };
  return leaksCache.leaks;
}

let sightCache: { key: string; walls: readonly Wall[]; lights: unknown; sight: Polygon[] } | null = null;

/** What the test figure sees now: as a player character there would (light, darkvision, walls). */
export function testFigureSight(): Polygon[] {
  const lc = state.leakCheck;
  if (!lc?.figure) return [];
  // The same while figure, walls and lights stay: the overlay asks every frame.
  const key = `${lc.figure.x},${lc.figure.y},${lc.darkvisionFt},${state.scene.ambient}`;
  const walls = sightWalls(state.scene, ownTerrain());
  if (sightCache?.key === key && sightCache.walls === walls && sightCache.lights === state.scene.lights) return sightCache.sight;
  const probe: Token = { id: '__test', name: '', label: '', kind: 'pc', x: lc.figure.x, y: lc.figure.y, size: 1, ringColor: '#ffffff', visionFt: lc.darkvisionFt, hp: 1, maxHp: 1, ac: 10, initiative: 0, conditions: [] };
  const seen = withAssetDoors(state.scene, ownTerrain());
  const sight = visiblePolygons(updateVision({ ...seen, tokens: [probe] }, assetExtras(state.scene)));
  sightCache = { key, walls, lights: state.scene.lights, sight };
  return sight;
}

/* ---------- Sound sources (E-37, DC-104) ---------- */

/** Places a sound source (a library audio file or `builtin:<key>`) and selects it; returns its id. */
export function addSound(p: Point, sound: string): string {
  checkpoint();
  const id = freshId('sound');
  state.scene.sounds.push({ id, sound, x: p.x, y: p.y, radiusFt: 30, volume: 0.8, fade: true, ...onCurrentLayer() });
  selectSound(id);
  rememberRecentAsset(sound);
  log('log.soundPlaced');
  emit();
  return id;
}

/** The sound source under `p` (one that can be edited here; in a scene also a switched-off one), if any. */
export function soundAt(p: Point): string | null {
  const r = state.scene.map.grid.cellWidth * 0.45;
  const sc = state.scene;
  const all = state.layer === 'map' ? sc.sounds : [...sc.hidden.sounds, ...sc.sounds];
  return [...all].reverse().find((x) => editableHere(x) && Math.hypot(x.x - p.x, x.y - p.y) < r)?.id ?? null;
}

/**
 * Switches a sound source on or off in the scene (DC-104c): off is hidden, as other map elements
 * are (DC-103) – for the start while preparing, else for the play state. It stays selected.
 */
export function setSoundPlaying(id: string, on: boolean): void {
  if (state.layer === 'map' || state.scene.sounds.some((x) => x.id === id) === on) return;
  toggleHidden(id);
  state.selectedTokenId = null;
  selectSound(id);
}

/**
 * A source's volume in this scene (DC-104c): state like a light being on – for the start while
 * preparing, else for the play state; "reset scene" brings the start's back. One undoable step.
 */
export function setSoundLevel(id: string, level: number): void {
  const x = state.layer === 'map' ? undefined : state.scene.sounds.find((q) => q.id === id);
  if (!x) return;
  checkpoint();
  x.level = Math.max(0, Math.min(1, level));
  markDirty();
  emit();
}

/** "Stop all" and the Map sounds panel: the map's sounds silent until switched on again (this session). */
export function setMapSoundsMuted(muted: boolean): void {
  state.mapSoundsMuted = muted;
  emit();
}

/** Whether `scene` lies under the ground: an underground storey, or a map of solid rock (no wind, no rain). */
function undergroundScene(scene: Scene): boolean {
  const here = scene.map.storey ? (scene.map.storeys ?? []).find((x) => x.id === scene.map.storey) : undefined;
  return (here ? here.level < 0 : false) || rockOf(scene).rockGround;
}

/** Per blocks a few results by key: the DM's scene and the TV's may share blocks with different weather or trees. */
const moodSoundMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, Map<string, { rooms: FoundRooms | null; sounds: SoundSource[] }>>();
const MOOD_SOUND_KEYS = 4;

/**
 * Sources the map makes of itself besides its water (E-97): wind over high open ground (not under
 * the ground), a forest where trees stand together, drips in caves (under the ground or in a map of
 * solid rock) – kept while blocks, rooms, trees and weather stay.
 */
export function moodSoundsOf(scene: Scene): readonly SoundSource[] {
  const terrain = scene === tvView()?.scene ? tvTerrainNow() : ownTerrain();
  const grid = scene.map.grid;
  const trees = shownPlacements(scene).filter((a) => builtinObjectOf(a.assetPath)?.tags.includes('tree')).map((a) => ({ x: a.x, y: a.y }));
  const blocks = terrain ? shownTerrain(scene, terrain) : NO_BLOCKS;
  const under = undergroundScene(scene);
  // Rooms only matter for the drips, which are only under the ground.
  const rooms = terrain && under ? roomsOf(scene, terrain) : null;
  const weather = shownMoodOf(scene).weather;
  const key = JSON.stringify([trees, weather ?? null, under, grid, terrain?.stepFt ?? 10]);
  const memo = moodSoundMemo.get(blocks) ?? new Map<string, { rooms: FoundRooms | null; sounds: SoundSource[] }>();
  moodSoundMemo.set(blocks, memo);
  const hit = memo.get(key);
  if (hit && hit.rooms === rooms) return hit.sounds;
  const sounds = [
    ...(terrain && !under ? windSources(blocks, grid, terrain.stepFt, weather) : []),
    ...forestSources(trees, grid),
    // Drips in the hollows of rock only: on open ground the "rooms" are land between barriers.
    ...(rooms ? dripSources(rooms.rooms, grid) : []),
  ].map((x) => (scene.map.storey ? { ...x, storey: scene.map.storey } : x));
  memo.delete(key);
  memo.set(key, { rooms, sounds });
  if (memo.size > MOOD_SOUND_KEYS) memo.delete(memo.keys().next().value!);
  return sounds;
}

/** The rain heard everywhere while it rains in `scene` (E-97): muffled when every listener is inside a built room; none underground. */
export function rainOf(scene: Scene): { gain: number; muffle: number } | null {
  const weather = shownMoodOf(scene).weather;
  if (weather !== 'rain') return null;
  const terrain = scene === tvView()?.scene ? tvTerrainNow() : ownTerrain();
  const rooms = terrain ? roomsOf(scene, terrain) : null;
  const level = scene.derivedLevels?.['rain'];
  // Inside: in a built room (on open ground the "rooms" are land between barriers, open to the sky).
  const heard = rainHearing(weather, soundListeners(scene).map((p) => rooms?.at(p)?.style === 'built'), undergroundScene(scene));
  return heard && level !== undefined ? { ...heard, gain: heard.gain * level } : heard;
}

/** Who listens in `scene`: the player characters (E-37); in the Map Forge the test figure (E-43). */
export function soundListeners(scene: Scene): Point[] {
  const figure = state.leakCheck?.figure;
  if (scene === state.scene && state.layer === 'map' && figure) return [figure];
  return hearingPoints(scene);
}

/** Derived sources with the scene's own levels on them (E-97). */
export function withSceneLevels(scene: Scene, sources: readonly SoundSource[]): SoundSource[] {
  const levels = scene.derivedLevels;
  return sources.map((x) => (levels?.[x.id] === undefined ? x : { ...x, level: levels[x.id] }));
}

/**
 * Sets a source's level in this scene (DC-104c, E-97): a placed one's own, or one the map makes of
 * itself by its key (`rain` for the rain); `null` gives a derived one back its own level. One step of undo.
 */
export function setSourceLevel(id: string, level: number | null): void {
  if (state.layer === 'map') return;
  const sc = state.scene;
  if (sc.sounds.some((q) => q.id === id)) {
    if (level !== null) setSoundLevel(id, level);
    return;
  }
  checkpoint();
  const next = { ...(sc.derivedLevels ?? {}) };
  if (level === null) delete next[id];
  else next[id] = Math.max(0, Math.min(1, level));
  if (Object.keys(next).length) sc.derivedLevels = next;
  else delete sc.derivedLevels;
  markDirty();
  emit();
}

/** The sounds the placed assets `scene` shows make (E-96): sources by placement (`<id>:sound`), never on the TV. */
export function assetSoundsOf(scene: Scene): readonly SoundSource[] {
  return placementSounds(shownPlacements(scene), state.assetInfo);
}

/**
 * The sounds of the water in `scene` (E-72, E-93): derived sources with fixed keys – waterfalls,
 * brooks, lakes – worked out from its terrain (the TV's scene: the TV's map) and kept while its
 * blocks and settings stay; scenes set their levels (E-97).
 */
export function waterSoundsOf(scene: Scene): readonly SoundSource[] {
  const terrain = scene === tvView()?.scene ? tvTerrainNow() : ownTerrain();
  if (!terrain) return [];
  const blocks = shownTerrain(scene, terrain);
  if (!blocks.size) return [];
  const key = JSON.stringify([terrain.stepFt, scene.map.grid, flowHintsOf(scene), waterSettingsOf(scene), terrain.biomePalette, shownMoodOf(scene).season ?? null]);
  const hit = waterSoundMemo.get(blocks);
  if (hit?.key === key) return hit.sounds;
  const found = foundWaterOf(scene, terrain, blocks);
  let sounds: SoundSource[] = [];
  if (found.bodies.length) {
    const grid = scene.map.grid;
    const holds = (p: Point) => {
      const b = found.at(...supportPointAt(grid, p));
      return !!b && b.kind !== 'frozen' && b.kind !== 'dry';
    };
    const lines = cliffLines({ blocks, missingIsUnknown: false }, materialCliffOptions(blocks, grid, terrain.biomePalette, terrain.stepFt), soundCliffCache);
    // Only within the map's area: water running off its edge is not heard.
    const a = mapArea(scene);
    sounds = waterSounds(found, waterfalls(lines, { blocks, missingIsUnknown: false }, grid, 0, holds), grid, terrain.stepFt)
      .filter((s) => s.x >= a.x && s.y >= a.y && s.x <= a.x + a.width && s.y <= a.y + a.height)
      .map((s) => (scene.map.storey ? { ...s, storey: scene.map.storey } : s));
  }
  waterSoundMemo.set(blocks, { key, sounds });
  return sounds;
}

const waterSoundMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { key: string; sounds: SoundSource[] }>();
const soundCliffCache = new CliffCache();

export function soundView(): Scene | null {
  const tv = tvView();
  if (tv) return tv.scene;
  if (state.ws === 'play' && state.layer !== 'map' && state.mapDoc) return state.scene;
  // Listening in the Map Forge (E-43, E-97): where the test figure stands.
  return state.ws === 'forge' && state.layer === 'map' && state.leakCheck?.figure ? state.scene : null;
}

/**
 * The scene's sound everywhere (DC-104c): its own, `"none"` for silence, or null for the map's.
 * One undoable step; in a scene only (the Map Forge sets the map's in Map settings).
 */
export function setSceneAmbientSound(v: { sound: string; volume: number } | 'none' | null): void {
  if (state.layer === 'map') return;
  checkpoint();
  if (v === null) delete state.scene.ambientOverride;
  else state.scene.ambientOverride = v === 'none' ? 'none' : { ...v };
  markDirty();
  emit();
}

export function selectSound(id: string | null): void {
  state.selectedSoundId = id;
  if (id) {
    state.selectedStairId = null;
    state.selectedEntrance = null;
    state.selectedTokenId = null;
    state.selectedLightId = null;
    state.selectedAssetId = null;
    state.selectedWallIds = [];
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedRoom = null;
    state.selectedZoneId = null;
  }
  emit();
}

/**
 * Changes a sound source. `step`: a new undoable step (a field set in the panel); without, the
 * change joins the step already taken (dragging it or its radius).
 */
export function updateSound(id: string, patch: Partial<Omit<SoundSource, 'id'>>, step = true): void {
  const x = state.scene.sounds.find((s) => s.id === id);
  if (!x) return;
  if (step) checkpoint();
  Object.assign(x, patch);
  markDirty();
  emit();
}

export function removeSound(id: string): void {
  if (!state.scene.sounds.some((x) => x.id === id)) return;
  checkpoint();
  state.scene.sounds = state.scene.sounds.filter((x) => x.id !== id);
  if (state.selectedSoundId === id) state.selectedSoundId = null;
  emit();
}

/** What the "Map settings" dialog edits (DC-011). */
export interface MapSettings {
  name: string;
  mapType: MapType;
  region: string;
  tags: string[];
  biome: FogBiome;
  ambient: Scene['ambient'];
  /** The map's sound everywhere (E-37); none: silent. */
  ambientSound: { sound: string; volume: number } | null;
  /** How the TV changes to a scene on this map (E-38). */
  transition: Transition;
  /** Other pictures of the map (E-41). */
  variants: MapVariant[];
  /** The cliff band's width, cells per 10 ft drop (E-87). */
  cliffPerspective: number;
  /** Erosion edges where the fine height is steep (E-89). */
  erosionEdges: boolean;
  /** Untouched ground is rock, and how rock looks (E-92). */
  rockGround: boolean;
  rockLook: RockLook;
}

export function openMapSettings(open = true): void {
  state.mapSettingsOpen = open && state.layer === 'map';
  emit();
}

export function currentMapSettings(): MapSettings {
  const m = state.scene.map;
  return { name: m.name, mapType: m.mapType, region: m.region, tags: [...m.tags], biome: m.biome, ambient: state.scene.ambient, ambientSound: m.ambientSound ? { ...m.ambientSound } : null, transition: { ...(m.transition ?? DEFAULT_TRANSITION) }, variants: (m.variants ?? []).map((v) => ({ ...v })), cliffPerspective: m.intent?.cliffPerspective ?? BAND_PER_10_FT, erosionEdges: m.intent?.erosionEdges ?? true, rockGround: m.intent?.rockGround ?? false, rockLook: m.intent?.rockLook ?? 'rock' };
}

/** Applies the dialog as one undoable step; only in the Map Forge (the map's data). */
export function applyMapSettings(s: MapSettings): boolean {
  const name = s.name.trim();
  if (state.layer !== 'map' || !name) return false;
  checkpoint();
  const m = state.scene.map;
  m.name = name;
  m.mapType = s.mapType;
  m.region = s.region.trim();
  m.tags = [...s.tags];
  m.biome = s.biome;
  if (s.ambientSound) m.ambientSound = { ...s.ambientSound };
  else delete m.ambientSound;
  // Written only when it is not the default, so maps keep no field they do not need.
  // A variant without a name would make the map file unreadable: its picture's name then.
  m.variants = s.variants.map((v) => ({ ...v, name: v.name.trim() || v.image.split('/').pop()!.replace(/\.[^.]+$/, '') || v.id }));
  const plain = s.transition.kind === DEFAULT_TRANSITION.kind && s.transition.seconds === DEFAULT_TRANSITION.seconds;
  if (plain && !m.transition) delete m.transition;
  else m.transition = { ...s.transition };
  state.scene.ambient = s.ambient;
  // Like the transition: in the file only when it is not the default (E-87).
  const { cliffPerspective: _old, erosionEdges: _was, rockGround: _ground, rockLook: _look, ...intent } = m.intent ?? {};
  m.intent = { ...intent, ...(s.cliffPerspective === BAND_PER_10_FT ? {} : { cliffPerspective: s.cliffPerspective }), ...(s.erosionEdges ? {} : { erosionEdges: false }), ...(s.rockGround ? { rockGround: true } : {}), ...(s.rockLook === 'rock' ? {} : { rockLook: s.rockLook }) };
  recomputeVision();
  markDirty();
  emit();
  return true;
}

/* ---------- Tokens from creatures ---------- */

/** Where new tokens go: the centre of what the TV shows, else of the map. */
function tableCentre(): Point {
  const m = state.scene.map;
  return { x: state.scene.table.centerX || (m.origin?.x ?? 0) + m.widthPx / 2, y: state.scene.table.centerY || (m.origin?.y ?? 0) + m.heightPx / 2 };
}

/* ---------- Players of the campaign (DC-096) ---------- */

/** A new player without a character yet; returns its id. */
export function addPlayer(name: string): string {
  const id = newId('player', (x) => state.players.some((p) => p.id === x));
  state.players = [...state.players, { id, name, present: true }];
  markDirty();
  emit();
  return id;
}

export function updatePlayer(id: string, patch: Partial<Omit<Player, 'id'>>): void {
  state.players = state.players.map((p) => {
    if (p.id !== id) return p;
    const next = { ...p, ...patch };
    if (!next.characterId) delete next.characterId;
    return next;
  });
  markDirty();
  emit();
}

/** Removes a player from the campaign; the character stays in the library and its tokens stay. */
export function removePlayer(id: string): void {
  state.players = state.players.filter((p) => p.id !== id);
  markDirty();
  emit();
}

/** "Place party": the present players' characters that the scene does not have yet (DC-096). */
export function placeParty(): void {
  if (state.layer === 'map') {
    log('log.tokensInScene');
    emit();
    return;
  }
  const c = snapPoint(tableCentre());
  // Figures on other storeys count too: never a second copy of a character (E-40).
  const added = missingPartyTokens(state.players, state.creatures, [...state.scene.tokens, ...(state.scene.offStoreyTokens ?? [])], { at: c, cell: state.scene.map.grid.cellWidth, newId: freshId });
  if (added.length === 0) {
    log('log.partyComplete');
    emit();
    return;
  }
  checkpoint();
  state.scene.tokens.push(...added.map((t) => ({ ...t, ...onCurrentStorey() })));
  log('log.partyPlaced', { count: added.length });
  recomputeVision();
  emit();
}

/** Puts a creature from the library on the map; initiative is rolled (d20 + Dex). */
export function addCreatureToken(index: number, at?: Point): void {
  const c = state.creatures[index];
  if (!c) return;
  // Tokens belong to scenes; the Map Forge shows the map alone.
  if (state.layer === 'map') {
    log('log.tokensInScene');
    emit();
    return;
  }
  checkpoint();
  const same = state.scene.tokens.filter((t) => t.creatureId === c.id).length;
  const id = freshId(c.id);
  state.scene.tokens.push({ ...tokenFromCreature(c, id, snapPoint(at ?? tableCentre()), same), ...onCurrentStorey() });
  state.selectedTokenId = id;
  log('log.tokenAdded', { name: c.name });
  recomputeVision();
  emit();
}

export function removeToken(id: string): void {
  const t = state.scene.tokens.find((x) => x.id === id);
  if (!t) return;
  checkpoint();
  const order = initiativeOrder();
  const idx = order.findIndex((x) => x.id === id);
  state.scene.tokens = state.scene.tokens.filter((x) => x.id !== id);
  if (idx >= 0 && idx < state.turn) state.turn--;
  if (state.turn >= state.scene.tokens.length) state.turn = 0;
  if (state.selectedTokenId === id) state.selectedTokenId = null;
  log('log.tokenRemoved', { name: t.name });
  recomputeVision();
  emit();
}

export function selectZone(id: string | null): void {
  state.selectedZoneId = id;
  // One kind of selection at a time in the Properties panel.
  if (id) {
    state.selectedSoundId = null;
    state.selectedStairId = null;
    state.selectedEntrance = null;
    state.selectedWallIds = [];
    state.selectedWallLine = null;
    state.selectedOpening = null;
    state.selectedRoom = null;
    state.selectedAssetId = null;
  }
  emit();
}

export function roll(expr: string): RollResult | null {
  try {
    const r = rollDice(expr);
    state.rolls.unshift(r);
    if (state.rolls.length > 50) state.rolls.pop();
    emit();
    return r;
  } catch {
    return null;
  }
}

/* ---------- Table output ---------- */

export function setTableRotation(r: TableRotation): void {
  markDirty();
  state.scene.table.rotation = r;
  emit();
}

export function rotateTable(): void {
  markDirty();
  state.scene.table.rotation = (((state.scene.table.rotation + 90) % 360) as TableRotation);
  emit();
}

export function toggleBlackout(): void {
  state.scene.table.blackout = !state.scene.table.blackout;
  // Lifting the blackout releases the TV after the start (E-30).
  if (!state.scene.table.blackout) state.blackUntilRelease = false;
  // The TV fades out to black and in again (E-38).
  cutTv(state.scene.table.blackout ? 'out' : 'in');
  emit();
}

export function updateTable(patch: Partial<Scene['table']>): void {
  markDirty();
  state.scene.table = { ...state.scene.table, ...patch };
  emit();
}

/** The TV's zoom for a true-size grid: of `grid` (the TV scene's), else of the scene shown. */
export function tableZoom(grid = state.scene.map.grid): number {
  const t = state.scene.table;
  return tableZoomForPhysicalGrid(grid, t.display, t.inchesPerCell, t.ppiCorrection);
}

/** Builds the next frame for the table (and the preview). */
export function produceFrame(now: number): PlayerFrame {
  // Drop pings older than 2 s.
  state.scene.pings = state.scene.pings.filter((p) => now - p.at < 2000);
  state.frameSeq++;
  // No scene on the TV: black, and nothing of any scene in the frame.
  const tv = tvView() ?? { scene: emptyScene({ ...state.scene.table, blackout: true }), visible: [], lights: [], turn: 0, resource: '', runs: {} };
  const top = frameOf(tv, now, state.ws === 'play' && tv.scene === state.scene ? initiativeOrder()[tv.turn]?.id ?? null : null, tvRasterOf(tv.scene));
  // A storey on the TV (E-40): it covers its footprint; the storeys below show outside it, each
  // with its own fog only.
  const st = tv.scene.map.storey;
  const def = st ? tv.scene.map.storeys?.find((x) => x.id === st) : undefined;
  const shown = storeysShown(tv.scene.map.storeys ?? [], tv.scene.map.intent?.undergrounds ?? [], st ?? '');
  // None beneath: the terrain of storeys shown before goes, never sent again.
  if (!def || !shown.ids.length) belowRasters.clear();
  state.frame = def ? { ...top, storeyClip: tvFootprint(def, tv.scene), below: framesBelow(tv, now, shown.ids), ...(shown.through ? { through: true } : {}) } : top;
  return state.frame;
}

/** The TV's terrain while it waits for the DM to take map changes over (E-30): held with `tvMap`. */
let tvTerrain: TerrainState | null | undefined;

interface RasterMemo {
  terrain: TerrainState | null;
  /** The blocks as the scene showed them (with prefab instances and the ground of placed assets, E-96). */
  shown: ReadonlyMap<string, RasterBlock> | null;
  fog: unknown;
  key: string;
  blocks: ReadonlyMap<string, RasterBlock>;
  frame: Omit<NonNullable<ProjectionOptions['raster']>, 'perspective' | 'lightAngle' | 'erosion' | 'rockGround' | 'rockVoid' | 'rockLook'> | null;
}
const newRasterMemo = (): RasterMemo => ({ terrain: null, shown: null, fog: null, key: '', blocks: new Map(), frame: null });
/** The TV's own storey's terrain, and that of each storey shown beneath it (E-40, A.8), by storey. */
const rasterMemo = newRasterMemo();
const belowRasters = new Map<string, RasterMemo>();

/**
 * What of its terrain the TV may know (E-85): worked out again only when the terrain, the fog, the
 * secret areas, the layers, the storey or the grid changed. Terrain and fog are replaced on every
 * change, so they compare by identity; areas are changed in place, so the rest compares by content.
 * Undiscovered secret areas count also when hidden in the scene or on an inactive layer.
 */
function tvRasterOf(scene: Scene, terrain: TerrainState | null = tvTerrainNow(), memo: RasterMemo = rasterMemo): NonNullable<ProjectionOptions['raster']> | null {
  // A drawn map has its ground even before the first step (E-87), a picture map terrain only once painted (E-60).
  if (!terrain && !scene.map.drawn) {
    // Nothing of a map shown before stays known.
    Object.assign(memo, newRasterMemo());
    return null;
  }
  const look = { perspective: scene.map.intent?.cliffPerspective ?? BAND_PER_10_FT, erosion: scene.map.intent?.erosionEdges ?? true, lightAngle: scene.map.lightAngle, ...rockOf(scene) };
  if (!terrain) {
    memo.blocks = new Map();
    Object.assign(memo, { terrain: null, shown: null, fog: null, key: '', frame: null });
    return { stepFt: 10, palette: [defaultTerrainBiome(scene.map.mapType, scene.map.biome)], ...look, blocks: {} };
  }
  const active = activeLayers(scene.map.layers, scene.layersOn);
  const view = {
    stack: scene.map.storey ?? 'map',
    activeLayers: scene.map.layers.filter((l) => active.has(l.id)).sort((a, b) => a.height - b.height).map((l) => l.id),
    shown: [...scene.fog.revealed, ...scene.fog.remembered],
    hidden: lockedAreas([...scene.zones, ...scene.hidden.zones, ...scene.inactive.zones]),
    grid: scene.map.grid,
  };
  const key = JSON.stringify([view.stack, view.activeLayers, view.hidden, view.grid]);
  // What the scene shows: its layers, then what prefab instances and placed assets lay over them (E-96) –
  // cut to what the TV may know like the painted raster.
  const shown = shownTerrain(scene, terrain);
  if (terrain !== memo.terrain || shown !== memo.shown || scene.fog !== memo.fog || key !== memo.key || !memo.frame) {
    Object.assign(memo, { terrain, shown, fog: scene.fog, key });
    const r = tvRaster(terrain, view, shown);
    memo.blocks = new Map([...r.values()].map((v) => [v.checksum, v.block]));
    // The TV learns a biome's name only if its blocks use it (E-88): one painted only where it may
    // not look stays unnamed.
    const used = new Set([0]);
    for (const { block } of r.values()) (['biome2', 'biome3', 'biome4'] as const).forEach((ch, k) => block.planes[ch].some((v) => v > 0) && used.add(k + 1));
    memo.frame = { stepFt: terrain.stepFt, palette: terrain.biomePalette.map((b, i) => (used.has(i) ? b : null)), blocks: Object.fromEntries([...r].map(([k, v]) => [k, v.checksum])) };
  }
  return { ...memo.frame, ...look };
}

let allBlocks: { parts: readonly ReadonlyMap<string, RasterBlock>[]; out: ReadonlyMap<string, RasterBlock> } | null = null;

/** The terrain blocks the TV's last frame names – its own storey's and those beneath – by checksum: `pushRaster` sends those it lacks. */
export function tvRasterBlocks(): ReadonlyMap<string, RasterBlock> {
  const parts = [rasterMemo.blocks, ...[...belowRasters.values()].map((m) => m.blocks)];
  if (parts.length === 1) return rasterMemo.blocks;
  if (!allBlocks || allBlocks.parts.length !== parts.length || allBlocks.parts.some((p, i) => p !== parts[i])) allBlocks = { parts, out: new Map(parts.flatMap((p) => [...p])) };
  return allBlocks.out;
}

/** The TV's frame of one view: its storey with its own fog, light and figures; the TV's own carries its terrain. */
function frameOf(tv: TvView, now: number, activeTokenId: string | null, raster: ProjectionOptions['raster'] = null): PlayerFrame {
  // The picture the scene shows: a variant's or the map's own (E-41).
  return buildPlayerFrame(withPicture(tv.scene), {
    seq: state.frameSeq,
    now,
    showGrid: state.showGrid,
    memoryOpacity: state.memoryOpacity,
    movementLocked: state.moveLock,
    zoom: tableZoom(tv.scene.map.grid),
    look: lookToWire(state.fogLook),
    visible: tv.visible,
    quick: state.fogQuick,
    activeTokenId,
    seedKey: tv.resource,
    lights: tv.lights,
    // Only the scene's shown placements: assets it hides never reach the TV.
    // Houses as switched in the scene (E-29); the TV never sees through a roof.
    assets: assetShapes(drawnPlacements(shownPlacements(tv.scene), state.assetInfo, tv.scene.interiorsOn, false), state.assetInfo, tv.scene.map.grid, { effectsOn: tv.scene.effectsOn, runs: tv.runs }, tv.scene.map.lightAngle, moodLook(shownMoodOf(tv.scene)).sunElevation),
    footprints: footprintsOf(tv.scene),
    mood: shownMoodOf(tv.scene),
    covers: assetExtras(tv.scene).covers,
    cut: state.tvCut,
    raster,
    structures: tvStructuresOf(tv.scene),
    water: tvWaterOf(tv.scene),
    entrances: caveEntrancesOf(tv.scene),
    paths: sampledPathsOf(tv.scene),
    crossings: crossingShapesOf(tv.scene, tvTerrainNow()),
    scatterAreas: scatterAreaShapes(tv.scene),
    scatterOverrides: tvScatterOverridesOf(tv.scene),
  });
}

const waterMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { key: string; out: NonNullable<ProjectionOptions['water']> }>();

/**
 * The water bodies of the TV's scene as the DM works them out (E-93): from the whole terrain, so a
 * lake's level is right before all its shore is explored; each with the arrows lying in it.
 */
function tvWaterOf(sc: Scene): ProjectionOptions['water'] {
  const terrain = tvTerrainNow();
  if (!terrain) return null;
  const blocks = shownTerrain(sc, terrain);
  const hints = flowHintsOf(sc);
  const settings = waterSettingsOf(sc);
  const key = JSON.stringify([terrain.stepFt, sc.map.grid, hints, settings, terrain.biomePalette, shownMoodOf(sc).season ?? null]);
  const hit = waterMemo.get(blocks);
  if (hit?.key === key) return hit.out;
  const found = foundWaterOf(sc, terrain, blocks);
  const arrows = hints.map((h) => flowArrow(sc.map.grid, h));
  const out = found.bodies.map((b) => ({
    samples: b.samples.map(([x, y]) => supportPointPx(sc.map.grid, x, y)),
    levelFt: b.levelFt,
    flowing: b.flowing,
    kind: b.kind,
    hints: hints.filter((_, i) => found.at(arrows[i]!.px, arrows[i]!.py) === b).map((h) => ({ x: h.x, y: h.y, angle: h.angle })),
  }));
  waterMemo.set(blocks, { key, out });
  return out;
}

/** The wall lines and openings of the TV's scene as worked out (E-92): the projection cuts them to what the players know. */
function tvStructuresOf(sc: Scene): ProjectionOptions['structures'] {
  const s = structuresOf(sc, tvTerrainNow());
  const floors = floorChoicesOf(sc, tvTerrainNow());
  return s === NO_STRUCTURES && !floors.length ? null : { lines: s.shown.lines, towers: s.shown.towers, openings: s.placed, floors };
}

let belowCache: { key: string; views: TvView[] } | null = null;

/**
 * The frames of the storeys `ids` shown beneath the TV's (E-40; for an underground the map itself,
 * A.8), nearest first: each built from the scene file like the TV's own, with its own fog – only
 * what players found there – and its terrain as far as they may know it. Rebuilt when anything changed.
 */
function framesBelow(tv: TvView, now: number, ids: readonly string[]): StoreyFrame[] {
  const storeys = tv.scene.map.storeys ?? [];
  for (const k of [...belowRasters.keys()]) if (!ids.includes(k)) belowRasters.delete(k);
  if (!ids.length) return [];
  // Storeys below change with the documents only, never with a pointer move.
  // The DM working in the TV's scene on a storey below it (fog, figures): every change goes to the
  // TV at once – never an old picture with more revealed than now.
  const live = state.layer === 'scene' && state.tvScenePath === state.scenePath && ids.includes(state.storey) ? version : '';
  const key = `${viewVersion}|${tvMapVersion}|${state.tvScenePath}|${state.tvMapPending}|${live}|${ids.join(',')}`;
  if (belowCache?.key !== key) {
    const docs = tvDocs();
    belowCache = {
      key,
      views: docs
        ? ids.map((id) => {
            const scene = sceneFromDocuments(docs.map, docs.ov, tv.scene.map.imageUrl, tv.scene.table, 'scene', id);
            const extras = assetExtras(scene);
            const seen = withAssetDoors(scene, tvTerrainNow());
            const vision = updateVision(seen, extras);
            return { scene, visible: visiblePolygons(vision), lights: litSources(seen, extras), turn: 0, resource: tv.resource, runs: tv.runs };
          })
        : [],
    };
  }
  return belowCache.views.map((v) => {
    const id = v.scene.map.storey ?? '';
    const def = storeys.find((x) => x.id === id);
    let memo = belowRasters.get(id);
    if (!memo) belowRasters.set(id, (memo = newRasterMemo()));
    const f = frameOf(v, now, null, tvRasterOf(v.scene, tvTerrainNow(), memo));
    return def ? { ...f, storeyClip: tvFootprint(def, v.scene, memo) } : f;
  });
}

/** Footprints by the drawn one and the hollows joined to it: the DM's and the TV's of one storey are kept side by side. */
const footprints = new WeakMap<object, WeakMap<object, Polygon[]>>();

/**
 * The footprint of a storey (E-40): the area drawn by hand and `hollows`, its carved rooms (E-92).
 * Kept while the storey and its hollows stay the same.
 */
function footprintOfStorey(def: MapStorey, hollows: readonly Polygon[] = NO_POLYGONS): Polygon[] {
  let byHollows = footprints.get(def.footprint);
  if (!byHollows) footprints.set(def.footprint, (byHollows = new WeakMap()));
  let fp = byHollows.get(hollows);
  if (!fp) byHollows.set(hollows, (fp = storeyFootprint(def, hollows)));
  return fp;
}

const NO_POLYGONS: readonly Polygon[] = [];
const hollowMemo = new WeakMap<ReadonlyMap<string, RasterBlock>, { key: string; known: unknown; out: readonly Polygon[] }>();

/**
 * The rooms carved into the storey `sc` shows of `blocks`, with the rock behind their walls (E-92);
 * none on the map itself. `fog` (the TV's): only what of them was explored.
 */
function storeyHollows(sc: Scene, blocks: ReadonlyMap<string, RasterBlock>, missingIsUnknown: boolean, fog?: Scene['fog']): readonly Polygon[] {
  if (!sc.map.storey || !blocks.size) return NO_POLYGONS;
  const key = JSON.stringify([sc.map.grid, mapArea(sc), missingIsUnknown]);
  const hit = hollowMemo.get(blocks);
  if (hit?.key === key && hit.known === fog) return hit.out;
  const known = fog ? [...fog.revealed, ...fog.remembered] : undefined;
  if (known && !known.length) return NO_POLYGONS;
  const out = hollowFootprint({ source: { blocks, missingIsUnknown }, grid: sc.map.grid, area: mapArea(sc) }, known);
  const kept = out.length ? out : NO_POLYGONS;
  hollowMemo.set(blocks, { key, known: fog, out: kept });
  return kept;
}

/**
 * The footprint of a storey on the TV as the players may know it: drawn by hand, and its carved
 * rooms as far as they explored them (E-85) – the terrain it gets reaches a little beyond, the
 * outline never does.
 */
function tvFootprint(def: MapStorey, scene: Scene, memo: RasterMemo = rasterMemo): Polygon[] {
  return footprintOfStorey(def, memo.frame ? storeyHollows(scene, knownBlocksOf(memo), true, scene.fog) : NO_POLYGONS);
}

const knownBlocks = new WeakMap<object, ReadonlyMap<string, RasterBlock>>();

/** The terrain blocks of a TV raster by place. */
function knownBlocksOf(memo: RasterMemo): ReadonlyMap<string, RasterBlock> {
  const frame = memo.frame;
  if (!frame) return new Map();
  let byPlace = knownBlocks.get(frame);
  if (!byPlace) {
    const out = new Map<string, RasterBlock>();
    for (const [key, sum] of Object.entries(frame.blocks)) {
      const b = memo.blocks.get(sum);
      if (b) out.set(key, b);
    }
    knownBlocks.set(frame, (byPlace = out));
  }
  return byPlace;
}

let dmBelow: { key: string; terrain: TerrainState | null; frames: StoreyFrame[]; through: boolean } | null = null;
let dmSeq = 0;
const dmBelowRasters = new Map<string, RasterMemo>();

/** The terrain blocks of the storeys beneath in the DM window, by checksum (its views resolve them like the TV's). */
export const dmBelowRaster = new RasterCache(RASTER_TV_CAPACITY);

/**
 * For the DM window (E-40): the storeys below the one the DM works on – for an underground the map
 * itself around it (A.8) – as frames with nothing fogged (the DM sees all), with their terrain,
 * placed by the DM window's camera `cam` (CSS px). Null: none below.
 */
export function dmFramesBelow(cam: { centerX: number; centerY: number; zoom: number; rotation: 0 | 90 | 180 | 270; width: number; height: number }): PlayerFrame | null {
  const { ids, through } = storeysShown(state.scene.map.storeys ?? [], state.scene.map.intent?.undergrounds ?? [], state.scene.map.storey ?? '');
  if (!ids.length || !state.mapDoc) return null;
  const key = `${viewVersion}|${state.storey}|${state.layer}|${ids.join(',')}`;
  const terrain = ownTerrain();
  if (dmBelow?.key !== key || dmBelow.terrain !== terrain) {
    const docs = docsFromView();
    const m = state.scene.map;
    const o = m.origin ?? { x: 0, y: 0 };
    const all = rectPolygon(o.x, o.y, o.x + m.widthPx, o.y + m.heightPx);
    dmSeq++;
    for (const k of [...dmBelowRasters.keys()]) if (!ids.includes(k)) dmBelowRasters.delete(k);
    dmBelow = {
      key,
      terrain,
      through,
      frames: ids.map((id) => {
        const scene = sceneFromDocuments(docs.map, docs.ov, state.scene.map.imageUrl, state.scene.table, state.layer, id);
        // The DM sees everything there: no fog, no darkness.
        scene.fog = { revealed: [all], remembered: [] };
        scene.ambient = 'lit';
        const def = scene.map.storeys?.find((x) => x.id === id);
        let memo = dmBelowRasters.get(id);
        if (!memo) dmBelowRasters.set(id, (memo = newRasterMemo()));
        const raster = tvRasterOf(scene, terrain, memo);
        dmBelowRaster.add(memo.blocks);
        // Its own counter, no transitions of the TV's (DM window only).
        const f = { ...frameOf({ scene, visible: [all], lights: [], turn: 0, resource: state.mapResource, runs: {} }, Date.now(), null, raster), seq: dmSeq, cut: { n: 0, play: 'cut' as const, ms: 0 } };
        return def ? { ...f, storeyClip: storeyFootprint(def, terrain ? storeyHollows(scene, shownTerrain(scene, terrain), false) : NO_POLYGONS) } : f;
      }),
    };
  }
  const now = Date.now();
  // Placed as the DM window shows the map; fresh, so the view never takes them as stale.
  const frames = dmBelow.frames.map((f) => ({ ...f, issuedAt: now, zoom: cam.zoom, center: { x: cam.centerX, y: cam.centerY }, rotation: cam.rotation, display: { widthPx: Math.max(1, Math.round(cam.width)), heightPx: Math.max(1, Math.round(cam.height)) }, blackout: false }));
  return { ...frames[0], below: frames, ...(dmBelow.through ? { through: true } : {}) };
}

/** The footprint of the storey the DM works on (E-40); none for the map itself. */
export function workingFootprint(): Polygon[] | null {
  const m = state.scene.map;
  const def = m.storey ? m.storeys?.find((x) => x.id === m.storey) : undefined;
  if (!def) return null;
  const t = ownTerrain();
  return footprintOfStorey(def, t ? storeyHollows(state.scene, shownTerrain(state.scene, t), false) : NO_POLYGONS);
}

/** The files of the TV's scene, as the TV has them: the map it was put there with, the scene as it is. */
function tvDocs(): { map: MapSidecar; ov: SceneOverride | null } | null {
  if (state.tvScenePath && state.tvScenePath !== state.scenePath) {
    const s = sessions.get(state.tvScenePath);
    const map = s ? (tvMap ?? openMaps.get(s.mapFile) ?? s.mapDoc) : null;
    return s && map ? { map, ov: s.sceneDoc } : null;
  }
  if (!state.mapDoc) return null;
  const docs = docsFromView();
  return { map: state.tvMapPending && tvMap ? tvMap : docs.map, ov: docs.ov };
}

interface TvView {
  scene: Scene;
  visible: Polygon[];
  lights: LitSource[];
  turn: number;
  resource: string;
  runs: Record<string, number>;
}

let tvCache: { version: string; scene: Scene; visible: Polygon[]; lights: LitSource[] } | null = null;
let backgroundTv: { session: Session; info: Record<string, AssetInfo>; map: MapSidecar | null; terrain: TerrainState | null; view: TvView } | null = null;

/**
 * What the TV shows: the TV's scene (E-30). The scene shown in the DM window in its play state is
 * used as it is; while the Map Forge shows its map, that is the map being edited with the scene's
 * changes and state (fog, tokens) – rebuilt only when something changed. A scene in a tab in the
 * background is built from its files (it does not change while another tab is shown).
 */
function tvView(): TvView | null {
  // Without any scene file (the sample before a campaign is opened) the TV shows what is shown.
  const untabbed = state.scenePath === null && state.tabs.length === 0;
  if (!state.tvScenePath && !untabbed) return null;
  if (state.tvScenePath && state.tvScenePath !== state.scenePath) return backgroundView(state.tvScenePath);
  const own = { turn: state.turn, resource: state.mapResource, runs: state.effectRuns };
  const pending = state.tvMapPending && tvMap;
  // The DM may work on another storey than the TV shows (E-40): then the TV's is built apart.
  const otherStorey = (state.scene.map.storey ?? '') !== (state.scene.tvStorey ?? '');
  if (!state.mapDoc || (state.layer === 'scene' && !pending && !otherStorey)) return { scene: state.scene, visible: state.visible, lights: state.lights, ...own };
  // The scene as shown (its state changes go to the TV at once), on the map the TV has.
  // Working on another storey changes nothing of the TV's: rebuilt with the view, not every move.
  const stamp = pending ? `p${version}` : otherStorey ? `s${viewVersion}|${state.scene.tvStorey ?? ''}|${state.scene.table.blackout}` : `v${viewVersion}`;
  if (!tvCache || tvCache.version !== stamp) {
    // Editing the map or the start state: the TV shows the play state, with the map as the TV
    // has it (its changes wait for the DM, E-30) and the scene's changes as they are being edited.
    const map = pending ? tvMap! : mapSidecarFromScene(state.scene, state.mapResource, state.layer, state.mapDoc);
    let ov = state.layer === 'scene' ? docsFromView().ov : state.sceneDoc;
    if (ov && state.layer === 'start') {
      const fromView = sceneOverrideFromScene(state.scene, state.sceneName, ov.mapSidecar, { round: state.round, turn: state.turn }, map, layerOf(ov));
      ov = { ...ov, overrides: fromView.overrides, added: fromView.added };
    }
    const scene = sceneFromDocuments(map, ov, state.scene.map.imageUrl, state.scene.table, 'scene', ov?.tvStorey ?? '');
    const extras = assetExtras(scene);
    const seen = withAssetDoors(scene, tvTerrainNow());
    const vision = updateVision(seen, extras);
    tvCache = { version: stamp, scene, visible: visiblePolygons(vision), lights: litSources(seen, extras) };
  }
  // Table settings (blackout, rotation, centre) and the DM's pings stay live.
  tvCache.scene.table = state.scene.table;
  tvCache.scene.pings = state.scene.pings;
  return { ...tvCache, ...own };
}

function backgroundView(scenePath: string): TvView | null {
  const s = sessions.get(scenePath);
  if (!s) return null;
  const map = tvMap ?? openMaps.get(s.mapFile) ?? s.mapDoc;
  if (!map) return null;
  const terrain = tvTerrainNow();
  if (!backgroundTv || backgroundTv.session !== s || backgroundTv.info !== state.assetInfo || backgroundTv.map !== map || backgroundTv.terrain !== terrain) {
    const scene = sceneFromDocuments(map, s.sceneDoc, s.imageUrl, state.scene.table, 'scene', s.sceneDoc?.tvStorey ?? '');
    const extras = assetExtras(scene);
    const seen = withAssetDoors(scene, terrain);
    const vision = updateVision(seen, extras);
    backgroundTv = { session: s, info: state.assetInfo, map, terrain, view: { scene, visible: visiblePolygons(vision), lights: litSources(seen, extras), turn: s.turn, resource: s.mapResource, runs: s.effectRuns } };
  }
  // The TV's settings stay live; the centre is the scene's own.
  backgroundTv.view.scene.table = { ...state.scene.table, centerX: s.center.x, centerY: s.center.y };
  return backgroundTv.view;
}

export function setMapImage(url: string, isVideo: boolean, w: number, h: number, name: string): void {
  const m = state.scene.map;
  m.imageUrl = url;
  m.isVideo = isVideo;
  m.widthPx = w;
  m.heightPx = h;
  state.mapFileName = name;
  emit();
}
