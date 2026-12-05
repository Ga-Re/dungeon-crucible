/**
 * DM map view. Map, grid, tokens and fog are drawn by the PixiJS renderer ported from
 * Dungeon-Manager (see-through fog for the DM); DM overlays are a 2D canvas on top. "Player
 * view" shows the table's frame with the table's own view component.
 */
import { useEffect, useRef } from 'react';
import type { Point } from '../core/geometry';
import { gridDistanceFeet, snapToCorner, squareBox } from '../core/grid';
import { onFrameBorder } from '../core/tvView';
import { clearArea, openArea } from '../core/fogModel';
import { circleArea, ellipseArea, strokeArea } from '../core/poly/shapes';
import { areaContains, partFromDrag, partFromPoints, vertexAt, type VertexRef } from '../core/areas';
import { assetShapes, footprintOf, hitsPlacement, ROTATE_STEP } from '../core/placement';
import { drawnPlacements } from '../core/interiors';
import { PlacingPanel } from './PlacingPanel';
import { MapToolbar } from './MapToolbar';
import { MapCatalogView } from './MapCatalog';
import { allPlacements } from '../core/persistence';
import { ASSET_DRAG } from './VaultPanels';
import { refreshVault, requestAssetUrls } from '../app/vault';
import { endsAt, nearestEnd, wallAt, type WallEnd } from '../core/walls';
import type { Polygon } from '../core/poly/types';
import { rectPolygon } from '../core/fogModel';
import type { MapAssetPlacement, TemplateShape, Token, Wall, Zone } from '../core/scene';
import { useI18n } from '../i18n/i18n';
import { hasMap } from '../core/emptyScene';
import { importMapIntoCampaign, putOnTv } from '../app/campaign';
import { Icon } from '../ui/Icon';
import { shownWays, wayClick } from '../app/ways';
import type { MessageKey } from '../i18n/en';
import { drawDmOverlay, MAP_ACCENT, rotateHandleAt, SOUND_HANDLE_PX, type OverlayState } from '../render/dmOverlay';
import { isSoundRef } from '../core/sound';
import { fitView, toMap, viewAt, type View } from '../render/viewTransform';
import { fogOptions } from '../render/fogOptions';
import { DARKNESS } from '../core/projection';
import { bindMap } from '../render/mapBinding';
import { KEPT_PICTURES, setPicturePainter } from '../app/mapPicture';
import { draftPathShapes, pathPointSegments, shownPathLines, shownPathShapes } from '../app/paths';
import type { PathShape } from '../render/pixi/path-layer';
import { pathMiddle } from '../core/pathLines';
import { beginScatter, endScatter, moveScatter } from '../app/scatter';
import { createRenderer, type Renderer, type TokenShape } from '../render/pixi/renderer';
import { beginGroundStroke, endGroundStroke, paintGround, shownTerrainLook, stepGroundSize, type GroundStroke } from '../app/terrain';
import { loadShownTerrain } from '../app/terrainFiles';
import { loadShownCave } from '../app/caveFiles';
import { cancelTransition, transitionClick } from '../app/transitions';
import { transitionsOf } from '../core/storeys';
import { beginCaveStroke, caveBelowOutlines, caveEdgeShapes, digCave, digCaveShape, endCaveStroke, shownCave, shownCaveLook, stepCaveSize, type CaveStroke } from '../app/cave';
import { caveVersion } from '../app/caveState';
import { terrainVersion } from '../app/terrainState';
import { textureImagesVersion } from '../app/textureImages';
import { drawBuildingPart, shownFloors } from '../app/buildings';
import { drawRoofPart, roofShapes, roofToolClick } from '../app/roofs';
import { beginTransform, chooseInFrame, chosenRefs, deleteChosen, shiftChoose, type ChosenRef, inChosenFrame, mixedMarks, transformChosen, transformHandles, type TransformBase } from '../app/chosen';
import { cornerScale, moveBy, turnFromDrag, type Affine } from '../core/transform';
import { drawMaterialPart, fillMaterialRoom, frayMaterialPart, materialBrushMask, materialShapes, paintMaterialStroke, drawnMaterials, shownDug } from '../app/materials';
import { elementMarks } from '../app/mapBrowser';
import { editingMap, shownInEditor, withoutHiddenBuildings } from '../app/editorFlags';
import { showStorey, shownStorey, shownStoreys } from '../app/storeys';
import { openLook, type OpenLook } from '../core/openLook';
import { drawStepPart, paintStepStroke, drawStepDraft, shownOpenLook, stepBrushMask, type StepNames } from '../app/land';
import { crustShapes, drawWaterPart, frayShape, paintWaterStroke, shownWaters, waterBrushMask, waterShapes } from '../app/waters';
import {
  drawPatternPart, paintPatternStroke, patternBrushPx, patternStrokeLook, shownPatterns, shownPatternShapes, shapesOfPatterns,
} from '../app/patterns';
import {
  addShapePoint, beginShapeEdit, clearShapeSelection, deleteSelectedShape, moveSelectedShape, moveShapePoint, pickPattern, pickWallLine, removeShapePoint, rotateSelectedOpening,
  selectedPattern, selectedShape, selectedWallLine, selectShapePoint, shapeEdgeAt, shapePointAt, shapePointPosition, moveOpening, pickOpening,
  chooseWallJoint, moveSelectedWalls, pickBuilding, selectedBuilding, pickLand, selectedLand, pickWater, selectedWater, pickZone, removeSelectedWallJoint, selectedZone, splitSelectedWall, pickPathLine, selectedPathLine, pickCaveEdge, selectedCavePiece, type CavePiece,
  selectedOpening, frameOf, pickRoof, pickTransition, selectedTransition, chosenMoreMarks, pickMaterial,
} from '../app/shapeSelection';
import type { Building, Land, Material, Opening, PathLine, Pattern, Roof, StoreyTransition, WallLine, Water } from '../core/sidecar';
import { openingSegments, shownOpeningPictures, shownOpenings, shownWallGroups, shownWallLines, sightOnlyWallSegments, wallLineSegments } from '../app/walls';
import { openingSpot, placeFreeOpening, placeOpening } from '../app/openings';
import { openingFrame } from '../core/openings';
import { flattenWall, wallMiddle, wallThickness } from '../core/wallLines';
import { bendThrough, freeformOutline, freeformPart, type FreePoint } from '../core/patterns';
import { rendererCanvas } from '../render/pixi/gl-canvas';
import { TableView } from '../table/TableView';
import { PREVIEW_SOURCE } from './previewSource';
import {
  addPing, addTemplate, applyFogArea, cancelAreaCommand, checkpoint, drawAreaPart, finishAreaCommand, moveAreaCorner, getVersion, initiativeOrder, log, moveToken, moveTvView, tvFrame,
  addCreatureToken, addLight, addSound, lightAt, removeSound, selectSound, soundAt, updateSound, removeToken, revealZone, selectLight, selectToken, selectZone, snapPoint, state, TEST_TOKEN_ID, figuresElsewhere, fogShown, setHintFolded, testFog, testing, toggleDmFog, toggleDoor, toggleLight, useStore, zoneAt,
  cancelCalibration, finishCalibration, moveCalibration, setCalibrationBox,
  activateAsset, previewPlacing, stopPlacing, placedFootprint, placedPivot, turnPlacedAssetTo, answerInteriorAsk, answerTransitionAsk, answerTvAsk, applyMapToTv, assetDoors, sightWalls, withAssetDoors, anyAssetAt, assetExtras, currentChanges, editableAssets, toggleHidden, cycleAssetVariant, moveAssetTo, placeAsset, placedAssetAt, selectPlacedAsset,
  addWallPoint, bendLastWallSection, changeChosenAssets, chosenAssetIds, deleteChosenAssets, recomputeVision, cancelWallCommand, continueWallAt, deleteSelectedWalls, finishWallCommand, mergeWallAt, moveWallEnds, selectWall, selectWallChain, undoWallPoint,
  chooseNothing, clearSelection, beginStamp, moveStamp, endStamp, setPlacing, endPasteCommand, pasteAt, pasteGhost, selectArea, selectionNow, setTool, shownTerrainKey, selectable,
  storeyPictureUrl,
} from '../app/store';
import { shownStoreyOf, storeyBelow } from '../core/storeys';
import { pictureUrl, pictureVersion } from '../app/mapPicture';
import { loadImageOnce } from '../render/mapImages';
import { terrainKey as storeyKey } from '../app/terrainState';

/** Drag-and-drop type for creatures dragged from the browser onto the map. */
export const CREATURE_DRAG = 'application/x-dc-creature';

/** Commands other UI parts can trigger on the active map view. */
export const mapCommands: { fit: () => void; centre: () => Point | null; show: (p: Point) => void } = { fit: () => undefined, centre: () => null, show: () => undefined };

const HINTS: Partial<Record<string, MessageKey>> = {
  ways: 'hint.ways', select: 'hint.select', pan: 'hint.pan', measure: 'hint.measure', ping: 'hint.ping', calibrate: 'hint.calibrate',
  area: 'hint.area', wall: 'hint.wall', paths: 'hint.paths', hide: 'hint.hide', ground: 'hint.ground', cave: 'hint.cave', transitions: 'hint.transitions', patterns: 'hint.patterns', buildings: 'hint.buildings', roofs: 'hint.roofs', water: 'hint.water', materials: 'hint.material', raise: 'hint.raise', lower: 'hint.lower', lava: 'hint.lava', openings: 'hint.openings',
  'fog-rect': 'hint.fogRect', 'fog-ellipse': 'hint.fogEllipse', 'fog-polygon': 'hint.fogPolygon', 'fog-lasso': 'hint.fogLasso',
  'fog-brush': 'hint.fogBrush', 'reveal-room': 'hint.revealRoom', light: 'hint.light',
  cone: 'hint.template', sphere: 'hint.template', line: 'hint.template', cube: 'hint.template',
  selection: 'hint.selection', paste: 'hint.paste',
};

/** Whether the cave tool fills rock back: the panel's switch, Alt the other way round (DC-205). */
const caveFills = (alt: boolean): boolean => alt !== state.caveOptions.fill;

type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  /** The TV's view held by its border (DC-055): the pointer's offset from its centre. */
  | { kind: 'tv-frame'; ox: number; oy: number }
  | { kind: 'token'; id: string; ox: number; oy: number; start: Point; moved: boolean }
  | { kind: 'measure'; a: Point; b: Point }
  | { kind: 'select-area'; a: Point; b: Point; path: Point[]; mode: 'replace' | 'add' | 'subtract' }
  | { kind: 'select-frame'; a: Point; b: Point; how: 'set' | 'add' | 'remove'; before: ChosenRef[] }
  | { kind: 'chosen-move'; base: TransformBase; start: Point; moved: boolean }
  | { kind: 'chosen-scale'; base: TransformBase; anchor: Point; corner: Point; start: Point; moved: boolean }
  | { kind: 'chosen-turn'; base: TransformBase; center: Point; start: Point; moved: boolean }
  | { kind: 'area-drag'; tool: 'rect' | 'ellipse'; a: Point; b: Point }
  | { kind: 'area-path'; path: Point[] }
  | { kind: 'area-corner'; at: VertexRef }
  | { kind: 'wall-ends'; ends: WallEnd[]; to: Point; moved: boolean }
  | { kind: 'asset-move'; id: string; ox: number; oy: number; moved: boolean; activate?: boolean }
  | { kind: 'stamp' }
  /** A stroke of the scatter tool (DC-151). */
  | { kind: 'scatter' }
  | { kind: 'asset-turn'; id: string; pivot: Point; from: number; start: number; moved: boolean }
  /** A sound source (E-37): moved, or its radius dragged at the handle on its edge. */
  | { kind: 'sound-move'; id: string; ox: number; oy: number; moved: boolean }
  | { kind: 'sound-radius'; id: string; moved: boolean }
  | { kind: 'calib-box'; a: Point }
  | { kind: 'calib-move'; last: Point }
  | { kind: 'template'; shape: TemplateShape; a: Point; b: Point }
  | { kind: 'fog-rect' | 'fog-ellipse'; a: Point; b: Point; invert: boolean; circle: boolean }
  | { kind: 'fog-path'; tool: 'fog-lasso' | 'fog-brush'; path: Point[]; invert: boolean }
  /** The ground brush held (DC-146): it paints in every frame, from where it was to where it is. */
  | { kind: 'ground'; stroke: GroundStroke; last: Point; at: Point; time: number }
  /** The pattern tool (DC-147): a rectangle or circle dragged, a brush stroke, a corner dragged; `cut`: Alt, holes. */
  /** A rectangle or circle dragged for a pattern, a building or water (DC-147, DC-154, DC-157). */
  | { kind: 'pattern-drag'; tool: 'rect' | 'ellipse'; a: Point; b: Point; cut: boolean; target: 'pattern' | 'building' | 'water' | 'cave' | 'roof' }
  /** A brush stroke, shown as the patterns it makes while painted (`preview`, made at most every few frames). */
  | { kind: 'pattern-brush'; path: Point[]; cut: boolean }
  /** A water or lava brush stroke (DC-157): shown as a mask until let go (DM 2026-12-01, as Dungeondraft). */
  | { kind: 'water-brush'; path: Point[]; cut: boolean; mask: Polygon | null; maskOf: number }
  /** A free-standing opening dragged from one end to the other (DC-149). */
  | { kind: 'opening-free'; a: Point; b: Point }
  | { kind: 'cave'; stroke: CaveStroke; last: Point }
  /** A corner dragged: grabbed `ox`/`oy` beside it; `moved`: its undo step is taken; `to`: where it is now. */
  | { kind: 'shape-point'; at: VertexRef; ox: number; oy: number; moved: boolean; to: Point }
  /** The pattern or wall chosen (DC-150) dragged whole: from how it was (`base`), by (dx, dy) so far; `moved`: its undo step is taken. */
  | { kind: 'shape-move'; base: Pattern | Building | Water | Roof | StoreyTransition | Material | Land | WallLine | PathLine | Opening | Zone | CavePiece; start: Point; moved: boolean; dx: number; dy: number; at: Point }
  /** The simple walls selected, moved whole with Ctrl (DC-150): as they were when the drag began. */
  | { kind: 'walls-move'; base: Wall[]; start: Point; moved: boolean; dx: number; dy: number }

/** The overlay is drawn again at least this often (ms) while nothing tells it changed. */
const OVERLAY_REFRESH_MS = 250;

export function MapView() {
  const viewAsPlayer = useStore((s) => s.viewAsPlayer);
  const source = PREVIEW_SOURCE;
  return viewAsPlayer ? <TableView source={source} /> : <DmMap />;
}

function DmMap() {
  const { t } = useI18n();
  /** What a storey made by raising or lowering the ground is called (E-113). */
  const stepNames = (): StepNames => ({ above: t('storeys.plateau'), below: t('storeys.pit') });
  /** For the overlay, drawn outside React's renders. */
  const tvLabel = useRef('');
  tvLabel.current = t('overlay.tvFrame');
  const tool = useStore((s) => s.tool);
  const ws = useStore((s) => s.ws);
  const sceneVersion = useStore((s) => s.sceneVersion);
  const mapPresent = useStore((s) => hasMap(s.scene));
  const catalog = useStore((s) => s.ws === 'forge' && s.forgeCatalog);
  const editStart = useStore((s) => s.editStart);
  const campaignOpen = useStore((s) => !!s.campaign);
  const dmFogHidden = useStore((s) => s.dmFogHidden);
  const hintFolded = useStore((s) => s.hintFolded);
  const wrapRef = useRef<HTMLDivElement>(null);
  /** Holds the renderer's canvas, one per renderer (`gl-canvas.ts`). */
  const glRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ zoom: 0.4, x: 20, y: 20, rot: 0 });
  /** The frame round what is chosen (DC-150), its handles a screen-sized distance away. */
  const framed = () => transformHandles(10 / view.current.zoom, 26 / view.current.zoom);
  const drag = useRef<Drag | null>(null);
  const polygonDraft = useRef<Point[]>([]);
  /** A freeform pattern being clicked (DC-147): its points, the lines Shift bent. */
  const freeDraft = useRef<FreePoint[]>([]);
  const mouse = useRef<Point>({ x: 0, y: 0 });
  const space = useRef(false);
  /** Alt held: area parts are drawn without snapping (shown so in the preview). */
  const altHeld = useRef(false);
  /** The pointer is over the map (the drawing cursor shows only then). */
  const hover = useRef(false);
  /**
   * The view's size when the map was last fitted, for a moment: the layout may still change right
   * after (leaving the map catalog, which has a dock layout of its own), and the map is fitted again
   * then. Moving or zooming the map ends it.
   */
  const fitSettle = useRef<{ until: number; width: number; height: number } | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current!;
    const gl = rendererCanvas(glRef.current!);
    const canvas = gl.canvas;
    const overlay = overlayRef.current!;
    let renderer: Renderer | null = null;
    let map: ReturnType<typeof bindMap> | null = null;
    let dropPainter: (() => void) | null = null;
    let disposed = false;
    let raf = 0;
    let pushed = -1;
    let pushedTerrain = '';
    let pushedCave = '';
    let pushedBelow: string | null = null;
    let pushedBelowOpen: OpenLook[] = [];
    let pushedCutouts: ReturnType<typeof shownOpenLook> | null = null;
    let belowToken = 0;
    let pushedPatterns: { list: unknown; floors: unknown; key: string } = { list: null, floors: null, key: '' };
    let pushedStroke = '';
    let pushedPaths: { list: unknown; waters: unknown; caveEdges: unknown; key: string } = { list: null, waters: null, caveEdges: null, key: '' };
    let pushedWaters: unknown = null;
    let pushedMaterials: { list: unknown; key: string; dug: number | null } = { list: null, key: '', dug: null };
    let pushedRoofs: { shapes: unknown; alpha: number } = { shapes: null, alpha: 1 };
    let pushedAnimations = true;
    let pushedWalls: { list: unknown; openings: unknown; open: unknown; key: string } = { list: null, openings: null, open: null, key: '' };
    let lastCam = '';
    const size = () => ({ width: Math.max(1, wrap.clientWidth), height: Math.max(1, wrap.clientHeight) });

    const fit = () => {
      const s = size();
      const m = state.scene.map;
      if (!hasMap(state.scene)) {
        view.current = { zoom: 1, x: 0, y: 0, rot: 0 };
        return;
      }
      view.current = fitView({ x: 0, y: 0, w: m.widthPx, h: m.heightPx }, s, 0);
      fitSettle.current = { until: performance.now() + 1500, ...s };
    };
    mapCommands.fit = fit;
    // The middle of what the map view shows, in map pixels (placing from the keyboard).
    mapCommands.centre = () => {
      const s = size();
      return toMap(view.current, { x: s.width / 2, y: s.height / 2 });
    };
    // Brings `p` to the middle of the view, at the zoom there is.
    mapCommands.show = (p) => {
      const s = size();
      const v = view.current;
      view.current = viewAt(p, { x: s.width / 2, y: s.height / 2 }, v.zoom, v.rot);
    };
    fit();

    void createRenderer({ canvas, size: size(), resolution: window.devicePixelRatio || 1, background: '#0e0f11' }).then((r) => {
      if (disposed) {
        r.destroy();
        return;
      }
      renderer = r;
      map = bindMap(r, wrap, (e) => console.error(e));
      // The storey picture made on saving (DC-152) is painted on this window's GPU.
      // The pictures painted last are kept (the storey shown and the ones next to it): a change paints only its tiles onto them.
      const kept = new Map<string, HTMLCanvasElement>();
      dropPainter = setPicturePainter(async (input, part) => {
        const had = kept.get(part.key);
        const before = had && part.dirty !== 'all' ? { canvas: had, dirty: part.dirty } : undefined;
        // Half painted, it must not be painted on: kept again only once it is whole.
        kept.delete(part.key);
        const canvas = await r.paintPicture(input, { onto: before });
        kept.set(part.key, canvas);
        for (const key of kept.keys()) {
          if (kept.size <= KEPT_PICTURES) break;
          kept.delete(key);
        }
        // Encoded beside the page, not in it.
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9));
        if (!blob) throw new Error('WebP');
        return new Uint8Array(await blob.arrayBuffer());
      });
    });

    const push = (r: Renderer) => {
      const sc = state.scene;
      const cell = sc.map.grid.cellWidth;
      void map?.set(sc.map.imageUrl, sc.map.isVideo);
      // A map built with the tools has no picture of its own: grid, fog and light take its size.
      r.setMapSize({ width: sc.map.widthPx, height: sc.map.heightPx });
      // The painted ground (DC-146): read once when its map shows.
      void loadShownTerrain();
      // The cave's mask (DC-155): read once when its map shows.
      void loadShownCave();
      // While calibrating, the grid is always shown: it is what is being adjusted.
      r.setGrid((state.showGrid || state.calibration) && sc.map.grid.type === 'square' ? { cellSizePx: cell, offsetXPx: sc.map.grid.originX, offsetYPx: sc.map.grid.originY, alpha: 0.18 } : null);
      // Placed assets: their files' URLs are looked up once, the first time they are shown.
      // Hidden in the editor (E-110): not drawn while the map is edited.
      const placements = shownInEditor(allPlacements(sc));
      // Houses (E-29): in a scene as switched there, the DM seeing through roofs if set; the Map Forge shows outsides.
      const inScene = state.layer !== 'map';
      const drawn = drawnPlacements(placements, state.assetInfo, inScene ? sc.interiorsOn : {}, inScene && state.roofsSeeThrough);
      // Inner pictures are looked up with their houses, so switching shows them at once.
      const inner = placements.flatMap((a) => state.assetInfo[a.assetPath]?.interior?.asset ?? []);
      // The placing mode's preview (DC-116): see-through, above the rest – in this window only.
      const pl = state.placing;
      const ghost = pl?.at && !isSoundRef(pl.next.path) ? [{ id: '__placing', assetPath: pl.next.path, x: pl.at.x, y: pl.at.y, rotation: pl.at.rotation, scale: pl.next.scale, ...(pl.next.flip ? { flip: true } : {}), alpha: 0.55 }] : [];
      requestAssetUrls([...new Set([...placements.map((a) => a.assetPath), ...inner, ...ghost.map((g) => g.assetPath)])]);
      // In a scene, effects follow its state (switched off, played once); the Map Forge shows all.
      r.setAssets(assetShapes([...drawn, ...ghost], state.assetInfo, sc.map.grid, inScene ? { effectsOn: sc.effectsOn, runs: state.effectRuns } : undefined));
      const active = state.ws === 'play' ? initiativeOrder()[state.turn]?.id : undefined;
      const tokenShape = (k: Token): TokenShape => ({
        id: k.id, name: k.label, x: k.x - (k.size * cell) / 2, y: k.y - (k.size * cell) / 2, width: k.size * cell, height: k.size * cell,
        color: k.ringColor, selected: k.id === state.selectedTokenId, hidden: k.hidden, active: k.id === active,
        image: k.creatureId ? state.tokenImages[k.creatureId] : undefined,
      });
      // The figures of the other storeys too (DM 2026-12-05): pale – they are not on the storey shown and are
      // moved where they stand –, those higher up over the ceilings. Under the figures of this storey.
      const elsewhere = inScene ? figuresElsewhere(sc) : [];
      r.setTokens([...elsewhere.map((e): TokenShape => ({ ...tokenShape(e.token), selected: false, elsewhere: true, above: e.above })), ...sc.tokens.map(tokenShape)]);
      // The DM sees all light, unclipped (the TV gets only what players see, see projection.ts).
      r.setLighting(
        sc.ambient === 'lit'
          ? null
          : { darkness: DARKNESS, lit: [...state.lights, ...state.lightsBelow].flatMap((l) => l.area), glows: [...state.lights, ...state.lightsBelow].map((l) => ({ x: l.x, y: l.y, brightPx: l.brightPx, dimPx: l.dimPx, color: l.color, animation: l.animation, area: l.area })), softEdge: cell * 0.35 },
      );
      const editMode = state.ws === 'forge';
      // The test figure (DC-196): the map being edited shows the fog as the figure leaves it – see-through, the map is still worked on.
      const trying = testing();
      if ((editMode && !trying) || state.dmFogHidden) {
        r.setMemory(null);
        r.setFog(null);
        return;
      }
      const see = trying || state.dmSeeThrough ? 0.55 : 1;
      if (trying) {
        const fog = testFog();
        const effect = sc.fogEffect ?? { biome: sc.map.biome, strength: sc.map.biomeStrength };
        r.setMemory(clearArea(fog, state.visible), { opacity: state.memoryOpacity * see, softEdge: state.fogLook.softEdges ? cell * 0.25 : 0 });
        r.setFog(openArea(fog, state.visible), fogOptions({ look: state.fogLook, cellSizePx: cell, seedKey: state.mapResource || state.mapFile, effect, opacity: see, quick: state.fogQuick }));
        return;
      }
      const effect = sc.fogEffect ?? { biome: sc.map.biome, strength: sc.map.biomeStrength };
      // With what is explored on the storeys below, where one sees down to them.
      const shown = fogShown(sc);
      r.setMemory(clearArea(shown, state.visible), { opacity: state.memoryOpacity * see, softEdge: state.fogLook.softEdges ? cell * 0.25 : 0 });
      r.setFog(openArea(shown, state.visible), fogOptions({ look: state.fogLook, cellSizePx: cell, seedKey: state.mapResource || state.mapFile, effect, opacity: see, quick: state.fogQuick }));
    };

    /** Something was done with pointer or keys since the overlay was drawn. */
    let touched = true;
    let drawnOverlay = { key: '', at: 0 };
    const touch = () => (touched = true);
    const TOUCHES = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'keydown', 'keyup', 'wheel', 'dragover', 'drop'] as const;
    for (const type of TOUCHES) window.addEventListener(type, touch, true);

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = renderer;
      const s = size();
      if (r) {
        r.resize(s);
        const settle = fitSettle.current;
        if (settle && (s.width !== settle.width || s.height !== settle.height)) {
          if (performance.now() < settle.until) fit();
          else fitSettle.current = null;
        }
        const v = getVersion();
        if (v !== pushed) {
          pushed = v;
          push(r);
        }
        // The ground brush held paints as long as it is held (Dungeondraft: the longer, the more).
        const d = drag.current;
        if (d?.kind === 'ground') {
          const now = performance.now();
          // Undone, or another map shown while held: the stroke is over.
          if (paintGround(d.stroke, d.last, d.at, Math.min(0.1, (now - d.time) / 1000))) {
            d.time = now;
            d.last = d.at;
          } else {
            drag.current = null;
            endGroundStroke(d.stroke);
          }
        }
        // The ground shown: another map or storey, painted, its textures there or the grid changed.
        const terrainKey = `${shownTerrainKey()}|${terrainVersion()}|${state.scene.map.grid.cellWidth}|${state.textures.entries.length}|${textureImagesVersion()}`;
        if (terrainKey !== pushedTerrain) {
          pushedTerrain = terrainKey;
          r.setTerrain(shownTerrainLook());
        }
        // Where the storey shown has no ground (E-113): open, the storey below showing.
        const cutouts = shownOpenLook();
        if (cutouts !== pushedCutouts) {
          pushedCutouts = cutouts;
          r.setCutouts(cutouts.areas.length ? cutouts : null);
        }
        // The storey below (DC-160): dimmed everywhere while "Darunter zeigen" is on; else whole inside the cutouts.
        const viewMap = state.mapDoc ? { ...state.mapDoc, aside: state.scene.mapAside ?? state.mapDoc.aside } : null;
        const lower = (state.showBelow || cutouts.areas.length > 0) && viewMap ? storeyBelow(viewMap, shownStoreyOf(viewMap)) : null;
        // With it the storeys further down (E-114), as long as each one above is open somewhere.
        const chain: { image: string; url: string | null; open: OpenLook }[] = [];
        const all = viewMap?.aside?.storeys ?? [];
        for (let i = lower ? all.findIndex((x) => x.id === lower.id) : -1; i >= 0; i--) {
          const storey = all[i]!;
          const key = storeyKey(state.mapFile, storey.id);
          // Its own picture under what is built on it (a video shows nothing here; a map that comes with the app has no file to load).
          const media = storey.ground.media;
          const file = media && !media.isVideo && !media.resource.startsWith('builtin:') ? media.resource : '';
          const open = openLook({ ...viewMap!.aside!, storey: storey.id }, state.scene.map.grid, state.scene.map);
          chain.push({ image: file ? storeyPictureUrl(file) : '', url: key ? pictureUrl(key, pictureVersion(key)) : null, open });
          if (!open.areas.length) break;
        }
        const shownBelow = chain.filter((c) => c.url || c.image);
        const belowKey = shownBelow.length ? `${shownBelow.map((c) => `${c.image}|${c.url ?? ''}`).join('>')}|${state.showBelow}` : null;
        // (Where each is open: the same object while nothing changed.)
        const sameOpen = shownBelow.length === pushedBelowOpen.length && shownBelow.every((c, i) => c.open === pushedBelowOpen[i]);
        if (belowKey !== pushedBelow || !sameOpen) {
          pushedBelowOpen = shownBelow.map((c) => c.open);
          pushedBelow = belowKey;
          const mine = ++belowToken;
          const dim = state.showBelow;
          if (!belowKey) r.setBelow([]);
          else {
            const load = (url: string | null) => (url ? loadImageOnce(url).catch(() => null) : Promise.resolve(null));
            void Promise.all(shownBelow.map((c) => Promise.all([load(c.image), load(c.url)]).then((images) => images.filter((x) => x !== null)))).then(([images, ...under]) => {
              if (mine !== belowToken) return;
              // The deepest one is drawn whole: nothing under it would show where it is open.
              const cut = (i: number) => (i < shownBelow.length - 1 ? shownBelow[i]!.open : null);
              r.setBelow(images!, dim ? 0.4 : 1, !dim, { own: cut(0), under: under.map((u, i) => ({ images: u, cutouts: cut(i + 1) })) });
            });
          }
        }
        // The cave (DC-155): another map or storey, dug, its look changed.
        const caveKey = `${shownTerrainKey()}|${caveVersion()}|${terrainVersion()}|${getVersion()}|${JSON.stringify(shownCave() ?? null)}|${state.scene.map.widthPx}x${state.scene.map.heightPx}|${state.scene.map.grid.cellWidth}|${textureImagesVersion()}`;
        if (caveKey !== pushedCave) {
          pushedCave = caveKey;
          r.setCave(shownCaveLook());
        }
        // The pattern areas (DC-147): changed, their pictures loaded, the grid changed.
        const patterns = shownPatterns();
        const patternKey = `${state.scene.map.grid.cellWidth}|${state.textures.entries.length}|${textureImagesVersion()}`;
        // Building floors (DC-154) lie under the pattern areas.
        const floors = withoutHiddenBuildings(shownFloors());
        if (patterns !== pushedPatterns.list || floors !== pushedPatterns.floors || patternKey !== pushedPatterns.key) {
          pushedPatterns = { list: patterns, floors, key: patternKey };
          const shapes = shownPatternShapes();
          r.setPatterns(floors.length ? [...shapesOfPatterns(floors), ...shapes] : shapes);
        }
        // A brush stroke being painted (DC-168) shows at once as a band of its texture; the area it
        // makes is worked out when it ends. A stroke that cuts out shows on the overlay instead.
        const dp = drag.current;
        const strokeKey = dp?.kind === 'pattern-brush' && !dp.cut ? `${dp.path.length}|${patternKey}` : '';
        if (strokeKey !== pushedStroke) {
          pushedStroke = strokeKey;
          const look = strokeKey ? patternStrokeLook() : null;
          r.setPatternStroke(look && dp?.kind === 'pattern-brush' ? { ...look, points: dp.path } : null);
        }
        // Animations on or off (DM 2026-12-01): this view only, the TV goes on.
        if (state.animations !== pushedAnimations) {
          pushedAnimations = state.animations;
          r.setAnimations(state.animations);
        }
        // Water (DC-157): when it changed (a brush stroke shows as a mask until let go).
        const waters = shownInEditor(shownWaters());
        const cellPx = state.scene.map.grid.cellWidth;
        if (waters !== pushedWaters) {
          pushedWaters = waters;
          r.setWaters(waterShapes(waters));
        }
        // Materials (DC-161): changed, their pictures loaded, the grid changed (hidden in the editor: not drawn).
        const materials = drawnMaterials(true);
        // A rise's strip is open where its cave is dug: it follows the cave's mask.
        const dug = materials.some((m) => m.edgeSkipsDug) ? shownDug() : null;
        if (materials !== pushedMaterials.list || patternKey !== pushedMaterials.key || (dug?.revision ?? null) !== pushedMaterials.dug) {
          pushedMaterials = { list: materials, key: patternKey, dug: dug?.revision ?? null };
          const m = materialShapes(materials, cellPx, dug);
          r.setMaterials(m.fills, m.edges);
        }
        // Roofs (DC-160): as the DM's view shows them; built again only when they changed.
        const roofs = roofShapes();
        if (roofs.shapes !== pushedRoofs.shapes || roofs.alpha !== pushedRoofs.alpha) {
          pushedRoofs = roofs;
          r.setRoofs(roofs.shapes, roofs.alpha);
        }
        // Paths (DC-156): changed, their pictures loaded, the grid changed. A path being drawn shows as
        // it will be, up to the pointer (Dungeondraft): worked out when its points or the pointer moved.
        const pathList = shownPathLines();
        // Lava's textured crust (DM 2026-12-01) comes with the paths, under them.
        // The cave's edge strip (DC-155) under them too.
        const caveEdges = caveEdgeShapes();
        const crusts = [...caveEdges, ...crustShapes(waters, cellPx)];
        const withCrusts = (shapes: PathShape[]) => (crusts.length ? [...crusts, ...shapes] : shapes);
        const wc = state.wallCommand;
        const drawingPath = state.tool === 'paths' && wc?.target === 'path' && wc.points.length > 0;
        if (drawingPath) {
          const to = wallTarget(mouse.current, altHeld.current);
          const draftKey = `${JSON.stringify(wc.points)}|${to.x}|${to.y}|${JSON.stringify(state.pathOptions)}|${patternKey}|${view.current.zoom}`;
          if (draftKey !== pushedPaths.key) {
            const shapes = draftPathShapes(to, HANDLE_PX / view.current.zoom);
            // Drawn again as it is once the drawing ends.
            pushedPaths = { list: null, waters: null, caveEdges: null, key: draftKey };
            r.setPaths(withCrusts(shapes ?? shownPathShapes()));
          }
        } else if (pathList !== pushedPaths.list || waters !== pushedPaths.waters || caveEdges !== pushedPaths.caveEdges || patternKey !== pushedPaths.key) {
          pushedPaths = { list: pathList, waters, caveEdges, key: patternKey };
          r.setPaths(withCrusts(shownPathShapes()));
        }
        // Walls drawn as lines (DC-148): changed, their pictures loaded, the grid changed, a door opened or closed.
        const wallLines = shownWallLines();
        const openingList = shownOpenings();
        const open = state.scene.openingsOpen;
        if (wallLines !== pushedWalls.list || openingList !== pushedWalls.openings || open !== pushedWalls.open || patternKey !== pushedWalls.key) {
          pushedWalls = { list: wallLines, openings: openingList, open, key: patternKey };
          r.setWalls(shownWallGroups(), shownOpeningPictures());
        }
        const v2 = view.current;
        const camKey = `${v2.zoom}|${v2.x}|${v2.y}|${v2.rot}|${s.width}|${s.height}`;
        if (camKey !== lastCam) {
          lastCam = camKey;
          const c = toMap(v2, { x: s.width / 2, y: s.height / 2 });
          r.setCamera({ centerX: c.x, centerY: c.y, zoom: v2.zoom, rotation: v2.rot });
        }
        // Drawn in this animation frame, with the overlay below – not a frame behind the pointer.
        r.flush();
      }
      const dpr = window.devicePixelRatio || 1;
      if (overlay.width !== Math.round(s.width * dpr) || overlay.height !== Math.round(s.height * dpr)) {
        overlay.width = Math.round(s.width * dpr);
        overlay.height = Math.round(s.height * dpr);
      }
      const g = overlay.getContext('2d');
      // Doors of placed assets are drawn like other doors (E-29); in a scene with their gaps.
      // Walls without a picture show as their sight lines to the DM in the Map Forge (DC-148).
      // Openings kept aside (DC-149) show as their door, window and secret-door lines, as the plain ones do.
      // Hidden in the editor (E-110): areas, lights and sounds left out while the map is edited.
      const sc = state.scene;
      const shownSc = editingMap() ? { ...sc, zones: [...shownInEditor(sc.zones)], lights: [...shownInEditor(sc.lights)], sounds: [...shownInEditor(sc.sounds)] } : sc;
      // The overlay is worked out and drawn again when something it shows may have changed: the state,
      // the view, anything done with pointer or keys, a ping running – and a few times a second for
      // what none of these tell (a picture that came).
      const at = performance.now();
      const v3 = view.current;
      const overlayKey = `${getVersion()}|${v3.zoom}|${v3.x}|${v3.y}|${v3.rot}|${overlay.width}x${overlay.height}`;
      const due = touched || overlayKey !== drawnOverlay.key || state.scene.pings.length > 0 || at - drawnOverlay.at > OVERLAY_REFRESH_MS;
      if (!due) return;
      touched = false;
      drawnOverlay = { key: overlayKey, at };
      if (g) drawDmOverlay(g, state.ws === 'forge' ? { ...shownSc, walls: [...sc.walls, ...assetDoors(sc), ...sightOnlyWallSegments(), ...openingSegments()] } : withAssetDoors(sc), state.vision, view.current, dpr, overlayState(), Date.now());
    };
    raf = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      for (const type of TOUCHES) window.removeEventListener(type, touch, true);
      cancelAnimationFrame(raf);
      map?.dispose();
      dropPainter?.();
      renderer?.destroy();
      gl.remove();
    };
  }, []);

  useEffect(() => {
    if (sceneVersion > 0) mapCommands.fit();
  }, [sceneVersion]);

  // Another tool or pattern or building shape: a freeform shape half clicked is dropped.
  const patternShape = useStore((s) => s.patternOptions.shape);
  const buildingShape = useStore((s) => s.buildingOptions.shape);
  const caveShape = useStore((s) => s.caveOptions.shape);
  useEffect(() => {
    freeDraft.current = [];
  }, [tool, patternShape, buildingShape, caveShape, sceneVersion]);
  // The transition tool put away: its first end goes (DC-160; another storey shown keeps it).
  useEffect(() => {
    if (tool !== 'transitions') cancelTransition();
  }, [tool]);

  // Placed assets need the library's asset data (size, group, file): read when a scene opens.
  const root = useStore((s) => s.root?.root);
  useEffect(() => {
    void refreshVault();
  }, [sceneVersion, root]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') altChanged(true);
      if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')) return;
      // The map catalog covers the map (E-32), the settings dialog everything (E-101): their keys do not reach the map behind.
      if ((state.ws === 'forge' && state.forgeCatalog) || state.settingsOpen) return;
      if (e.code === 'Space') space.current = true;
      if (e.key === 'Escape' && state.placing) {
        // The placing mode ends (DC-116).
        stopPlacing();
        return;
      }
      if (e.key === 'Escape') {
        // A polygon being clicked goes first; then the running command.
        const drawing = polygonDraft.current.length > 0 || freeDraft.current.length > 0 || drag.current !== null;
        if (state.pasteCommand && !drag.current) {
          endPasteCommand();
          return;
        } else if (state.selectionCommand && !drag.current) {
          if (selectionNow()) clearSelection();
          else setTool('select');
          return;
        }
        // A corner dragged so far stays where it is, as a valid shape.
        const dd = drag.current;
        if (dd?.kind === 'shape-point' && dd.moved) moveShapePoint(dd.at, dd.to, true);
        // Nothing being drawn or dragged: Escape lets go of the pattern or wall chosen.
        else if (!dd && state.tool === 'select') {
          if (state.chosenMixed.length) chooseNothing();
          else clearShapeSelection();
        }
        // A move, turn or scale of what is chosen stays as far as it went (sight worked out in full).
        else if (dd && (dd.kind === 'chosen-move' || dd.kind === 'chosen-scale' || dd.kind === 'chosen-turn') && dd.moved) recomputeVision();
        drag.current = null;
        polygonDraft.current = [];
        freeDraft.current = [];
        if (state.calibration) cancelCalibration();
        else if (state.wallCommand) cancelWallCommand();
        else if (!drawing && state.areaCommand) cancelAreaCommand();
      }
      if (e.key === 'Escape' && state.transitionDraft) cancelTransition();
      if (e.key === 'Enter') {
        if (freeDraft.current.length > 0) finishFree(e.altKey);
        else if (polygonDraft.current.length > 0) finishPolygon(e.altKey);
        else if (state.areaCommand) finishAreaCommand();
        else if (state.wallCommand) finishWallCommand();
        else if (state.calibration) finishCalibration();
      }
      // Calibrating: arrow keys move the grid by 1 px (Shift: 10 px).
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const arrow = arrows[e.key];
      if (state.calibration && arrow) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        moveCalibration(arrow[0] * step, arrow[1] * step);
      } else if (arrow && state.tool === 'pan' && tvFrame() && !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey && (e.target as HTMLElement).ownerDocument.activeElement === (e.target as HTMLElement).ownerDocument.body) {
        // The TV's view (DC-055): one cell per arrow key, with the pan tool – while no control has
        // the keys (a splitter, a list): the players would see every press.
        e.preventDefault();
        const g = state.scene.map.grid;
        moveTvView({ x: state.scene.table.centerX + arrow[0] * g.cellWidth, y: state.scene.table.centerY + arrow[1] * g.cellHeight });
      }
      // Page up / down (DC-198): the level above / below, while nothing is being drawn.
      if ((e.key === 'PageUp' || e.key === 'PageDown') && !e.altKey && !e.ctrlKey && !e.metaKey && state.mapDoc && !drag.current) {
        const levels = shownStoreys();
        const next = levels[levels.findIndex((x) => x.id === shownStorey()) + (e.key === 'PageUp' ? 1 : -1)];
        if (next) {
          e.preventDefault();
          void showStorey(next.id);
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && (state.tool === 'patterns' || state.tool === 'buildings' || state.tool === 'cave' || paintsMask())) {
        // Dungeondraft: the last point of a freeform shape.
        if (freeDraft.current.length > 0) freeDraft.current = freeDraft.current.slice(0, -1);
        return;
      }
      // Several kinds chosen (DC-150): all of them go, one step.
      if ((e.key === 'Delete' || e.key === 'Backspace') && state.tool === 'select' && state.layer === 'map' && state.chosenMixed.length) {
        deleteChosen();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && state.tool === 'select' && state.layer === 'map' && selectedShape()) {
        // The point chosen goes; with none chosen, the whole pattern, wall or area (DM 2026-11-30).
        if (state.shapePoint) removeShapePoint(state.shapePoint);
        else deleteSelectedShape();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && state.tool === 'select' && state.layer === 'map' && state.wallJoint && state.selectedWallIds.length) {
        // A simple wall's point chosen (DC-150): it goes; with none, the walls (below).
        removeSelectedWallJoint();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.wallCommand?.points.length) undoWallPoint();
        else if (state.selectedTokenId) removeToken(state.selectedTokenId);
        else if (state.selectedWallIds.length) deleteSelectedWalls();
        else if (state.selectedAssetId) deleteChosenAssets();
        else if (state.selectedSoundId) removeSound(state.selectedSoundId);
      }
      // A selected placed asset (Map Forge): R / Shift+R turn by 15°, + / − scale, V next variant.
      const sel = state.selectedAssetId;
      if (sel && !e.metaKey && !e.ctrlKey) {
        const k = e.key.toLowerCase();
        // All chosen together (E-110); a variant only for one.
        if (k === 'r') changeChosenAssets({ delta: e.shiftKey ? -ROTATE_STEP : ROTATE_STEP });
        else if (e.key === '+' || e.key === '=') changeChosenAssets({ factor: 1.25 });
        else if (e.key === '-') changeChosenAssets({ factor: 0.8 });
        else if (k === 'v' && !state.assetMore.length) cycleAssetVariant(sel);
        else if (k === 'f') changeChosenAssets({ flip: true });
      }
      // The placing mode, the Stempel (E-96): R / Shift+R turn what comes next, F mirrors it.
      if (state.placing && !e.metaKey && !e.ctrlKey && !isSoundRef(state.placing.path)) {
        const k = e.key.toLowerCase();
        if (k === 'r') setPlacing({ randomRotation: false, rotation: (((state.placeOptions.rotation + (e.shiftKey ? -ROTATE_STEP : ROTATE_STEP)) % 360) + 360) % 360 });
        else if (k === 'f') setPlacing({ randomFlip: false, flip: !state.placeOptions.flip });
      }
      // The ground brush's size (Dungeondraft: [ and ]).
      if (state.tool === 'ground' && (e.key === '[' || e.key === ']')) stepGroundSize(e.key === ']' ? 1 : -1);
      if (state.tool === 'cave' && state.caveOptions.shape === 'brush' && (e.key === '[' || e.key === ']')) stepCaveSize(e.key === ']' ? 1 : -1);
      // "Nebel ausblenden" (N): DM window only; the TV never changes.
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey) toggleDmFog();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Alt') altChanged(false);
      if (e.code === 'Space') space.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  /** The TV's view for the overlay (DC-055): marked while held, or while the pointer is on its border. */
  const tvFrameLook = (d: Drag | null): OverlayState['tvFrame'] => {
    const corners = tvFrame();
    if (!corners) return null;
    return { corners, held: d?.kind === 'tv-frame' || (!d && hover.current && overTvBorder(mouse.current)), label: tvLabel.current };
  };

  const overlayState = (): OverlayState => {
    const d = drag.current;
    const cell = state.scene.map.grid.cellWidth;
    let fogDraft: OverlayState['fogDraft'] = null;
    if (d && (d.kind === 'fog-rect' || d.kind === 'fog-ellipse')) fogDraft = { polygon: shapeFor(d), path: [], mode: modeFor(d.invert) };
    else if (d?.kind === 'fog-path') fogDraft = { polygon: d.tool === 'fog-brush' ? null : null, path: d.path, mode: modeFor(d.invert) };
    else if (state.tool === 'fog-polygon' && polygonDraft.current.length) fogDraft = { polygon: null, path: [...polygonDraft.current, mouse.current], mode: state.fogMode };
    return {
      editMode: state.ws === 'forge',
      selectedTokenId: state.selectedTokenId,
      selectedZoneId: state.selectedZoneId,
      selectedLightId: state.selectedLightId,
      selectedSoundId: state.selectedSoundId,
      soundGhost: state.placing?.at && isSoundRef(state.placing.next.path) ? state.placing.at : null,
      measure: d?.kind === 'measure' ? { a: d.a, b: d.b, ft: gridDistanceFeet(state.scene.map.grid, d.a, d.b) } : null,
      tvFrame: tvFrameLook(d),
      selectedWallIds: state.selectedWallIds,
      wallDraft: wallDraftOf() ?? openingDraftOf(d),
      wallEnds: d?.kind === 'wall-ends' ? d.to : null,
      // Transitions (DC-160), on the map and in scenes: the DM's only.
      transitions: transitionMarks(),
      // Red while Alt cuts out or erases with it (DM 2026-12-01).
      brush: state.tool === 'fog-brush' ? { p: mouse.current, r: state.brushCells * cell } : state.tool === 'ground' && state.layer === 'map' ? { p: mouse.current, r: (state.groundOptions.size * cell) / 2, cut: altHeld.current } : state.tool === 'patterns' && state.patternOptions.shape === 'brush' ? { p: mouse.current, r: (state.patternOptions.brushSize * cell) / 2, cut: altHeld.current }
        : paintsMask() && maskToolOptions().shape === 'brush' ? { p: mouse.current, r: (maskToolOptions().brushSize * cell) / 2, cut: altHeld.current }
        // The cave brush (DC-155): red while Alt fills back.
        : state.tool === 'cave' && state.layer === 'map' && state.caveOptions.shape === 'brush' ? { p: mouse.current, r: (state.caveOptions.size * cell) / 2, cut: caveFills(altHeld.current) }
        // Scattering (DC-151): the brush it fills, or erases with (Alt).
        : state.tool === 'scatter' && (state.scatterOptions.mode === 'area' || altHeld.current) ? { p: mouse.current, r: (state.scatterOptions.sizeCells * cell) / 2, cut: altHeld.current } : null,
      selection: state.ws === 'forge' ? { shape: selectionNow() ?? [], ghost: pasteGhost(mouse.current), draft: d?.kind === 'select-area' ? (state.selectionCommand?.shape === 'lasso' ? d.path : [d.a, { x: d.b.x, y: d.a.y }, d.b, { x: d.a.x, y: d.b.y }]) : d?.kind === 'select-frame' ? [d.a, { x: d.b.x, y: d.a.y }, d.b, { x: d.a.x, y: d.b.y }] : null } : null,
      drawCursor: drawCursorOf(d),
      calibBox: state.calibration?.box ? { box: state.calibration.box, cells: state.calibration.cells } : null,
      draftTemplate: d?.kind === 'template' ? templateDraft(d.shape, d.a, d.b) : null,
      fogDraft,
      areaDraft: areaDraftOf(d) ?? selectedPatternDraft(),
      waterMask: waterMaskOf(d),
      lineEdit: selectedWallDraft(),
      chosenMore: state.tool === 'select' && state.layer === 'map' ? (mixedMarks() ?? chosenMoreMarks()) : null,
      transformFrame: framed(),
      hoverMarks: state.browserHover && state.layer === 'map' ? elementMarks(state.browserHover.kind, state.browserHover.id) : null,
      assets: [
        ...allPlacements(state.scene).map((a) => placementLook(a, false)),
        ...(state.layer === 'map' ? [] : state.scene.hidden.assets.map((a) => placementLook(a, true))),
      ],
      covers: state.ws === 'forge' ? [...(assetExtras(state.scene).covers ?? []), ...(state.caveBelowGuide ? caveBelowOutlines() : [])] : [],
      changed: new Set(currentChanges().filter((c) => c.status === 'changed').map((c) => c.id)),
    };
  };

  /** "Draw walls" (DC-148): the line drawn so far, its bends, and the section following the pointer (snapped as it will be). */
  const wallDraftOf = (): OverlayState['wallDraft'] => {
    const c = state.wallCommand;
    if (!c || c.points.length === 0) return null;
    const pts = flattenWall({ points: c.points });
    const walls = pts.slice(1).map((b, i) => ({ kind: 'wall' as const, x1: pts[i]!.x, y1: pts[i]!.y, x2: b.x, y2: b.y }));
    const last = c.points.at(-1)!;
    // The points clicked, and of a bent section only its middle (DM 2026-12-01: not every bit of the curve).
    const anchors = c.points.flatMap((q, i) => {
      const b = c.points[i + 1];
      if (!q.bend || !b) return [{ x: q.x, y: q.y }];
      const len = Math.hypot(b.x - q.x, b.y - q.y) || 1;
      // The curve's middle lies `bend` to the left of the straight section's (see `wallLines.section`).
      const mid = { x: (q.x + b.x) / 2 + ((b.y - q.y) / len) * q.bend, y: (q.y + b.y) / 2 - ((b.x - q.x) / len) * q.bend };
      return [{ x: q.x, y: q.y }, mid];
    });
    return { kind: 'wall', walls, anchors, next: { a: last, b: wallTarget(mouse.current, altHeld.current), line: state.drawGuide } };
  };

  /**
   * The drawing cursor (Dungeondraft): where a click of a point-setting tool would put the point,
   * snapped as that tool snaps; its colour says what Alt does there – cut out (buildings, patterns,
   * an area being cut) or place freely (walls, paths, areas, free-standing openings).
   */
  const drawCursorOf = (d: Drag | null): OverlayState['drawCursor'] => {
    if (!hover.current || state.ws !== 'forge' || state.layer !== 'map' || state.placing || space.current || d?.kind === 'pan') return null;
    const p = mouse.current;
    const alt = altHeld.current;
    switch (state.tool) {
      case 'wall':
      case 'paths':
        return { p: wallTarget(p, alt), mode: alt ? 'free' : 'draw' };
      case 'patterns':
      case 'buildings':
      case 'roofs':
      case 'water':
      case 'lava':
      case 'raise':
      case 'lower':
      case 'materials': {
        const shape = state.tool === 'patterns' ? state.patternOptions.shape : paintsMask() ? maskToolOptions().shape : state.tool === 'roofs' ? 'rect' : state.buildingOptions.shape;
        // The brush shows its circle instead.
        if (shape === 'brush') return null;
        // "Füllen" takes the point clicked as it is.
        if (shape === 'fill') return { p, mode: alt ? 'cut' : 'draw' };
        // Alt cuts here, so snapping follows only the grid switch.
        const cut = d?.kind === 'pattern-drag' ? d.cut : alt;
        return { p: state.snap ? snapToCorner(state.scene.map.grid, p) : p, mode: cut ? 'cut' : 'draw' };
      }
      case 'area': {
        const c = state.areaCommand;
        if (!c || c.tool === 'lasso') return null;
        return { p: cornerTarget(p, alt), mode: alt ? 'free' : c.op === 'subtract' ? 'cut' : 'draw' };
      }
      case 'openings':
        if (!state.openingOptions.freestanding) return null;
        return { p: alt ? p : snapCorner(p), mode: alt ? 'free' : 'draw' };
      default:
        return null;
    }
  };

  /** The openings tool (DC-149): where a click would put the opening – on the wall under the pointer, or dragged free. */
  const openingDraftOf = (d: Drag | null): OverlayState['wallDraft'] => {
    if (state.tool !== 'openings' || state.layer !== 'map') return null;
    const o = state.openingOptions;
    // How the preview is drawn: a hole as an open gap (a window's thin line).
    const kind = o.kind === 'hole' ? 'window' : o.kind;
    if (d?.kind === 'opening-free') return { kind, walls: [{ kind, x1: d.a.x, y1: d.a.y, x2: d.b.x, y2: d.b.y }], next: null };
    if (o.freestanding) return null;
    const spot = openingSpot(mouse.current, HANDLE_PX / view.current.zoom, altHeld.current);
    if (!spot) return null;
    const cell = state.scene.map.grid.cellWidth;
    const f = openingFrame({ id: '', kind: o.kind, look: o.look, wall: spot.wall.id, at: spot.at, width: o.width * cell }, wallMiddle(spot.wall, wallThickness(spot.wall, cell)), cell);
    return f ? { kind, walls: [{ kind, x1: f.from.x, y1: f.from.y, x2: f.to.x, y2: f.to.y }], next: null } : null;
  };

  /**
   * Where a wall point goes: onto a nearby wall end, else the grid corner (snapping on: a wall meets
   * another at a corner, so it stays straight), else onto a wall nearby (a T or X junction);
   * exactly the pointer with Alt.
   */
  const wallTarget = (p: Point, free: boolean, skip?: ReadonlySet<string>): Point => {
    if (free) return p;
    const tol = HANDLE_PX / view.current.zoom;
    // Paths snap to path ends (so Ctrl finds the end it continues), walls to walls.
    const others = (state.tool === 'paths' ? pathPointSegments() : [...state.scene.walls, ...wallLineSegments()]).filter((w) => !skip?.has(w.id));
    // The wall being drawn closes on its first point: that point is a target too.
    const first = drawsLine() ? state.wallCommand?.points[0] : undefined;
    if (first && Math.hypot(first.x - p.x, first.y - p.y) <= tol) return { x: first.x, y: first.y };
    return nearestEnd(others, p, tol) ?? (state.snap ? snapCorner(p) : (pointOnWall(others, p, tol) ?? p));
  };

  /** "Create area": the shape so far and the part being drawn (snapped as it will be). */
  /** The freeform shape clicked so far becomes a pattern or a building – or, with Alt, holes or cut outs. */
  const finishFree = (cut: boolean) => {
    const start = freeDraft.current[0];
    const part = freeformPart(freeDraft.current);
    freeDraft.current = [];
    if (!part || !start) return;
    if (state.tool === 'cave') digCaveShape(part, caveFills(cut));
    else if (state.tool === 'buildings') drawBuildingPart(part, cut);
    else if (paintsMask()) drawMaskPart(part, cut, start, stepNames());
    else drawPatternPart(part, cut);
  };

  const areaDraftOf = (d: Drag | null): OverlayState['areaDraft'] => {
    // Water and lava show as a mask instead (`waterMaskOf`).
    if (paintsMask()) return null;
    if ((state.tool === 'patterns' || state.tool === 'buildings' || state.tool === 'cave') && state.layer === 'map') return patternDraftOf(d);
    const c = state.areaCommand;
    if (!c) return null;
    const part = d?.kind === 'area-drag' ? partFromDrag(d.tool, d.a, d.b, areaGrid(altHeld.current)) : null;
    const path = d?.kind === 'area-path' ? d.path : c.tool === 'polygon' && polygonDraft.current.length ? [...polygonDraft.current, mouse.current] : [];
    return { shape: c.shape, part, path, color: c.color, subtract: c.op === 'subtract', editing: c.areaId };
  };

  /** The pattern tool's preview (DC-147), drawn like an area's: the shape being drawn, a freeform outline. */
  const patternDraftOf = (d: Drag | null): OverlayState['areaDraft'] => {
    const part = d?.kind === 'pattern-drag' ? partFromDrag(d.tool, d.a, d.b, areaGrid(false)) : null;
    const free = freeDraft.current;
    const cut = d?.kind === 'pattern-drag' || d?.kind === 'pattern-brush' || d?.kind === 'water-brush' ? d.cut : state.tool === 'cave' ? caveFills(altHeld.current) : altHeld.current;
    // A brush stroke that paints shows as its texture (see the tick); one that cuts out as the band it erases.
    if (d?.kind === 'pattern-brush') return cut ? { shape: [], part: null, path: d.path, color: MAP_ACCENT, subtract: true, editing: null, band: patternBrushPx() } : null;
    const path = free.length ? [...freeformOutline(free), mouse.current] : [];
    if (!part && path.length < 2) return null;
    return { shape: [], part, path, color: MAP_ACCENT, subtract: cut, editing: null };
  };

  /**
   * Water or lava being drawn (DM 2026-12-01, as Dungeondraft): not the water yet but a mask of the
   * shape or brush stroke – yellow, red while Alt cuts out; the water comes when it is let go.
   */
  const waterMaskOf = (d: Drag | null): OverlayState['waterMask'] => {
    const mask = maskDrawn(d);
    // A rise or pit shows as it will look (DM 2026-12-04), not as a mask.
    if (!stepsGround()) {
      drawStepDraft(null, null, false, stepNames());
      return mask;
    }
    drawStepDraft(mask?.shape[0] ?? null, mask?.start ?? null, mask?.cut ?? false, stepNames());
    return null;
  };

  /** The shape or brush stroke a mask tool is drawing, where it started and whether it cuts out; null: nothing drawn now. */
  const maskDrawn = (d: Drag | null): (NonNullable<OverlayState['waterMask']> & { start: Point }) | null => {
    if (!paintsMask() || state.layer !== 'map') return null;
    if (d?.kind === 'pattern-drag' && d.target === 'water') {
      const part = partFromDrag(d.tool, d.a, d.b, areaGrid(false));
      // Frayed as the water made will be.
      return part ? { shape: [frayMask(part)], cut: d.cut, start: d.a } : null;
    }
    if (d?.kind === 'water-brush') {
      // Worked out again as the stroke grows (a brush stroke's area is cheap).
      if (d.maskOf !== d.path.length) {
        d.mask = maskOfStroke(d.path);
        d.maskOf = d.path.length;
      }
      return d.mask && d.path[0] ? { shape: [d.mask], cut: d.cut, start: d.path[0] } : null;
    }
    const free = freeDraft.current;
    if (free.length) {
      const ring = [...freeformOutline(free), mouse.current].map((q) => [q.x, q.y] as [number, number]);
      return ring.length >= 3 ? { shape: [frayMask({ outer: ring, holes: [] })], cut: altHeld.current, start: free[0]! } : null;
    }
    return null;
  };

  /** The pattern, building or area chosen with "Auswählen" (DC-150): its outline and corners, the corner chosen marked. */
  const selectedPatternDraft = (): OverlayState['areaDraft'] => {
    const on = state.tool === 'select' && state.layer === 'map';
    const pattern = on ? (selectedPattern() ?? selectedBuilding() ?? selectedWater() ?? selectedLand()) : null;
    const zone = on && !pattern ? selectedZone() : null;
    // A piece of the cave chosen (DC-192) shows like them: its edge and points.
    const cave = on ? selectedCavePiece() : null;
    const shape = cave?.shape ?? pattern?.shape ?? zone?.shape;
    if (!shape) return null;
    const corner = state.shapePoint ? shapePointPosition(state.shapePoint) : null;
    return { shape: [...shape], part: null, path: [], color: zone?.color ?? MAP_ACCENT, subtract: false, editing: null, corner };
  };

  /** The wall chosen with "Auswählen" (DC-150): its line and points, the point chosen marked. */
  const selectedWallDraft = (): OverlayState['lineEdit'] => {
    // An opening chosen (DC-149): its line, no points to drag.
    const opening = state.tool === 'select' && state.layer === 'map' ? selectedOpening() : null;
    const f = opening ? frameOf(opening) : null;
    if (f) return { line: [f.from, f.to], points: [], corner: null };
    const path = state.tool === 'select' && state.layer === 'map' ? selectedPathLine() : null;
    if (path) {
      const points = path.points.map((q) => ({ x: q.x, y: q.y }));
      const frame = path.closed ? [...points, points[0]!] : points;
      return { line: pathMiddle(path, state.scene.map.grid.cellWidth), points, corner: state.shapePoint ? shapePointPosition(state.shapePoint) : null, frame };
    }
    const wall = state.tool === 'select' && state.layer === 'map' ? selectedWallLine() : null;
    // A simple wall's point chosen (DC-150): marked; its walls show their ends anyway.
    if (!wall) return state.tool === 'select' && state.layer === 'map' && state.wallJoint && state.selectedWallIds.length ? { line: [], points: [], corner: state.wallJoint } : null;
    return { line: flattenWall(wall), points: wall.points.map((q) => ({ x: q.x, y: q.y })), corner: state.shapePoint ? shapePointPosition(state.shapePoint) : null };
  };

  const toWorld = (e: { clientX: number; clientY: number }): Point => {
    const r = glRef.current!.getBoundingClientRect();
    return toMap(view.current, { x: e.clientX - r.left, y: e.clientY - r.top });
  };

  /** A press on the turning handle of the selected asset (DC-113): it turns, freely, about its anchor. */
  const startTurn = (p: Point): boolean => {
    const id = state.selectedAssetId;
    const fp = id ? placedFootprint(id) : null;
    const pivot = id ? placedPivot(id) : null;
    if (!id || !fp || !pivot) return false;
    const h = rotateHandleAt(fp, view.current.zoom);
    if (Math.hypot(h.x - p.x, h.y - p.y) > (HANDLE_PX * 1.2) / view.current.zoom) return false;
    drag.current = { kind: 'asset-turn', id, pivot, from: angleOf(pivot, p), start: fp.rotation, moved: false };
    return true;
  };

  const finishPolygon = (free = false) => {
    const pts = polygonDraft.current;
    polygonDraft.current = [];
    if (state.tool === 'area') drawAreaPart(partFromPoints('polygon', pts, areaGrid(free)));
    else if (pts.length >= 3) applyFogArea({ outer: pts.map((p) => [p.x, p.y] as [number, number]), holes: [] }, state.fogMode);
  };

  /** A click while drawing a wall or path: the next point; Ctrl goes on from an end or joins one (Dungeondraft). */
  const lineClick = (p: Point, e: React.PointerEvent) => {
    const target = wallTarget(p, e.altKey);
    if (e.ctrlKey || e.metaKey) {
      const tol = HANDLE_PX / view.current.zoom;
      if (state.wallCommand?.points.length ? mergeWallAt(target, tol) : continueWallAt(target, tol)) return;
    }
    addWallPoint(target, HANDLE_PX / view.current.zoom);
  };

  /**
   * Whether `p` is on the border of the TV's view, with a tool that leaves it free: selecting or
   * panning (other tools draw there), and no figure under the pointer.
   */
  const overTvBorder = (p: Point, alt = altHeld.current): boolean => {
    if ((state.tool !== 'select' && state.tool !== 'pan') || state.placing || space.current) return false;
    const frame = tvFrame();
    if (!frame || !onFrameBorder(frame, p, HANDLE_PX / view.current.zoom)) return false;
    if (state.tool === 'pan') return true;
    // Selecting: what a click there would take, switch or ping goes first.
    const cell = state.scene.map.grid.cellWidth;
    return !alt && !state.scene.tokens.some((k) => Math.hypot(k.x - p.x, k.y - p.y) < (cell * k.size) / 2) && !lightAt(p) && !soundAt(p) && !anyAssetAt(p) && !doorAt(p);
  };

  /** The door a click at `p` in a scene would open or close. */
  const doorAt = (p: Point) => {
    const cell = state.scene.map.grid.cellWidth;
    const door = sightWalls(state.scene).find((w) => (w.kind === 'door' || w.kind === 'secret-door') && Math.hypot((w.x1 + w.x2) / 2 - p.x, (w.y1 + w.y2) / 2 - p.y) < cell * 0.45);
    return door && (door.kind === 'door' || door.open) ? door : null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = toWorld(e);
    const r = glRef.current!.getBoundingClientRect();
    // The placing mode (DC-116): a click places, dragging stamps a stroke (E-96), a right click ends
    // it; the middle button still pans.
    if (state.placing && !space.current && e.button !== 1) {
      if (e.button === 2) stopPlacing();
      else {
        beginStamp(p);
        drag.current = { kind: 'stamp' };
      }
      return;
    }
    // A right click finishes the wall being drawn (Dungeondraft).
    if (e.button === 2 && drawsLine() && state.wallCommand?.points.length) {
      finishWallCommand();
      return;
    }
    // The TV's view (DC-055): held by its border and dragged; inside it the map is worked on as ever.
    if (e.button === 0 && overTvBorder(p, e.altKey)) {
      drag.current = { kind: 'tv-frame', ox: state.scene.table.centerX - p.x, oy: state.scene.table.centerY - p.y };
      return;
    }
    if (e.button === 1 || e.button === 2 || state.tool === 'pan' || space.current) {
      fitSettle.current = null;
      drag.current = { kind: 'pan', sx: e.clientX - r.left, sy: e.clientY - r.top, vx: view.current.x, vy: view.current.y };
      return;
    }
    // A way at an edge (DC-206); Alt takes it away.
    if (state.tool === 'ways' && e.button === 0) {
      wayClick(p, e.altKey);
      return;
    }
    // A transition's end (DC-160); Alt takes a pair away.
    if (state.tool === 'transitions' && e.button === 0) {
      transitionClick(p, e.altKey);
      return;
    }
    // The cave (DC-155): the brush digs (Alt fills back); a rectangle or ellipse is dragged, a polygon clicked.
    if (state.tool === 'cave' && state.layer === 'map' && e.button === 0) {
      const o = state.caveOptions;
      if (o.shape === 'brush') {
        const stroke = beginCaveStroke(caveFills(e.altKey));
        if (stroke) {
          digCave(stroke, p, p);
          drag.current = { kind: 'cave', stroke, last: p };
        }
      } else if (o.shape === 'rect' || o.shape === 'ellipse') drag.current = { kind: 'pattern-drag', tool: o.shape, a: p, b: p, cut: caveFills(e.altKey), target: 'cave' };
      else {
        const pts = freeDraft.current;
        const q = state.snap ? snapToCorner(state.scene.map.grid, p) : p;
        if (pts.length >= 3 && Math.hypot(pts[0]!.x - p.x, pts[0]!.y - p.y) * view.current.zoom < 10) finishFree(e.altKey);
        else freeDraft.current = [...pts, q];
      }
      return;
    }
    // The ground brush (DC-146): Alt erases on a picture map.
    if (state.tool === 'ground') {
      const stroke = beginGroundStroke(e.altKey);
      if (stroke) drag.current = { kind: 'ground', stroke, last: p, at: p, time: performance.now() };
      return;
    }
    // Alt pings, except where it changes a drawing tool (fog: the other mode; area, walls: no snapping).
    if ((e.altKey && !state.tool.startsWith('fog-') && state.tool !== 'area' && state.tool !== 'wall' && state.tool !== 'paths' && state.tool !== 'selection' && state.tool !== 'patterns' && state.tool !== 'buildings' && !paintsMask() && state.tool !== 'scatter' && state.tool !== 'sounds') || state.tool === 'ping') {
      addPing(p);
      return;
    }
    const cell = state.scene.map.grid.cellWidth;
    switch (state.tool) {
      case 'selection':
        // "Auswahl" (E-96): an area or a lasso; Shift adds to the selection, Alt takes from it.
        drag.current = { kind: 'select-area', a: p, b: p, path: [p], mode: e.shiftKey ? 'add' : e.altKey ? 'subtract' : 'replace' };
        return;
      case 'paste':
        // "Einfügen" (E-96): a click puts the copy down where its ghost is.
        pasteAt(p);
        return;
      case 'select': {
        // The frame round what is chosen (DC-150): a corner scales from the opposite one, the handle above turns.
        const handles = framed();
        if (handles) {
          const near = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y) < HANDLE_PX / view.current.zoom;
          const i = handles.corners.findIndex(near);
          const base = i >= 0 || near(handles.turn) ? beginTransform() : null;
          // A corner scales what is chosen from its opposite corner (not the frame's, which lies a little outside).
          if (base && i >= 0) {
            drag.current = { kind: 'chosen-scale', base, anchor: handles.content[(i + 2) % 4]!, corner: handles.content[i]!, start: p, moved: false };
            return;
          }
          if (base) {
            const b = handles.box;
            drag.current = { kind: 'chosen-turn', base, center: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, start: p, moved: false };
            return;
          }
        }
        // What is chosen now: a press below lets go of some kinds before a frame or Shift adds to it.
        const before = state.ws === 'forge' && state.layer === 'map' ? chosenRefs() : [];
        // Shift (E-110, DC-150): the element clicked added to what is chosen – of any kind – or taken from it.
        if (e.shiftKey && before.length && shiftChoose(p, HANDLE_PX / view.current.zoom, before)) return;
        const tk = [...state.scene.tokens].reverse().find((k) => Math.hypot(k.x - p.x, k.y - p.y) < (cell * k.size) / 2);
        if (tk) {
          selectToken(tk.id);
          drag.current = { kind: 'token', id: tk.id, ox: tk.x - p.x, oy: tk.y - p.y, start: { x: tk.x, y: tk.y }, moved: false };
          return;
        }
        // Sound sources (E-37): the selected one's radius handle, then any source – select and drag.
        const selSound = state.scene.sounds.find((x) => x.id === state.selectedSoundId);
        if (selSound) {
          const r = selSound.radiusFt * (cell / state.scene.map.grid.feetPerCell);
          if (Math.hypot(p.x - (selSound.x + r), p.y - selSound.y) < SOUND_HANDLE_PX / view.current.zoom) {
            drag.current = { kind: 'sound-radius', id: selSound.id, moved: false };
            return;
          }
        }
        // In a scene a light or an asset under the pointer is switched first (a torch with its sound).
        const sound = !selectable('sounds') || (state.ws === 'play' && (lightAt(p) || anyAssetAt(p))) ? null : soundAt(p);
        if (sound) {
          selectSound(sound);
          // A switched-off source is only selected; a playing one can be dragged.
          const x = state.scene.sounds.find((q) => q.id === sound);
          if (x) drag.current = { kind: 'sound-move', id: sound, ox: x.x - p.x, oy: x.y - p.y, moved: false };
          return;
        }
        const light = selectable('lights') ? lightAt(p) : null;
        if (light) {
          if (state.ws === 'play') toggleLight(light);
          else selectLight(light);
          return;
        }
        if (state.ws === 'play') {
          const door = doorAt(p);
          if (door) {
            toggleDoor(door.id);
            return;
          }
        }
        selectToken(null);
        selectLight(null);
        selectSound(null);
        // In a scene: a click on an asset switches its light or effect; the scene's own assets are
        // also selected and can be dragged (a click without moving still switches, DC-110).
        if (state.layer !== 'map') {
          // The scene's own asset selected: its turning handle first.
          if (startTurn(p)) return;
          const asset = anyAssetAt(p);
          if (asset) {
            const own = editableAssets().find((x) => x.id === asset);
            if (own) {
              selectPlacedAsset(asset);
              drag.current = { kind: 'asset-move', id: asset, ox: own.x - p.x, oy: own.y - p.y, moved: false, activate: true };
              return;
            }
            if (activateAsset(asset)) return;
          }
          selectPlacedAsset(null);
        }
        if (state.layer === 'map') {
          const tol = HANDLE_PX / view.current.zoom;
          // Ctrl (DM 2026-11-30): a wall drawn as a line, a simple wall's chain, a pattern, a building or an area dragged whole.
          if (e.ctrlKey || e.metaKey) {
            // Several chosen (DC-150): Ctrl drags all of them from anywhere in their frame.
            const group = inChosenFrame(p, tol) ? beginTransform() : null;
            if (group) {
              drag.current = { kind: 'chosen-move', base: group, start: p, moved: false };
              return;
            }
            const simple = !selectable('walls') || pickWallLine(p, tol) ? null : wallAt(state.scene.walls, p, tol);
            if (simple) {
              selectWallChain(simple);
              drag.current = { kind: 'walls-move', base: state.scene.walls, start: p, moved: false, dx: 0, dy: 0 };
              return;
            }
            if ((roofsPickable() && pickRoof(p)) || selectedWallLine() || (selectable('buildings') && pickBuilding(p, tol, true)) || (selectable('paths') && pickPathLine(p, tol)) || (selectable('paths') && pickCaveEdge(p, tol)) || (selectable('land') && pickLand(p)) || (selectable('water') && pickWater(p)) || (selectable('patterns') && pickPattern(p)) || (selectable('materials') && pickMaterial(p)) || (selectable('areas') && pickZone(p)) || (selectable('buildings') && pickBuilding(p, tol, false))) {
              selectWall(null);
              selectPlacedAsset(null);
              drag.current = { kind: 'shape-move', base: selectedShape()!, start: p, moved: false, dx: 0, dy: 0, at: p };
              return;
            }
          }
          // The pattern or wall chosen (DC-150): its points first – grabbed and dragged.
          const at = shapePointAt(p, tol);
          if (at) {
            selectShapePoint(at);
            const q = shapePointPosition(at)!;
            drag.current = { kind: 'shape-point', at, ox: q.x - p.x, oy: q.y - p.y, moved: false, to: q };
            return;
          }
          // A transition's ring (DC-160, the DM's only) lies over everything: chosen and dragged (E-110).
          if (selectable('transitions') && pickTransition(p)) {
            selectPlacedAsset(null);
            drag.current = { kind: 'shape-move', base: selectedShape()!, start: p, moved: false, dx: 0, dy: 0, at: p };
            return;
          }
          // A roof shown full (DC-160) lies over everything: chosen first, its own outline dragged with Ctrl.
          if (roofsPickable() && !shapeEdgeAt(p, tol) && pickRoof(p)) {
            selectWall(null);
            selectZone(null);
            selectPlacedAsset(null);
            return;
          }
          // An opening (DC-149): over its wall – chosen, and dragged along it (before the chosen wall's edges).
          if (selectable('openings') && pickOpening(p, tol)) {
            selectWall(null);
            selectPlacedAsset(null);
            drag.current = { kind: 'shape-move', base: selectedShape()!, start: p, moved: false, dx: 0, dy: 0, at: p };
            return;
          }
          // On an edge of the pattern or wall chosen: a new point, dragged on.
          const edge = shapeEdgeAt(p, tol);
          if (edge) {
            const added = addShapePoint(edge.at, edge.point);
            drag.current = { kind: 'shape-point', at: added, ox: 0, oy: 0, moved: true, to: edge.point };
            return;
          }
          // A simple wall's point (DC-150) is grabbed with every wall joined there – its chain chosen,
          // the point chosen; Shift takes only the selected walls' ends.
          const walls = state.scene.walls;
          const ends = selectable('walls') ? endsAt(walls, p, tol, e.shiftKey ? new Set(state.selectedWallIds) : undefined) : [];
          const end = ends[0];
          if (end) {
            if (!ends.some((x) => state.selectedWallIds.includes(x.id))) selectWallChain(end.id);
            const w = walls.find((x) => x.id === end.id)!;
            const at = end.end === 1 ? { x: w.x1, y: w.y1 } : { x: w.x2, y: w.y2 };
            chooseWallJoint(at);
            drag.current = { kind: 'wall-ends', ends, to: at, moved: false };
            return;
          }
          // A press on a selected simple wall: a point there, dragged on by the same press.
          const split = e.shiftKey ? null : splitSelectedWall(p, tol);
          if (split) {
            drag.current = { kind: 'wall-ends', ends: split, to: state.wallJoint!, moved: true };
            return;
          }
          // Walls before assets: a floor tile under walls must not hide them from a click. A click
          // chooses the whole chain, as a wall drawn as a line; Shift adds or takes single walls.
          const wall = selectable('walls') ? wallAt(walls, p, tol) : null;
          if (wall) {
            if (wall && !e.shiftKey) selectWallChain(wall);
            else selectWall(wall, e.shiftKey);
            selectZone(null);
            selectPlacedAsset(null);
            clearShapeSelection();
            return;
          }
          selectWall(null);
          // A wall drawn as a line (DC-150): chosen – it moves whole only with Ctrl (DM 2026-11-30).
          if (selectable('walls') && pickWallLine(p, tol)) {
            selectZone(null);
            selectPlacedAsset(null);
            return;
          }
          // A building's walls (DC-154), as walls drawn as lines: chosen – it moves whole only with Ctrl.
          if (selectable('buildings') && pickBuilding(p, tol, true)) {
            selectZone(null);
            selectPlacedAsset(null);
            return;
          }
          if (selectable('assets') && startTurn(p)) return;
          // A placed asset: select it and drag it (DC-041).
          const asset = selectable('assets') ? placedAssetAt(p) : null;
          if (asset) {
            clearShapeSelection();
            selectPlacedAsset(asset);
            const a = editableAssets().find((x) => x.id === asset)!;
            drag.current = { kind: 'asset-move', id: asset, ox: a.x - p.x, oy: a.y - p.y, moved: false };
            return;
          }
          selectPlacedAsset(null);
          // A path (DC-156): over the patterns, under the assets – chosen; it moves whole with Ctrl.
          if (selectable('paths') && pickPathLine(p, tol)) {
            selectZone(null);
            return;
          }
          // The cave's edge (DC-192), chosen like a path: the piece of the cave it belongs to, as a shape
          // with points; it moves whole with Ctrl.
          if (selectable('paths') && pickCaveEdge(p, tol)) {
            selectZone(null);
            return;
          }
          // Water (DC-157): over the patterns, under the paths – chosen; it moves whole only with Ctrl.
          if (selectable('water') && pickWater(p)) {
            selectZone(null);
            return;
          }
          // A pattern (DC-150): under the assets and walls, over the areas – chosen, and dragged whole.
          if (selectable('patterns') && pickPattern(p)) {
            selectZone(null);
            drag.current = { kind: 'shape-move', base: selectedShape()!, start: p, moved: false, dx: 0, dy: 0, at: p };
            return;
          }
          // A material (DC-161): under the patterns – chosen; it moves whole only with Ctrl.
          if (selectable('materials') && pickMaterial(p)) {
            selectZone(null);
            return;
          }
          // An area: chosen, its points show (it moves whole only with Ctrl – a room is easily dragged by mistake).
          if (selectable('areas') && pickZone(p)) return;
          // A building's floor (DC-154), where no area is: chosen – it moves whole only with Ctrl. Inside an
          // area the area wins (rooms lie in buildings); the building is chosen on its walls then.
          if (selectable('buildings') && pickBuilding(p, tol, false)) return;
          // A piece of ground (E-113) lies under everything built on it: chosen last; it moves whole only with Ctrl.
          if (selectable('land') && pickLand(p)) {
            selectZone(null);
            return;
          }
          // Nothing there (DC-150): a frame chooses what lies in it – Shift adds, Alt takes away.
          if (state.ws === 'forge') {
            const how = e.shiftKey ? 'add' : e.altKey ? 'remove' : 'set';
            if (how === 'set') chooseNothing();
            drag.current = { kind: 'select-frame', a: p, b: p, how, before };
            return;
          }
          clearShapeSelection();
        }
        selectZone(selectable('areas') ? zoneAt(p) : null);
        return;
      }
      case 'light':
        addLight(snapPoint(p));
        return;
      case 'scatter':
        // Alt erases the chosen assets under the brush (DC-151).
        if (beginScatter(p, e.altKey)) drag.current = { kind: 'scatter' };
        return;
      case 'sounds': {
        const o = state.soundOptions;
        addSound(state.snap && !e.altKey ? snapPoint(p) : p, o.sound, { radiusFt: o.radiusFt, volume: o.volume, fade: o.fade });
        return;
      }
      case 'hide': {
        // Shown and hidden elements alike: a click hides or shows it again.
        const id = elementAt(p, HANDLE_PX / view.current.zoom);
        if (id) toggleHidden(id);
        return;
      }
      case 'measure':
        drag.current = { kind: 'measure', a: snapPoint(p), b: p };
        return;
      case 'fog-rect':
      case 'fog-ellipse':
        drag.current = { kind: state.tool, a: p, b: p, invert: e.altKey, circle: e.shiftKey };
        return;
      case 'fog-lasso':
      case 'fog-brush':
        drag.current = { kind: 'fog-path', tool: state.tool, path: [p], invert: e.altKey };
        return;
      case 'fog-polygon': {
        const pts = polygonDraft.current;
        const first = pts[0];
        // Clicking the first point again closes the polygon.
        if (first && pts.length >= 3 && Math.hypot(first.x - p.x, first.y - p.y) * view.current.zoom < 10) finishPolygon();
        else pts.push(p);
        return;
      }
      case 'area': {
        const c = state.areaCommand;
        if (!c) return;
        // A corner of the shape is grabbed before anything new is drawn.
        const at = polygonDraft.current.length === 0 ? vertexAt(c.shape, p, HANDLE_PX / view.current.zoom) : null;
        if (at) drag.current = { kind: 'area-corner', at };
        else if (c.tool === 'rect' || c.tool === 'ellipse') drag.current = { kind: 'area-drag', tool: c.tool, a: p, b: p };
        else if (c.tool === 'lasso') drag.current = { kind: 'area-path', path: [p] };
        else {
          const pts = polygonDraft.current;
          const first = pts[0];
          if (first && pts.length >= 3 && Math.hypot(first.x - p.x, first.y - p.y) * view.current.zoom < 10) finishPolygon(e.altKey);
          else pts.push(p);
        }
        return;
      }
      case 'openings': {
        // Dungeondraft's portals: on a wall by a click; free-standing, dragged from end to end.
        if (state.openingOptions.freestanding) drag.current = { kind: 'opening-free', a: e.altKey ? p : snapCorner(p), b: e.altKey ? p : snapCorner(p) };
        else placeOpening(p, HANDLE_PX / view.current.zoom, e.altKey);
        return;
      }
      case 'patterns': {
        const o = state.patternOptions;
        if (o.shape === 'rect' || o.shape === 'ellipse') drag.current = { kind: 'pattern-drag', tool: o.shape, a: p, b: p, cut: e.altKey, target: 'pattern' };
        else if (o.shape === 'brush') drag.current = { kind: 'pattern-brush', path: [p], cut: e.altKey };
        else {
          const pts = freeDraft.current;
          const q = state.snap ? snapToCorner(state.scene.map.grid, p) : p;
          // A click on the first point closes the shape (as Enter does).
          if (pts.length >= 3 && Math.hypot(pts[0]!.x - p.x, pts[0]!.y - p.y) * view.current.zoom < 10) finishFree(e.altKey);
          else freeDraft.current = [...pts, q];
        }
        return;
      }
      // Buildings are drawn as pattern shapes are (DC-154).
      case 'buildings': {
        const o = state.buildingOptions;
        if (o.shape === 'rect' || o.shape === 'ellipse') drag.current = { kind: 'pattern-drag', tool: o.shape, a: p, b: p, cut: e.altKey, target: 'building' };
        else {
          const pts = freeDraft.current;
          const q = state.snap ? snapToCorner(state.scene.map.grid, p) : p;
          if (pts.length >= 3 && Math.hypot(pts[0]!.x - p.x, pts[0]!.y - p.y) * view.current.zoom < 10) finishFree(e.altKey);
          else freeDraft.current = [...pts, q];
        }
        return;
      }
      // Roofs (DC-160): a click on a building roofs it (or chooses its roof); a rectangle dragged gets one of its own.
      case 'roofs': {
        if (roofToolClick(p)) return;
        drag.current = { kind: 'pattern-drag', tool: 'rect', a: p, b: p, cut: false, target: 'roof' };
        return;
      }
      // Water is drawn as patterns are (DC-157).
      // Lava is drawn as water is (E-105).
      case 'water':
      case 'lava':
      // Raising and lowering the ground (E-113) too.
      case 'raise':
      case 'lower':
      // Materials too (DC-161).
      case 'materials': {
        const o = maskToolOptions();
        // "Füllen" (DC-161): the room clicked into.
        if (o.shape === 'fill') {
          fillMaterialRoom(p, e.altKey);
          return;
        }
        if (o.shape === 'rect' || o.shape === 'ellipse') drag.current = { kind: 'pattern-drag', tool: o.shape, a: p, b: p, cut: e.altKey, target: 'water' };
        else if (o.shape === 'brush') drag.current = { kind: 'water-brush', path: [p], cut: e.altKey, mask: null, maskOf: 0 };
        else {
          const pts = freeDraft.current;
          const q = state.snap ? snapToCorner(state.scene.map.grid, p) : p;
          if (pts.length >= 3 && Math.hypot(pts[0]!.x - p.x, pts[0]!.y - p.y) * view.current.zoom < 10) finishFree(e.altKey);
          else freeDraft.current = [...pts, q];
        }
        return;
      }
      case 'reveal-room': {
        const z = zoneAt(p);
        if (z) revealZone(z);
        return;
      }
      // Paths are drawn as walls are (DC-156).
      case 'paths':
      case 'wall':
        lineClick(p, e);
        return;
      case 'calibrate': {
        // Inside the box: move it with the grid; elsewhere: drag a new box.
        const b = state.calibration?.box;
        const inside = b && p.x >= b.x && p.x <= b.x + b.size && p.y >= b.y && p.y <= b.y + b.size;
        drag.current = inside ? { kind: 'calib-move', last: p } : { kind: 'calib-box', a: p };
        return;
      }
      case 'cone':
      case 'sphere':
      case 'line':
      case 'cube':
        drag.current = { kind: 'template', shape: state.tool, a: snapCorner(p), b: p };
        return;
    }
  };

  /**
   * Alt pressed or let go – also while a shape, stroke or brush is held, which then switches at once
   * between drawing and cutting or erasing (DM 2026-12-01): a shape or pattern stroke is applied on
   * release as it is then; a ground or scatter brush ends its stroke and goes on with a new one.
   */
  const altChanged = (alt: boolean) => {
    if (altHeld.current === alt) return;
    altHeld.current = alt;
    const d = drag.current;
    if (d?.kind === 'pattern-drag') d.cut = alt;
    else if (d?.kind === 'pattern-brush') d.cut = alt;
    else if (d?.kind === 'water-brush') d.cut = alt;
    else if (d?.kind === 'fog-rect' || d?.kind === 'fog-ellipse' || d?.kind === 'fog-path') d.invert = alt;
    else if (d?.kind === 'ground' && d.stroke.erase !== alt) {
      // No eraser without a picture map: the stroke goes on as it was.
      const stroke = beginGroundStroke(alt);
      if (!stroke) return;
      endGroundStroke(d.stroke);
      drag.current = { ...d, stroke, time: performance.now() };
    } else if (d?.kind === 'cave' && d.stroke.fill !== caveFills(alt)) {
      const stroke = beginCaveStroke(caveFills(alt));
      endCaveStroke(d.stroke);
      drag.current = stroke ? { ...d, stroke } : null;
    } else if (d?.kind === 'scatter') {
      endScatter();
      if (!beginScatter(mouse.current, alt)) drag.current = null;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    hover.current = true;
    altChanged(e.altKey);
    const p = toWorld(e);
    mouse.current = p;
    const d = drag.current;
    // A wall being drawn: Shift bends the section drawn last toward the pointer (Dungeondraft).
    const wd = state.wallCommand;
    if (!d && e.shiftKey && drawsLine() && wd && wd.points.length >= 2) {
      bendLastWallSection(bendThrough(wd.points[wd.points.length - 2]!, wd.points[wd.points.length - 1]!, p));
    }
    // A freeform pattern: Shift bends the line drawn last toward the pointer (Dungeondraft).
    const free = freeDraft.current;
    if (!d && e.shiftKey && (state.tool === 'patterns' || state.tool === 'buildings' || state.tool === 'cave' || paintsMask()) && free.length >= 2) {
      const a = free[free.length - 2]!;
      const b = free[free.length - 1]!;
      freeDraft.current = [...free.slice(0, -1), { x: b.x, y: b.y, bend: bendThrough(a, b, p) }];
    }
    // The placing mode's preview follows the pointer (not while panning).
    if (state.placing && d?.kind !== 'pan' && d?.kind !== 'stamp') previewPlacing(p);
    if (!d) return;
    if (d.kind === 'stamp') {
      moveStamp(p);
      return;
    }
    if (d.kind === 'scatter') {
      moveScatter(p);
      return;
    }
    if (d.kind === 'ground') {
      d.at = p;
      return;
    }
    if (d.kind === 'cave') {
      if (!digCave(d.stroke, d.last, p)) drag.current = null;
      else d.last = p;
      return;
    }
    if (d.kind === 'opening-free') {
      d.b = e.altKey ? p : snapCorner(p);
      return;
    }
    if (d.kind === 'pattern-drag') {
      d.b = p;
      return;
    }
    if (d.kind === 'pattern-brush' || d.kind === 'water-brush') {
      const last = d.path[d.path.length - 1]!;
      if (Math.hypot(last.x - p.x, last.y - p.y) * view.current.zoom > 4) d.path.push(p);
      return;
    }
    if (d.kind === 'shape-point') {
      const to = cornerTarget({ x: p.x + d.ox, y: p.y + d.oy }, e.altKey);
      if (!d.moved) {
        // Only a real move is a step: a click on a point just chooses it.
        if (Math.hypot(to.x - d.to.x, to.y - d.to.y) * view.current.zoom < 1) return;
        beginShapeEdit();
        d.moved = true;
      }
      d.to = to;
      moveShapePoint(d.at, to, false);
      return;
    }
    if (d.kind === 'shape-move') {
      // A roof on a building moves with the building only.
      if ('form' in d.base && !d.base.shape) return;
      if (!d.moved) {
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) * view.current.zoom < 3) return;
        beginShapeEdit(true);
        d.moved = true;
      }
      // Snapped by whole cells while snapping is on, so a wall on the grid stays on it.
      const g = state.scene.map.grid;
      const step = (v: number, size: number) => (state.snap && !e.altKey ? Math.round(v / size) * size : v);
      d.dx = step(p.x - d.start.x, g.cellWidth);
      d.dy = step(p.y - d.start.y, g.cellHeight);
      // An opening on a wall slides along it to the pointer (DC-149).
      d.at = p;
      if ('look' in d.base) moveOpening(d.base, p, d.dx, d.dy, HANDLE_PX / view.current.zoom, false, e.altKey);
      else moveSelectedShape(d.base, d.dx, d.dy);
      return;
    }
    if (d.kind === 'walls-move') {
      if (!d.moved) {
        if (Math.hypot(p.x - d.start.x, p.y - d.start.y) * view.current.zoom < 3) return;
        beginShapeEdit(true);
        d.moved = true;
      }
      const g = state.scene.map.grid;
      const step = (v: number, size: number) => (state.snap && !e.altKey ? Math.round(v / size) * size : v);
      d.dx = step(p.x - d.start.x, g.cellWidth);
      d.dy = step(p.y - d.start.y, g.cellHeight);
      moveSelectedWalls(d.base, d.dx, d.dy);
      return;
    }
    if (d.kind === 'pan') {
      const r = glRef.current!.getBoundingClientRect();
      view.current = { ...view.current, x: d.vx + e.clientX - r.left - d.sx, y: d.vy + e.clientY - r.top - d.sy };
    } else if (d.kind === 'tv-frame') {
      moveTvView({ x: p.x + d.ox, y: p.y + d.oy });
    } else if (d.kind === 'token') {
      // The step to undo begins with the first move: a click alone changes nothing.
      // (The test figure is no part of the map: moving it is no step.)
      if (!d.moved && d.id !== TEST_TOKEN_ID) checkpoint();
      d.moved = true;
      moveToken(d.id, { x: p.x + d.ox, y: p.y + d.oy }, false);
    } else if (d.kind === 'area-corner') {
      moveAreaCorner(d.at, cornerTarget(p, e.altKey), false);
    } else if (d.kind === 'calib-box') {
      // A click without dragging keeps the box there is.
      if (Math.hypot(p.x - d.a.x, p.y - d.a.y) * view.current.zoom > 3) setCalibrationBox(squareBox(d.a, p));
    } else if (d.kind === 'calib-move') {
      moveCalibration(p.x - d.last.x, p.y - d.last.y);
      d.last = p;
    } else if (d.kind === 'asset-move') {
      if (!d.moved) checkpoint();
      d.moved = true;
      moveAssetTo(d.id, { x: p.x + d.ox, y: p.y + d.oy }, false);
    } else if (d.kind === 'sound-move') {
      if (!d.moved) checkpoint();
      d.moved = true;
      updateSound(d.id, { x: p.x + d.ox, y: p.y + d.oy }, false);
    } else if (d.kind === 'sound-radius') {
      if (!d.moved) checkpoint();
      d.moved = true;
      const x = state.scene.sounds.find((q) => q.id === d.id);
      if (x) updateSound(d.id, { radiusFt: soundRadiusFt(Math.hypot(p.x - x.x, p.y - x.y), e.altKey) }, false);
    } else if (d.kind === 'asset-turn') {
      if (!d.moved) checkpoint();
      d.moved = true;
      turnPlacedAssetTo(d.id, d.start + angleOf(d.pivot, p) - d.from, false);
    } else if (d.kind === 'wall-ends') {
      // The whole drag is one undoable step; a click without moving changes nothing.
      if (!d.moved) checkpoint();
      d.moved = true;
      d.to = wallTarget(p, e.altKey, new Set(d.ends.map((x) => x.id)));
      moveWallEnds(d.ends, d.to, false);
    } else if (d.kind === 'select-frame') {
      d.b = p;
    } else if (d.kind === 'chosen-scale' || d.kind === 'chosen-turn' || d.kind === 'chosen-move') {
      // A press with a little jitter is no change.
      if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) * view.current.zoom < 3) return;
      d.moved = true;
      transformChosen(d.base, chosenMap(d, p, e));
    } else if (d.kind === 'select-area') {
      d.b = p;
      const last = d.path[d.path.length - 1]!;
      if (Math.hypot(last.x - p.x, last.y - p.y) * view.current.zoom > 4) d.path.push(p);
    } else if (d.kind === 'fog-path' || d.kind === 'area-path') {
      const last = d.path[d.path.length - 1]!;
      if (Math.hypot(last.x - p.x, last.y - p.y) * view.current.zoom > 4) d.path.push(p);
    } else if (d.kind === 'fog-rect' || d.kind === 'fog-ellipse') {
      d.b = p;
      d.circle = e.shiftKey;
    } else {
      d.b = p;
    }
  };

  /**
   * The pointer went without an up (cancelled, capture lost): a ground stroke ends, a corner dragged
   * stays where it is as a valid shape, a pattern stroke or shape being drawn is dropped – nothing
   * is left following the pointer.
   */
  const endGround = () => {
    const d = drag.current;
    if (d?.kind === 'scatter') {
      drag.current = null;
      endScatter();
    } else if (d?.kind === 'ground') {
      drag.current = null;
      endGroundStroke(d.stroke);
    } else if (d?.kind === 'cave') {
      drag.current = null;
      endCaveStroke(d.stroke);
    } else if (d?.kind === 'shape-point') {
      drag.current = null;
      if (d.moved) moveShapePoint(d.at, d.to, true);
    } else if (d?.kind === 'walls-move') {
      drag.current = null;
      if (d.moved) moveSelectedWalls(d.base, d.dx, d.dy, true);
    } else if (d?.kind === 'shape-move') {
      drag.current = null;
      if (d.moved) {
        if ('look' in d.base) moveOpening(d.base, d.at, d.dx, d.dy, HANDLE_PX / view.current.zoom, true, altHeld.current);
        else moveSelectedShape(d.base, d.dx, d.dy, true);
      }
    } else if (d?.kind === 'pattern-brush' || d?.kind === 'water-brush' || d?.kind === 'pattern-drag') drag.current = null;
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (drag.current?.kind === 'ground' || drag.current?.kind === 'cave') {
      endGround();
      return;
    }
    if (drag.current?.kind === 'stamp') {
      drag.current = null;
      endStamp();
      return;
    }
    if (drag.current?.kind === 'scatter') {
      drag.current = null;
      endScatter();
      return;
    }
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.kind === 'token') {
      const tk = state.scene.tokens.find((x) => x.id === d.id)!;
      // Clicked only, but not on its cell (snapping was off when it was put there): let go, it snaps – a step too.
      const to = snapPoint(tk);
      if (!d.moved && d.id !== TEST_TOKEN_ID && (to.x !== tk.x || to.y !== tk.y)) checkpoint();
      moveToken(d.id, { x: tk.x, y: tk.y }, true);
      if (d.moved && d.id !== TEST_TOKEN_ID) log('log.moved', { name: tk.name, ft: gridDistanceFeet(state.scene.map.grid, d.start, tk) });
    } else if (d.kind === 'opening-free') {
      placeFreeOpening(d.a, d.b);
    } else if (d.kind === 'pattern-drag') {
      // Alt cuts holes here, so snapping follows only the grid switch.
      const part = partFromDrag(d.tool, d.a, d.b, areaGrid(false));
      if (part && d.target === 'cave') digCaveShape(part, d.cut);
      else if (part && d.target === 'building') drawBuildingPart(part, d.cut);
      else if (part && d.target === 'water') drawMaskPart(part, d.cut, d.a, stepNames());
      else if (part && d.target === 'roof') drawRoofPart(part);
      else if (part) drawPatternPart(part, d.cut);
    } else if (d.kind === 'pattern-brush') {
      paintPatternStroke(d.path, d.cut);
    } else if (d.kind === 'water-brush') {
      paintMaskStroke(d.path, d.cut, stepNames());
    } else if (d.kind === 'shape-point') {
      if (d.moved) moveShapePoint(d.at, d.to, true);
    } else if (d.kind === 'walls-move') {
      if (d.moved) moveSelectedWalls(d.base, d.dx, d.dy, true);
    } else if (d.kind === 'shape-move') {
      if (d.moved) {
        if ('look' in d.base) moveOpening(d.base, d.at, d.dx, d.dy, HANDLE_PX / view.current.zoom, true, altHeld.current);
        else moveSelectedShape(d.base, d.dx, d.dy, true);
      }
    } else if (d.kind === 'area-drag') {
      drawAreaPart(partFromDrag(d.tool, d.a, d.b, areaGrid(e.altKey)));
    } else if (d.kind === 'area-path') {
      drawAreaPart(partFromPoints('lasso', d.path, null));
    } else if (d.kind === 'area-corner') {
      moveAreaCorner(d.at, cornerTarget(toWorld(e), e.altKey), true);
    } else if (d.kind === 'wall-ends') {
      if (d.moved) moveWallEnds(d.ends, d.to, true);
    } else if (d.kind === 'asset-move') {
      const q = toWorld(e);
      if (d.moved) moveAssetTo(d.id, { x: q.x + d.ox, y: q.y + d.oy }, true);
      else if (d.activate) activateAsset(d.id);
    } else if (d.kind === 'sound-move') {
      // Let go: on the middle of its cell, as placed (Alt: exactly where it is).
      const q = toWorld(e);
      const at = { x: q.x + d.ox, y: q.y + d.oy };
      if (d.moved) updateSound(d.id, state.snap && !e.altKey ? snapPoint(at) : at, false);
    } else if (d.kind === 'asset-turn') {
      const q = toWorld(e);
      if (d.moved) turnPlacedAssetTo(d.id, d.start + angleOf(d.pivot, q) - d.from, true);
    } else if (d.kind === 'select-frame') {
      // A click, not a frame: nothing more (chosen nothing already, unless adding or taking away).
      if (Math.abs(d.b.x - d.a.x) * view.current.zoom > 4 || Math.abs(d.b.y - d.a.y) * view.current.zoom > 4) chooseInFrame(d.a, d.b, d.how, d.before);
    } else if (d.kind === 'chosen-scale' || d.kind === 'chosen-turn' || d.kind === 'chosen-move') {
      if (d.moved) transformChosen(d.base, chosenMap(d, toWorld(e), e), true);
    } else if (d.kind === 'select-area') {
      // A click without an area: nothing selected.
      const lasso = state.selectionCommand?.shape === 'lasso';
      const shape = lasso ? (d.path.length >= 3 ? { outer: d.path.map((q) => [q.x, q.y] as [number, number]), holes: [] } : null) : Math.abs(d.b.x - d.a.x) * view.current.zoom > 4 && Math.abs(d.b.y - d.a.y) * view.current.zoom > 4 ? rectPolygon(d.a.x, d.a.y, d.b.x, d.b.y) : null;
      if (shape) selectArea([shape], d.mode);
      else if (d.mode === 'replace') clearSelection();
    } else if (d.kind === 'template') {
      addTemplate(d.shape, d.a, d.b);
    } else if (d.kind === 'fog-rect' || d.kind === 'fog-ellipse') {
      applyFogArea(shapeFor(d), modeFor(d.invert));
    } else if (d.kind === 'fog-path') {
      const pts = d.path.map((q) => [q.x, q.y] as [number, number]);
      if (d.tool === 'fog-brush') applyFogArea(strokeArea(pts, state.brushCells * state.scene.map.grid.cellWidth), modeFor(d.invert));
      else if (pts.length >= 3) applyFogArea({ outer: pts, holes: [] }, modeFor(d.invert));
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    fitSettle.current = null;
    // The ground brush: Shift+wheel changes its size (the wheel alone zooms, as everywhere).
    if (state.tool === 'ground' && e.shiftKey) {
      const delta = e.deltaY || e.deltaX;
      if (delta) stepGroundSize(delta < 0 ? 1 : -1);
      return;
    }
    if (state.tool === 'cave' && state.caveOptions.shape === 'brush' && e.shiftKey) {
      const delta = e.deltaY || e.deltaX;
      if (delta) stepCaveSize(delta < 0 ? 1 : -1);
      return;
    }
    // A chosen free-standing opening: Shift+wheel turns it, 15° a step, Alt 1° (DC-149).
    if (state.tool === 'select' && e.shiftKey) {
      const delta = e.deltaY || e.deltaX;
      if (delta && rotateSelectedOpening((delta < 0 ? -1 : 1) * (e.altKey ? 1 : 15))) return;
    }
    const r = glRef.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const w = toWorld(e);
    const zoom = Math.max(1 / 64, Math.min(16, view.current.zoom * Math.exp(-e.deltaY * 0.0015)));
    view.current = viewAt(w, { x: mx, y: my }, zoom, view.current.rot);
  };

  const hintKey = tool === 'select' && ws === 'forge' ? 'hint.selectForge' : HINTS[tool];
  return (
    <div ref={wrapRef} className="map-wrap">
      <div ref={glRef} className="map-gl" aria-hidden="true" />
      <canvas
        ref={overlayRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={endGround}
        onLostPointerCapture={endGround}
        onPointerLeave={() => {
          hover.current = false;
          if (state.placing) previewPlacing(null);
        }}
        onDoubleClick={(e) => {
          if (state.tool === 'fog-polygon' || state.tool === 'area') finishPolygon(e.altKey);
          else if (drawsLine()) finishWallCommand();
        }}
        onWheel={onWheel}
        onDragOver={(e) => {
          const asset = e.dataTransfer.types.includes(ASSET_DRAG);
          if (e.dataTransfer.types.includes(CREATURE_DRAG) || asset) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={(e) => {
          const assets = e.dataTransfer.getData(ASSET_DRAG);
          if (assets) {
            e.preventDefault();
            placeDropped(assets, toWorld(e));
            return;
          }
          const idx = e.dataTransfer.getData(CREATURE_DRAG);
          if (idx === '') return;
          e.preventDefault();
          addCreatureToken(Number(idx), toWorld(e));
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={t('panel.map')}
      />
      {hintKey && mapPresent && !catalog && (
        <div className={hintFolded ? 'map-hint folded' : 'map-hint'}>
          {!hintFolded && <span>{t(hintKey)}</span>}
          <button type="button" className="map-hint-fold" aria-expanded={!hintFolded} title={t(hintFolded ? 'hint.show' : 'hint.fold')} aria-label={t(hintFolded ? 'hint.show' : 'hint.fold')} onClick={() => setHintFolded(!hintFolded)}>
            <Icon name={hintFolded ? 'info' : 'close'} />
          </button>
        </div>
      )}
      {mapPresent && !catalog && <MapToolbar onFit={() => mapCommands.fit()} />}
      {/* The Map Forge without a map open: the map catalog over the canvas (E-32, DC-117). */}
      {catalog && <MapCatalogView />}
      {ws === 'play' && <InteriorAsks />}
      <TransitionAsk />
      {ws === 'play' && <TvAsk />}
      <TvMapPending />
      {/* In the Map Forge the commands show in their tools' panels (E-102); placing in play stays here. */}
      {ws === 'play' && <PlacingPanel />}
      {!mapPresent && !catalog && (
        <div className="map-empty">
          <Icon name="map" />
          <b>{t('map.empty.title')}</b>
          <p>{t('map.empty.hint')}</p>
          {campaignOpen && (
            <button className="btn pri" onClick={() => void importMapIntoCampaign()}>
              <Icon name="import" />
              {t('map.empty.import')}
            </button>
          )}
        </div>
      )}
      {editStart && ws === 'play' ? (
        <div className="map-badge start-state" role="status">{t('badge.startState')}</div>
      ) : (
        // (Which workspace this is, the ribbon says: no badge for it, DM 2026-12-05.)
        dmFogHidden && <div className="map-badge">{t('fog.hiddenInDm')}</div>
      )}
    </div>
  );
}

/** The map element under `p` for "hide / show": a light, else a wall, else an area – shown or hidden. */
/** Assets dragged from the Assets panel or the Vault: placed at the drop point, a cell apart each. */
function placeDropped(data: string, at: Point): void {
  let paths: unknown;
  try {
    paths = JSON.parse(data);
  } catch {
    return;
  }
  if (!Array.isArray(paths)) return;
  const cell = state.scene.map.grid.cellWidth;
  paths.filter((x): x is string => typeof x === 'string').forEach((path, i) => placeAsset(path, { x: at.x + i * cell, y: at.y }));
}

/** A placement as the overlay shows it. */
function placementLook(a: MapAssetPlacement, hidden: boolean) {
  const info = state.assetInfo[a.assetPath];
  return {
    fp: footprintOf(a, info?.sizeCells, state.scene.map.grid),
    name: info?.name ?? a.assetPath.replace(/^library\//, ''),
    selected: chosenAssetIds().includes(a.id),
    // Missing: not in the library (the registry is filled once the Vault data is read).
    missing: Object.keys(state.assetInfo).length > 0 && !info,
    hidden,
  };
}

/** The placed asset (shown or hidden in this scene) at `p`. */
function placementAt(p: Point): string | null {
  const sc = state.scene;
  const all = [...allPlacements(sc), ...sc.hidden.assets].reverse();
  return all.find((a) => hitsPlacement(footprintOf(a, state.assetInfo[a.assetPath]?.sizeCells, sc.map.grid), p))?.id ?? null;
}

function elementAt(p: Point, tol: number): string | null {
  const sc = state.scene;
  const r = sc.map.grid.cellWidth * 0.45;
  const light = [...sc.lights, ...sc.hidden.lights, ...sc.sounds, ...sc.hidden.sounds].find((l) => Math.hypot(l.x - p.x, l.y - p.y) < r);
  if (light) return light.id;
  const wall = wallAt([...sc.walls, ...sc.hidden.walls], p, tol);
  if (wall) return wall;
  const asset = placementAt(p);
  if (asset) return asset;
  return [...sc.zones, ...sc.hidden.zones].reverse().find((z) => areaContains(z.shape, p))?.id ?? null;
}

/** A dragged radius in feet: whole 5 ft steps (Alt: whole feet), at least one step. */
function soundRadiusFt(px: number, free: boolean): number {
  const g = state.scene.map.grid;
  const ft = px / (g.cellWidth / g.feetPerCell);
  const step = free ? 1 : 5;
  return Math.max(step, Math.round(ft / step) * step);
}

/** Screen pixels within which a corner of the area is grabbed. */
const HANDLE_PX = 8;

/** The nearest point on a wall within `tol` of `p` (a new wall meets it there), or null. */
function pointOnWall(walls: readonly Wall[], p: Point, tol: number): Point | null {
  let best: Point | null = null;
  let bestD = tol;
  for (const w of walls) {
    const dx = w.x2 - w.x1;
    const dy = w.y2 - w.y1;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const t = Math.max(0, Math.min(1, ((p.x - w.x1) * dx + (p.y - w.y1) * dy) / len2));
    const q = { x: w.x1 + t * dx, y: w.y1 + t * dy };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

/** Where a dragged corner goes: the nearest grid corner, or exactly the pointer with Alt. */
function cornerTarget(p: Point, free: boolean): Point {
  const grid = areaGrid(free);
  return grid ? snapToCorner(grid, p) : p;
}

/** The grid parts of an area snap to; none while Alt is held or snapping is off. */
function areaGrid(free: boolean) {
  return free || !state.snap ? null : state.scene.map.grid;
}

function modeFor(invert: boolean): 'reveal' | 'hide' {
  return invert ? (state.fogMode === 'reveal' ? 'hide' : 'reveal') : state.fogMode;
}

function shapeFor(d: { kind: 'fog-rect' | 'fog-ellipse'; a: Point; b: Point; circle: boolean }): Polygon | null {
  if (Math.hypot(d.a.x - d.b.x, d.a.y - d.b.y) < 2) return null;
  if (d.kind === 'fog-rect') return rectPolygon(d.a.x, d.a.y, d.b.x, d.b.y);
  // Shift draws a circle around the start point (Dungeon-Manager T-247).
  if (d.circle) return circleArea([d.a.x, d.a.y], Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y));
  return ellipseArea([d.a.x, d.a.y], [d.b.x, d.b.y]);
}

/** Wall/zone/template points snap to grid corners (or cell centres on a rotated grid). */
function snapCorner(p: Point): Point {
  if (!state.snap) return p;
  const g = state.scene.map.grid;
  if (g.rotationDeg !== 0) return snapPoint(p);
  return {
    x: Math.round((p.x - g.originX) / g.cellWidth) * g.cellWidth + g.originX,
    y: Math.round((p.y - g.originY) / g.cellHeight) * g.cellHeight + g.originY,
  };
}

function templateDraft(shape: TemplateShape, a: Point, b: Point) {
  const g = state.scene.map.grid;
  const lenPx = Math.hypot(b.x - a.x, b.y - a.y);
  const sizeFt = Math.max(g.feetPerCell, Math.round(lenPx / g.cellWidth) * g.feetPerCell);
  return { shape, x: a.x, y: a.y, angle: Math.atan2(b.y - a.y, b.x - a.x), sizeFt, color: '#e2a03c' };
}

/** The transitions of the storey shown and the first end being set (DC-160), for the overlay. */
function transitionMarks(): { x: number; y: number; label: string; draft?: boolean; selected?: boolean }[] {
  const aside = state.scene.mapAside;
  const name = (id: string) => aside?.storeys.find((s) => s.id === id)?.name ?? id;
  const chosen = state.tool === 'select' ? selectedTransition()?.id : undefined;
  const out: { x: number; y: number; label: string; draft?: boolean; selected?: boolean }[] = shownInEditor(transitionsOf(aside)).map((t) => ({ x: t.x, y: t.y, label: `→ ${name(t.to)}`, ...(t.id === chosen ? { selected: true } : {}) }));
  const d = state.transitionDraft;
  if (d && d.storey === aside?.storey) out.push({ x: d.x, y: d.y, label: '…', draft: true });
  // The ways at the edges (DC-206), marked like transitions: where each leads.
  for (const w of shownWays()) out.push({ x: w.way.x, y: w.way.y, label: `${w.up ? '↑' : '↓'} ${name(w.to)}` });
  return out;
}

/** "Take the transition?" after a figure was let go on one (DC-160): yes or no, without blocking play. */
function TransitionAsk() {
  const { t } = useI18n();
  const ask = useStore((s) => s.transitionAsk);
  const token = useStore((s) => (s.transitionAsk ? s.scene.tokens.find((x) => x.id === s.transitionAsk!.tokenId)?.name ?? '' : ''));
  if (!ask) return null;
  return (
    <div className="interior-asks" role="status">
      <div className="interior-ask">
        <span>{ask.way ? t('ways.ask', { token, name: ask.name, way: t(`ways.${ask.way.kind}`) }) : ask.dropFt === undefined ? t('transitions.ask', { token, name: ask.name }) : t('transitions.askDrop', { token, name: ask.name, feet: String(ask.dropFt) })}</span>
        <div className="library-buttons">
          <button className="btn sm pri" onClick={() => answerTransitionAsk(true)}>{t('transitions.yes')}</button>
          <button className="btn sm" onClick={() => answerTransitionAsk(false)}>{t('transitions.no')}</button>
        </div>
      </div>
    </div>
  );
}

/** "Show the interior?" after a player character came into a house set to ask first (E-29): yes or no, without blocking play. */
function InteriorAsks() {
  const { t } = useI18n();
  const asks = useStore((s) => s.interiorAsks);
  if (!asks.length) return null;
  return (
    <div className="interior-asks" role="status">
      {asks.map((a) => (
        <div key={a.id} className="interior-ask">
          <span>{t('interior.ask', { name: a.name })}</span>
          <div className="library-buttons">
            <button className="btn sm pri" onClick={() => answerInteriorAsk(a.id, true)}>{t('interior.yes')}</button>
            <button className="btn sm" onClick={() => answerInteriorAsk(a.id, false)}>{t('interior.no')}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** After switching tabs in the Orchestrator (E-30): "put this scene on the TV too?" – without blocking play. */
function TvAsk() {
  const { t } = useI18n();
  const ask = useStore((s) => (s.tvAsk && s.tvAsk === s.scenePath ? s.sceneName : null));
  if (!ask) return null;
  return (
    <div className="interior-asks tv-ask" role="status">
      <div className="interior-ask">
        <span>{t('tv.ask', { name: ask })}</span>
        <div className="library-buttons">
          <button className="btn sm pri" onClick={() => state.scenePath && void putOnTv(state.scenePath)}>{t('tv.yes')}</button>
          <button className="btn sm" onClick={() => answerTvAsk(false)}>{t('tv.no')}</button>
        </div>
      </div>
    </div>
  );
}

/** The TV scene's map was changed (E-30): the TV keeps it as before until the DM takes the changes over. */
function TvMapPending() {
  const { t } = useI18n();
  const pending = useStore((s) => s.tvMapPending);
  if (!pending) return null;
  return (
    <div className="interior-asks tv-map" role="status">
      <div className="interior-ask">
        <span>{t('tv.mapPending')}</span>
        <div className="library-buttons">
          <button className="btn sm pri" onClick={applyMapToTv}><Icon name="monitor" />{t('tv.mapApply')}</button>
        </div>
      </div>
    </div>
  );
}

/** The direction from `pivot` to `p` in degrees, clockwise from up (as an asset's turn). */
function angleOf(pivot: Point, p: Point): number {
  return (Math.atan2(p.x - pivot.x, pivot.y - p.y) * 180) / Math.PI;
}

/** Roofs are chosen with "Auswählen" only while the DM's view shows them full: see-through, what is under them is. */
function roofsPickable(): boolean {
  return state.roofView === 'full' && selectable('roofs');
}

/** Whether the tool in use raises or lowers the ground (E-113). */
function stepsGround(): boolean {
  return state.tool === 'raise' || state.tool === 'lower';
}

/** The water, lava (E-105), material (DC-161) and ground-step (E-113) tools draw the same way: a mask until let go – a rise or pit as it will look (`waterMaskOf`). */
function paintsMask(): boolean {
  return state.tool === 'water' || state.tool === 'lava' || state.tool === 'materials' || stepsGround();
}

/** The options of the mask tool in use: its shape and brush. */
function maskToolOptions(): { shape: 'brush' | 'rect' | 'ellipse' | 'free' | 'fill'; brushSize: number } {
  return stepsGround() ? state.stepOptions : state.tool === 'materials' ? state.materialOptions : state.tool === 'lava' ? state.lavaOptions : state.waterOptions;
}

/** A shape drawn with a mask tool from `start`: made, or cut out (Alt). */
function drawMaskPart(part: Polygon, cut: boolean, start: Point, names: StepNames): void {
  if (stepsGround()) drawStepPart(part, start, cut, names);
  else if (state.tool === 'materials') drawMaterialPart(part, cut);
  else drawWaterPart(part, cut);
}

/** A brush stroke with a mask tool. */
function paintMaskStroke(path: Point[], cut: boolean, names: StepNames): void {
  if (stepsGround()) paintStepStroke(path, cut, names);
  else if (state.tool === 'materials') paintMaterialStroke(path, cut);
  else paintWaterStroke(path, cut);
}

/** The mask a brush stroke shows while it is painted. */
function maskOfStroke(path: Point[]): Polygon | null {
  return stepsGround() ? stepBrushMask(path) : state.tool === 'materials' ? materialBrushMask(path) : waterBrushMask(path);
}

/** A drawn shape frayed as the tool's will be. */
function frayMask(part: Polygon): Polygon {
  // The ground is cut as drawn.
  return stepsGround() ? part : state.tool === 'materials' ? frayMaterialPart(part) : frayShape(part);
}

/** A wall or path being drawn point by point. */
function drawsLine(): boolean {
  return state.tool === 'wall' || state.tool === 'paths';
}

/**
 * How a drag of what is chosen maps it with the pointer at `p`: moved by whole cells while snapping is on
 * (Alt: freely), scaled from the opposite corner as the grabbed corner moved (Shift: each way on its own),
 * turned about the middle (Alt: freely).
 */
function chosenMap(d: { kind: 'chosen-move'; start: Point } | { kind: 'chosen-scale'; anchor: Point; corner: Point; start: Point } | { kind: 'chosen-turn'; center: Point; start: Point }, p: Point, e: { shiftKey: boolean; altKey: boolean }): Affine {
  if (d.kind === 'chosen-scale') return cornerScale(d.anchor, d.corner, { x: d.corner.x + p.x - d.start.x, y: d.corner.y + p.y - d.start.y }, e.shiftKey);
  if (d.kind === 'chosen-turn') return turnFromDrag(d.center, d.start, p, e.altKey);
  const g = state.scene.map.grid;
  const step = (v: number, size: number) => (state.snap && !e.altKey ? Math.round(v / size) * size : v);
  return moveBy(step(p.x - d.start.x, g.cellWidth), step(p.y - d.start.y, g.cellHeight));
}
