/**
 * DM application state. A tiny external store: components subscribe via
 * `useStore`, actions mutate state and call `emit()`.
 */
import { replacePath } from '../core/refs';
import type { PlacementOverrides } from '../core/sidecar';
import type { MissingAsk } from './missing';
import type { RescueCopy } from '../core/rescue';
import { useRef, useSyncExternalStore } from 'react';
import { raySegmentDistance, type Point } from '../core/geometry';
import { groundAt } from '../core/terrainSteps';
import { roofFootprint } from '../core/roofs';
import { opensSight, waysOn, type WayKind } from '../core/ways';
import { HANDOUT_DEFAULT } from '../core/handout';
import { checkSquarePx, fromCellSpace, gridFromBox, ppiCorrectionFromCheckSquare, shiftGrid, snapToCell, tableZoomForPhysicalGrid, toCellSpace, type GridBox, type GridConfig, type MeasureUnit } from '../core/grid';
import type { BrowserKind } from './mapBrowser';
import type { TextureTarget } from './textureChoice';
import { buildPlayerFrame, sameFrame, type BelowStorey, type PlayerFrame, type ProjectionOptions } from '../core/projection';
import { holeAreas, inHole, onAsset, type HoleMask } from '../core/holes';
import { holeMask } from './holes';
import type { AreaTemplate, FogBiome, LightSource, MapAssetPlacement, MapType, Scene, SoundSource, TableRotation, TemplateShape, Token, Wall, WallKind, Zone } from '../core/scene';
import { sightBlockers, sparedByTools } from '../core/scene';
import { BUILTIN_SOUND, BUILTIN_SOUNDS, hearingPoints, isSoundRef } from '../core/sound';
import { SCATTER_DEFAULTS, type ScatterOptions } from '../core/scatter';
import { pathSightWalls } from '../core/pathLines';
import { DEFAULT_TRANSITION, type Transition, type TransitionKind, type TransitionPlay } from '../core/transition';
import { clampToMap, tvViewCorners } from '../core/tvView';
import { enclosedAreas, insidePoint, newRooms, roomShapes } from '../core/rooms';
import { intersectAreas, subtractAreas, uniteAreas } from '../core/poly/fast-clip';
import { brinkOf, openLook } from '../core/openLook';
import { fogWithBelow, seenOnHigh, sightInTheOpen, sightOverEdges } from '../core/lookDown';
import { areasKey } from '../core/poly/key';
import { assetDoorId, assetDoorWalls, wallsWithAssetDoors } from '../core/assetDoors';
import type { Building, InteriorTrigger, Material, Opening, PathLine, Pattern, Roof, RoofForm, WallLine, Water } from '../core/sidecar';
import { randomChoices, rollPlacement, stampSteps, type PlaceOptions } from '../core/assetObjects';
import { drawnPlacements, footprintPolygon, interiorChanges, interiorOf, interiorWalls } from '../core/interiors';
import { anchorPoint, flipAboutAnchor, rotateAboutAnchor, scaleAboutAnchor, snapAnchored } from '../core/anchor';
import { assetShapes, footprintOf, hitsPlacement, nextVariant, snapPlacement, type AssetDraw, type Footprint } from '../core/placement';
import { rollDice, type RollResult } from '../core/rules/dice';
import type { Condition } from '../core/rules/rules2024';
import { litSources, updateVision, visiblePolygons, type LitSource, type ViewerVision, type VisionExtras } from '../core/vision';
import { placementCovers, placementLights } from '../core/cover';
import { placementSounds } from '../core/assetEffects';
import { combineSelection, segmentPiecesIn, turnCells, turnPlacement } from '../core/clip';
import type { LevelFog } from '../core/poly/types';
import { rectPolygon, forgetIn, hideAll, hideIn, rememberOnTheWay, rememberSeen, revealAll, revealIn } from '../core/fogModel';
import { asideIds, lockedAreas } from '../core/persistence';
import { wallThickness } from '../core/wallLines';
import { sightWithOpenings } from '../core/openings';
import { allWallLines, atStorey, storeyHeights, tvStartStorey, buildingsOf, materialsOf, patternsOf, roofsOf, shownStoreyOf, storeysOf, transitionEnd, transitionsOf, withBuildings, withLineWalls, withMaterials, withOpenings, withPaths, withPatterns, withRoofs, withWaters } from '../core/storeys';
import { drawnStoreys } from '../core/roughLand';
import { affineOf, applyAffine, mappedAngle, mirrors, reversedLine, transformBuilding, transformLinePoints, transformShape, type Affine } from '../core/transform';
import { buildingsWallLines } from '../core/buildings';
import { flattenWall, wallMiddle } from '../core/wallLines';
import { lineLength } from '../core/openings';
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
import type { AssetKind, AssetSidecar, Creature, Player } from '../core/sidecar';
import { missingPartyTokens, tokenFromCreature } from '../core/party';
import type { MessageKey } from '../i18n/en';
import { initialSoundboard, type SoundboardState } from './soundboard';
import { History } from '../core/history';
import { isInside } from '../core/poly/fog';
import { difference, intersection } from 'polyclip-ts';
import { asGeom, fromClip } from '../core/poly/polygon-clip';
import { allPlacements, elementsFromSidecar, resetElement, sceneChanges, sceneIssues, withoutOrphans, type ElementChange } from '../core/persistence';
import { builtinMapFile, commitStart, layerOf, mapSidecarFromScene, sceneFromDocuments, sceneOverrideFromScene, startOf, type ViewLayer } from '../core/persistence';
import type { MapSidecar, SceneOverride } from '../core/sidecar';
import type { CampaignInfo, RootInfo } from '../platform/bridge';
import type { RecentCampaign } from './recent';
import type { LibraryMap, MapScenes } from './library';
import type { MapFilter } from '../core/mapCatalog';
import { textureUrl, type TextureLibrary } from './textureLibrary';
import { pictureUrl, pictureVersion, saveMapPicture } from './mapPicture';
import type { VaultState } from './vault';
import { readCalibration, saveCalibration, type TableCalibration } from './tableDevice';
import { deviceStorage } from './deviceStorage';
import { clearTerrain, forgetTerrainExcept, restoreTerrain, snapTerrain, terrainKey, type TerrainSnap } from './terrainState';
import { clearCaves, forgetCavesExcept, restoreCave, snapCave, type CaveSnap } from './caveState';
import { caveHollowsFor, caveWallsFor } from './caveWallsSource';
import { caveVersion } from './caveState';

export type WorkspaceId = 'forge' | 'vault' | 'creatures' | 'atlas' | 'play';

/** The kinds of things the select tool chooses in the Map Forge (DC-150). */
export const SELECT_KINDS = ['assets', 'walls', 'openings', 'buildings', 'roofs', 'paths', 'water', 'patterns', 'materials', 'land', 'areas', 'lights', 'sounds', 'transitions'] as const;
export type SelectKind = (typeof SELECT_KINDS)[number];

export type ToolId =
  | 'select' | 'pan' | 'measure' | 'ping' | 'calibrate'
  | 'area' | 'wall' | 'hide'
  | 'fog-rect' | 'fog-ellipse' | 'fog-polygon' | 'fog-lasso' | 'fog-brush' | 'reveal-room'
  | 'cone' | 'sphere' | 'line' | 'cube' | 'light'
  | 'selection' | 'paste' | 'ground' | 'cave' | 'transitions' | 'patterns' | 'openings' | 'paths' | 'scatter' | 'sounds' | 'buildings' | 'roofs' | 'water' | 'lava' | 'materials' | 'raise' | 'lower' | 'ways';

export interface LogEntry {
  at: number;
  key: MessageKey;
  params?: Record<string, string | number>;
}

/** The water and lava tools' options (DC-157, E-104, E-105): shape, brush in cells, the preset chosen last, the look (depth and shore line in cells). */
export interface WaterToolOptions {
  shape: 'rect' | 'ellipse' | 'free' | 'brush';
  brushSize: number;
  preset: string | null;
  shallowColor: string;
  deepColor: string;
  depth: number;
  shore: boolean;
  shoreWidth: number;
  shoreColor: string;
  kind: 'water' | 'lava';
  /** Lava: its crust as a path texture; null: a colour. */
  crustTexture: string | null;
}

export interface AppState {
  ws: WorkspaceId;
  tool: ToolId;
  snap: boolean;
  showGrid: boolean;
  /** Animations in the DM's view (DM 2026-12-01: the map's toolbar): off, lights, fog and videos stand still. */
  animations: boolean;
  viewAsPlayer: boolean;
  /** Grid lines on the TV (DC-055, Dungeon-Manager T-106b): its own switch, off until the DM turns it on. */
  tvGrid: boolean;
  dmSeeThrough: boolean;
  /** The DM sees through houses' roofs to their interior (E-29); the TV never does. */
  roofsSeeThrough: boolean;
  /** The fog's look on this device (Dungeon-Manager's fog settings). */
  fogLook: FogLook;
  /** The dashed guide from the last point to the pointer while walls or paths are drawn (this device; DM 2026-12-01). */
  drawGuide: boolean;
  /** After raising, the storey the rise lies on is shown (E-114; kept on this device). */
  stepFollows: boolean;
  /** Whether the Map Forge marks what is dug on the storey below with a dashed outline (a device setting, DM 2026-12-05). */
  caveBelowGuide: boolean;
  /** The hint over the map folded to its button (DM 2026-12-05); kept on this device. */
  hintFolded: boolean;
  /**
   * The test figure of the Map Forge (DC-196): a character put on the map being edited to try sight,
   * light and fog – it stands among the scene's figures while the map is shown, is never saved and is
   * no part of a step to undo. Null: none.
   */
  testToken: Token | null;
  /** Places that walls or a building close become areas right away (DC-189; kept on this device). */
  autoRooms: boolean;
  /** Such an area's name is asked for (its area opens to be named) instead of just numbered. */
  roomAsk: boolean;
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
  /** The lights of the storeys below where one sees down to them (DM 2026-12-05): seen from above, drawn for the DM – the TV gets them with the storey below. */
  lightsBelow: readonly LitSource[];
  /** The last fog change came from token movement (switches quickly, no ragged spread). */
  fogQuick: boolean;
  moveLock: boolean;
  selectedTokenId: string | null;
  selectedZoneId: string | null;
  /** "Create area" while it runs (Map Forge, DC-013). */
  areaCommand: AreaCommand | null;
  /** The area tool's option (E-102): how parts are drawn. A new area always starts adding. */
  areaOptions: Pick<AreaCommand, 'tool'>;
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
  wallCommand: WallDraft | null;
  /** The wall tool's options (E-102): kept while it is not in use; a new command draws with them. */
  wallOptions: WallOptions;
  /** The ground brush (E-102, DC-146): the slot painted with, the brush's diameter in cells, how fast it paints (0…1). */
  groundOptions: { slot: number; size: number; intensity: number };
  /** The cave tool (DC-155): how it digs – a brush of `size` cells, or a shape. */
  caveOptions: { shape: 'brush' | 'rect' | 'ellipse' | 'polygon'; size: number; /** Fills rock back instead of digging (Alt: the other way round). */ fill: boolean };
  /** The storey below shown dimmed under the one shown (DC-160, the DM's window only). */
  showBelow: boolean;
  /** A figure stepped onto a transition (DC-160): take it to the other storey? */
  /** A figure let go on a transition – or, with `dropFt`, over an edge (no transition): how far down the ground lies. */
  transitionAsk: { tokenId: string; transitionId: string; name: string; storey: string; dropFt?: number; way?: { kind: WayKind; landing: Point } } | null;
  /** The transition tool's first end, set on a storey, waiting for its other end on another (DC-160). */
  transitionDraft: { storey: string; x: number; y: number } | null;
  /**
   * The pattern tool (E-102, DC-147): how the next pattern is drawn and looks – kept while the tool
   * is not in use; `texture` null: the first pattern texture of the library.
   */
  /**
   * The building tool (DC-154): its shape, the floor texture and wall style (null: the first of the
   * library; wall `'none'`: the floor only), thickness in cells and the rest of its look.
   */
  /** Floor and wall: a texture, `null` the library's first, `'none'` none (only a floor or only walls). */
  buildingOptions: { shape: 'rect' | 'ellipse' | 'free'; floor: string | 'none' | null; wall: string | 'none' | null; thickness: number; rounded: boolean; shadow: boolean; /** Of the walls, in feet (0: a plain shadow). */ height: number; floorRotation: number; floorColor: string | null; wallColor: string | null };
  patternOptions: { shape: 'rect' | 'ellipse' | 'free' | 'brush'; texture: string | null; rotation: number; color: string | null; opacity: number; outline: boolean; softEdge: number; brushSize: number };
  /**
   * A pattern, wall drawn as a line, opening or area, chosen with "Auswählen" (DC-150, DM 2026-11-30:
   * the selection edits points): its points show and can be dragged, added and removed; it can be moved whole.
   */
  /**
   * The water tool (DC-157, E-104): its shape, the brush's diameter in cells, the preset chosen last
   * and the look – colours, depth and shore line width in cells.
   */
  waterOptions: WaterToolOptions;
  /**
   * The material tool (DC-161, E-111): its shape (brush, rectangle, circle, freeform), brush size in cells,
   * fill (null: the library's first pattern), turn, colour, opacity, soft edge in cells, edge (null: the
   * library's first material texture, 'none': none), its width in cells and side.
   */
  materialOptions: { shape: 'brush' | 'rect' | 'ellipse' | 'free' | 'fill'; brushSize: number; fill: string | null; rotation: number; color: string | null; opacity: number; softEdge: number; edge: string | 'none' | null; edgeWidth: number; edgeSide: 'outside' | 'center' | 'inside' };
  /** The roof tool (DC-160, E-109): the form, texture (null: tiles drawn in the colour), colour (null: the texture's own, red-brown tiles), overhang in cells. */
  roofOptions: { form: RoofForm; texture: string | null; color: string | null; overhang: number };
  /** How the DM's view shows roofs (DC-160): not at all, see-through, or as the TV does. */
  roofView: 'off' | 'translucent' | 'full';
  /** The lava tool (E-105): the same options, its kind lava. */
  lavaOptions: WaterToolOptions;
  /** The tools "Erhebung" and "Vertiefung" (E-113): their shape and brush (cells). */
  /**
   * The tools "Erhebung" and "Vertiefung": the shape, and what a new rise looks like (DM 2026-12-04) – its
   * rock (texture, colour; none: black), its edge strip (`auto`: the library's first cliff strip; null: none)
   * and its width in cells, how rough its outline is, its shadow onto the ground and how much darker it gets
   * toward its outline.
   */
  /** The next way up or down an edge (DC-206): what it is and how wide, in cells. */
  wayOptions: { kind: WayKind; width: number };
  stepOptions: { shape: 'brush' | 'rect' | 'ellipse' | 'free'; brushSize: number; rockTexture: string | null; rockColor: string | null; rimTexture: string | 'auto' | null; rimWidth: number; roughness: number; shadow: number; darken: number };
  /** `cave`: a piece of the cave lifted off its mask (DC-192; `app/cave.ts`), no element with an id. */
  shapeSelection: { kind: 'pattern' | 'wall' | 'opening' | 'zone' | 'path' | 'building' | 'water' | 'roof' | 'transition' | 'material' | 'land' | 'cave'; id: string } | null;
  /** Others of the chosen shape's kind chosen with it (E-110: Shift + click); the Properties change them all. */
  shapeMore: string[];
  /** Elements of several kinds chosen at once (DC-150: a frame drawn with "Auswählen"); empty: none. */
  chosenMixed: { kind: BrowserKind; id: string }[];
  /**
   * The openings tool (E-102, DC-149), as Dungeondraft's portals: the kind and look (apart, E-102; null
   * look: none – a plain opening), width in cells, turned round, a door's start state, free-standing.
   */
  openingOptions: { kind: 'door' | 'window' | 'secret-door' | 'hole'; look: string | null; width: number; flipped: boolean; open: boolean; freestanding: boolean };
  /** What a click of the select tool may choose in the Map Forge (DC-150, as Dungeondraft's selection filter); off: passed over. */
  selectKinds: Record<SelectKind, boolean>;
  /** Its point clicked last: Delete removes that point; none, Delete removes the whole element. A wall's points are ring 0 of part 0. */
  shapePoint: { part: number; ring: number; index: number } | null;
  /** "Auswahl" (E-96): how the next area is drawn; the area selected on the map shown (map px). */
  selectionCommand: { shape: 'rect' | 'lasso' } | null;
  selection: { mapFile: string | null; shape: Polygon[] } | null;
  /** "Einfügen" (E-96): how the clipboard goes in – turned, mirrored. */
  pasteCommand: PasteCommand | null;
  /** The path tool's options (DC-156). */
  pathOptions: PathOptions;
  /** Selected walls of the map (Map Forge): a chain (a click, DC-150) or single walls (Shift). */
  selectedWallIds: string[];
  /** The point of the selected walls clicked last (DC-150): Delete removes it; none, Delete removes the walls. */
  wallJoint: Point | null;
  log: LogEntry[];
  rolls: RollResult[];
  monitors: MonitorInfo[];
  tableOpen: boolean;
  tableMonitor: number | null;
  frame: PlayerFrame | null;
  frameSeq: number;
  creatures: Creature[];
  /** The library's players (DC-171): offered when a campaign adds one. */
  libraryPlayers: { id: string; name: string }[];
  /** The creatures' token pictures (DC-171) by creature id: URLs, for the map and the TV. */
  tokenImages: Record<string, string>;
  /** The open campaign's players and their characters (DC-096). */
  players: Player[];
  /** The "Map settings" dialog is open (Map Forge, DC-011). */
  mapSettingsOpen: boolean;
  /** The settings dialog (E-101), open at a section; null: closed. */
  settingsOpen: SettingsSection | null;
  /** The TV shows its check square to be measured (DC-054); the popup for the measurement is open. */
  checkSquare: boolean;
  /** The handout shown on the TV (DC-059), by its library path, with its picture's URL; not saved. */
  tvHandout: { path: string; url: string } | null;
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
  /** The texture library (E-102): its packs and their textures. */
  textures: TextureLibrary;
  /** The Map Forge shows the map catalog (E-32, DC-117) instead of a map. */
  forgeCatalog: boolean;
  /** The map picked in the catalog, by resource. */
  mapSelected: string | null;
  /** A question the map catalog asks when it shows (E-106): where a map picture to load goes. */
  mapCatalogAsk: 'import' | null;
  /** What the open map or scene refers to that is not in the library (E-107): asked about once it opened. */
  missing: MissingAsk | null;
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
  /** The placed asset selected in the Map Forge. */
  selectedAssetId: string | null;
  /** Other placed assets chosen with it (E-110: Shift + click): turned, scaled, mirrored and deleted together. */
  assetMore: string[];
  /** The element pointed at in the Map Forge's browser (DC-177): marked on the map. */
  browserHover: { kind: BrowserKind; id: string } | null;
  /** The texture field asking the texture window for a texture (DC-176): the next one clicked goes there. */
  textureTarget: TextureTarget | null;
  /** Play-once effects started in this session, by placement id → when (DC-110; not saved). */
  effectRuns: Record<string, number>;
  /** The placing mode while on (E-31, DC-116): an asset placed with each click, previewed under the pointer. */
  placing: Placing | null;
  /** The placing mode's options as last used (kept for the next time, this session). */
  /** Scattering (DC-151): how, and the assets chosen in its panel. */
  scatterOptions: ScatterOptions;
  scatterPaths: string[];
  /** The sounds tool (DC-151): the sound a click places, and how. */
  soundOptions: { sound: string; radiusFt: number; volume: number; fade: boolean };
  placeOptions: Omit<PlaceOptions, 'variant'> & { snap: boolean; /** Cells between two of a Stempel stroke (E-96); 0: by the size of what is placed. */ spacing: number };
  /** Houses a player character came into whose interior waits for the DM's yes (E-29; not saved). */
  interiorAsks: { id: string; name: string }[];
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

// Switches kept on this device. Up here: `initial` reads them while this module is still loading –
// declared further down they were not there yet, and the guide's switch always read as on.
const DRAW_GUIDE_KEY = 'dc.drawGuide';
const STEP_FOLLOWS_KEY = 'dc.stepFollows';
const CAVE_BELOW_GUIDE_KEY = 'dc.caveBelowGuide';
const HINT_FOLDED_KEY = 'dc.hintFolded';
const AUTO_ROOMS_KEY = 'dc.autoRooms';
const ROOM_ASK_KEY = 'dc.roomAsk';

function initial(): AppState {
  const scene = createSampleScene();
  scene.map.imageUrl = 'builtin:crypt';
  // Start with the entrance hall explored.
  const s: AppState = {
    ws: 'play',
    tool: 'select',
    snap: true,
    showGrid: true,
    animations: true,
    viewAsPlayer: false,
    tvGrid: false,
    dmSeeThrough: true,
    roofsSeeThrough: true,
    fogLook: readFogLook(typeof localStorage === 'undefined' ? undefined : localStorage),
    drawGuide: readDrawGuide(),
    stepFollows: readSwitch(STEP_FOLLOWS_KEY, false),
    caveBelowGuide: readSwitch(CAVE_BELOW_GUIDE_KEY, true),
    hintFolded: readSwitch(HINT_FOLDED_KEY, false),
    testToken: null,
    autoRooms: readSwitch(AUTO_ROOMS_KEY, true),
    roomAsk: readSwitch(ROOM_ASK_KEY, false),
    memoryOpacity: 0.6,
    brushCells: 1.5,
    dmFogHidden: false,
    fogMode: 'reveal',
    visible: [],
    lights: [],
    lightsBelow: [],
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
    areaOptions: { tool: 'rect' },
    wallOptions: { style: null, thickness: 0.25, align: 'center', color: null, shadow: true, height: 10, rounded: false, order: 'over', sight: true },
    groundOptions: { slot: 0, size: 3, intensity: 0.5 },
    caveOptions: { shape: 'brush', size: 3, fill: false },
    showBelow: false,
    transitionAsk: null,
    transitionDraft: null,
    buildingOptions: { shape: 'rect', floor: null, wall: null, thickness: 0.25, rounded: false, shadow: true, height: 10, floorRotation: 0, floorColor: null, wallColor: null },
    // The lake preset (`core/waters.ts`) until the DM picks another.
    roofOptions: { form: 'hip', texture: null, color: null, overhang: 0.25 },
    materialOptions: { shape: 'brush', brushSize: 2, fill: null, rotation: 0, color: null, opacity: 1, softEdge: 0.25, edge: null, edgeWidth: 0.5, edgeSide: 'center' },
    roofView: 'full',
    waterOptions: { shape: 'brush', brushSize: 2, preset: null, shallowColor: '#5f9e9a', deepColor: '#1d4f66', depth: 3, shore: true, shoreWidth: 0.08, shoreColor: '#d7e3da', kind: 'water', crustTexture: null },
    // The lava preset (`core/waters.ts`) until the DM picks another.
    lavaOptions: { shape: 'brush', brushSize: 2, preset: null, shallowColor: '#ffb347', deepColor: '#c2361b', depth: 1, shore: true, shoreWidth: 0.18, shoreColor: '#2b1a12', kind: 'lava', crustTexture: null },
    wayOptions: { kind: 'stairs', width: 1 },
    stepOptions: { shape: 'free', brushSize: 2, rockTexture: null, rockColor: null, rimTexture: 'auto', rimWidth: 0.5, roughness: 0.3, shadow: 0.4, darken: 0.3 },
    patternOptions: { shape: 'rect', texture: null, rotation: 0, color: null, opacity: 1, outline: false, softEdge: 0, brushSize: 2 },
    selectKinds: Object.fromEntries(SELECT_KINDS.map((k) => [k, true])) as Record<SelectKind, boolean>,
    openingOptions: { kind: 'door', look: 'pack:Grundset/textures/openings/doors/door-wood.webp', width: 1, flipped: false, open: false, freestanding: false },
    shapeSelection: null,
    shapeMore: [],
    chosenMixed: [],
    shapePoint: null,
    selectionCommand: null,
    selection: null,
    pasteCommand: null,
    pathOptions: { kind: 'path', texture: null, width: 1, smooth: 0.5, start: 'hard', end: 'hard', order: 'over', blockLight: false },
    selectedWallIds: [],
    wallJoint: null,
    log: [],
    rolls: [],
    monitors: [],
    tableOpen: false,
    tableMonitor: null,
    frame: null,
    frameSeq: 0,
    creatures: SAMPLE_CREATURES,
    tokenImages: {},
    libraryPlayers: [],
    players: [],
    mapSettingsOpen: false,
    settingsOpen: null,
    checkSquare: false,
    tvHandout: null,
    selectedCreatureIdx: 0,
    mapFileName: 'builtin: crypt-of-vhal-durn',
    mapResource: 'builtin:crypt',
    mapFile: builtinMapFile('builtin:crypt'),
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
    textures: { packs: [], entries: [], content: [], manifests: {}, loading: false },
    forgeCatalog: false,
    mapSelected: null,
    mapCatalogAsk: null,
    missing: null,
    mapFilter: {},
    mapScenes: {},
    mapDoc: null,
    sceneDoc: null,
    layer: 'scene',
    editStart: false,
    recent: [],
    notice: null,
    rescueOffer: [],
    assetInfo: {},
    selectedAssetId: null,
    assetMore: [],
    browserHover: null,
    textureTarget: null,
    effectRuns: {},
    interiorAsks: [],
    placing: null,
    scatterOptions: SCATTER_DEFAULTS,
    scatterPaths: [],
    soundOptions: { sound: `${BUILTIN_SOUND}${BUILTIN_SOUNDS[0]}`, radiusFt: 30, volume: 0.8, fade: true },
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
    vault: { items: [], objects: [], object: null, filter: {}, selected: [], anchor: null, thumbPx: 120, newCollections: [], pack: null, editor: null, drafts: {}, listening: null },
    soundboard: initialSoundboard(),
  };
  s.vision = updateVision(scene);
  s.visible = visiblePolygons(s.vision);
  s.lights = litSources(scene);
  scene.fog = rememberSeen(scene.fog, s.visible);
  // The sample (browser mode) is a map and a scene on it, like a campaign's.
  s.mapDoc = mapSidecarFromScene(scene, 'builtin:crypt', 'map');
  s.sceneDoc = sceneOverrideFromScene(scene, s.sceneName, builtinMapFile('builtin:crypt'), { round: 1, turn: 0 }, s.mapDoc);
  return s;
}

export const state: AppState = initial();
let version = 0;
let contentVersion = 0;
const listeners = new Set<() => void>();

/** Changes with every state change: views compare it to know when to push to the renderer. */
export function getVersion(): number {
  return version;
}

export function setFogMode(m: 'reveal' | 'hide'): void {
  state.fogMode = m;
  emit();
}

/**
 * Tells everyone the state changed. `'move'`: only where something stands changed, with what follows
 * from it (a figure being dragged with its sight, the TV's view) – what is on the map and how it is
 * set did not, so whatever shows only that keeps what it worked out (`getContentVersion`).
 */
export function emit(kind?: 'move'): void {
  if (kind !== 'move') roomsFollowWalls();
  if (kind !== 'move') keepTestToken();
  version++;
  if (kind !== 'move') contentVersion++;
  for (const l of listeners) l();
}

/** Changes with every state change but a mere move (`emit('move')`). */
export function getContentVersion(): number {
  return contentVersion;
}

/** Calls `l` after every state change (outside React). */
export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const isPlain = (v: unknown) => v === null || (typeof v !== 'object' && typeof v !== 'function');

/**
 * What `select` reads of the state. A component is drawn again after every change – it may read
 * more of the state than it selects – except after a mere move (`emit('move')`, with every step of a
 * dragged figure): then only when what it selects may have changed. That is a plain value (text,
 * number, yes/no, nothing) that changed, or anything else: the state is changed in place, so an
 * object or list may have changed without being another one.
 */
export function useStore<T>(select: (s: AppState) => T): T {
  // What was last read: for which state and by which `select` (a new one with every drawing).
  const seen = useRef<{ version: number; content: number; select: unknown; value: T; stamp: number } | null>(null);
  const snapshot = () => {
    const last = seen.current;
    if (last && last.version === version && last.select === select) return last.stamp;
    const value = select(state);
    const same = !!last && last.content === contentVersion && isPlain(value) && Object.is(value, last.value);
    seen.current = { version, content: contentVersion, select, value, stamp: same ? last.stamp : version };
    return seen.current.stamp;
  };
  useSyncExternalStore(subscribe, snapshot);
  const last = seen.current;
  return last && last.version === version && last.select === select ? last.value : select(state);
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

/**
 * Counts changes to save (DC-165). A save notes the count when it begins; a document changed after
 * that still has changes to save when the save ends – it wrote the state from before them.
 */
let changes = 0;
/** The count at the last change of the document shown. */
let shownChange = 0;

/** The count of changes so far: what a save beginning now will have written. */
export function changeCount(): number {
  return changes;
}

/** The document shown was saved by a save begun at count `at`: unchanged since, it has nothing to save. */
export function shownSaved(at: number): void {
  if (shownChange <= at) state.dirty = false;
}

export function markDirty(): void {
  viewVersion++;
  shownChange = ++changes;
  state.dirty = true;
  // A change of the TV scene's map waits for the DM before it reaches the TV (E-30).
  if (state.layer === 'map' && state.tvScenePath && state.mapFile === tvMapFile()) state.tvMapPending = true;
  for (const f of dirtyListeners) f();
}

/** What a view of the scene was built from: its changes of the map and the hidden ids of the layer shown. */
function previousLayer(doc: SceneOverride | null) {
  if (!doc) return undefined;
  const own = state.layer === 'start' ? startOf(doc) : doc;
  return { ...layerOf(doc), hidden: own.hidden, doors: own.doors, lights: own.lights, discoveredZones: own.discoveredZones, soundLevels: own.soundLevels };
}

/** A step of undo: the documents as JSON. */
interface Snapshot {
  docs: string;
  /** The painted ground's weights then (binary, not in `docs`; DC-146). */
  terrain?: TerrainSnap;
  /** The cave's mask then (binary, DC-155). */
  cave?: CaveSnap;
  /** What the step after it did (Verlauf, E-96). */
  label?: MessageKey;
}

function snapshot(): Snapshot {
  const terrain = snapTerrain(shownTerrainKey());
  const cave = snapCave(shownTerrainKey());
  return { docs: JSON.stringify(docsFromView()), ...(terrain ? { terrain } : {}), ...(cave ? { cave } : {}) };
}

/** The weights of the storey shown (DC-146). */
export function shownTerrainKey(): string {
  return terrainKey(state.mapFile, state.scene.mapAside?.storey ?? 'eg');
}

/** What a step does, by the tool it is made with (Verlauf, E-96). */
const STEP_LABELS: Partial<Record<ToolId, MessageKey>> = {
  area: 'tool.createArea', wall: 'tool.drawWalls', light: 'tool.light', paste: 'tool.paste', calibrate: 'tool.calibrate', ground: 'tool.ground', cave: 'tool.cave', transitions: 'tool.transitions', patterns: 'tool.patterns', openings: 'tool.openings', roofs: 'tool.roof', materials: 'tool.material', raise: 'tool.raise', lower: 'tool.lower',
};
function stepLabel(): MessageKey {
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
  restoreTerrain(snap.terrain);
  restoreCave(snap.cave);
  // The scene file too: it holds what the view does not show (orphaned changes, the other state).
  if (ov) state.sceneDoc = ov;
  const keepTable = state.scene.table;
  state.scene = sceneFromDocuments(map, ov, state.scene.map.imageUrl, keepTable, state.layer);
  state.scene.table = keepTable;
  if (ov) {
    state.round = ov.combat.round;
    state.turn = ov.combat.turn;
  }
  // Selected walls that the step back (or forward) took away are no longer selected.
  const walls = new Set(state.scene.walls.map((w) => w.id));
  state.selectedWallIds = state.selectedWallIds.filter((id) => walls.has(id));
  if (state.selectedAssetId && !editableAssets().some((a) => a.id === state.selectedAssetId)) state.selectedAssetId = null;
  // A pattern or wall chosen that the step took away, or a point of it that is gone, is no longer chosen.
  keepShapeSelectionValid();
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
  const taken = new Set<string>([...[...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.hidden.sounds, ...sc.templates, ...sc.tokens, ...sc.map.assets, ...sc.ownAssets, ...sc.hidden.assets].map((x) => x.id), ...asideIds(sc)]);
  return newId(slugId(prefix, 'el').slice(0, 40), (id) => taken.has(id));
}

/**
 * Replaces the whole view (open campaign, switch scene, import map). `scene` must show
 * `layerFor(state.ws)`; `docs` are the map and scene as in their files (none: no map open).
 */
export function replaceScene(scene: Scene, opts: { resource: string; fileName: string; scenePath: string | null; sceneName: string; round?: number; turn?: number; docs?: { map: MapSidecar | null; scene: SceneOverride | null }; mapTab?: boolean; mapFile?: string }): void {
  // The map's own file (E-32): given, else the scene's, else its picture's sidecar.
  const mapFile = opts.mapFile ?? opts.docs?.scene?.map ?? (opts.resource?.startsWith('builtin:') ? builtinMapFile(opts.resource) : '');
  // The document shown so far stays open in its tab (E-30).
  const tabId = opts.scenePath ?? (opts.mapTab ? mapTabId(mapFile) : null);
  if (state.activeTab && state.activeTab !== tabId) stashSession();
  state.activeTab = tabId;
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
  interiorInside = charactersInHouses();
  state.interiorAsks = [];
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
  const creature = state.creatures[i];
  if (!creature) return;
  const id = creatureTabId(creatureId);
  if (!state.tabs.some((x) => x.id === id)) state.tabs = [...state.tabs, { id, kind: 'creature', name: creature.name }];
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
  /** The count of changes at its last change (see `changeCount`). */
  lastChange: number;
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
    sceneDoc: state.sceneDoc, mapDoc: state.mapDoc, round: state.round, turn: state.turn, editStart: state.editStart, history, dirty: state.dirty, lastChange: shownChange,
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

/** A document put away was saved by a save begun at count `at`; changed after that, it stays unsaved. */
export function sessionSaved(id: string, at: number): void {
  const s = sessions.get(id);
  if (s && s.lastChange > at) return;
  if (s) s.dirty = false;
  state.tabs = state.tabs.map((x) => (x.id === id && x.unsaved ? { id: x.id, kind: x.kind, name: x.name } : x));
}

/**
 * The newest state of map file `mapFile` among the open documents (the one shown first), if one is open.
 * The view counts only in a tab: the sample shown at start is built in code, not read from its file.
 */
export function latestMap(mapFile: string): MapSidecar | null {
  if (mapFile === state.mapFile && state.mapDoc && state.activeTab) {
    commitView();
    return state.mapDoc;
  }
  return openMaps.get(mapFile) ?? null;
}

/**
 * A file of the library moved (E-107): every open map and scene – shown or in its tab – refers to it
 * at `to` now. Undo steps taken before keep the old path (shown as missing until saved again).
 */
export function renameInOpenDocs(from: string, to: string): void {
  if (state.mapDoc) {
    commitView();
    state.mapDoc = replacePath(state.mapDoc, from, to);
    if (state.sceneDoc) state.sceneDoc = replacePath(state.sceneDoc, from, to);
    refreshView();
  }
  for (const s of sessions.values()) {
    if (s.mapDoc) s.mapDoc = replacePath(s.mapDoc, from, to);
    if (s.sceneDoc) s.sceneDoc = replacePath(s.sceneDoc, from, to);
  }
  for (const [k, m] of openMaps) openMaps.set(k, replacePath(m, from, to));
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
  interiorInside = charactersInHouses();
  state.dirty = s.dirty;
  shownChange = s.lastChange;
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
    forgetClosedMaps();
    emit();
    return;
  }
  // The nearest scene or map takes its place (a creature or asset tab shows no scene).
  const isDoc = (x: DocTab) => x.kind === 'scene' || x.kind === 'map';
  const docs = state.tabs.filter(isDoc);
  const before = state.tabs.slice(0, i).filter(isDoc).length;
  const next = docs[Math.min(before, docs.length - 1)];
  // Its map's edits go to the other tabs on that map (saved with them); nothing else of the closed
  // document is kept: activating the next must not put it away again.
  commitView();
  if (state.mapDoc) openMaps.set(state.mapFile, state.mapDoc);
  state.activeTab = null;
  state.scenePath = null;
  if (!(next && activateSession(next.id))) replaceScene(emptyScene(state.scene.table), { resource: '', fileName: '', scenePath: null, sceneName: '' });
  forgetClosedMaps();
}

/** The maps no open tab shows any more: from now on their files count again (they were saved before closing). */
function forgetClosedMaps(): void {
  const open = new Set([state.mapFile, ...[...sessions.values()].map((x) => x.mapFile)]);
  for (const file of openMaps.keys()) if (!open.has(file)) openMaps.delete(file);
  forgetTerrainExcept(open);
  forgetCavesExcept(open);
}

/** All tabs closed (the campaign closes). */
export function clearTabs(): void {
  sessions.clear();
  openMaps.clear();
  clearTerrain();
  clearCaves();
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
  tvMapVersion++;
  state.tvMapPending = false;
  tvCache = null;
  backgroundTv = null;
  lowerCache.clear();
}

/** Counts the maps the TV took over: what is drawn from them is rebuilt then. */
let tvMapVersion = 0;
/** Whether `mapFile` is the TV's map and its changes wait for the DM (E-30): its storey picture waits too (DC-152). */
export function tvMapWaits(mapFile: string): boolean {
  return state.tvMapPending && tvMapFile() === mapFile;
}

/** The URL of a texture of the library (door and window pictures on the TV). */
function textureRefUrl(ref: string): string | null {
  const entry = state.textures.entries.find((e) => e.ref === ref);
  return entry ? textureUrl(entry) : null;
}

/** "On the TV": the changes of the TV scene's map go there (E-30). */
export function applyMapToTv(): void {
  if (!state.tvMapPending) return;
  snapshotTvMap();
  // Its storey picture, held back meanwhile (DC-152), is painted now.
  void saveMapPicture(state.mapFile);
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
 * Runs `read` with storey `id` of the map shown as the view's storey, and the view as it was after –
 * for reading what another storey shows (its picture, painted beside the one worked on). `read` must
 * not change anything and takes what it needs at once: nothing of the other storey stays shown.
 * Null: no map.
 */
export function asStorey<T>(id: string, read: () => T): T | null {
  if (!state.mapDoc) return null;
  const docs = docsFromView();
  const at = atStorey(docs.map, docs.ov, id);
  const scene = state.scene;
  const resource = state.mapResource;
  const other = sceneFromDocuments(at.map, at.ov, '', scene.table, state.layer);
  other.table = scene.table;
  state.scene = other;
  state.mapResource = at.map.resource;
  try {
    return read();
  } finally {
    state.scene = scene;
    state.mapResource = resource;
  }
}

/** Ground being drawn with the step tools: the storeys as shown meanwhile, and as they were before. */
let stepDraft: { before: Scene['mapAside']; shown: Scene['mapAside'] } | null = null;

/**
 * Shows the storeys as `aside` while a rise or pit is drawn (DM 2026-12-04: it is drawn as it will
 * look, no mask) – the view only: nothing is saved, undone or sent to the TV from it. Null: the
 * storeys as they were before.
 */
export function showStepDraft(aside: Scene['mapAside'] | null): void {
  if (!stepDraft && !aside) return;
  const before = stepDraft ? stepDraft.before : state.scene.mapAside;
  // Something else changed the storeys meanwhile: that holds, the draft is gone.
  if (stepDraft && state.scene.mapAside !== stepDraft.shown) {
    stepDraft = null;
    if (!aside) return;
    return showStepDraft(aside);
  }
  stepDraft = aside ? { before, shown: aside } : null;
  state.scene = { ...state.scene, mapAside: aside ?? before };
  viewVersion++;
}

/**
 * The files for what the view shows, as saving writes them – the map's and the scene's; undo
 * snapshots are taken the same way. A view without a scene file gives one from the view alone.
 */
function docsFromView(): { map: MapSidecar; ov: SceneOverride | null } {
  // A grid being calibrated is only a preview until OK.
  const cal = state.calibration;
  const shown = cal ? { ...state.scene, map: { ...state.scene.map, grid: cal.before } } : state.scene;
  // Ground being drawn is shown only (`showStepDraft`): the files hold the ground as it was.
  const s = stepDraft && shown.mapAside === stepDraft.shown ? { ...shown, mapAside: stepDraft.before } : shown;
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
  state.scene = sceneFromDocuments(state.mapDoc, state.sceneDoc, state.scene.map.imageUrl, table, state.layer);
  state.scene.table = table;
  if (state.sceneDoc && state.layer === 'scene') {
    state.round = state.sceneDoc.combat.round;
    state.turn = state.sceneDoc.combat.turn;
  }
  state.selectedTokenId = null;
  state.selectedZoneId = null;
  state.selectedLightId = null;
  state.selectedSoundId = null;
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
  state.scene = sceneFromDocuments(state.mapDoc, state.sceneDoc, state.scene.map.imageUrl, table, layer);
  state.scene.table = table;
  state.selectedTokenId = null;
  state.selectedZoneId = null;
  state.selectedLightId = null;
  state.selectedSoundId = null;
  clearWallEditing();
  recomputeVision();
  interiorInside = charactersInHouses();
  state.interiorAsks = [];
  clearHistory();
}

export function setWorkspace(ws: WorkspaceId): void {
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
  state.tool = 'select';
  // Placing goes on in the Map Forge and the Orchestrator only (DC-116).
  if (ws !== 'forge' && ws !== 'play') state.placing = null;
  // The Map Forge without a map or scene open shows the map catalog (E-32).
  if (ws === 'forge' && !state.activeTab) state.forgeCatalog = true;
  showLayer(layerFor(ws));
  emit();
}

/** "Darunter zeigen" (DC-160): the storey below dimmed under the one shown. */
export function setShowBelow(on: boolean): void {
  state.showBelow = on;
  emit();
}

/** Switches whether the select tool may choose `kind` in the Map Forge (DC-150). */
export function toggleSelectKind(kind: SelectKind): void {
  state.selectKinds = { ...state.selectKinds, [kind]: !state.selectKinds[kind] };
  emit();
}

/** Whether a click of the select tool may choose `kind`: always outside the Map Forge. */
export function selectable(kind: SelectKind): boolean {
  return state.ws !== 'forge' || state.selectKinds[kind] !== false;
}

export function setTool(tool: ToolId): void {
  // Another tool ends the placing mode (DC-116); a map open behind the catalog comes to the front.
  state.placing = null;
  if (state.forgeCatalog && state.activeTab) state.forgeCatalog = false;
  // One command at a time: another tool ends "create area" and "draw walls" – walls drawn so far are kept.
  if (tool !== 'area') state.areaCommand = null;
  const draws = tool === 'wall' ? 'wall' : tool === 'paths' ? 'path' : null;
  if (state.wallCommand && state.wallCommand.target !== draws) {
    commitWallDraft();
    state.wallCommand = null;
  }
  if (tool !== 'selection') state.selectionCommand = null;
  if (tool !== 'paste') state.pasteCommand = null;
  if (tool !== 'calibrate') dropCalibration();
  state.tool = tool;
  // Choosing a drawing tool makes it ready at once (E-102): no further click to start it.
  if (draws && !state.wallCommand && state.layer === 'map') state.wallCommand = freshWallCommand(draws);
  if (tool === 'area' && !state.areaCommand && state.layer === 'map') state.areaCommand = freshAreaCommand();
  if (tool === 'selection' && !state.selectionCommand && state.layer === 'map') state.selectionCommand = { shape: 'rect' };
  emit();
}

export function toggle(key: 'snap' | 'showGrid' | 'tvGrid' | 'animations' | 'viewAsPlayer' | 'dmSeeThrough' | 'roofsSeeThrough' | 'moveLock'): void {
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


/** A switch kept on this device; `fallback` while nothing is kept. */
function readSwitch(key: string, fallback: boolean): boolean {
  try {
    const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return v === 'on' ? true : v === 'off' ? false : fallback;
  } catch {
    return fallback;
  }
}

function keepSwitch(key: string, on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // Not kept is no loss: it holds for this session.
  }
}

/** The test figure's id (DC-196): no figure of a scene has it. */
export const TEST_TOKEN_ID = 'test-figure';

/** What the test figure has seen so far (its memory fog): kept apart, the map's start fog is not touched by it. */
let testSeen: Polygon[] = [];

/** The fog as the test figure leaves it: the map's start fog with what the figure has seen as memory. */
export function testFog(): LevelFog {
  const fog = state.scene.fog;
  return testSeen.length ? { ...fog, remembered: [...fog.remembered, ...testSeen] } : fog;
}

/** Whether the test figure is on the map shown (the Map Forge, the map being edited). */
export function testing(): boolean {
  return state.layer === 'map' && !!state.testToken && state.scene.tokens.includes(state.testToken);
}

/**
 * The test figure on or off (DC-196). On: a character with darkvision and a torch where the view's
 * middle is (`at`), chosen, so its properties show. It is no part of the map: nothing of it is saved.
 */
export function setTestToken(on: boolean, at?: Point): void {
  if (!on) {
    const id = state.testToken?.id;
    state.testToken = null;
    testSeen = [];
    state.scene.tokens = state.scene.tokens.filter((t) => t.id !== id);
    if (state.selectedTokenId === id) state.selectedTokenId = null;
    recomputeVision();
    emit();
    return;
  }
  if (state.layer !== 'map') return;
  const m = state.scene.map;
  const p = snapToCell(m.grid, at ?? { x: m.widthPx / 2, y: m.heightPx / 2 });
  state.testToken = { id: TEST_TOKEN_ID, name: 'Test', label: 'T', kind: 'pc', x: p.x, y: p.y, size: 1, ringColor: '#e2a03c', visionFt: 60, lightFt: 20, hp: 1, maxHp: 1, ac: 10, initiative: 0, conditions: [] };
  testSeen = [];
  keepTestToken();
  state.selectedTokenId = TEST_TOKEN_ID;
  dropShapeSelection();
  setTool('select');
}

/** The test figure's sight (darkvision), light and size changed. */
export function updateTestToken(patch: Partial<Pick<Token, 'visionFt' | 'lightFt' | 'size'>>): void {
  const t = state.testToken;
  if (!t) return;
  Object.assign(t, patch);
  recomputeVision();
  emit();
}

/** The test figure stands among the figures of the map shown – also after the view was built anew (an undo, another storey) – and nowhere else. */
function keepTestToken(): void {
  const t = state.testToken;
  if (!t) return;
  const there = state.scene.tokens.includes(t);
  if (state.layer === 'map' && !there && state.scene.map.widthPx > 0) {
    state.scene.tokens = [...state.scene.tokens.filter((x) => x.id !== t.id), t];
    recomputeVision();
  } else if (state.layer !== 'map' && state.scene.tokens.some((x) => x.id === t.id)) {
    state.scene.tokens = state.scene.tokens.filter((x) => x.id !== t.id);
    recomputeVision();
  }
}

/** Whether places closed by walls or a building become areas at once (DC-189). */
export function setAutoRooms(on: boolean): void {
  keepSwitch(AUTO_ROOMS_KEY, on);
  state.autoRooms = on;
  emit();
}

/** Whether such an area's name is asked for. */
export function setRoomAsk(on: boolean): void {
  keepSwitch(ROOM_ASK_KEY, on);
  state.roomAsk = on;
  emit();
}

/** How a room made by itself is called (set by the app, which knows the language): its number in. */
let roomName: (n: number) => string = (n) => `Room ${String(n)}`;
export function setRoomNamer(name: (n: number) => string): void {
  roomName = name;
}

/** The places the walls of the storey shown close now; null while rooms are not made by themselves. */
export function roomsBefore(): Polygon[] | null {
  if (!state.autoRooms || state.layer !== 'map') return null;
  const cell = state.scene.map.grid.cellWidth;
  // Smaller than a cell: the gap between walls drawn close, no room.
  return enclosedAreas(allWallLines(state.scene.mapAside), (l) => wallThickness(l, cell), cell * cell);
}

/**
 * After a step of the wall or the building tool: every place the walls close now that was not closed
 * `before`, holds no room's anchor and is not an area drawn by hand becomes a room (DC-189, DC-190) –
 * an area with an anchor inside, named by number, part of the step being done. With the name asked
 * for, the first one is chosen, so its name can be typed in its properties.
 */
export function addNewRooms(before: Polygon[] | null): void {
  if (!before) return;
  const after = roomsBefore();
  if (!after) return;
  // The rooms there are first take their places as the walls are now (their anchors decide which piece is theirs).
  syncRooms(after);
  const fresh = newRooms(before, after, state.scene.zones);
  if (!fresh.length) return;
  const made: Zone[] = [];
  for (const room of fresh) {
    let n = state.scene.zones.length + made.length + 1;
    while ([...state.scene.zones, ...made].some((z) => z.name === roomName(n))) n++;
    made.push({ id: freshId('area'), name: roomName(n), shape: [room], secret: false, color: AREA_COLOR, discovered: true, room: insidePoint(room) });
  }
  state.scene.zones = [...state.scene.zones, ...made];
  log('log.roomsCreated', { n: fresh.length });
  if (state.roomAsk) state.selectedZoneId = made[0]!.id;
}

/**
 * Walls or a building were moved whole by (dx, dy): a room left open by that – its walls are no
 * longer round its anchor – goes along, if a closed place without a room lies where its anchor is
 * moved to (DC-194). So a house moved keeps its room, name and all.
 */
export function carryRoomAnchors(dx: number, dy: number): void {
  if (state.layer !== 'map' || (!dx && !dy) || !state.scene.zones.some((z) => z.room)) return;
  const closed = roomsNow();
  syncRooms(closed);
  let moved = false;
  const zones = state.scene.zones.map((z) => {
    if (!z.room || z.room.off || z.shape.length) return z;
    const at: [number, number] = [z.room.x + dx, z.room.y + dy];
    const place = closed.find((r) => isInside([r], at));
    // Not into a place another room has.
    if (!place || state.scene.zones.some((o) => o !== z && o.room && isInside([place], [o.room.x, o.room.y]))) return z;
    moved = true;
    return { ...z, room: { ...z.room, x: at[0], y: at[1] } };
  });
  if (!moved) return;
  state.scene.zones = zones;
  syncRooms(closed);
}

/** The places the walls of the storey shown close now. */
function roomsNow(): Polygon[] {
  const cell = state.scene.map.grid.cellWidth;
  return enclosedAreas(allWallLines(state.scene.mapAside), (l) => wallThickness(l, cell), cell * cell);
}

/** The walls the rooms' shapes were last worked out for (the list itself: it is another one once a wall changed). */
let roomsSynced: { lines: unknown; cell: number } | null = null;

/**
 * Rooms follow their walls (DC-190): the shape of every area that is a room is what the walls close
 * round its anchor now – nothing while they close nothing there or the room is switched off. Worked
 * out when the walls of the storey shown changed, whatever changed them (a tool, a dragged point, an
 * undo), while the map is edited; `rooms`: the places closed now, if already known.
 */
export function syncRooms(rooms?: Polygon[]): void {
  if (state.layer !== 'map' || !state.scene.zones.some((z) => z.room)) return;
  const cell = state.scene.map.grid.cellWidth;
  const closed = rooms ?? enclosedAreas(allWallLines(state.scene.mapAside), (l) => wallThickness(l, cell), cell * cell);
  const shapes = roomShapes(closed, state.scene.zones);
  let changed = false;
  const zones = state.scene.zones.map((z) => {
    const shape = shapes.get(z.id);
    if (!shape || areasKey(shape) === areasKey(z.shape)) return z;
    changed = true;
    return { ...z, shape };
  });
  if (changed) state.scene.zones = zones;
  roomsSynced = { lines: allWallLines(state.scene.mapAside), cell };
}

/** Before a change is told: rooms take the shape of walls that changed since they were last worked out. */
function roomsFollowWalls(): void {
  if (state.layer !== 'map') return;
  const lines = allWallLines(state.scene.mapAside);
  const cell = state.scene.map.grid.cellWidth;
  if (roomsSynced && roomsSynced.lines === lines && roomsSynced.cell === cell) return;
  if (!state.scene.zones.some((z) => z.room)) {
    roomsSynced = { lines, cell };
    return;
  }
  syncRooms();
}

/** Switches a room off – it is no area then, whatever its walls close – or on again (one step to undo). */
export function setRoomActive(id: string, on: boolean): void {
  const z = state.scene.zones.find((x) => x.id === id);
  if (!z?.room || state.layer !== 'map' || !z.room.off === on) return;
  checkpoint();
  const { off: _off, ...anchor } = z.room;
  state.scene.zones = state.scene.zones.map((x) => (x.id === id ? { ...x, room: on ? anchor : { ...anchor, off: true } } : x));
  syncRooms();
  recomputeVision();
  emit();
}


/** Whether the view goes to the storey a rise was drawn onto (E-114; kept on this device). */
export function setStepFollows(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STEP_FOLLOWS_KEY, on ? 'on' : 'off');
  } catch {
    // Not kept is no loss: it holds for this session.
  }
  state.stepFollows = on;
  emit();
}

/** Whether what is dug on the storey below shows as a dashed outline in the Map Forge; kept on this device. */
export function setCaveBelowGuide(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CAVE_BELOW_GUIDE_KEY, on ? 'on' : 'off');
  } catch {
    // Not kept is no loss: it holds for this session.
  }
  state.caveBelowGuide = on;
  emit();
}

/** The hint over the map folded away or shown; kept on this device. */
export function setHintFolded(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(HINT_FOLDED_KEY, on ? 'on' : 'off');
  } catch {
    // Not kept is no loss: it holds for this session.
  }
  state.hintFolded = on;
  emit();
}

function readDrawGuide(): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(DRAW_GUIDE_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** Shows or hides the dashed guide while drawing walls and paths (kept on this device). */
export function setDrawGuide(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DRAW_GUIDE_KEY, on ? 'on' : 'off');
  } catch {
    // Not kept is no loss: it holds for this session.
  }
  state.drawGuide = on;
  emit();
}

export function toggleDmFog(): void {
  state.dmFogHidden = !state.dmFogHidden;
  emit();
}

/* ---------- Scene edits ---------- */

/** The fog as last remembered on the way, and from which of its remembered areas on the way so far is kept. */
let way: { fog: LevelFog; from: number } | null = null;
/**
 * Recomputes token sight. What players see becomes memory fog once they leave it: on the way next to
 * the explored map (`rememberOnTheWay`), made one with it for a final position.
 */
const NO_LIGHTS: readonly LitSource[] = Object.freeze([]);
let visionCost = 0;
let visionAt = 0;

export function recomputeVision(final = true): void {
  // While dragging, a slow computation (many masks) runs less often; the final position always.
  if (!final && Date.now() - visionAt < visionCost * 2) return;
  // The cave's edge as walls (DC-155), for the scene shown; its mask not read yet (or unreadable): no
  // sight at all, nothing remembered – never a look behind the rock.
  const caved = withCave(state.scene, state.mapFile);
  if (!caved) {
    state.vision = [];
    state.visible = [];
    state.lights = [];
    state.lightsBelow = NO_LIGHTS;
    state.fogQuick = true;
    return;
  }
  if (caved !== state.scene) state.scene = caved;
  const started = performance.now();
  const extras = sightExtras(state.scene, shownLightsOn);
  const seen = withAssetDoors(state.scene);
  state.vision = sightFrom(seen, extras);
  state.visible = visiblePolygons(state.vision);
  state.lights = litSources(seen, extras);
  state.lightsBelow = extras.below ?? NO_LIGHTS;
  visionCost = performance.now() - started;
  visionAt = Date.now();
  if (state.layer === 'map') {
    // The map being edited: what the test figure sees (DC-196) is remembered apart – the map's start fog stays as the DM set it.
    if (state.testToken && state.visible.length) {
      try {
        testSeen = uniteAreas(testSeen, state.visible);
      } catch {
        // Not remembered this once.
      }
    }
  } else if (final) {
    // What was seen on the way and is seen now, looking down: explored on the storeys below too.
    const seenOnTheWay = way && way.fog === state.scene.fog ? [...state.scene.fog.remembered.slice(way.from), ...state.visible] : state.visible;
    rememberBelow(seenOnTheWay);
    rememberUpTheWays(seenOnTheWay);
    state.scene.fog = rememberSeen(state.scene.fog, state.visible);
    way = null;
  } else {
    // On the way the explored map stays as it is; only the way so far grows (DC-184).
    const from = way && way.fog === state.scene.fog ? way.from : state.scene.fog.remembered.length;
    const fog = rememberOnTheWay(state.scene.fog, state.visible, from);
    state.scene.fog = fog;
    way = { fog, from };
  }
  state.fogQuick = true;
}

/** By an asset's extras: the same with what follows from the storeys, while those parts are the same. */
const extrasMade = new WeakMap<VisionExtras, { brink: unknown; more: unknown; below: unknown; extras: VisionExtras }>();
const NO_EXTRAS: VisionExtras = Object.freeze({});
/** By the lights of another storey and where one sees or it shines through: what of them falls there. */
const fallingLight = new WeakMap<readonly LitSource[], { open: readonly Polygon[]; lights: LitSource[] }>();
/** The lights below as last put together, by the parts they are made of. */
let lightsBelow: { parts: readonly LitSource[][]; all: LitSource[] } = { parts: [], all: [] };

/** `from` within `open`, the same list while both are the same; a light whose clipping fails is left out: darker, never brighter. */
function lightWithin(from: readonly LitSource[], open: readonly Polygon[]): LitSource[] {
  let had = fallingLight.get(from);
  if (!had || had.open !== open) {
    const lights: LitSource[] = [];
    for (const l of open.length ? from : []) {
      try {
        const area = intersectAreas(l.area, open);
        if (area.length) lights.push({ ...l, area });
      } catch {
        // Left out.
      }
    }
    had = { open, lights };
    fallingLight.set(from, had);
  }
  return had.lights;
}

/**
 * What sight and light on `scene` need beyond its walls: its assets' masks and lights (`assetExtras`),
 * the edges its lights shine down over – the edge throws a shadow as it hides from the eye – and, with
 * `lightsOn` (the lights that are on on another storey, by its id), the light of the storey above that
 * falls on this one where that storey is open, and the light of the storeys below where one sees down
 * to them: a fire down there is seen from above (DM 2026-12-05). The same object while nothing changed.
 */
function sightExtras(scene: Scene, lightsOn?: (storey: string) => readonly LitSource[] | null): VisionExtras {
  const base = assetExtras(scene);
  const brink = brinkOf(scene.mapAside, scene.map.grid, scene.map);
  let more: LitSource[] | undefined;
  let below: LitSource[] | undefined;
  const aside = scene.mapAside;
  const dark = !!aside && !!lightsOn && scene.ambient !== 'lit';
  const upper = dark ? aside.storeys[aside.storeys.findIndex((s) => s.id === aside.storey) + 1] : undefined;
  const from = upper ? lightsOn!(upper.id) : null;
  if (upper && from?.length) {
    const fallen = lightWithin(from, openLook({ ...aside!, storey: upper.id }, scene.map.grid, scene.map).areas);
    if (fallen.length) more = fallen;
  }
  if (dark && brink) {
    const parts = brink.drops.map((d) => lightWithin(lightsOn!(d.storey) ?? [], d.through)).filter((l) => l.length);
    if (parts.length !== lightsBelow.parts.length || parts.some((l, i) => l !== lightsBelow.parts[i])) lightsBelow = { parts, all: parts.flat() };
    if (lightsBelow.all.length) below = lightsBelow.all;
  }
  if (!brink && !more) return base;
  const key = Object.keys(base).length ? base : NO_EXTRAS;
  const made = extrasMade.get(key);
  if (made && made.brink === brink && made.more === more && made.below === below) return made.extras;
  const extras: VisionExtras = { ...base, ...(brink ? { shade: (area: Polygon[], at: Point) => sightInTheOpen(sightOverEdges(area, at, brink), at, brink) } : {}), ...(more ? { more } : {}), ...(below ? { below } : {}) };
  extrasMade.set(key, { brink, more, below, extras });
  return extras;
}

/** The lights on the other storeys of the map shown, as last worked out for the documents they follow from. */
const lightsOnStorey = new Map<string, { deps: readonly unknown[]; lights: readonly LitSource[] | null }>();

/** The lights that are on on storey `id` of the map shown, each with what it lights there; null: not known (its cave not read yet). */
function shownLightsOn(id: string): readonly LitSource[] | null {
  const deps = [state.scene.mapAside, state.scene.sceneAside, state.layer, caveVersion(), state.assetInfo];
  const had = lightsOnStorey.get(id);
  if (had && had.deps.every((d, i) => d === deps[i])) return had.lights;
  const lights = asStorey(id, () => {
    const caved = withCave(state.scene, state.mapFile);
    return caved ? litSources(withAssetDoors(caved), sightExtras(caved)) : null;
  });
  lightsOnStorey.set(id, { deps, lights });
  return lights;
}

/**
 * What the player characters of `scene` see: line of sight, light and darkvision (`updateVision`), and
 * – looking down from higher ground – only what the edge does not hide; standing where the storey is
 * open, in a hollow, nothing beyond the edges round it (DM 2026-12-05).
 */
function sightFrom(scene: Scene, extras: VisionExtras): ViewerVision[] {
  const vision = updateVision(scene, extras);
  const brink = brinkOf(scene.mapAside, scene.map.grid, scene.map);
  if (!brink) return vision;
  return vision.map((v) => {
    const sight = sightInTheOpen(sightOverEdges(v.sight, v.origin, brink), v.origin, brink);
    return sight === v.sight ? v : { ...v, sight };
  });
}

/** `seen` on the storey shown is explored on the storeys below as well, where one sees down to them (DM 2026-12-05). */
function rememberBelow(seen: readonly Polygon[]): void {
  const aside = state.scene.sceneAside;
  const brink = brinkOf(state.scene.mapAside, state.scene.map.grid, state.scene.map);
  if (!aside || !brink || !seen.length) return;
  const fogs = { ...aside.fogs };
  let changed = false;
  for (const drop of brink.drops) {
    try {
      // Not under a roof down there: from above one sees the roof, not the rooms.
      const lower = state.scene.mapAside?.storeys.find((x) => x.id === drop.storey);
      const roofed = (lower?.roofs ?? []).filter((r) => state.scene.roofsOpen[r.id] !== true).flatMap((r) => roofFootprint(r, lower!.buildings));
      const down = intersectAreas(seen, drop.through);
      const part = roofed.length && down.length ? subtractAreas(down, roofed) : down;
      if (!part.length) continue;
      fogs[drop.storey] = rememberSeen(fogs[drop.storey] ?? hideAll(), part);
      changed = true;
    } catch {
      // Not remembered below this once.
    }
  }
  if (changed) state.scene.sceneAside = { ...aside, fogs };
}

/** By what is seen on a storey: what of it lies on the ground above, for as long as that ground is the same. */
const upTheWays = new WeakMap<readonly Polygon[], { land: unknown; seen: Polygon[] }>();

/**
 * What of `seen` on the storey `scene` shows lies on the ground of the storey above (DC-206): up a ramp
 * or stairs – where the edge is open – one sees onto the rise. Nothing while that ground has no such
 * way: its edge blocks all round. A failure of the clipping library: nothing.
 */
function seenUpTheWays(scene: Scene, seen: readonly Polygon[]): { storey: string; seen: Polygon[] } | null {
  const aside = scene.mapAside;
  const upper = aside ? aside.storeys[aside.storeys.findIndex((s) => s.id === aside.storey) + 1] : undefined;
  if (!upper?.land?.some((l) => (l.ways ?? []).some(opensSight)) || !seen.length) return null;
  const had = upTheWays.get(seen);
  if (had && had.land === upper.land) return { storey: upper.id, seen: had.seen };
  let on: Polygon[] = [];
  try {
    on = intersectAreas(seen, upper.land.flatMap((l) => l.shape));
  } catch {
    on = [];
  }
  upTheWays.set(seen, { land: upper.land, seen: on });
  return { storey: upper.id, seen: on };
}

/** What is seen up a ramp or stairs is explored on the storey above (DC-206). */
function rememberUpTheWays(seen: readonly Polygon[]): void {
  const aside = state.scene.sceneAside;
  const up = seenUpTheWays(state.scene, seen);
  if (!aside || !up?.seen.length) return;
  state.scene.sceneAside = { ...aside, fogs: { ...aside.fogs, [up.storey]: rememberSeen(aside.fogs[up.storey] ?? hideAll(), up.seen) } };
}

/**
 * The fog of `scene` as its storey shows it: its own, and – where one sees down – what is explored on
 * the storeys below (DM 2026-12-05). Worked out for showing, never stored.
 */
export function fogShown(scene: Scene, own: LevelFog = scene.fog): LevelFog {
  const fogs = scene.sceneAside?.fogs;
  const brink = fogs ? brinkOf(scene.mapAside, scene.map.grid, scene.map) : null;
  return brink ? fogWithBelow(own, brink.drops.map((d) => ({ fog: fogs![d.storey], through: d.through }))) : own;
}

export function snapPoint(p: Point): Point {
  return state.snap ? snapToCell(state.scene.map.grid, p) : p;
}

export function moveToken(id: string, p: Point, final: boolean): void {
  const t = state.scene.tokens.find((x) => x.id === id);
  if (!t) return;
  const scene = state.scene;
  const q = final ? snapPoint(p) : p;
  t.x = q.x;
  t.y = q.y;
  if (t.kind === 'pc') recomputeVision(final);
  // A character that stepped into or out of a house with an interior (E-29).
  if (final && t.kind === 'pc') applyInteriorTriggers();
  // Onto a transition (DC-160): asked whether it takes it.
  if (final && state.layer !== 'map') askTransition(t);
  // On its way, nothing but where it stands and what is seen changed (the scene with its cave's walls: another one).
  emit(final || state.scene !== scene ? undefined : 'move');
}

/** A figure let go on a transition of the storey shown: the DM is asked whether it takes it (DC-160). */
function askTransition(t: Token): void {
  const cell = state.scene.map.grid.cellWidth;
  const on = transitionsOf(state.scene.mapAside).find((x) => Math.hypot(x.x - t.x, x.y - t.y) < cell * 0.5);
  if (!on) {
    if (!askWay(t)) askDrop(t);
    return;
  }
  const name = state.scene.mapAside?.storeys.find((s) => s.id === on.to)?.name ?? on.to;
  state.transitionAsk = { tokenId: t.id, transitionId: on.id, name, storey: on.to };
}

/** A figure let go on a ramp, stairs or a ladder (DC-206): the DM is asked whether it takes it. False: on none. */
function askWay(t: Token): boolean {
  const aside = state.scene.mapAside;
  if (!aside) return false;
  const cell = state.scene.map.grid.cellWidth;
  const on = waysOn(aside.storeys, aside.storeys.findIndex((s) => s.id === aside.storey), cell).find((w) => Math.hypot(w.way.x - t.x, w.way.y - t.y) < Math.max(0.75, w.way.width / 2) * cell);
  if (!on) return false;
  const name = aside.storeys.find((s) => s.id === on.to)?.name ?? on.to;
  state.transitionAsk = { tokenId: t.id, transitionId: '', name, storey: on.to, way: { kind: on.way.kind, landing: on.landing } };
  return true;
}

/** The figures the DM left standing over an edge, until they stand on ground again. */
const staysOverEdge = new Set<string>();

/**
 * A figure let go where the storey shown has no ground (DM 2026-12-05): it stands over the edge – the DM
 * is asked whether it goes down to the storey whose ground lies there, as far down as one sees.
 */
function askDrop(t: Token): void {
  const brink = brinkOf(state.scene.mapAside, state.scene.map.grid, state.scene.map);
  if (!brink || isInside(brink.solid, [t.x, t.y])) {
    staysOverEdge.delete(t.id);
    return;
  }
  // Asked once: a figure the DM left there is not asked about with every step in the hollow.
  if (staysOverEdge.has(t.id)) return;
  const drop = brink.drops.filter((d) => isInside(d.through, [t.x, t.y])).at(-1);
  if (!drop) return;
  const name = state.scene.mapAside?.storeys.find((s) => s.id === drop.storey)?.name ?? drop.storey;
  state.transitionAsk = { tokenId: t.id, transitionId: '', name, storey: drop.storey, dropFt: drop.depthFt };
}

/**
 * The answer to "take the transition?": yes puts the figure at its other end, on the other storey – over
 * an edge, down where it stands.
 */
export function answerTransitionAsk(yes: boolean): void {
  const ask = state.transitionAsk;
  state.transitionAsk = null;
  if (yes && ask?.way) {
    moveTokenToStorey(ask.tokenId, ask.storey, snapPoint(ask.way.landing));
    emit();
    return;
  }
  if (!yes && ask?.dropFt !== undefined) staysOverEdge.add(ask.tokenId);
  if (yes && ask?.dropFt !== undefined) {
    const name = state.scene.tokens.find((x) => x.id === ask.tokenId)?.name ?? '';
    moveTokenToStorey(ask.tokenId, ask.storey);
    // Falling (2024 rules): 1d6 bludgeoning damage per 10 feet, 20d6 at most – rolled and logged, applied by the DM.
    const dice = Math.min(20, Math.floor(ask.dropFt / 10));
    const rolled = dice > 0 ? roll(`${String(dice)}d6`) : null;
    if (rolled) log('log.fall', { token: name, feet: ask.dropFt, dice, total: rolled.total });
    else log('log.drop', { token: name, feet: ask.dropFt });
  }
  else if (yes && ask) {
    const at = transitionsOf(state.scene.mapAside).find((x) => x.id === ask.transitionId);
    const end = at ? transitionEnd(state.scene.mapAside, at) : null;
    if (end) moveTokenToStorey(ask.tokenId, ask.storey, { x: end.x, y: end.y });
  }
  emit();
}

/**
 * What the player characters standing on `storey` – not the one shown – see there is explored on it
 * (DM 2026-12-05): a figure that climbed up or fell down looks around where it arrives, without the DM
 * showing that storey. A storey whose cave is not read yet: nothing, until it is shown.
 */
function lookAroundOn(storey: string): void {
  if (state.layer !== 'scene') return;
  const seen = asStorey(storey, () => {
    const caved = withCave(state.scene, state.mapFile);
    return caved ? visiblePolygons(sightFrom(withAssetDoors(caved), assetExtras(caved))) : [];
  });
  const aside = state.scene.sceneAside;
  if (!aside || !seen?.length) return;
  state.scene.sceneAside = { ...aside, fogs: { ...aside.fogs, [storey]: rememberSeen(aside.fogs[storey] ?? hideAll(), seen) } };
}

/**
 * The figures of `scene` that stand on another storey than the one shown (DM 2026-12-05) – the DM sees
 * them all, wherever he looks – and whether each stands higher up (drawn over the ceilings then).
 */
export function figuresElsewhere(scene: Scene): { token: Token; above: boolean }[] {
  const aside = scene.mapAside;
  const kept = state.layer === 'start' ? scene.sceneAside?.startTokens : scene.sceneAside?.tokens;
  if (!aside || !kept?.length) return [];
  const index = (id: string | undefined) => Math.max(0, aside.storeys.findIndex((s) => s.id === id));
  const shown = index(aside.storey);
  return kept.filter((t) => index(t.storey) !== shown).map((token) => ({ token, above: index(token.storey) > shown }));
}

/**
 * Figure `tokenId` (of the storey shown) put on storey `storey` (DC-160) – where it stands, or at
 * `at` (a transition's other end) – one undo step.
 */
export function moveTokenToStorey(tokenId: string, storey: string, at?: Point): void {
  const aside = state.scene.sceneAside;
  const t = state.scene.tokens.find((x) => x.id === tokenId);
  const shown = state.scene.mapAside?.storey;
  if (!aside || !t || storey === shown || !state.scene.mapAside?.storeys.some((x) => x.id === storey)) return;
  checkpoint('storeys.tokenStep');
  const moved = { ...t, ...(at ? { x: at.x, y: at.y } : {}), storey };
  const start = state.layer === 'start';
  state.scene = {
    ...state.scene,
    tokens: state.scene.tokens.filter((x) => x.id !== tokenId),
    sceneAside: start ? { ...aside, startTokens: [...(aside.startTokens ?? []), moved] } : { ...aside, tokens: [...aside.tokens, moved] },
  };
  if (state.selectedTokenId === tokenId) state.selectedTokenId = null;
  recomputeVision();
  if (!start && moved.kind === 'pc') lookAroundOn(storey);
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
  // A door kept aside (DC-149): its state in the scene, the map's start state until switched.
  const opening = (state.scene.mapAside?.openings ?? []).find((o) => o.id === id);
  if (opening) {
    if (opening.kind !== 'door' && opening.kind !== 'secret-door') return;
    checkpoint();
    const open = !(state.scene.openingsOpen[id] ?? opening.open ?? false);
    state.scene.openingsOpen = { ...state.scene.openingsOpen, [id]: open };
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

/**
 * The wall tool's options (E-102, DC-148), as Dungeondraft's: kept while the tool is not in use. `style`
 * a wall texture, `'sight'` a sight line without a picture, null the first wall texture of the library
 * (DM 2026-11-30: new walls always with a texture); `thickness` in cells; `align` where the wall lies
 * to the line drawn.
 */
export interface WallOptions {
  style: string | null;
  thickness: number;
  align: 'left' | 'center' | 'right';
  color: string | null;
  shadow: boolean;
  /** How high a new wall is, in feet (DC-191): its shadow is cast that far away from the sun; 0: a plain shadow all round. */
  height: number;
  rounded: boolean;
  order: 'over' | 'under';
  /** Blocks sight (E-102: every wall does unless switched off). */
  sight: boolean;
}

/**
 * The wall being drawn: its points (`bend` bows the section after a point); with Ctrl, the wall it
 * continues – its points come first (`kept` of them, never taken back), turned round if it was
 * continued from its start (`reversed`: turned back when saved, so its left stays its left).
 */
export interface WallDraft {
  /** What is drawn: a wall, or a path (DC-156: drawn as walls are). */
  target: 'wall' | 'path';
  points: WallLine['points'];
  continues: string | null;
  kept: number;
  reversed: boolean;
}

/** No pattern or wall drawn as a line is chosen any more (DC-150): another selection, layer or scene. */
function dropShapeSelection(): void {
  state.shapeSelection = null;
  state.shapeMore = [];
  state.shapePoint = null;
}

type SelectionKind = 'shape' | 'walls' | 'asset' | 'light' | 'sound' | 'zone' | 'none';

/** One kind of selection at a time (E-110: the Properties show only what is chosen): the others end. */
function selectOnly(keep: SelectionKind): void {
  state.chosenMixed = [];
  if (keep !== 'shape') dropShapeSelection();
  if (keep !== 'walls') {
    state.selectedWallIds = [];
    state.wallJoint = null;
  }
  if (keep !== 'asset') {
    state.selectedAssetId = null;
    state.assetMore = [];
  }
  if (keep !== 'light') state.selectedLightId = null;
  if (keep !== 'sound') state.selectedSoundId = null;
  if (keep !== 'zone') state.selectedZoneId = null;
}

/** Whether the Map Forge edits the map now: only then hidden and locked (E-110) count. */
export function editingMap(): boolean {
  return state.ws === 'forge' && state.layer === 'map';
}

/** Whether `x` can be chosen: always, except hidden or locked in the editor while the map is edited (E-110). */
export function pickable(x: { editorHidden?: boolean; locked?: boolean } | null | undefined): boolean {
  return !editingMap() || !x || (!x.editorHidden && !x.locked);
}

/** Nothing chosen any more (E-110: the Properties show the map). */
export function chooseNothing(): void {
  selectOnly('none');
  emit();
}

/**
 * A pattern, wall line, opening, path, building, water, roof, transition or area chosen with
 * "Auswählen"; everything else chosen ends (Shift adds through `chooseRefs`, DC-150).
 */
export function selectShape(sel: NonNullable<typeof state.shapeSelection>): void {
  state.shapePoint = null;
  selectOnly(sel.kind === 'zone' ? 'zone' : 'shape');
  state.shapeSelection = sel;
  state.shapeMore = [];
}

/** Whether the element `id` of `kind` is on the storey shown (after an undo it may be gone). */
function elementThere(kind: BrowserKind, id: string): boolean {
  const aside = state.scene.mapAside;
  const shown = aside?.storeys.find((x) => x.id === aside.storey);
  const sc = state.scene;
  const lists: Record<BrowserKind, readonly { id: string }[] | undefined> = {
    pattern: shown?.patterns, wall: aside?.walls, zone: sc.zones, path: aside?.paths, building: shown?.buildings, water: shown?.waters,
    roof: shown?.roofs, transition: shown?.transitions, material: shown?.materials, land: shown?.land, opening: aside?.openings, asset: sc.map.assets, light: sc.lights, sound: sc.sounds,
  };
  return !!lists[kind]?.some((x) => x.id === id);
}

/**
 * After undo/redo: the pattern or wall chosen stays chosen if it is still there; its point does not
 * (the step may have moved, added or removed points – the same number may now be another point).
 */
function keepShapeSelectionValid(): void {
  const sel = state.shapeSelection;
  state.shapePoint = null;
  state.wallJoint = null;
  // A mixed choice (DC-150) keeps what is still there.
  state.chosenMixed = state.chosenMixed.filter((r) => elementThere(r.kind, r.id));
  if (!sel) return;
  // A piece of the cave is what the mask showed when it was lifted: after an undo it is let go.
  if (sel.kind === 'cave') {
    dropShapeSelection();
    return;
  }
  const kind = sel.kind;
  const there = (id: string) => elementThere(kind, id);
  if (!there(sel.id)) dropShapeSelection();
  else state.shapeMore = state.shapeMore.filter((id) => there(id));
}

/** A different scene or layer is shown: running Map Forge commands and the wall selection end. */
function clearWallEditing(): void {
  state.chosenMixed = [];
  state.wallCommand = null;
  state.selectedWallIds = [];
  state.wallJoint = null;
  state.selectedAssetId = null;
  dropShapeSelection();
  state.calibration = null;
}

/* ---------------------------------------------------------------- selection, copy and paste (E-96, E-99) */

export interface PasteCommand {
  rotation: 0 | 90 | 180 | 270;
  flip: boolean;
}

/**
 * Elements copied whole from "Auswählen" (DC-150), in cells relative to the anchor; an opening on a wall
 * keeps its wall's id (and its place along it), a roof its building's.
 */
interface ClipElements {
  readonly walls: readonly WallLine[];
  readonly openings: readonly Opening[];
  readonly paths: readonly PathLine[];
  readonly patterns: readonly Pattern[];
  readonly materials: readonly Material[];
  readonly waters: readonly Water[];
  readonly buildings: readonly Building[];
  readonly roofs: readonly Roof[];
}

/** A thing copied: positions and lengths in cells relative to the anchor (a cell corner). */
interface Clip {
  /** The selection's outline (cells relative to the anchor), for the ghost. */
  readonly outline: readonly Point[][];
  readonly assets: readonly MapAssetPlacement[];
  readonly lights: readonly LightSource[];
  readonly sounds: readonly SoundSource[];
  readonly zones: readonly Zone[];
  readonly walls: readonly Wall[];
  readonly elements?: ClipElements;
}

/** A copy is a new element: not hidden, locked or named in the editor as the original (E-110); an area keeps its own name. */
function plainCopy<T extends object>(x: T, keepName = false): T {
  const { name, editorHidden: _hidden, locked: _locked, ...rest } = x as T & { name?: string; editorHidden?: boolean; locked?: boolean };
  return (keepName && name !== undefined ? { ...rest, name } : rest) as T;
}

/**
 * Copies the elements `refs` chosen with "Auswählen" whole (DC-150), anchored at the cell corner at the
 * top left of `bounds`: a wall with the openings on it, a building with its roofs. Transitions stay (they
 * lead to another storey). The refs copied; none: the clipboard stays as it was.
 */
export function copyElements<R extends { kind: string; id: string }>(refs: readonly R[], bounds: { x0: number; y0: number; x1: number; y1: number }): R[] {
  if (!refs.length || state.layer !== 'map') return [];
  const sc = state.scene;
  const grid = sc.map.grid;
  const outline = [rectPolygon(bounds.x0, bounds.y0, bounds.x1, bounds.y1)];
  const anchor = anchorOf(outline, grid);
  const rel = (p: Point): Point => {
    const c = toCellSpace(grid, p);
    return { x: c.x - anchor.x, y: c.y - anchor.y };
  };
  const m = affineOf(rel);
  const chosen = (kind: string) => {
    const ids = new Set(refs.filter((r) => r.kind === kind).map((r) => r.id));
    return (x: { id: string }) => ids.has(x.id);
  };
  const aside = sc.mapAside;
  const buildings = buildingsOf(aside).filter(chosen('building'));
  const walls = (aside?.walls ?? []).filter(chosen('wall'));
  const lines = new Set([...walls, ...buildingsWallLines(buildings)].map((w) => w.id));
  const built = new Set(buildings.map((b) => b.id));
  const area = <T extends { shape: Polygon[] }>(x: T): T => plainCopy({ ...x, shape: transformShape(x.shape, m) });
  const at = <T extends Point>(x: T): T => plainCopy({ ...x, ...rel(x) });
  const clip: Clip = {
    outline: outline.map((poly) => poly.outer.map(([x, y]) => rel({ x, y }))),
    assets: sc.map.assets.filter(chosen('asset')).map(at),
    lights: sc.lights.filter(chosen('light')).map(at),
    sounds: sc.sounds.filter(chosen('sound')).map(at),
    zones: sc.zones.filter(chosen('zone')).map((z) => plainCopy({ ...z, shape: transformShape(z.shape, m) }, true)),
    walls: [],
    elements: {
      walls: walls.map((w) => plainCopy({ ...w, points: transformLinePoints(w.points, m) })),
      // An opening on a wall copied comes along; a free one when chosen.
      openings: (aside?.openings ?? []).filter((o) => (o.wall !== undefined ? lines.has(o.wall) : chosen('opening')(o))).map((o) => plainCopy(o.from && o.to ? { ...o, from: rel(o.from), to: rel(o.to) } : o)),
      paths: (aside?.paths ?? []).filter(chosen('path')).map((x) => plainCopy({ ...x, points: transformLinePoints(x.points, m) })),
      patterns: patternsOf(aside).filter(chosen('pattern')).map(area),
      materials: materialsOf(aside).filter(chosen('material')).map(area),
      waters: (aside?.storeys.find((st) => st.id === aside.storey)?.waters ?? []).filter(chosen('water')).map(area),
      buildings: buildings.map(area),
      // A roof on a building copied comes along; one of its own when chosen.
      roofs: roofsOf(aside).filter((r) => (r.building !== undefined ? built.has(r.building) : chosen('roof')(r) && !!r.shape)).map((r) => plainCopy(r.shape ? { ...r, shape: transformShape(r.shape, m) } : r)),
    },
  };
  // What of the choice is in the copy (ids are kept until pasted): a cut takes only that away.
  const e = clip.elements!;
  const inClip: Record<string, readonly { id: string }[]> = {
    wall: e.walls, opening: e.openings, path: e.paths, pattern: e.patterns, material: e.materials, water: e.waters, building: e.buildings, roof: e.roofs,
    asset: clip.assets, light: clip.lights, sound: clip.sounds, zone: clip.zones,
  };
  const copied = refs.filter((r) => inClip[r.kind]?.some((x) => x.id === r.id));
  if (!copied.length) return [];
  clipboard = clip;
  emit();
  return copied;
}

/**
 * The elements copied whole, put down by `m` (DC-150) with new ids: openings follow their walls, roofs
 * their buildings. Mirrored, a wall lies on the other side of its line, a door opens the other way, a
 * cliff's high side stays on its left (its line reversed) and an opening on a building measures its place
 * the other way round.
 */
function pasteElements(el: ClipElements, m: Affine, ids: (prefix: string) => string): void {
  const flip = mirrors(m);
  const renamed = new Map<string, string>();
  const fresh = (old: string, prefix: string) => {
    const id = ids(prefix);
    renamed.set(old, id);
    return id;
  };
  const side = (a: WallLine['align']) => (flip && a === 'left' ? 'right' : flip && a === 'right' ? 'left' : a);
  const walls = el.walls.map((w) => {
    const align = side(w.align);
    return { ...w, id: fresh(w.id, 'wall'), points: transformLinePoints(w.points, m), ...(align ? { align } : {}) };
  });
  const buildings = el.buildings.map((b) => ({ ...transformBuilding(b, m), id: fresh(b.id, 'building') }));
  const cell = state.scene.map.grid.cellWidth;
  const ringLength = new Map(buildingsWallLines(buildings).map((w) => [w.id, lineLength(wallMiddle(w, wallThickness(w, cell)))]));
  const openings = el.openings.map((o) => {
    const id = ids('opening');
    const turned = flip ? { flipped: !o.flipped } : {};
    if (o.wall === undefined) return { ...o, id, ...turned, ...(o.from && o.to ? { from: applyAffine(m, o.from), to: applyAffine(m, o.to) } : {}) };
    const cut = o.wall.indexOf('~');
    // On a building's wall: `<building>~<ring>`.
    const wall = cut > 0 ? `${renamed.get(o.wall.slice(0, cut)) ?? o.wall.slice(0, cut)}${o.wall.slice(cut)}` : (renamed.get(o.wall) ?? o.wall);
    const len = ringLength.get(wall);
    const along = flip && len !== undefined && o.at !== undefined ? { at: (len - o.at + len) % len } : {};
    return { ...o, id, wall, ...turned, ...along };
  });
  const paths = el.paths.map((x) => {
    const points = transformLinePoints(x.points, m);
    return { ...x, id: ids('path'), points: flip && x.kind === 'cliff' ? reversedLine(points, !!x.closed) : points };
  });
  const area = <T extends { id: string; shape: Polygon[] }>(prefix: string) => (x: T): T => ({ ...x, id: ids(prefix), shape: transformShape(x.shape, m) });
  const turned = <T extends { id: string; shape: Polygon[]; rotation: number }>(prefix: string) => (x: T): T => ({ ...area<T>(prefix)(x), rotation: mappedAngle(m, x.rotation) });
  const roofs = el.roofs.map((r) => ({
    ...r,
    id: ids('roof'),
    ...(r.building !== undefined ? { building: renamed.get(r.building) ?? r.building } : {}),
    ...(r.shape ? { shape: transformShape(r.shape, m) } : {}),
    ridge: mappedAngle(m, r.ridge) % 180,
  }));
  let aside = state.scene.mapAside;
  aside = withLineWalls(aside, [...(aside?.walls ?? []), ...walls]);
  aside = withBuildings(aside, [...buildingsOf(aside), ...buildings]);
  aside = withOpenings(aside, [...aside.openings, ...openings]);
  aside = withPaths(aside, [...aside.paths, ...paths]);
  aside = withPatterns(aside, [...patternsOf(aside), ...el.patterns.map(turned<Pattern>('pattern'))]);
  aside = withMaterials(aside, [...materialsOf(aside), ...el.materials.map(turned<Material>('material'))]);
  aside = withWaters(aside, [...(aside.storeys.find((st) => st.id === aside!.storey)?.waters ?? []), ...el.waters.map(area<Water>('water'))]);
  aside = withRoofs(aside, [...roofsOf(aside), ...roofs]);
  state.scene = { ...state.scene, mapAside: aside };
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

/** The area selected on the map shown (map px); none: nothing selected. */
export function selectionNow(): readonly Polygon[] | null {
  const s = state.selection;
  return s && s.mapFile === state.mapFile && s.shape.length ? s.shape : null;
}

/** An area drawn with "Auswahl" (map px): it takes the selection's place, or is added (Shift) or taken away (Alt). */
export function selectArea(shape: readonly Polygon[], mode: 'replace' | 'add' | 'subtract'): void {
  const next = combineSelection(selectionNow() ?? [], shape, mode);
  state.selection = next.length ? { mapFile: state.mapFile, shape: next } : null;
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

const toXY = (p: Point): [number, number] => [p.x, p.y];

/**
 * Copies what lies in the selection (E-96): walls and areas cut at its edge, the rest by its
 * anchor. True if something was selected.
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
  const anchor = anchorOf(shape, grid);
  const rel = (p: Point): Point => {
    const c = toCellSpace(grid, p);
    return { x: c.x - anchor.x, y: c.y - anchor.y };
  };
  // Hidden or locked in the editor (E-110): not taken along.
  const inside = (p: Point & { editorHidden?: boolean; locked?: boolean }) => !sparedByTools(p) && isInside(shape, [p.x, p.y]);
  // A copy is a new element: not hidden, locked or named in the editor as the original (E-110).
  const plain = <T extends object>(x: T, keepName = false): T => {
    const { name, editorHidden: _hidden, locked: _locked, ...rest } = x as T & { name?: string; editorHidden?: boolean; locked?: boolean };
    return (keepName && name !== undefined ? { ...rest, name } : rest) as T;
  };
  const anchored = <T extends { x: number; y: number }>(list: readonly T[] | undefined) => (list ?? []).filter(inside).map((x) => plain({ ...x, ...rel(x) }));
  const zones = sc.zones.filter((z) => !sparedByTools(z)).flatMap((z) => {
    const part = fromClip(intersection(asGeom(z.shape), asGeom(shape)));
    // An area keeps its name (its own, not an editor one).
    return part.length ? [{ ...plain(z, true), shape: part.map((poly) => ({ outer: poly.outer.map(([x, y]) => toXY(rel({ x, y }))), holes: poly.holes.map((h) => h.map(([x, y]) => toXY(rel({ x, y })))) })) }] : [];
  });
  const walls = sc.walls.flatMap((w) => segmentPiecesIn({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }, shape).map(([p1, p2], i) => {
    const a = rel(p1);
    const b = rel(p2);
    return { ...w, id: `${w.id}~${i}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  }));
  clipboard = {
    outline: shape.map((poly) => poly.outer.map(([x, y]) => rel({ x, y }))),
    assets: anchored(sc.map.assets),
    lights: anchored(sc.lights),
    sounds: anchored(sc.sounds),
    zones,
    walls,
  };
  emit();
  return true;
}

/**
 * Cuts the selection (E-96): copies it, then takes it away – one step of undo. Walls and areas lose
 * the piece inside, the rest copied goes. What the selection does not touch stays as it is.
 */
export function cutSelection(): boolean {
  const shape = selectionNow();
  if (!copySelection() || !shape || !state.mapFile) return false;
  checkpoint('tool.cut');
  const sc = state.scene;
  // Hidden or locked in the editor (E-110): left where they are.
  const inside = (p: Point & { editorHidden?: boolean; locked?: boolean }) => !sparedByTools(p) && isInside(shape, [p.x, p.y]);
  const keep = <T extends { x: number; y: number }>(list: readonly T[]) => list.filter((x) => !inside(x));
  const everywhere = [rectPolygon(-1e7, -1e7, 1e7, 1e7)];
  const outside = fromClip(difference(asGeom(everywhere), asGeom(shape)));
  const ids = idMaker();
  sc.map.assets = keep(sc.map.assets);
  sc.lights = keep(sc.lights);
  sc.sounds = keep(sc.sounds);
  sc.zones = sc.zones.flatMap((z) => {
    if (sparedByTools(z)) return [z];
    const rest = fromClip(difference(asGeom(z.shape), asGeom(shape)));
    return rest.length ? [{ ...z, shape: rest }] : [];
  });
  // A wall the selection touches keeps what lies outside it, each piece its own wall (the first keeps the id).
  sc.walls = sc.walls.flatMap((w) => {
    const a = { x: w.x1, y: w.y1 };
    const b = { x: w.x2, y: w.y2 };
    if (!segmentPiecesIn(a, b, shape).length) return [w];
    return segmentPiecesIn(a, b, outside).map(([p1, p2], i) => ({ ...w, id: i ? ids('w') : w.id, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }));
  });
  state.selection = null;
  markDirty();
  recomputeVision();
  emit();
  return true;
}

/** New ids, none taken in the scene or by one made before. */
function idMaker(): (prefix: string) => string {
  const sc = state.scene;
  const taken = new Set<string>([...[...sc.walls, ...sc.zones, ...sc.lights, ...sc.sounds, ...sc.hidden.sounds, ...sc.templates, ...sc.tokens, ...sc.map.assets, ...sc.ownAssets, ...sc.hidden.assets].map((x) => x.id), ...asideIds(sc)]);
  return (prefix) => {
    const id = newId(slugId(prefix, 'el').slice(0, 40), (x) => taken.has(x));
    taken.add(id);
    return id;
  };
}

/** Starts "Einfügen": the clipboard follows the pointer as a ghost; a click puts it down. */
export function startPasteCommand(): boolean {
  if (state.layer !== 'map') return false;
  if (!clipboard) {
    log('log.clipboardEmpty');
    emit();
    return false;
  }
  setTool('paste');
  state.pasteCommand = { rotation: 0, flip: false };
  emit();
  return true;
}

export function updatePasteCommand(patch: Partial<PasteCommand>): void {
  const c = state.pasteCommand;
  if (!c) return;
  state.pasteCommand = { ...c, ...patch };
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

/** The ghost of a paste at `p` (map px): the outline and the walls, turned. */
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
    // Walls and paths copied whole (DC-150) along their points (a bend shown straight).
    lines: [...clipboard.walls.map((w) => [place({ x: w.x1, y: w.y1 }), place({ x: w.x2, y: w.y2 })]), ...[...(clipboard.elements?.walls ?? []), ...(clipboard.elements?.paths ?? [])].map((l) => {
      const pts = l.points.map(place);
      return l.closed && pts.length ? [...pts, pts[0]!] : pts;
    })],
  };
}

/**
 * Puts the clipboard down with its anchor on the cell corner nearest `p` (E-96) – one step of
 * undo: everything with new ids, turned and mirrored as the command says.
 */
export function pasteAt(p: Point): boolean {
  const c = state.pasteCommand;
  const clip = clipboard;
  if (!c || !clip || !state.mapFile) return false;
  checkpoint('tool.paste');
  const sc = state.scene;
  const grid = sc.map.grid;
  const at = pasteAnchor(p);
  const place = (q: Point): Point => {
    const r = turnCells(q, c);
    return fromCellSpace(grid, { x: at.x + r.x, y: at.y + r.y });
  };
  const ids = idMaker();
  const anchored = <T extends { id: string; x: number; y: number }>(list: readonly T[], prefix: string) => list.map((x) => ({ ...x, ...place(x), id: ids(prefix) }));
  sc.map.assets = [...sc.map.assets, ...anchored(clip.assets, 'as').map((a) => {
    // Mirrored pictures are mirrored (E-96), not only turned.
    const { flip: _was, ...rest } = a;
    const t = turnPlacement(a.rotation, !!a.flip, c);
    return { ...rest, rotation: t.rotation, ...(t.flip ? { flip: true } : {}) };
  })];
  sc.lights = [...sc.lights, ...anchored(clip.lights, 'li')];
  sc.sounds = [...sc.sounds, ...anchored(clip.sounds, 'so')];
  sc.zones = [...sc.zones, ...clip.zones.map((z) => ({ ...z, id: ids('ar'), shape: z.shape.map((poly) => ({ outer: poly.outer.map(([x, y]) => toXY(place({ x, y }))), holes: poly.holes.map((h) => h.map(([x, y]) => toXY(place({ x, y })))) })) }))];
  if (clip.elements) pasteElements(clip.elements, affineOf(place), ids);
  state.scene.walls = [...state.scene.walls, ...clip.walls.map((w) => {
    const a = place({ x: w.x1, y: w.y1 });
    const b = place({ x: w.x2, y: w.y2 });
    // A cliff's wall has its higher side on the left: mirrored, its ends swap.
    const [p1, p2] = c.flip && w.kind === 'cliff' ? [b, a] : [a, b];
    return { ...w, id: ids('w'), x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
  })];
  markDirty();
  recomputeVision();
  emit();
  return true;
}

/** Nothing drawn yet. */
function freshWallCommand(target: WallDraft['target'] = state.wallCommand?.target ?? 'wall'): WallDraft {
  return { target, points: [], continues: null, kept: 0, reversed: false };
}

/** The wall tool (E-102): ready to draw with its options. */
export function startWallCommand(): void {
  if (state.layer !== 'map') return;
  setTool('wall');
}

/** Changes the wall tool's options; changing one while another tool is in use makes the wall tool active. */
export function setWallOption(patch: Partial<WallOptions>): void {
  const o = { ...state.wallOptions, ...patch };
  o.thickness = Math.max(1 / 16, Math.min(1, o.thickness));
  state.wallOptions = o;
  if (state.tool !== 'wall') {
    startWallCommand();
    return;
  }
  emit();
}

/** The lines of the storey shown the drawing goes into: walls drawn as lines, or paths (DC-156). */
function shownLines(): readonly (WallLine | PathLine)[] {
  return state.wallCommand?.target === 'path' ? (state.scene.mapAside?.paths ?? []) : (state.scene.mapAside?.walls ?? []);
}

function setLines(lines: readonly (WallLine | PathLine)[]): void {
  state.scene = {
    ...state.scene,
    mapAside: state.wallCommand?.target === 'path' ? withPaths(state.scene.mapAside, lines as PathLine[]) : withLineWalls(state.scene.mapAside, lines as WallLine[]),
  };
}

const isClosed = (w: WallLine | PathLine) => 'closed' in w && !!w.closed;

/** The path tool's options (DC-156): the next path's kind and look. */
export interface PathOptions {
  kind: 'path' | 'cliff';
  /** A path texture of the library; none: the first there is. */
  texture: string | null;
  /** Cells. */
  width: number;
  smooth: number;
  start: 'hard' | 'fade' | 'grow';
  end: 'hard' | 'fade' | 'grow';
  order: 'over' | 'under';
  blockLight: boolean;
}

/** The path tool (DC-156): ready to draw with its options. */
export function startPathCommand(): void {
  if (state.layer !== 'map') return;
  setTool('paths');
}

/** Changes the path tool's options; changing one while another tool is in use makes the path tool active. */
export function setPathOption(patch: Partial<PathOptions>): void {
  const o = { ...state.pathOptions, ...patch };
  o.width = Math.max(0.25, Math.min(8, o.width));
  state.pathOptions = o;
  if (state.tool !== 'paths') {
    startPathCommand();
    return;
  }
  emit();
}

/**
 * A click on the map while drawing walls: the next point – on the first point again (within
 * `closeTolerance` map px), the wall closes and is done.
 */
export function addWallPoint(p: Point, closeTolerance = 2): void {
  const c = state.wallCommand;
  if (!c) return;
  const first = c.points[0];
  const last = c.points.at(-1);
  if (last && Math.hypot(last.x - p.x, last.y - p.y) < 2) return;
  // Ended on its first point, a wall or path closes (Dungeondraft: a path becomes a loop, rounded there too).
  if (first && c.points.length >= 3 && Math.hypot(first.x - p.x, first.y - p.y) <= closeTolerance) {
    finishWallCommand(true);
    return;
  }
  state.wallCommand = { ...c, points: [...c.points, { x: p.x, y: p.y }] };
  emit();
}

/** Shift while drawing (Dungeondraft): the section drawn last bows by `bend` (map px, + to the left). */
export function bendLastWallSection(bend: number): void {
  const c = state.wallCommand;
  if (!c || c.points.length < 2) return;
  const i = c.points.length - 2;
  state.wallCommand = { ...c, points: c.points.map((q, k) => (k === i ? { ...q, bend } : q)) };
  emit();
}

/**
 * Ctrl on a wall's end (Dungeondraft): drawing goes on from there – the new points are added to
 * that wall, which keeps its look. False: no wall ends there.
 */
export function continueWallAt(p: Point, tolerance: number): boolean {
  const c = state.wallCommand;
  if (!c || c.points.length > 0) return false;
  for (const w of shownLines()) {
    // Closed, or hidden or locked in the editor (E-110): not drawn on.
    if (isClosed(w) || sparedByTools(w)) continue;
    const a = w.points[0]!;
    const b = w.points.at(-1)!;
    if (Math.hypot(b.x - p.x, b.y - p.y) <= tolerance) {
      state.wallCommand = { target: c.target, points: [...w.points], continues: w.id, kept: w.points.length, reversed: false };
      emit();
      return true;
    }
    if (Math.hypot(a.x - p.x, a.y - p.y) <= tolerance) {
      state.wallCommand = { target: c.target, points: reversedLine(w.points), continues: w.id, kept: w.points.length, reversed: true };
      emit();
      return true;
    }
  }
  return false;
}

/** A line the other way round (bends move with their sections and turn side): kept here for the drawing tools. */
export { reversedLine };

/**
 * Ctrl on another wall's end while drawing: that wall joins this one (Dungeondraft's merge) and
 * the wall is done. False: no wall ends there.
 */
export function mergeWallAt(p: Point, tolerance: number): boolean {
  const c = state.wallCommand;
  if (!c || c.points.length === 0 || state.layer !== 'map') return false;
  for (const w of shownLines()) {
    if (isClosed(w) || w.id === c.continues || sparedByTools(w)) continue;
    const a = w.points[0]!;
    const b = w.points.at(-1)!;
    const tail = Math.hypot(a.x - p.x, a.y - p.y) <= tolerance ? w.points : Math.hypot(b.x - p.x, b.y - p.y) <= tolerance ? reversedLine(w.points) : null;
    if (!tail) continue;
    checkpoint(c.target === 'path' ? 'tool.paths' : 'tool.drawWalls');
    // Its openings come along onto the wall drawn (re-measured when it is saved).
    // Where it starts on the wall drawn: after the section that joins the two.
    const merged = { id: w.id, tailStart: lineLength(flattenWall({ points: [...c.points, tail[0]!] })), wallLength: lineLength(flattenWall(w)), tailReversed: tail !== w.points };
    setLines(shownLines().filter((x) => x.id !== w.id));
    state.wallCommand = { ...c, points: [...c.points, ...tail] };
    commitWallDraft(false, false, merged);
    state.wallCommand = freshWallCommand();
    emit();
    return true;
  }
  return false;
}

/** Backspace while drawing: the last point goes (Dungeondraft) – never one of the wall continued. */
export function undoWallPoint(): void {
  const c = state.wallCommand;
  if (!c || c.points.length <= c.kept) return;
  const points = c.points.slice(0, -1);
  // The section after the new last point is gone: so is its bend.
  const last = points.at(-1);
  if (last?.bend !== undefined) points[points.length - 1] = { x: last.x, y: last.y };
  state.wallCommand = { ...c, points };
  emit();
}

/** Enter, double click, right click (Dungeondraft): the wall is done; the tool stays for the next one. */
export function finishWallCommand(closed = false): boolean {
  const c = state.wallCommand;
  if (!c || state.layer !== 'map') return false;
  commitWallDraft(true, closed);
  state.wallCommand = freshWallCommand();
  emit();
  return true;
}

/**
 * The wall drawn into the storey shown, as one undoable step (nothing with fewer than two points).
 * The openings on it stay where they were on the wall: a wall continued from its start moves them
 * on by what was added; a wall joined on (`merged`) brings its openings along.
 */
function commitWallDraft(step = true, closed = false, merged?: { id: string; tailStart: number; wallLength: number; tailReversed: boolean }): void {
  const c = state.wallCommand;
  if (!c || state.layer !== 'map' || c.points.length < 2) return;
  if (step) checkpoint(c.target === 'path' ? 'tool.paths' : 'tool.drawWalls');
  if (c.target === 'path') {
    commitPathDraft(c, closed);
    return;
  }
  const roomsWere = roomsBefore();
  const before = c.continues ? (shownLines() as readonly WallLine[]).find((w) => w.id === c.continues) : undefined;
  const o = state.wallOptions;
  const cell = state.scene.map.grid.cellWidth;
  const firstTexture = state.textures.entries.find((e) => e.art === 'walls')?.ref ?? null;
  const style = o.style === 'sight' ? null : (o.style ?? firstTexture);
  // A wall continued keeps its look (Dungeondraft joins walls of one type) and its direction (its left stays its left).
  const line: WallLine = before
    ? { ...before, points: c.reversed ? reversedLine(c.points) : c.points, ...(closed ? { closed: true } : {}) }
    : {
        id: freshId('wall'),
        style,
        thickness: o.thickness * cell,
        ...(o.align !== 'center' ? { align: o.align } : {}),
        ...(o.color ? { color: o.color } : {}),
        shadow: o.shadow,
        ...(o.shadow && o.height > 0 ? { height: o.height } : {}),
        rounded: o.rounded,
        order: o.order,
        sight: o.sight ? 'block' : 'none',
        ...(closed ? { closed: true } : {}),
        points: c.points,
      };
  setLines(before ? shownLines().map((w) => (w.id === before.id ? line : w)) : [...shownLines(), line]);
  if (before || merged) {
    // Positions along the line drawn (the openings' `at` follow its length closely).
    const total = lineLength(flattenWall(line));
    const added = before && c.reversed ? total - lineLength(flattenWall(before)) : 0;
    const openings = (state.scene.mapAside?.openings ?? []).map((op) => {
      if (before && op.wall === before.id && op.at !== undefined) return { ...op, at: op.at + added };
      if (merged && op.wall === merged.id && op.at !== undefined) {
        const inDraft = merged.tailStart + (merged.tailReversed ? merged.wallLength - op.at : op.at);
        // Turned round with its wall: a door opens to the same side as before.
        const turned = merged.tailReversed !== c.reversed;
        const flipped = turned ? !op.flipped : !!op.flipped;
        const { flipped: _f, ...rest } = op;
        return { ...rest, wall: line.id, at: c.reversed ? total - inDraft : inDraft, ...(flipped ? { flipped: true } : {}) };
      }
      return op;
    });
    state.scene = { ...state.scene, mapAside: withOpenings(state.scene.mapAside, openings) };
  }
  log('log.wallsAdded', { n: 1 });
  addNewRooms(roomsWere);
  recomputeVision();
}

/** The path drawn into the storey shown (DC-156): a path continued keeps its look and direction (a cliff's high side stays). */
function commitPathDraft(c: WallDraft, closed: boolean): void {
  const paths = shownLines() as readonly PathLine[];
  // Without a path texture it could not be seen: none is drawn (the panel says how to get one).
  const texture = state.pathOptions.texture ?? state.textures.entries.find((e) => e.art === 'paths')?.ref ?? null;
  if (!c.continues && !texture) {
    log('log.pathNoTexture');
    return;
  }
  const before = c.continues ? paths.find((w) => w.id === c.continues) : undefined;
  const o = state.pathOptions;
  const cell = state.scene.map.grid.cellWidth;
  const points = before && c.reversed ? reversedLine(c.points) : c.points;
  const line: PathLine = before
    ? { ...before, points, ...(closed ? { closed: true } : {}) }
    : {
        id: freshId('path'),
        ...(closed ? { closed: true } : {}),
        kind: o.kind,
        texture,
        points,
        width: o.width * cell,
        ...(o.smooth > 0 ? { smooth: o.smooth } : {}),
        ...(o.start !== 'hard' ? { start: o.start } : {}),
        ...(o.end !== 'hard' ? { end: o.end } : {}),
        ...(o.order === 'under' ? { order: 'under' as const } : {}),
        // A cliff always blocks from below: the option left on from a path is not written.
        ...(o.blockLight && o.kind !== 'cliff' ? { blockLight: true } : {}),
      };
  setLines(before ? paths.map((w) => (w.id === before.id ? line : w)) : [...paths, line]);
  log('log.pathAdded');
  recomputeVision();
}

/** Escape: the wall being drawn goes; the tool stays. */
export function cancelWallCommand(): void {
  if (!state.wallCommand) return;
  state.wallCommand = freshWallCommand();
  emit();
}

/** Selects a wall of the map; `toggle` (Shift) adds it to the selection or takes it out. */
export function selectWall(id: string | null, toggle = false): void {
  if (state.layer !== 'map') return;
  const sel = state.selectedWallIds;
  if (id !== null) selectOnly('walls');
  if (id === null) state.selectedWallIds = toggle ? sel : [];
  else if (toggle) state.selectedWallIds = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
  else state.selectedWallIds = [id];
  state.wallJoint = null;
  emit();
}

/** Selects every wall joined to `id` end to end (a click with "Auswählen", DC-150). */
export function selectWallChain(id: string): void {
  if (state.layer !== 'map') return;
  selectOnly('walls');
  state.selectedWallIds = chainOf(state.scene.walls, id);
  state.wallJoint = null;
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
    // The point dragged stays chosen where it is now (DC-150).
    if (state.wallJoint) state.wallJoint = to;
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

function reversed<T extends Pick<Wall, 'x1' | 'y1' | 'x2' | 'y2'>>(w: T): T {
  return { ...w, x1: w.x2, y1: w.y2, x2: w.x1, y2: w.y1 };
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
  state.wallJoint = null;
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
function freshAreaCommand(): AreaCommand {
  return { areaId: null, ...state.areaOptions, op: 'add', name: '', secret: false, biome: null, color: AREA_COLOR, shape: [] };
}

/** The area tool (E-102): a new area, or `areaId` to change. */
export function startAreaCommand(areaId?: string): void {
  if (state.layer !== 'map') return;
  const z = areaId ? state.scene.zones.find((q) => q.id === areaId) : undefined;
  if (areaId && !z) return;
  if (state.wallCommand) setTool('area');
  state.areaCommand = z
    ? { areaId: z.id, ...state.areaOptions, op: 'add', name: z.name, secret: z.secret, biome: z.biome ?? null, color: z.color, shape: z.shape }
    : freshAreaCommand();
  if (z) state.selectedZoneId = z.id;
  state.tool = 'area';
  state.wallCommand = null;
  dropCalibration();
  emit();
}

/** Changes the area being drawn; its drawing tool is the tool's option, kept – a change while another tool is in use makes the area tool active. */
export function updateAreaCommand(patch: Partial<Omit<AreaCommand, 'shape'>>): void {
  if (patch.tool !== undefined) state.areaOptions = { tool: patch.tool };
  if (!state.areaCommand) {
    if (state.layer !== 'map') return;
    setTool('area');
  }
  state.areaCommand = { ...state.areaCommand!, ...patch };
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
    // A room whose shape was drawn anew by hand is a plain area from now on: it no longer follows its walls.
    if (existing.room && areasKey(c.shape) !== areasKey(existing.shape)) delete existing.room;
    Object.assign(existing, fields, { discovered: !c.secret || existing.discovered });
    if (c.biome) existing.biome = c.biome;
    else delete existing.biome;
    log('log.areaChanged', { name: fields.name });
  } else {
    id = freshId('area');
    state.scene.zones.push({ id, ...fields, ...(c.biome ? { biome: c.biome } : {}), discovered: !c.secret });
    log('log.areaCreated', { name: fields.name });
  }
  state.selectedZoneId = id;
  // The tool stays for the next area (E-102).
  state.areaCommand = freshAreaCommand();
  recomputeVision();
  emit();
  return true;
}

/* ---------- Characters ---------- */

function characters(): Point[] {
  return state.scene.tokens.filter((t) => t.kind === 'pc' && t.hp > 0);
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
  video: boolean;
  cover?: AssetSidecar['cover'];
  light?: AssetSidecar['light'];
  effect?: AssetSidecar['effect'];
  anchor?: AssetSidecar['anchor'];
  door?: AssetSidecar['door'];
  interior?: AssetSidecar['interior'];
  /** What Asset-Sidecar v4 adds (E-96). */
  sound?: AssetSidecar['sound'];
  tint?: AssetSidecar['tint'];
}

export function setAssetInfo(info: Record<string, AssetInfo>): void {
  state.assetInfo = info;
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
  const placed = allPlacements(scene);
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
  return interiorChanges(allPlacements(state.scene), state.assetInfo, state.scene.map.grid, characters(), new Set()).inside;
}

/** Shows a house's interior or its outside, one undoable step (scene state; the Map Forge shows outsides). */
export function setInterior(id: string, on: boolean): void {
  const a = allPlacements(state.scene).find((x) => x.id === id);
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

/**
 * A placement's light or sound here (DC-172, L-11): `undefined` its asset's again, `null` none here,
 * else the fields that differ (merged into what it had). One undoable step.
 */
export function setPlacementOverride<K extends 'light' | 'sound'>(id: string, part: K, value: NonNullable<PlacementOverrides[K]> | null | undefined): void {
  const a = placed(id);
  if (!a) return;
  checkpoint();
  const now = { ...(a.overrides ?? {}) };
  if (value === undefined) delete now[part];
  else now[part] = value === null ? null : ({ ...(now[part] ?? {}), ...value } as PlacementOverrides[K]);
  if (Object.keys(now).length) a.overrides = now;
  else delete a.overrides;
  markDirty();
  recomputeVision();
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
  const placed = allPlacements(state.scene);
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

/** The walls sight and light use: drawn walls, with the doors and shown interiors of placed assets (E-29). */
export function sightWalls(scene: Scene): readonly Wall[] {
  const placed = allPlacements(scene);
  const inner = interiorWalls(placed, state.assetInfo, scene.map.grid, scene.interiorsOn, scene.assetDoorsOpen);
  return wallsWithAssetDoors(sightWithLines(scene), placed, state.assetInfo, scene.map.grid, scene.assetDoorsOpen, inner);
}

/**
 * The walls drawn as lines (E-102, DC-148) as sight segments, added to the plain ones – the same list
 * while nothing changed (sight and light keep what they computed for a list), per list of plain
 * walls: the DM's view and the TV's are computed in turn.
 */
const lineWallsCache = new WeakMap<readonly Wall[], { lines: unknown; openings: unknown; paths: unknown; cave: unknown; open: unknown; cell: number; out: readonly Wall[] }>();
/** No walls: always the same list ("unchanged" told by identity). */
const NO_WALLS: readonly Wall[] = Object.freeze([]);

/**
 * `scene` (on map file `mapFile`) with its cave's walls (DC-155) – itself if they are as it has them;
 * null while its cave's mask is not known: sight then fails closed.
 */
function withCave(scene: Scene, mapFile: string): Scene | null {
  const walls = caveWallsFor(mapFile, scene);
  if (walls === null) return null;
  return walls === (scene.caveWalls ?? NO_WALLS) || (walls.length === 0 && !scene.caveWalls) ? scene : { ...scene, caveWalls: walls };
}
function sightWithLines(scene: Scene): readonly Wall[] {
  // Walls drawn as lines and the walls of buildings (DC-154).
  const lines = allWallLines(scene.mapAside);
  const openings = scene.mapAside?.openings ?? [];
  const paths = scene.mapAside?.paths ?? [];
  const cave = scene.caveWalls ?? NO_WALLS;
  if (lines.length === 0 && openings.length === 0 && paths.length === 0 && cave.length === 0) return scene.walls;
  const cell = scene.map.grid.cellWidth;
  const hit = lineWallsCache.get(scene.walls);
  if (hit && hit.lines === lines && hit.openings === openings && hit.paths === paths && hit.cave === cave && hit.open === scene.openingsOpen && hit.cell === cell) return hit.out;
  // Openings (DC-149) leave gaps; a door is open as the scene has it, else as the map starts it.
  // Cliffs block from below, paths that block light as walls (DC-156).
  const out = [
    ...scene.walls,
    ...sightWithOpenings(lines, openings, (l) => wallThickness(l, cell), cell, (o) => scene.openingsOpen[o.id] ?? o.open ?? false),
    ...pathSightWalls(paths, cell),
    // The cave's edge (DC-155) blocks as a wall.
    ...cave,
  ];
  lineWallsCache.set(scene.walls, { lines, openings, paths, cave, open: scene.openingsOpen, cell, out });
  return out;
}

/** The scene with the walls sight and light use (itself if nothing adds any). */
export function withAssetDoors(scene: Scene): Scene {
  const walls = sightWalls(scene);
  // The list itself, not a copy: sight and light keep what they computed for the same list.
  return walls === scene.walls ? scene : { ...scene, walls: walls as Wall[] };
}

/** The doors placed assets bring – door assets and shown interiors – as walls. */
export function assetDoors(scene: Scene): Wall[] {
  const placed = allPlacements(scene);
  const inner = interiorWalls(placed, state.assetInfo, scene.map.grid, scene.interiorsOn, scene.assetDoorsOpen).filter((w) => w.kind === 'door');
  return [...assetDoorWalls(placed, state.assetInfo, scene.map.grid, scene.assetDoorsOpen), ...inner];
}

function footprint(a: MapAssetPlacement) {
  return footprintOf(a, state.assetInfo[a.assetPath]?.sizeCells, state.scene.map.grid);
}

/** The placed asset at `p` (the topmost), if any. */
export function placedAssetAt(p: Point): string | null {
  const hit = [...editableAssets()].reverse().find((a) => pickable(a) && hitsPlacement(footprint(a), p));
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

/** Takes the placed assets `ids` away (part of a step the caller began: scattering's eraser, DC-151). */
export function removePlacedAssets(ids: ReadonlySet<string>): void {
  if (!ids.size) return;
  setEditableAssets(editableAssets().filter((x) => !ids.has(x.id)));
  if (state.selectedAssetId && ids.has(state.selectedAssetId)) state.selectedAssetId = null;
  recomputeVision();
  emit();
}

export function setEditableAssets(list: MapAssetPlacement[]): void {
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
  // A Stempel stroke's further placements belong to the step its first one began.
  if (!how.quiet) checkpoint('history.placeAsset');
  const id = freshId('asset');
  editableAssets().push({ id, assetPath, x: at.x, y: at.y, rotation: at.rotation, scale, ...(how.flip ? { flip: true } : {}) });
  state.selectedAssetId = id;
  state.selectedWallIds = [];
  state.selectedZoneId = null;
  rememberRecentAsset(assetPath);
  if (!how.quiet) log(state.layer === 'map' ? 'log.assetPlaced' : 'log.assetPlacedScene', { name: state.assetInfo[assetPath]?.name ?? assetPath });
  recomputeVision();
  emit();
  return id;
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

function rollNext(): void {
  const p = state.placing;
  if (!p) return;
  p.next = rollPlacement(placeOptions(), p.random, Math.random);
}

/**
 * Starts placing `path` (a catalog entry: an object's main variant or a single asset) with each
 * click; an object starts with a random variant, a single asset as it is.
 */
export function startPlacing(path: string, name: string): void {
  const o = state.vault.objects.find((x) => x.doc.variants.some((v) => v.file === path));
  const variants = o ? o.doc.variants.map((v) => v.file).filter((v) => state.vault.items.some((i) => i.relPath === v)) : [path];
  state.areaCommand = null;
  state.wallCommand = null;
  state.placing = { path, name, variants, random: randomChoices(path, state.vault.items, state.vault.objects), variant: variants.length > 1 ? 'random' : path, next: { path, rotation: 0, scale: 1, flip: false }, at: null };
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
  const at = !p ? null : placedAt({ assetPath: pl.next.path, scale: pl.next.scale, rotation: pl.next.rotation }, p, state.placeOptions.snap);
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
  const placed = placeAsset(pl.next.path, p, { rotation: pl.next.rotation, scale: pl.next.scale, snap: state.placeOptions.snap, flip: pl.next.flip, quiet });
  // Placing a row: the one just placed is not selected (no frame or handle in the way).
  state.selectedAssetId = null;
  rollNext();
  return placed !== null;
}

/* ---------- The Stempel (E-96) ---------- */

/** The stroke being stamped: where the last one went, how many were placed or did not fit, whether its step began. */
let stamp: { last: Point; placed: number; begun: boolean } | null = null;

/** The spacing of a stroke (map px): as set, or by the size of what is placed. */
function stampSpacing(): number {
  const pl = state.placing;
  const grid = state.scene.map.grid;
  const set = state.placeOptions.spacing;
  if (set > 0 || !pl) return Math.max(0.25, set || 1) * grid.cellWidth;
  const box = Math.max(state.assetInfo[pl.next.path]?.sizeCells?.w ?? 1, state.assetInfo[pl.next.path]?.sizeCells?.h ?? 1) * pl.next.scale;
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
  stamp = { last: p, placed: placed ? 1 : 0, begun: placed };
  previewPlacing(p);
}

/** The pointer moved while pressed: one more every spacing from the last. */
export function moveStamp(p: Point): void {
  if (!stamp || !state.placing) return;
  for (const q of stampSteps(stamp.last, p, stampSpacing())) {
    stamp.last = q;
    if (!stamp.begun) {
      checkpoint('history.placeAsset');
      stamp.begun = true;
    }
    if (placeNext(q, true)) stamp.placed++;
  }
  previewPlacing(p);
}

/** Let go: the stroke ends; the log says how many it placed. */
export function endStamp(): void {
  const s = stamp;
  stamp = null;
  if (!s || !state.placing || s.placed <= 1) return;
  log('log.stamped', { n: s.placed, name: state.placing.name });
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
  if (id) selectOnly('asset');
  state.selectedAssetId = id;
  state.assetMore = [];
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
  setAssetVariant(id, nextVariant(assetVariants(a.assetPath), a.assetPath));
}

/** The assets of `assetPath`'s group (its variants, itself included), or just it. */
export function assetVariants(assetPath: string): string[] {
  const group = state.assetInfo[assetPath]?.group;
  return group ? Object.entries(state.assetInfo).filter(([, i]) => i.group === group).map(([path]) => path) : [assetPath];
}

/** Placement `id` shows variant `next` of its asset's group (E-110: chosen in the Properties). */
export function setAssetVariant(id: string, next: string): void {
  const a = placed(id);
  if (!a || next === a.assetPath || !assetVariants(a.assetPath).includes(next)) return;
  checkpoint();
  a.assetPath = next;
  rememberRecentAsset(next);
  recomputeVision();
  emit();
}

/** The placed assets chosen: the first and those chosen with it. */
export function chosenAssetIds(): string[] {
  return state.selectedAssetId ? [state.selectedAssetId, ...state.assetMore.filter((x) => x !== state.selectedAssetId)] : [];
}

/** The chosen assets turned by `delta`, scaled by `factor`, or mirrored – together, one undo step (E-110). */
export function changeChosenAssets(change: { delta?: number; factor?: number; flip?: boolean }): void {
  const list = chosenAssetIds().map(placed).filter((a): a is MapAssetPlacement => !!a);
  if (!list.length) return;
  checkpoint();
  for (const a of list) {
    const info = state.assetInfo[a.assetPath] ?? {};
    const g = state.scene.map.grid;
    if (change.delta) Object.assign(a, rotateAboutAnchor(a, info, g, change.delta));
    if (change.factor) Object.assign(a, scaleAboutAnchor(a, info, g, change.factor));
    if (change.flip) {
      const next = flipAboutAnchor(a, info, g);
      a.x = next.x;
      a.y = next.y;
      if (next.flip) a.flip = true;
      else delete a.flip;
    }
  }
  recomputeVision();
  emit();
}

/** The chosen assets deleted, one undo step. */
export function deleteChosenAssets(): void {
  const ids = new Set(chosenAssetIds());
  if (!ids.size) return;
  checkpoint();
  setEditableAssets(editableAssets().filter((x) => !ids.has(x.id)));
  state.selectedAssetId = null;
  state.assetMore = [];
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
  const a = allPlacements(state.scene).find((x) => x.id === id);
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
  const hit = [...allPlacements(state.scene)].reverse().find((a) => hitsPlacement(footprint(a), p));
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

let changesCache: { version: number; scene: Scene; changes: ElementChange[] } | null = null;

/** How the elements of the scene shown differ from the map (none in the Map Forge); cached per state. */
export function currentChanges(): ElementChange[] {
  if (state.layer === 'map' || !state.mapDoc) return [];
  if (changesCache?.version !== contentVersion || changesCache.scene !== state.scene) changesCache = { version: contentVersion, scene: state.scene, changes: sceneChanges(elementsFromSidecar(state.mapDoc), state.scene) };
  return changesCache.changes;
}

/** Deletes an area of the map (undoable). Scene overrides of it stay in their files, orphaned. */
export function deleteArea(id: string): void {
  const z = state.scene.zones.find((q) => q.id === id);
  if (!z || state.layer !== 'map') return;
  checkpoint();
  state.scene.zones = state.scene.zones.filter((q) => q.id !== id);
  if (state.selectedZoneId === id) state.selectedZoneId = null;
  if (state.areaCommand?.areaId === id) state.areaCommand = freshAreaCommand();

  log('log.areaDeleted', { name: z.name });
  recomputeVision();
  emit();
}

/** Cancel: the area being drawn goes; the tool stays for a new one. */
export function cancelAreaCommand(): void {
  if (!state.areaCommand) return;
  state.areaCommand = freshAreaCommand();
  emit();
}

export function zoneAt(p: Point): string | null {
  const z = [...state.scene.zones].reverse().find((z) => pickable(z) && areaContains(z.shape, p));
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

/* ---------- Areas in play ---------- */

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
  const touches = (w: Pick<Wall, 'x1' | 'y1' | 'x2' | 'y2'>) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }].some((p) => distanceToArea(z.shape, p) <= 1);
  for (const w of state.scene.walls) {
    if (w.kind === 'secret-door' && touches(w)) w.open = true;
  }
  // Secret doors kept aside (DC-149): opened in the scene's state.
  const asideDoors = new Set((state.scene.mapAside?.openings ?? []).filter((o) => o.kind === 'secret-door').map((o) => o.id));
  const found = sightWalls(state.scene).filter((w) => asideDoors.has(w.id) && touches(w)).map((w) => w.id);
  if (found.length) state.scene.openingsOpen = { ...state.scene.openingsOpen, ...Object.fromEntries(found.map((id) => [id, true])) };
  recomputeVision();
  for (const part of z.shape) state.scene.fog = revealIn(state.scene.fog, part, [], true);
  state.fogQuick = false;
  emit();
}

export function fogAll(reveal: boolean): void {
  checkpoint();
  const m = state.scene.map;
  state.scene.fog = reveal ? revealAll(state.scene.fog, m.widthPx, m.heightPx, locked()) : hideAll();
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

/** How long a ping is kept (ms); it shows for less. */
const PING_MS = 2000;

export function addPing(p: Point): void {
  const at = Date.now();
  state.scene.pings.push({ id: String(at), x: p.x, y: p.y, at });
  emit();
  // Gone once it has run out – also while no frame is built (nobody showing one), which drops them otherwise.
  setTimeout(() => {
    const left = state.scene.pings.filter((x) => Date.now() - x.at < PING_MS);
    if (left.length !== state.scene.pings.length) state.scene.pings = left;
  }, PING_MS + 50);
}

/* ---------- Combat ---------- */

export function initiativeOrder(): Token[] {
  return [...state.scene.tokens].sort((a, b) => b.initiative - a.initiative || (a.kind === 'pc' ? -1 : 1));
}

export function nextTurn(): void {
  const order = initiativeOrder();
  // Nobody on the map: there is no turn to pass on.
  if (!order.length) return;
  markDirty();
  state.turn++;
  if (state.turn >= order.length) {
    state.turn = 0;
    state.round++;
    log('log.round', { n: state.round });
  }
  const next = order[state.turn];
  if (next) log('log.turn', { name: next.name });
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
  if (id) dropShapeSelection();
  emit();
}

/* ---------- Lights ---------- */

export function addLight(p: Point): void {
  checkpoint();
  const id = freshId('light');
  // A torch by default (2024: bright 20 ft, dim 20 ft further).
  state.scene.lights.push({ id, x: p.x, y: p.y, brightFt: 20, dimFt: 40, color: '#ffb14a', on: true });
  state.selectedLightId = id;
  recomputeVision();
  emit();
}

export function lightAt(p: Point): string | null {
  const r = state.scene.map.grid.cellWidth * 0.45;
  return state.scene.lights.find((l) => pickable(l) && Math.hypot(l.x - p.x, l.y - p.y) < r)?.id ?? null;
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
  if (id) selectOnly('light');
  state.selectedLightId = id;
  emit();
}

/* ---------- Sound sources (E-37, DC-104) ---------- */

/** Places a sound source (a library audio file or `builtin:<key>`) and selects it; returns its id. */
export function addSound(p: Point, sound: string, how: { radiusFt?: number; volume?: number; fade?: boolean } = {}): string {
  checkpoint();
  const id = freshId('sound');
  state.scene.sounds.push({ id, sound, x: p.x, y: p.y, radiusFt: how.radiusFt ?? 30, volume: how.volume ?? 0.8, fade: how.fade ?? true });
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
  return [...all].reverse().find((x) => pickable(x) && Math.hypot(x.x - p.x, x.y - p.y) < r)?.id ?? null;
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

/** Who listens in `scene`: the player characters (E-37). */
export function soundListeners(scene: Scene): Point[] {
  return hearingPoints(scene);
}

/** The sounds the placed assets `scene` shows make (E-96): sources by placement (`<id>:sound`), never on the TV. */
export function assetSoundsOf(scene: Scene): readonly SoundSource[] {
  const levels = scene.assetSoundLevels ?? {};
  return placementSounds(allPlacements(scene), state.assetInfo).map((x) => (levels[x.id] === undefined ? x : { ...x, level: levels[x.id] }));
}

/**
 * The level of a placed asset's sound in this scene (E-96): 0 silences it, null gives it back the
 * asset's own; state like a source's level. One undoable step.
 */
export function setAssetSoundLevel(id: string, level: number | null): void {
  if (state.layer === 'map' || !assetSoundsOf(state.scene).some((x) => x.id === id)) return;
  checkpoint();
  const { [id]: _was, ...rest } = state.scene.assetSoundLevels ?? {};
  state.scene.assetSoundLevels = level === null ? rest : { ...rest, [id]: Math.max(0, Math.min(1, level)) };
  markDirty();
  emit();
}

export function soundView(): Scene | null {
  const tv = tvView();
  if (tv) return tv.scene;
  return state.ws === 'play' && state.layer !== 'map' && state.mapDoc ? state.scene : null;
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
  if (id) {
    selectOnly('sound');
    state.selectedTokenId = null;
  }
  state.selectedSoundId = id;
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
  subtype: string;
  mapBiome: string;
  region: string;
  tags: string[];
  biome: FogBiome;
  ambient: Scene['ambient'];
  /** The map's sound everywhere (E-37); none: silent. */
  ambientSound: { sound: string; volume: number } | null;
  /** How the TV changes to a scene on this map (E-38). */
  transition: Transition;
}

/** Sections of the settings dialog (E-101). */
export const SETTINGS_SECTIONS = ['appearance', 'fog', 'table'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** Opens the settings dialog at `section`; null closes it. */
export function openSettings(section: SettingsSection | null): void {
  state.settingsOpen = section;
  emit();
}

export function openMapSettings(open = true): void {
  state.mapSettingsOpen = open && state.layer === 'map';
  emit();
}

export function currentMapSettings(): MapSettings {
  const m = state.scene.map;
  return { name: m.name, mapType: m.mapType, subtype: m.subtype ?? '', mapBiome: m.mapBiome ?? '', region: m.region, tags: [...m.tags], biome: m.biome, ambient: state.scene.ambient, ambientSound: m.ambientSound ? { ...m.ambientSound } : null, transition: { ...(m.transition ?? DEFAULT_TRANSITION) } };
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
  // Written only when set.
  const subtype = s.subtype.trim();
  const mapBiome = s.mapBiome.trim();
  if (subtype) m.subtype = subtype;
  else delete m.subtype;
  if (mapBiome) m.mapBiome = mapBiome;
  else delete m.mapBiome;
  m.tags = [...s.tags];
  m.biome = s.biome;
  if (s.ambientSound) m.ambientSound = { ...s.ambientSound };
  else delete m.ambientSound;
  // Written only when it is not the default, so maps keep no field they do not need.
  const plain = s.transition.kind === DEFAULT_TRANSITION.kind && s.transition.seconds === DEFAULT_TRANSITION.seconds;
  if (plain && !m.transition) delete m.transition;
  else m.transition = { ...s.transition };
  state.scene.ambient = s.ambient;
  recomputeVision();
  markDirty();
  emit();
  return true;
}

/* ---------- Tokens from creatures ---------- */

/** Where new tokens go: the centre of what the TV shows, else of the map. */
function tableCentre(): Point {
  const m = state.scene.map;
  return { x: state.scene.table.centerX || m.widthPx / 2, y: state.scene.table.centerY || m.heightPx / 2 };
}

/* ---------- Players of the campaign (DC-096) ---------- */

/** A new player without a character yet; returns its id. */
/** A player into the campaign: a new one, or (`id`) one of the library's (DC-171). */
export function addPlayer(name: string, id: string = newId('player', (x) => state.players.some((p) => p.id === x) || state.libraryPlayers.some((p) => p.id === x))): string {
  if (state.players.some((p) => p.id === id)) return id;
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
  const added = missingPartyTokens(state.players, state.creatures, state.scene.tokens, { at: c, cell: state.scene.map.grid.cellWidth, newId: freshId });
  if (added.length === 0) {
    log('log.partyComplete');
    emit();
    return;
  }
  checkpoint();
  state.scene.tokens.push(...added);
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
  state.scene.tokens.push(tokenFromCreature(c, id, snapPoint(at ?? tableCentre()), same));
  state.selectedTokenId = id;
  log('log.tokenAdded', { name: c.name });
  recomputeVision();
  emit();
}

export function removeToken(id: string): void {
  // The test figure (DC-196) is switched off, not taken out of a scene.
  if (id === TEST_TOKEN_ID) return setTestToken(false);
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
  // One kind of selection at a time in the Properties panel.
  if (id) selectOnly('zone');
  state.selectedZoneId = id;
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

/** Changes this device's table calibration (E-101): it holds in every campaign, not saved with this one. */
export function updateCalibration(patch: Partial<TableCalibration>): void {
  state.scene.table = { ...state.scene.table, ...patch };
  saveCalibration(deviceStorage(), state.scene.table);
  emit();
}

/** Shows the check square on the TV for calibrating it (DC-054), or takes it away; only with the table open. */
export function showCheckSquare(on: boolean): void {
  state.checkSquare = on && state.tableOpen;
  emit();
}

/**
 * Calibrates the TV from the check square measured `measured` `unit` long (DC-054) and ends the
 * calibration. False, changing nothing, when that length cannot be right.
 */
export function finishCheckSquare(measured: number, unit: MeasureUnit): boolean {
  const correction = ppiCorrectionFromCheckSquare(state.scene.table.display, measured, unit);
  if (correction === null) return false;
  updateCalibration({ ppiCorrection: correction });
  showCheckSquare(false);
  return true;
}

/** The table starts with this device's calibration, before any campaign opens. */
export function applyDeviceCalibration(): void {
  const calibration = readCalibration(deviceStorage());
  if (calibration) state.scene.table = { ...state.scene.table, ...calibration };
}

/** The TV's zoom for a true-size grid: of `grid` (the TV scene's), else of the scene shown. */
export function tableZoom(grid = state.scene.map.grid): number {
  const t = state.scene.table;
  return tableZoomForPhysicalGrid(grid, t.display, t.inchesPerCell, t.ppiCorrection);
}

/**
 * The TV's view as a frame on the map shown (DC-055): its corners in map pixels – while the table
 * window is open in the Game Orchestrator and shows the scene shown, with its map as it is; else null.
 */
export function tvFrame(): Point[] | null {
  const untabbed = state.scenePath === null && state.tabs.length === 0;
  const shownOnTv = state.tvScenePath ? state.tvScenePath === state.scenePath : untabbed;
  // While the TV's map waits for the DM (E-30), the TV still has the map before: no frame that may not fit it.
  if (!state.tableOpen || state.ws !== 'play' || !shownOnTv || state.checkSquare || tvMapWaits(state.mapFile)) return null;
  // The screen the table window fills (in its own pixels): of another shape than the display set up, it shows more.
  const monitor = state.monitors.find((m) => m.index === state.tableMonitor);
  const screen = monitor ? { width: monitor.width / (monitor.scaleFactor || 1), height: monitor.height / (monitor.scaleFactor || 1) } : null;
  return tvViewCorners(state.scene.table, tableZoom(), screen);
}

/** The TV's view moved so its centre is at `p` (kept on the map). Per open scene, not stored – as the centre always was. */
export function moveTvView(p: Point): void {
  const c = clampToMap(state.scene.map, p);
  if (c.x === state.scene.table.centerX && c.y === state.scene.table.centerY) return;
  state.scene.table = { ...state.scene.table, centerX: c.x, centerY: c.y };
  emit('move');
}

/** The handout shown on the TV with its look as it is now in the library (an edit shows at once); gone from the library: none. */
function shownHandout(): PlayerFrame['handout'] {
  const shown = state.tvHandout;
  if (!shown) return null;
  const item = state.vault.items.find((i) => i.relPath === shown.path && i.asset.assetKind === 'handout');
  return item ? { imageUrl: shown.url, look: item.asset.handout ?? HANDOUT_DEFAULT } : null;
}

/**
 * Builds the next frame for the table (and the preview). With `keepSame`, a frame that shows what
 * the one before shows is not a new one: that one is returned again, with its number.
 */
export function produceFrame(now: number, keepSame = false): PlayerFrame {
  // Drop pings that have run out.
  state.scene.pings = state.scene.pings.filter((p) => now - p.at < PING_MS);
  // No scene on the TV: black, and nothing of any scene in the frame.
  const blank = { scene: emptyScene({ ...state.scene.table, blackout: true }), visible: [], lights: [], docs: () => null, turn: 0, resource: '', runs: {}, mapFile: '' };
  // The TV being calibrated (DC-054): the same, as a valid frame (a map of one pixel, no picture) that carries the square.
  if (state.checkSquare) blank.scene.map = { ...blank.scene.map, widthPx: 1, heightPx: 1 };
  const tv = state.checkSquare ? blank : tvView() ?? blank;
  const activeTokenId = state.ws === 'play' && tv.scene === state.scene ? initiativeOrder()[tv.turn]?.id ?? null : null;
  // The storey picture (DC-152): not painted while the TV's map waits for the DM (E-30).
  const pictureKey = tv.mapFile ? terrainKey(tv.mapFile, tv.scene.mapAside?.storey ?? 'eg') : '';
  // Only the scene's shown placements: assets it hides never reach the TV.
  // Houses as switched in the scene (E-29); the TV never sees through a roof.
  const assets = assetShapes(drawnPlacements(allPlacements(tv.scene), state.assetInfo, tv.scene.interiorsOn, false), state.assetInfo, tv.scene.map.grid, { effectsOn: tv.scene.effectsOn, runs: tv.runs });
  const next = buildPlayerFrame(tvFogged(tv.scene), {
    seq: state.frameSeq + 1,
    now,
    showGrid: state.tvGrid,
    memoryOpacity: state.memoryOpacity,
    movementLocked: state.moveLock,
    zoom: tableZoom(tv.scene.map.grid),
    look: lookToWire(state.fogLook),
    visible: withSightBelow(tv),
    quick: state.fogQuick,
    activeTokenId,
    seedKey: tv.resource,
    lights: tv.lights,
    assets,
    covers: assetExtras(tv.scene).covers,
    cut: state.tvCut,
    checkSquarePx: state.checkSquare ? checkSquarePx(state.scene.table.display) : null,
    handout: state.checkSquare ? null : shownHandout(),
    pictureUrl: pictureKey ? pictureUrl(pictureKey, pictureVersion(pictureKey)) : null,
    textureUrl: textureRefUrl,
    tokenImages: state.tokenImages,
    below: tvBelow(tv, assets),
    above: tvAbove(tv),
    cutouts: openLook(tv.scene.mapAside, tv.scene.map.grid, tv.scene.map),
    ceilings: { urls: ceilingPictureUrls(tv.mapFile, tv.scene.mapAside), seen: seenAbove(tv), hollows: tv.mapFile ? caveHollowsFor(tv.mapFile, tv.scene) : [], ...(tv.scene.mapAside ? { storeys: drawnStoreys(tv.scene.mapAside.storeys, tv.scene.map, tv.scene.map.grid.cellWidth) } : {}) },
  });
  if (keepSame && state.frame && sameFrame(state.frame, next)) return state.frame;
  state.frameSeq++;
  state.frame = next;
  return next;
}

/** `scene` with the fog its storey shows (`fogShown`); the scene itself while that is its own. */
function tvFogged(scene: Scene): Scene {
  const fog = fogShown(scene);
  return fog === scene.fog ? scene : { ...scene, fog };
}

/**
 * What the ceilings of the storey `aside` shows are drawn with (DC-200): the picture of the storey
 * above – its own image, else what is built on it, as last saved. None: no storey above, or no
 * picture of it yet.
 */
export function ceilingPictureUrl(mapFile: string | null, aside: Scene['mapAside']): string | null {
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  return storeyTopUrl(mapFile, at >= 0 ? aside!.storeys[at + 1] : undefined);
}

/** The pictures of every storey above the one shown (E-114), by storey id: what the ceilings of each show. */
function ceilingPictureUrls(mapFile: string | null, aside: Scene['mapAside']): Record<string, string | null> {
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  return Object.fromEntries((at >= 0 ? aside!.storeys.slice(at + 1) : []).map((s) => [s.id, storeyTopUrl(mapFile, s)]));
}

function storeyTopUrl(mapFile: string | null, upper: NonNullable<Scene['mapAside']>['storeys'][number] | undefined): string | null {
  if (!upper || !mapFile) return null;
  const media = upper.ground.media;
  // (A video would have to play unseen; a map that comes with the app has no file to load.)
  if (media && !media.isVideo && !media.resource.startsWith('builtin:')) return storeyPictureUrl(media.resource) || null;
  const key = terrainKey(mapFile, upper.id);
  return pictureUrl(key, pictureVersion(key));
}

/**
 * The storey below the TV's (DC-160): its pictures, its figures, and where the TV's storey has holes
 * – its picture see-through. Until that picture is read there are no holes (no figure from below).
 * With it the storeys further down (E-114), as far as one sees down through every storey above.
 */
function tvBelow(tv: TvView, above: readonly AssetDraw[]): ProjectionOptions['below'] {
  const aside = tv.scene.mapAside;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  if (!aside || !tv.mapFile || at <= 0) return undefined;
  // A storey with its own picture or video is covered everywhere: open in its cutouts only (DC-199).
  const covered = !!tv.scene.map.imageUrl || tv.scene.map.isVideo;
  const cut = openLook(aside, tv.scene.map.grid, tv.scene.map).areas;
  if (covered && !cut.length) return undefined;
  const lower = aside.storeys[at - 1]!;
  const upperKey = terrainKey(tv.mapFile, aside.storey);
  const upperUrl = pictureUrl(upperKey, pictureVersion(upperKey));
  const mask = !covered && upperUrl ? holeMask(upperUrl, emit) : null;
  const { widthPx, heightPx } = tv.scene.map;
  const areas = openAreasOf(aside.storey, mask, cut, widthPx, heightPx, above);
  const first = belowStorey(tv, lower);
  const under = storeysUnder(tv, at - 1, areas);
  // The deepest storey sent is drawn whole: nothing under it would show where it is open.
  const last = under.at(-1);
  if (last) under[under.length - 1] = { ...last, cutouts: null };
  return {
    ...first,
    ...(under.length ? {} : { cutouts: null }),
    // Its light only where no asset above covers it either.
    ...(areas.length ? { areas } : {}),
    // An asset above (a bridge, a rug) counts as built (DC-179): no hole under it.
    inHole: (p) => ((!!mask && inHole(mask, widthPx, heightPx, p)) || (cut.length > 0 && areaContains(cut, p))) && !onAsset(above, p),
    under,
  };
}

type TvStorey = NonNullable<Scene['mapAside']>['storeys'][number];

/** By the scene of another storey as the TV has it: what the player characters standing there see. */
const sightOnStorey = new WeakMap<Scene, Polygon[]>();
const NOTHING_SEEN: readonly Polygon[] = Object.freeze([]);

/** What the player characters on storey `id` see there right now (DM 2026-12-05); a storey not known yet: nothing. */
function seenOnStorey(tv: TvView, id: string): readonly Polygon[] {
  const view = lowerView(tv, id);
  if (!view) return NOTHING_SEEN;
  let seen = sightOnStorey.get(view.scene);
  if (!seen) {
    seen = view.scene.tokens.some((t) => t.kind === 'pc' && t.hp > 0) ? visiblePolygons(sightFrom(withAssetDoors(view.scene), assetExtras(view.scene))) : [];
    sightOnStorey.set(view.scene, seen);
  }
  return seen;
}

/** By what is seen on the TV's storey: that with the sight from below, for as long as its parts are the same. */
const sightWithBelow = new WeakMap<readonly Polygon[], { parts: readonly unknown[]; all: Polygon[] }>();

/**
 * What the players see on the TV's storey, with what their characters standing on the storeys below see
 * there (DM 2026-12-05) – where one sees down to them: a figure at the foot of the cliff lights up its
 * surroundings on the TV as one on the plateau does. A failure of the clipping library: without it.
 */
function withSightBelow(tv: TvView): readonly Polygon[] {
  const brink = brinkOf(tv.scene.mapAside, tv.scene.map.grid, tv.scene.map);
  if (!brink) return tv.visible;
  const on = new Set((tv.scene.sceneAside?.tokens ?? []).filter((t) => t.kind === 'pc' && t.hp > 0).map((t) => t.storey ?? tv.scene.mapAside!.storeys[0]!.id));
  const lower = brink.drops.filter((d) => on.has(d.storey)).map((d) => ({ seen: seenOnStorey(tv, d.storey), through: d.through })).filter((l) => l.seen.length);
  if (!lower.length) return tv.visible;
  const parts = lower.flatMap((l) => [l.seen, l.through]);
  const had = sightWithBelow.get(tv.visible);
  if (had && had.parts.length === parts.length && had.parts.every((p, i) => p === parts[i])) return had.all;
  let all: Polygon[] = [...tv.visible];
  try {
    for (const l of lower) all.push(...intersectAreas(l.seen, l.through));
  } catch {
    all = [...tv.visible];
  }
  sightWithBelow.set(tv.visible, { parts, all });
  return all;
}

/** What is seen up the ways with what is seen up there: one list, the same while both are. */
const seenBoth = new WeakMap<readonly Polygon[], { there: readonly Polygon[]; all: Polygon[] }>();

/** The sight of the player characters on each storey above the TV's, by storey id – only storeys one of them stands on. */
function seenAbove(tv: TvView): Record<string, readonly Polygon[]> {
  const aside = tv.scene.mapAside;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  const out: Record<string, readonly Polygon[]> = {};
  if (!aside || at < 0) return out;
  const on = new Set((tv.scene.sceneAside?.tokens ?? []).filter((t) => t.kind === 'pc' && t.hp > 0).map((t) => t.storey));
  for (const storey of aside.storeys.slice(at + 1)) {
    if (!on.has(storey.id)) continue;
    const seen = seenOnStorey(tv, storey.id);
    if (seen.length) out[storey.id] = seen;
  }
  // And what the characters on the TV's storey see up a ramp or stairs (DC-206).
  const up = seenUpTheWays(tv.scene, tv.visible);
  if (up?.seen.length) {
    const there = out[up.storey];
    let both = there ? seenBoth.get(up.seen) : undefined;
    if (there && both?.there !== there) seenBoth.set(up.seen, (both = { there, all: [...there, ...up.seen] }));
    out[up.storey] = both ? both.all : up.seen;
  }
  return out;
}

/**
 * The figures on the storeys above the TV's (DM 2026-12-05): those standing on open ground up there –
 * not in a building, not under yet higher ground. The players' own characters show; anyone else only
 * while a character up there sees it, or one on the TV's storey sees it over the edge (`seenOnHigh`), sees as far as that edge
 * and no wall up there stands between. A storey whose walls are not known: nobody.
 */
function tvAbove(tv: TvView): ProjectionOptions['above'] {
  const aside = tv.scene.mapAside;
  const at = aside ? aside.storeys.findIndex((s) => s.id === aside.storey) : -1;
  const all = tv.scene.sceneAside?.tokens ?? [];
  if (!aside || at < 0 || !all.length) return undefined;
  const { grid } = tv.scene.map;
  const drawn = drawnStoreys(aside.storeys, tv.scene.map, grid.cellWidth);
  const heights = storeyHeights(aside.storeys);
  const viewers = tv.scene.tokens.filter((t) => t.kind === 'pc' && t.hp > 0);
  // Up a ramp or stairs one sees onto the rise.
  const up = seenUpTheWays(tv.scene, tv.visible);
  const out: { tokens: readonly Token[]; seen: (t: Token) => boolean }[] = [];
  for (let u = at + 1; u < drawn.length; u++) {
    const storey = drawn[u]!;
    const tokens = all.filter((t) => t.storey === storey.id);
    // (A storey with ground everywhere is a closed ceiling: nobody on it is seen from below.)
    if (!tokens.length || !storey.land) continue;
    const land = storey.land.flatMap((l) => l.shape);
    const higher = drawn.slice(u + 1);
    const onOpenGround = (t: Point) => areaContains(land, t) && !storey.buildings.some((b) => areaContains(b.shape, t)) && !higher.some((h) => groundAt(h, t));
    const rise = heights[u]! - heights[at]!;
    out.push({
      tokens,
      seen: (t) => {
        if (!onOpenGround(t)) return false;
        if (t.kind === 'pc') return true;
        const walls = lowerView(tv, storey.id)?.scene.walls;
        if (!walls) return false;
        // Seen by a character standing up there, or from below over the edge.
        if (isInside(seenOnStorey(tv, storey.id), [t.x, t.y]) || (up?.storey === storey.id && isInside(up.seen, [t.x, t.y]))) return true;
        return viewers.some((pc) => {
          const edge = seenOnHigh(pc, t, land, rise, grid.cellWidth / 2);
          if (!edge) return false;
          const far = Math.hypot(edge.x - pc.x, edge.y - pc.y);
          const reach = Math.hypot(t.x - edge.x, t.y - edge.y);
          // The viewer sees as far as the foot of the edge – half a cell before it: the cliff that blocks its sight
          // follows the ground's outline less closely than it is drawn –, and beyond it no wall hides the figure.
          const back = Math.min(far, grid.cellWidth / 2);
          const foot: [number, number] = far > 0 ? [edge.x + ((pc.x - edge.x) / far) * back, edge.y + ((pc.y - edge.y) / far) * back] : [pc.x, pc.y];
          if (!isInside(tv.visible, foot)) return false;
          if (reach < 0.01) return true;
          const dx = (t.x - edge.x) / reach;
          const dy = (t.y - edge.y) / reach;
          return !sightBlockers(walls, edge).some((w) => raySegmentDistance(edge, dx, dy, w) < reach);
        });
      },
    });
  }
  return out.length ? out : undefined;
}

/** A storey below the TV's as the frame takes it: its pictures, its figures live, itself as a scene (DC-179). */
function belowStorey(tv: TvView, storey: TvStorey): Omit<BelowStorey, 'inHole'> & { lights?: readonly LitSource[] } {
  const aside = tv.scene.mapAside!;
  const key = terrainKey(tv.mapFile, storey.id);
  // Its doors, its assets as switched, its lights with its walls.
  const view = lowerView(tv, storey.id);
  return {
    imageUrl: storey.ground.media && !storey.ground.media.isVideo ? storeyPictureUrl(storey.ground.media.resource) || null : null,
    pictureUrl: pictureUrl(key, pictureVersion(key)),
    // Its figures live (they move without a new undo step); a figure without a storey stands on the first.
    tokens: (tv.scene.sceneAside?.tokens ?? []).filter((t) => (t.storey ?? aside.storeys[0]!.id) === storey.id),
    // A video below would play unseen on the TV: left out.
    ...(view ? { scene: view.scene, assets: view.assets.filter((a) => !a.video), lights: view.lights } : {}),
    cutouts: openLook({ ...aside, storey: storey.id }, tv.scene.map.grid, tv.scene.map),
  };
}

const throughCache = new Map<string, { seen: readonly Polygon[]; open: readonly Polygon[]; through: Polygon[] }>();

/**
 * The storeys under the one at `from` that show through all above them (E-114), the nearest first:
 * `seen` is where one sees down to the storey at `from`. Ends at the first storey closed there.
 */
function storeysUnder(tv: TvView, from: number, seen: readonly Polygon[]): BelowStorey[] {
  const aside = tv.scene.mapAside!;
  const { widthPx, heightPx } = tv.scene.map;
  const under: BelowStorey[] = [];
  for (let i = from; i > 0 && seen.length; i--) {
    const storey = aside.storeys[i]!;
    // Where this storey is open: its cutouts, and – with no picture of its own – the holes of what is built on it.
    const cut = openLook({ ...aside, storey: storey.id }, tv.scene.map.grid, tv.scene.map).areas;
    const key = terrainKey(tv.mapFile, storey.id);
    const url = storey.ground.media ? null : pictureUrl(key, pictureVersion(key));
    const mask = url ? holeMask(url, emit) : null;
    const open = openAreasOf(storey.id, mask, cut, widthPx, heightPx, lowerView(tv, storey.id)?.assets ?? []);
    const had = throughCache.get(storey.id);
    let through: Polygon[] = [];
    if (had && had.seen === seen && had.open === open) through = had.through;
    else {
      try {
        through = open.length ? intersectAreas(seen, open) : [];
      } catch {
        // The clipping library failed: nothing further down is shown.
      }
      throughCache.set(storey.id, { seen, open, through });
    }
    if (!through.length) break;
    const { lights: _lights, ...next } = belowStorey(tv, aside.storeys[i - 1]!);
    under.push({ ...next, inHole: (p) => areaContains(through, p), areas: through });
    seen = through;
  }
  return under;
}

const openCache = new Map<string, { mask: HoleMask | null; cut: readonly Polygon[]; key: string; areas: Polygon[] }>();

/** Where a storey is open – its holes and its cutouts, without what assets on it cover – once per storey, mask, cutouts, map size and those assets. */
function openAreasOf(storeyId: string, mask: HoleMask | null, cut: readonly Polygon[], w: number, h: number, above: readonly AssetDraw[]): Polygon[] {
  const key = `${w}x${h}|${above.map((a) => `${a.x},${a.y},${a.width},${a.height},${a.rotation}`).join(';')}`;
  const had = openCache.get(storeyId);
  if (had && had.mask === mask && had.cut === cut && had.key === key) return had.areas;
  let areas: Polygon[] = mask ? holeAreasOf(mask, w, h, above) : [];
  if (cut.length) {
    try {
      const free = above.length ? subtractAreas(cut, above.map(assetArea)) : [...cut];
      areas = areas.length ? uniteAreas(areas, free) : free;
    } catch {
      // The clipping library failed: the cutouts give no light from below (nothing more shown).
    }
  }
  openCache.set(storeyId, { mask, cut, key, areas });
  return areas;
}

/** By storey: the view built last, with what it was built from. */
const lowerCache = new Map<string, { key: string; view: { scene: Scene; assets: AssetDraw[]; lights: LitSource[] } | null }>();

/**
 * The storey `lowerId` below the TV's, built from the TV scene's documents (DC-179) – again only when
 * something was changed. Null: no documents, or its cave not read yet (nothing from it then).
 */
function lowerView(tv: TvView, lowerId: string): { scene: Scene; assets: AssetDraw[]; lights: LitSource[] } | null {
  // Which scene, which of its map's snapshots on the TV, which edits: another one, built again.
  const key = `${state.tvScenePath ?? ''}|${tvMapVersion}|${tv.mapFile}|${tv.resource}|${tv.scene.mapAside?.storey}|${lowerId}|${viewVersion}|${caveVersion()}`;
  const had = lowerCache.get(lowerId);
  if (had?.key === key) return had.view;
  const docs = tv.docs();
  let view: { scene: Scene; assets: AssetDraw[]; lights: LitSource[] } | null = null;
  if (docs) {
    const at = atStorey(docs.map, docs.ov, lowerId);
    const built = withCave(sceneFromDocuments(at.map, at.ov, '', tv.scene.table, 'scene'), tv.mapFile);
    if (built) {
      const assets = assetShapes(drawnPlacements(allPlacements(built), state.assetInfo, built.interiorsOn, false), state.assetInfo, built.map.grid, { effectsOn: built.effectsOn, runs: tv.runs });
      view = { scene: built, assets, lights: litSources(withAssetDoors(built), sightExtras(built)) };
    }
  }
  lowerCache.set(lowerId, { key, view });
  return view;
}

/** The holes of a mask as areas, without what assets above cover – once per mask, map size and those assets. */
const holeAreaCache = new WeakMap<HoleMask, { key: string; areas: Polygon[] }>();
function holeAreasOf(mask: HoleMask, w: number, h: number, above: readonly AssetDraw[]): Polygon[] {
  const key = `${w}x${h}|${above.map((a) => `${a.x},${a.y},${a.width},${a.height},${a.rotation}`).join(';')}`;
  const had = holeAreaCache.get(mask);
  if (had?.key === key) return had.areas;
  let areas: Polygon[] = [];
  try {
    areas = holeAreas(mask, w, h);
    if (areas.length && above.length) areas = fromClip(difference(asGeom(areas), ...above.map((a) => asGeom([assetArea(a)]))));
  } catch {
    // The clipping library failed: no light from below (nothing more shown).
    areas = [];
  }
  holeAreaCache.set(mask, { key, areas });
  return areas;
}

/** Where an asset lies (centred, turned), as an area. */
function assetArea(a: AssetDraw): Polygon {
  const r = (a.rotation * Math.PI) / 180;
  const corner = (dx: number, dy: number): [number, number] => [a.x + dx * Math.cos(r) - dy * Math.sin(r), a.y + dx * Math.sin(r) + dy * Math.cos(r)];
  return { outer: [corner(-a.width / 2, -a.height / 2), corner(a.width / 2, -a.height / 2), corner(a.width / 2, a.height / 2), corner(-a.width / 2, a.height / 2)], holes: [] };
}

interface TvView {
  scene: Scene;
  /** The documents the TV's scene is built from (the storey below is built from them too, DC-179). */
  docs: () => { map: MapSidecar; ov: SceneOverride | null } | null;
  /** The map file the scene is on ('' for none). */
  mapFile: string;
  visible: Polygon[];
  lights: LitSource[];
  turn: number;
  resource: string;
  runs: Record<string, number>;
}

let tvCache: { version: string; scene: Scene; visible: Polygon[]; lights: LitSource[]; docs: { map: MapSidecar; ov: SceneOverride | null } } | null = null;
let backgroundTv: { session: Session; info: Record<string, AssetInfo>; map: MapSidecar | null; caves: number; views: number; view: TvView } | null = null;

/**
 * What the TV shows: the TV's scene (E-30). The scene shown in the DM window in its play state is
 * used as it is; while the Map Forge shows its map, that is the map being edited with the scene's
 * changes and state (fog, tokens) – rebuilt only when something changed. A scene in a tab in the
 * background is built from its files (it does not change while another tab is shown).
 */
/* ---------- the TV's storey (DC-160) ---------- */

/** The URLs of storeys' own pictures (another storey's ground on the TV), by resource; looked up once. */
const storeyPictures = new Map<string, string | null>();
let resolveStoreyPicture: (resource: string) => Promise<string | null> = async () => null;

/** How a storey's picture is found (`storeys.ts` says: the store does not read files). */
export function setStoreyPictureResolver(resolve: (resource: string) => Promise<string | null>): void {
  resolveStoreyPicture = resolve;
}

/** The URL of storey picture `resource` ('' while it is looked up, or none). */
export function storeyPictureUrl(resource: string): string {
  if (!resource) return '';
  if (!storeyPictures.has(resource)) {
    storeyPictures.set(resource, null);
    void resolveStoreyPicture(resource).then(
      (url) => {
        storeyPictures.set(resource, url);
        viewVersion++;
        emit();
      },
      // Not found: none (the TV shows the storey without it).
      () => storeyPictures.set(resource, null),
    );
  }
  return storeyPictures.get(resource) ?? '';
}

/** The storey the TV shows in the scene shown until the DM chooses one (`tvStartStorey`). */
export function tvStartStoreyNow(): string | undefined {
  const aside = state.scene.mapAside;
  return aside ? tvStartStorey(aside.storeys.map((s) => s.id)) : undefined;
}

/** The map and scene on the storey the TV shows (DC-160), with its picture's URL; null: the one shown. */
function atTvStorey(map: MapSidecar, ov: SceneOverride | null): { map: MapSidecar; ov: SceneOverride | null; imageUrl: string } | null {
  // None chosen: the ground floor – the TV follows nobody (DM 2026-12-05).
  const tv = ov?.aside?.tvStorey ?? tvStartStorey(storeysOf(map).map((x) => x.id))!;
  if (tv === shownStoreyOf(map) || !storeysOf(map).some((x) => x.id === tv)) return null;
  const at = atStorey(map, ov, tv);
  return { ...at, imageUrl: storeyPictureUrl(at.map.resource) };
}

function tvView(): TvView | null {
  // Without any scene file (the sample before a campaign is opened) the TV shows what is shown.
  const untabbed = state.scenePath === null && state.tabs.length === 0;
  if (!state.tvScenePath && !untabbed) return null;
  if (state.tvScenePath && state.tvScenePath !== state.scenePath) return backgroundView(state.tvScenePath);
  const own = { turn: state.turn, resource: state.mapResource, runs: state.effectRuns, mapFile: state.mapFile };
  const pending = state.tvMapPending && tvMap;
  // The TV shows another storey than the one shown (DC-160): built from the documents on it.
  // None chosen: the ground floor (`tvStartStorey`).
  const tvId = state.scene.sceneAside ? (state.scene.sceneAside.tvStorey ?? tvStartStoreyNow()) : undefined;
  const tvOther = !!state.mapDoc && !!tvId && tvId !== (state.scene.mapAside?.storey ?? shownStoreyOf(state.mapDoc));
  if (!state.mapDoc || (state.layer === 'scene' && !pending && !tvOther)) return { scene: state.scene, visible: state.visible, lights: state.lights, docs: () => (state.mapDoc ? docsFromView() : null), ...own };
  // The scene as shown (its state changes go to the TV at once), on the map the TV has.
  // Another storey on the TV (DC-160): it follows every change (a figure put there, its fog).
  const stamp = `${pending || tvOther ? `p${version}` : `v${viewVersion}`}|${caveVersion()}`;
  if (!tvCache || tvCache.version !== stamp) {
    // Editing the map or the start state: the TV shows the play state, with the map as the TV
    // has it (its changes wait for the DM, E-30) and the scene's changes as they are being edited.
    const map = pending ? tvMap! : mapSidecarFromScene(state.scene, state.mapResource, state.layer, state.mapDoc);
    let ov = state.layer === 'scene' ? docsFromView().ov : state.sceneDoc;
    if (ov && state.layer === 'start') {
      const fromView = sceneOverrideFromScene(state.scene, state.sceneName, ov.map, { round: state.round, turn: state.turn }, map, layerOf(ov));
      ov = { ...ov, overrides: fromView.overrides, added: fromView.added };
    }
    const other = atTvStorey(map, ov ?? null);
    const built = other ? sceneFromDocuments(other.map, other.ov, other.imageUrl, state.scene.table, 'scene') : sceneFromDocuments(map, ov, state.scene.map.imageUrl, state.scene.table, 'scene');
    // Its cave's walls (DC-155); not known yet: nothing seen.
    const scene = withCave(built, tvMapFile() ?? state.mapFile);
    const docs = { map, ov: ov ?? null };
    if (!scene) tvCache = { version: stamp, scene: built, visible: [], lights: [], docs };
    else {
      const own = { turn: state.turn, resource: state.mapResource, runs: state.effectRuns, mapFile: state.mapFile };
      const extras = sightExtras(scene, (id) => lowerView({ scene, visible: [], lights: [], docs: () => docs, ...own }, id)?.lights ?? null);
      const seen = withAssetDoors(scene);
      const vision = sightFrom(seen, extras);
      tvCache = { version: stamp, scene, visible: visiblePolygons(vision), lights: litSources(seen, extras), docs };
    }
  }
  // Table settings (blackout, rotation, centre) and the DM's pings stay live.
  tvCache.scene.table = state.scene.table;
  tvCache.scene.pings = state.scene.pings;
  const docs = tvCache.docs;
  return { scene: tvCache.scene, visible: tvCache.visible, lights: tvCache.lights, docs: () => docs, ...own };
}

function backgroundView(scenePath: string): TvView | null {
  const s = sessions.get(scenePath);
  if (!s) return null;
  const map = tvMap ?? openMaps.get(s.mapFile) ?? s.mapDoc;
  if (!map) return null;
  if (!backgroundTv || backgroundTv.session !== s || backgroundTv.info !== state.assetInfo || backgroundTv.map !== map || backgroundTv.caves !== caveVersion() || backgroundTv.views !== viewVersion) {
    const other = atTvStorey(map, s.sceneDoc);
    const built = other ? sceneFromDocuments(other.map, other.ov, other.imageUrl, state.scene.table, 'scene') : sceneFromDocuments(map, s.sceneDoc, s.imageUrl, state.scene.table, 'scene');
    // Its cave's walls (DC-155); not known yet: nothing seen.
    const scene = withCave(built, s.mapFile);
    const sight = scene ? (() => {
      const docs = { map, ov: s.sceneDoc };
      const extras = sightExtras(scene, (id) => lowerView({ scene, visible: [], lights: [], docs: () => docs, turn: s.turn, resource: s.mapResource, runs: s.effectRuns, mapFile: s.mapFile }, id)?.lights ?? null);
      const seen = withAssetDoors(scene);
      return { visible: visiblePolygons(sightFrom(seen, extras)), lights: litSources(seen, extras) };
    })() : { visible: [], lights: [] };
    const docs = { map, ov: s.sceneDoc };
    backgroundTv = { session: s, info: state.assetInfo, map, caves: caveVersion(), views: viewVersion, view: { scene: scene ?? built, ...sight, docs: () => docs, turn: s.turn, resource: s.mapResource, runs: s.effectRuns, mapFile: s.mapFile } };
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
