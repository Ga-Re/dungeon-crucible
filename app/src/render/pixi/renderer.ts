// The desktop app's CSP forbids `eval`; this import makes PixiJS use precompiled shaders instead
// (Dungeon-Manager: packages/renderer/src/index.ts).
import "pixi.js/unsafe-eval";
import type { Polygon } from "../../core/poly/types";
import {
  Application,
  Container,
  Graphics,
  Mesh,
  MeshGeometry,
  Rectangle,
  Shader,
  Sprite,
  Text,
  Texture,
  UniformGroup,
  WebGLRenderer,
} from "pixi.js";
import {
  TOKEN_ACTIVE_RING,
  TOKEN_ELSEWHERE_ALPHA,
  TOKEN_HIDDEN_ALPHA,
  TOKEN_RING,
  TOKEN_SELECTED_RING,
  labelResolution,
  tokenColor,
  tokenInitials,
} from "./token-look";
import type { Camera, Size } from "./camera";
import { disposeFog } from "./fog-dispose";
import { easeOut, fadeProgress } from "./fog-fade";
import { mapTiles } from "./map-tiles";
import { createTerrainLayer, type TerrainLook } from "./terrain-layer";
import { createCaveLayer, type CaveLook } from "./cave-layer";
import { createPatternLayer, type PatternShape, type PatternStroke } from "./pattern-layer";
import { createWallLayer, type OpeningPicture, type WallGroup } from "./wall-layer";
import { createPathLayer, type PathShape } from "./path-layer";
import { createRoofLayer, type RoofShape } from "./roof-layer";
import { createWaterLayer, type WaterShape } from "./water-layer";
import { lightAt, mixColor, type LightAnimation } from "../../core/lightAnimation";
import { paintMapPicture, type PictureInput, type PictureOptions } from "./map-picture";
import {
  coarseOrder,
  DURATION_SHARES,
  orderFactor,
  spreadAtSpeed,
  type SpreadShares,
  type Grid,
} from "./fog-spread";
import { createMaskMaker, type GpuMask, type MaskMaker } from "./gpu-mask";
import { areasKey, drawAreas, polygonKey } from "./areas";
import {
  drawLivingFog,
  livingReach,
  type LivingFog,
  type LivingHandle,
} from "./fog-living";
import { createVideoGate, cssTransform, sameAspect } from "./video-layer";

/** An image the browser has loaded (or drawn), ready to become the map texture. */
export type MapImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface FogOptions {
  /** 1 for players (opaque, the default); less for the DM, who must see what lies beneath. */
  readonly opacity?: number;
  /**
   * Width of the soft edge in map pixels (T-136a); 0 or none draws hard edges. The softening
   * lies inside the revealed area, so it never shows more than the hard fog would.
   */
  readonly softEdge?: number;
  /**
   * Animate from the fog shown now to this one, in milliseconds (T-136b); 0 or none switches at
   * once. The change spreads (T-167): a reveal from the revealed area it touches, else from its
   * middle; a hide from the fog it touches, else from its middle (T-249). Only within the same map: the
   * first fog and the fog of a new map never animate. A pixel fogged before and after stays
   * fogged throughout.
   */
  readonly fade?: number;
  /**
   * Spread at a speed (T-246, ADR-0019): the change travels `cellsPerSecond` grid cells (of
   * `cellSizePx` map pixels) per second with a ragged front, and `fade` becomes the time each
   * spot takes to turn over; an infinite speed turns everything over together. None spreads over
   * `fade` as T-167 did.
   */
  readonly speed?: {
    readonly cellsPerSecond: number;
    readonly cellSizePx: number;
    /** The same for the same map (e.g. from its path), so its fronts look alike; by size if none. */
    readonly seed?: number;
  };
  /**
   * Where hiding everything starts when no fog is left to come from (T-249): the map's middle
   * (the default) or a point that looks random, derived from what was revealed before, so the
   * DM window and the TV practically always pick the same one.
   */
  readonly coverFrom?: "middle" | "random";
  /**
   * The change follows a moving figure (DC-182): everything turns over together, in no more
   * than `fade` and no longer than the time since the change before – while changes keep
   * coming, the fog is where the figure is instead of trailing behind it.
   */
  readonly follow?: boolean;
  /**
   * Living fog (T-245, ADR-0019): the fog drifts and its edge wobbles, only ever into revealed
   * area (the player view keeps the exact hard fog underneath). Needs the map's size; replaces
   * `softEdge` with its own band. None draws the still fog of before.
   */
  readonly living?: LivingFog;
}

export type { LivingFog } from "./fog-living";
export type { TerrainLook } from "./terrain-layer";
export type { PatternShape, PatternStroke } from "./pattern-layer";
export type { OpeningPicture, WallGroup } from "./wall-layer";
export { LIVING_EDGE_MAX, LIVING_HALO_CELLS } from "./fog-living";

export interface RendererOptions {
  /** The canvas to draw into; it is sized by the caller (CSS) and by `resize`. */
  readonly canvas: HTMLCanvasElement;
  readonly size: Size;
  /** Device pixels per CSS pixel (`devicePixelRatio`); 1 keeps tests deterministic. */
  readonly resolution?: number;
  /** Shown around the map; dark, so a TV in a dim room does not glare. */
  readonly background?: string;
  /** Milliseconds for fog animations; tests freeze it for screenshots mid-spread. */
  readonly now?: () => number;
  /**
   * The largest texture side to use (T-127); the GPU's own limit by default. Tests set a small
   * one to draw a map in tiles.
   */
  readonly maxTextureSize?: number;
}

/** A token as the renderer draws it (T-107a): where, how big, and what it shows. */
export interface TokenShape {
  readonly id: string;
  /** Its name, for the initials; absent when this viewer may not see it. */
  readonly name?: string | undefined;
  /** Its footprint's top left corner and size, in map pixels. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Selected in the DM window (T-107b): drawn with a selection ring. */
  readonly selected?: boolean | undefined;
  /** Hidden from the players (T-107b): the DM window draws it faded. */
  readonly hidden?: boolean | undefined;
  /** Its turn in the initiative (T-111c): drawn with a bright ring, on the TV too. */
  readonly active?: boolean | undefined;
  /** Standing on a storey above the one shown: drawn over the roofs and ceilings. */
  readonly above?: boolean | undefined;
  /** Standing on another storey than the one shown (DM window, DM 2026-12-05): drawn pale, it is not here. */
  readonly elsewhere?: boolean | undefined;
  /** Its creature's token picture (DC-171), drawn round inside its ring instead of the initials. */
  readonly image?: string | undefined;
  /** Dungeon Crucible: the token's own ring colour (`#rrggbb`); the id's colour if none. */
  readonly color?: string | undefined;
}

/**
 * Dungeon Crucible (DC-041): an asset placed on the map – its picture or looping video, centre,
 * size before turning (map pixels) and turn in degrees.
 */
export interface AssetShape {
  readonly id: string;
  readonly url: string;
  readonly video: boolean;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  /** A play-once effect (DC-110): when this run started; a new value plays it again from the start. */
  readonly once?: number | undefined;
  /** Opacity 0–1 (a roof the DM sees through, E-29); none: opaque. */
  readonly alpha?: number | undefined;
  /** Its own tint (E-96): hue in degrees, value −0.5 … 0.5; pictures only. */
  readonly tint?: { readonly hue: number; readonly value: number } | undefined;
  /** Mirrored left–right before it is turned (E-96). */
  readonly flip?: boolean | undefined;
}

/** Dungeon Crucible: one light's glow (map pixels), clipped to the area it lights. */
export interface LightGlow {
  readonly x: number;
  readonly y: number;
  readonly brightPx: number;
  readonly dimPx: number;
  readonly color: string;
  /** How the light moves (DC-172): flickers, pulses, sways, flashes, shifts colour; none: steady. */
  readonly animation?: LightAnimation | undefined;
  readonly area: readonly Polygon[];
}

/**
 * Dungeon Crucible: lighting between the map and the tokens, under the fog. `darkness` (0–1)
 * darkens everything outside `lit`; each glow adds its colour inside its own lit area. It never
 * makes fog transparent, so it cannot show hidden map areas.
 */
export interface Lighting {
  readonly darkness: number;
  readonly lit: readonly Polygon[];
  readonly glows: readonly LightGlow[];
  /** Soft edge of the darkness in map pixels. */
  readonly softEdge: number;
}

/** A map's grid, in map pixels (the sidecar's calibration), and how its lines look. */
export interface GridLines {
  readonly cellSizePx: number;
  readonly offsetXPx: number;
  readonly offsetYPx: number;
  /** `#rrggbb`; white by default. */
  readonly color?: string;
  /** 0–1; 0.35 by default, visible on dark and light maps without hiding them. */
  readonly alpha?: number;
}

/**
 * Most grid lines drawn per axis: more would freeze the view (a sidecar with a tiny cell size)
 * and could not be told apart on screen anyway.
 */
export const MAX_GRID_LINES = 2000;

/**
 * The x (or y) positions of grid lines across `length` map pixels; none when there would be
 * more than {@link MAX_GRID_LINES}.
 */
export function gridLinePositions(
  length: number,
  cellSizePx: number,
  offsetPx: number,
): number[] {
  if (!(cellSizePx > 0) || !(length > 0)) return [];
  if (length / cellSizePx > MAX_GRID_LINES) return [];
  const positions: number[] = [];
  // The first line inside the map: the offset moved back by whole cells.
  const first = offsetPx - Math.floor(offsetPx / cellSizePx) * cellSizePx;
  for (let at = first; at <= length; at += cellSizePx) positions.push(at);
  return positions;
}

/**
 * Draws one view of a scene (ARCHITECTURE §8). For now the map layer only; grid, tokens and
 * fog follow in later tasks. It draws on demand – once per change, in the next animation
 * frame – instead of every frame, so an idle DM window costs no GPU time.
 */
/** Where a storey is open: how dark what lies below shows there, how wide the edge's shadow falls on it. */
export interface Cutouts {
  readonly areas: readonly Polygon[];
  readonly shade: number;
  readonly rimPx: number;
}

/** Further down than the storey below (E-114): where that one is open itself, and the storeys under it, the nearest first. */
export interface BelowDeeper {
  readonly own: Cutouts | null;
  readonly under: readonly { readonly images: readonly MapImage[]; readonly cutouts: Cutouts | null }[];
}

export interface Renderer {
  /** Replaces the map image (`null` removes it). The renderer owns the texture from now on. */
  setMap(image: MapImage | null): void;
  /**
   * The map's size when it has no picture or video (a map built with the tools, DC-163): grid, fog
   * and light need one. A picture or video, when there, gives the size.
   */
  setMapSize(size: Size | null): void;
  /**
   * The picture of what is built on the storey (DC-152; the TV): drawn over the map picture or video,
   * scaled to the map. `null` removes it. The renderer owns its texture from now on.
   */
  setPicture(image: MapImage | null): void;
  /** Gaps cut out of the storey picture (map px; DC-152: open secret doors, which it shows as wall). */
  setPictureCuts(cuts: readonly Polygon[]): void;
  /**
   * The storey below (DC-160): its pictures in order under the painted ground of the one shown, each
   * scaled to the map – dimmed in the DM's window (`alpha`), whole on the TV, where it shows through
   * the holes. None removes it. The renderer owns their textures from now on. With `onlyInCutouts`
   * it shows inside the cutouts only (DC-199: the storey shown has a picture of its own, or the DM's
   * view without "Darunter zeigen").
   */
  setBelow(images: readonly MapImage[], alpha?: number, onlyInCutouts?: boolean, deeper?: BelowDeeper): void;
  /**
   * The cutouts of the storey shown (DC-199): inside `areas` (map px) nothing of the storey is drawn –
   * its picture, ground, cave, materials, patterns, water, paths and walls –, the storey below shows,
   * darkened by `shade` (0 … 1), with the edge's shadow `rimPx` wide on it. `null` or none: closed.
   */
  setCutouts(cutouts: Cutouts | null): void;
  /**
   * The storey below's placed assets and door pictures (DC-179, the TV): over its pictures, under the
   * storey shown – they show where it has holes. Pictures only (a video shows still).
   */
  setBelowExtras(assets: readonly AssetShape[], openings: readonly OpeningPicture[]): void;
  /**
   * Shows a video map (ADR-0010): `video` must lie directly under the canvas in the same
   * positioned box; the renderer sizes, transforms and shows it, the caller owns it (loading,
   * playing, removing). It stays hidden until a frame was drawn with the fog known, and on
   * resize, context loss and teardown. `null` removes it (and hides it).
   */
  setVideo(video: HTMLVideoElement | null): void;
  /**
   * Covers everything except `revealed` with opaque fog (the player view), or removes the fog
   * layer with `null` (the DM sees the whole map). Set it before or with the map: the player
   * view must never draw a map without its fog (ARCHITECTURE §5.1, ADR-0010).
   */
  setFog(revealed: readonly Polygon[] | null, options?: FogOptions): void;
  /**
   * Dungeon Crucible addition – memory fog: darkens everything except `clear` (what players
   * see right now) by `opacity`, between the tokens and the fog. It only ever darkens, so it
   * cannot show more than the fog above it. `null` removes it.
   */
  setMemory(clear: readonly Polygon[] | null, options?: { opacity: number; softEdge?: number }): void;
  /** Dungeon Crucible addition – light and darkness (see {@link Lighting}); `null` removes it. */
  setLighting(lighting: Lighting | null): void;
  /**
   * Draws grid lines over the map (T-106b), under the fog – hidden areas stay covered, lines
   * included. `null` removes them.
   */
  setGrid(grid: GridLines | null): void;
  /**
   * Dungeon Crucible (E-102, DC-146): the painted ground over the map's picture, under the grid.
   * The DM's view only – the TV gets it through the map's render picture (DC-152). `null` removes it.
   */
  setTerrain(terrain: TerrainLook | null): void;
  /**
   * Dungeon Crucible (DC-155, E-108): the storey's cave – rock where nothing is dug – over the painted
   * ground, under the patterns. The DM's view only, like the ground. `null` removes it.
   */
  setCave(cave: CaveLook | null): void;
  /**
   * Dungeon Crucible (E-102, DC-147): pattern areas over the ground, under the grid, in the order
   * given. The DM's view only, like the ground. An empty list removes them.
   */
  setPatterns(patterns: readonly PatternShape[]): void;
  /** Materials (DC-161): their fills and edge strips, over the ground and the cave, under the patterns. */
  setMaterials(fills: readonly PatternShape[], edges: readonly PathShape[]): void;
  /** Dungeon Crucible (DC-168): the pattern brush's stroke while it is painted, above the patterns; null: none. */
  setPatternStroke(stroke: PatternStroke | null): void;
  /** Dungeon Crucible (E-102, DC-148): walls drawn as lines, over the patterns, under the grid. DM view only. */
  setWalls(groups: readonly WallGroup[], openings: readonly OpeningPicture[]): void;
  /** Paths (DC-156): drawn over the patterns, under the walls; the TV gets them through the storey picture. */
  setPaths(paths: readonly PathShape[]): void;
  /**
   * Water and lava (DC-157): over the patterns, under the paths, still (DM 2026-12-01). DM view only;
   * the TV gets them in the storey picture.
   */
  setWaters(waters: readonly WaterShape[]): void;
  /**
   * Roofs (DC-160): over everything on the map, the fog included – the TV is sent only roofs its
   * players have seen part of (`tvRoofs`). `alpha` below 1: see-through (the DM's view).
   */
  setRoofs(roofs: readonly RoofShape[], alpha?: number): void;
  /**
   * Animations on or off (DM 2026-12-01, the map's toolbar; the DM's view only): off, lights do not
   * flicker, living fog does not drift, videos pause – and the view no longer draws every frame. On
   * again, they go on from where they stood.
   */
  setAnimations(on: boolean): void;
  /** A storey's picture (DC-152): what `input` holds painted off screen, a tile at a time; the view is not touched. */
  paintPicture(input: PictureInput, options?: PictureOptions): Promise<HTMLCanvasElement>;
  /**
   * Draws tokens (T-107a) over the map and grid, under the fog: a token in fog stays covered
   * on the TV. Replaces the tokens drawn before; a token that only moved keeps what was built
   * for it (T-107b), so dragging one rebuilds nothing. With `glide` (milliseconds) moved tokens
   * glide to their new place instead of jumping (T-233b: combat's snap).
   */
  setTokens(tokens: readonly TokenShape[], options?: { glide?: number }): void;
  /**
   * Dungeon Crucible (DC-041): draws placed assets over the map and grid, under light, tokens
   * and fog – darkness and fog cover them like the map. Videos loop; replaces those drawn before.
   */
  setAssets(assets: readonly AssetShape[]): void;
  setCamera(camera: Camera): void;
  resize(size: Size): void;
  /**
   * Draws now what is waiting to be drawn, instead of in the next animation frame. For a caller that
   * sets what changed from its own animation frame: the picture then shows a frame earlier.
   */
  flush(): void;
  /** Resolves after the next draw has been submitted (for screenshots, tests and previews). */
  drawn(): Promise<void>;
  /**
   * Dungeon Crucible (DC-105): a still of what is shown now – the canvas drawn afresh and, under
   * it, the video map's current frame where it shows – in device pixels. Scene transitions lay it
   * over the next scene; it holds only what this view already showed.
   */
  snapshot(): HTMLCanvasElement;
  /**
   * Dungeon Crucible (DC-166): whether the last frame could not be drawn. The canvas is hidden from
   * then until a frame is drawn again – a frame drawn half (the map without its fog) never shows.
   */
  drawFailed(): boolean;
  destroy(): void;
}

/** Creates a renderer drawing into `options.canvas` (WebGL; WebGPU is not reliable yet, T-007). */
export async function createRenderer(
  options: RendererOptions,
): Promise<Renderer> {
  const background = options.background ?? "#111111";
  const now = options.now ?? (() => performance.now());
  const app = new Application();
  await app.init({
    canvas: options.canvas,
    width: options.size.width,
    height: options.size.height,
    resolution: options.resolution ?? 1,
    autoDensity: true,
    background,
    // The WebGL context only gets an alpha channel if the background starts transparent; video
    // maps need it (they lie under the canvas). Opaque again right below for image maps.
    backgroundAlpha: 0,
    preference: "webgl",
    antialias: false,
    // Drawing happens on demand (see `requestDraw`); no render loop, no resizeTo: the caller
    // owns the canvas and calls `resize`.
    autoStart: false,
  });

  app.renderer.background.alpha = 1;
  // The GPU's texture limit (T-127): larger maps are drawn in tiles.
  const maxTextureSize =
    options.maxTextureSize ??
    (app.renderer instanceof WebGLRenderer
      ? Number(app.renderer.gl.getParameter(app.renderer.gl.MAX_TEXTURE_SIZE))
      : // WebGPU (not the preference): a size every GPU takes.
        4096);

  const world = new Container();
  app.stage.addChild(world);
  // The painted ground (DC-146): above the map (which goes in at index 0), below the grid.
  const terrainLayer = createTerrainLayer();
  // The storey below's assets and door pictures (DC-179): over its pictures, under the storey shown.
  const belowExtras = new Container();
  belowExtras.label = "below-extras";
  world.addChild(belowExtras);
  world.addChild(terrainLayer.container);
  // The cave (DC-155): over the ground, under the patterns.
  const caveLayer = createCaveLayer();
  world.addChild(caveLayer.container);
  const masks = createMaskMaker(app.renderer);
  // Materials (DC-161): over the ground and the cave, under the patterns – their fills, then their edges.
  const materialFillLayer = createPatternLayer(app.renderer);
  world.addChild(materialFillLayer.container);
  const materialEdgeLayer = createPathLayer();
  world.addChild(materialEdgeLayer.container);
  // Pattern areas (DC-147): over the ground, below the grid.
  const patternLayer = createPatternLayer(app.renderer);
  world.addChild(patternLayer.container);
  // Water and lava (DC-157): over the patterns, under the paths.
  const waterLayer = createWaterLayer(app.renderer);
  world.addChild(waterLayer.container);
  // Animations on (DM 2026-12-01, the map's toolbar).
  let animate = true;
  // Paths (DC-156): over the patterns, under the walls.
  const pathLayer = createPathLayer();
  world.addChild(pathLayer.container);
  // Walls drawn as lines (DC-148): over the patterns, below the grid.
  const wallLayer = createWallLayer(app.renderer);
  world.addChild(wallLayer.container);
  // Grid lines (T-106b): above the map (which goes in at index 0), below the fog (added last).
  const gridLayer = new Graphics();
  world.addChild(gridLayer);
  let gridInput: GridLines | null = null;
  // Moving glows (DC-110, DC-172): brightness and colour change each frame, each light differently.
  let flickering: { sprite: Sprite; base: number; animation: LightAnimation; color: string; seed: number }[] = [];
  const stepFlicker = () => {
    if (!animate) return;
    const t = now() / 1000;
    for (const f of flickering) {
      const { level, mix } = lightAt(f.animation, t, f.seed);
      f.sprite.alpha = f.base * level;
      if (f.animation.kind === 'shift' && f.animation.color2) f.sprite.tint = mixColor(f.color, f.animation.color2, mix);
    }
  };
  // Placed assets (Dungeon Crucible): above the grid, below light, tokens and fog.
  const assetLayer = new Container();
  world.addChild(assetLayer);
  type BuiltAsset = { url: string; sprite: Sprite; width: number; height: number; run: number | undefined; alpha: number; fadeIn: number | null; previous: { sprite: Sprite; key: string } | null; flip: boolean };
  const builtAssets = new Map<string, BuiltAsset>();
  // An asset whose picture changes (a house's roof and interior, E-29) crossfades: the old picture
  // fades out above the new one fading in.
  const ASSET_FADE_MS = 400;
  let fadingOut: { id: string; sprite: Sprite; key: string; from: number; start: number }[] = [];
  const fadingIn = new Set<BuiltAsset>();
  const stepAssetFades = () => {
    if (!fadingOut.length && !fadingIn.size) return;
    const t = now();
    fadingOut = fadingOut.filter((f) => {
      const k = Math.min(1, (t - f.start) / ASSET_FADE_MS);
      f.sprite.alpha = f.from * (1 - k);
      if (k < 1) return true;
      dropSprite(f.sprite);
      return false;
    });
    for (const b of fadingIn) {
      const k = Math.min(1, (t - (b.fadeIn ?? t)) / ASSET_FADE_MS);
      b.sprite.alpha = b.alpha * k;
      if (k >= 1) {
        b.fadeIn = null;
        fadingIn.delete(b);
      }
    }
  };
  const assetsFading = () => fadingOut.length > 0 || fadingIn.size > 0;
  const dropSprite = (sprite: Sprite) => {
    sprite.removeFromParent();
    sprite.destroy();
  };
  // One texture per file (and one looping video element per video file), kept until teardown.
  const assetTextures = new Map<string, { texture: Promise<Texture | null>; video: HTMLVideoElement | null; ready: Texture | null }>();
  let playingVideos = 0;
  const loadAssetTexture = (key: string, isVideo: boolean, once = false) => {
    let entry = assetTextures.get(key);
    if (entry) return entry.texture;
    // The key of a play-once video carries its placement after the file's URL; a tinted picture
    // (E-96) how it is filtered.
    const url = key.split("#")[0]!;
    if (isVideo) {
      const video = document.createElement("video");
      video.crossOrigin = "anonymous";
      video.loop = !once;
      video.muted = true;
      video.playsInline = true;
      video.src = url;
      const texture = new Promise<Texture | null>((resolve) => {
        video.onloadeddata = () => {
          if (!once) void video.play().catch(() => undefined);
          resolve(Texture.from(video));
        };
        video.onerror = () => resolve(null);
      });
      entry = { texture, video, ready: null };
    } else {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url;
      entry = { texture: img.decode().then(() => Texture.from(filteredPicture(img, key)), () => null), video: null, ready: null };
    }
    const own = entry;
    void own.texture.then((t) => (own.ready = t));
    assetTextures.set(key, own);
    return own.texture;
  };
  /** The texture an asset shows: its file, a play-once run of it, or its picture tinted (E-96). */
  const assetKey = (a: AssetShape) => (a.once !== undefined ? `${a.url}#once:${a.id}` : a.tint && !a.video ? `${a.url}#tint:${a.tint.hue},${a.tint.value}` : a.url);
  // The storey below's assets (DC-179): plain pictures, by what they show.
  const belowAssets = new Map<string, Sprite>();
  let belowAssetKeys: string[] = [];
  // The assets in their order, the door pictures over them.
  const belowAssetLayer = new Container();
  const belowDoors = createWallLayer(app.renderer);
  belowExtras.addChild(belowAssetLayer, belowDoors.container);
  const drawBelowExtras = (assets: readonly AssetShape[], openings: readonly OpeningPicture[]) => {
    const keyOf = (a: AssetShape) => `${assetKey(a)}|${a.x}|${a.y}|${a.rotation}|${a.width}|${a.height}|${a.flip ? 1 : 0}`;
    const keep = new Set(assets.map(keyOf));
    for (const [k, sprite] of belowAssets) {
      if (keep.has(k)) continue;
      dropSprite(sprite);
      belowAssets.delete(k);
    }
    for (const a of assets) {
      const k = keyOf(a);
      if (belowAssets.has(k)) continue;
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      sprite.position.set(a.x, a.y);
      sprite.angle = a.rotation;
      belowAssets.set(k, sprite);
      void loadAssetTexture(assetKey(a), a.video).then((texture) => {
        if (destroyed || belowAssets.get(k) !== sprite || !texture) return;
        sprite.texture = texture;
        sprite.setSize(a.width, a.height);
        sprite.scale.x = Math.abs(sprite.scale.x) * (a.flip ? -1 : 1);
        requestDraw();
      });
    }
    // In the order given, as the storey below has them.
    assets.forEach((a, i) => belowAssetLayer.addChildAt(belowAssets.get(keyOf(a))!, Math.min(i, belowAssetLayer.children.length)));
    belowAssetKeys = assets.map(assetKey);
    belowDoors.set([], openings);
    requestDraw();
  };
  const drawAssets = (next: readonly AssetShape[]) => {
    const keep = new Set(next.map((a) => a.id));
    for (const [id, built] of builtAssets) {
      if (keep.has(id)) continue;
      dropSprite(built.sprite);
      if (built.previous) dropSprite(built.previous.sprite);
      fadingIn.delete(built);
      builtAssets.delete(id);
    }
    // A placement gone in the middle of a crossfade takes its old picture along.
    fadingOut = fadingOut.filter((f) => {
      if (keep.has(f.id)) return true;
      dropSprite(f.sprite);
      return false;
    });
    // Children in drawing order: each placement's picture, its old one (fading out) right above.
    let pos = 0;
    next.forEach((a) => {
      // A play-once effect has its own video (it restarts on its own); loops share one per file.
      const source = assetKey(a);
      let built = builtAssets.get(a.id);
      if (!built || built.url !== source) {
        // A new picture for the same placement: the old one stays until the new one has loaded,
        // then they crossfade. Changed again meanwhile: the one still shown stays the old one.
        let previous: { sprite: Sprite; key: string } | null = null;
        if (built) {
          if (built.previous) {
            previous = built.previous;
            dropSprite(built.sprite);
          } else previous = { sprite: built.sprite, key: built.url };
          fadingIn.delete(built);
        }
        const sprite = new Sprite();
        sprite.anchor.set(0.5);
        if (previous) sprite.alpha = 0;
        built = { url: source, sprite, width: a.width, height: a.height, run: undefined, alpha: a.alpha ?? 1, fadeIn: null, previous, flip: !!a.flip };
        builtAssets.set(a.id, built);
        const target = built;
        void loadAssetTexture(source, a.video, a.once !== undefined).then((texture) => {
          if (destroyed || builtAssets.get(a.id) !== target) return;
          if (!texture) {
            // The new picture failed: the old one must not stand in for it.
            if (target.previous) dropSprite(target.previous.sprite);
            target.previous = null;
            requestDraw();
            return;
          }
          sprite.texture = texture;
          // The size was set for the empty sprite; the picture now fills it (mirrored if it is).
          sprite.setSize(target.width, target.height);
          sprite.scale.x = Math.abs(sprite.scale.x) * (target.flip ? -1 : 1);
          if (target.previous) {
            const start = now();
            target.fadeIn = start;
            fadingIn.add(target);
            fadingOut.push({ id: a.id, sprite: target.previous.sprite, key: target.previous.key, from: target.previous.sprite.alpha, start });
            target.previous = null;
          } else sprite.alpha = target.alpha;
          requestDraw();
        });
      }
      const sprite = built.sprite;
      assetLayer.addChildAt(sprite, Math.min(pos++, assetLayer.children.length));
      const old = [...(built.previous ? [built.previous.sprite] : []), ...fadingOut.filter((f) => f.id === a.id).map((f) => f.sprite)];
      for (const o of old) assetLayer.addChildAt(o, Math.min(pos++, assetLayer.children.length));
      sprite.position.set(a.x, a.y);
      sprite.angle = a.rotation;
      built.width = a.width;
      built.height = a.height;
      built.flip = !!a.flip;
      built.alpha = a.alpha ?? 1;
      if (built.fadeIn === null && sprite.texture !== Texture.EMPTY) sprite.alpha = built.alpha;
      // A new run of a play-once effect: from the start, shown until it ends.
      if (a.once !== undefined && built.run !== a.once) {
        built.run = a.once;
        const video = assetTextures.get(source)?.video;
        sprite.visible = true;
        if (video) {
          video.currentTime = 0;
          video.onended = () => {
            sprite.visible = false;
            requestDraw();
          };
          void video.play().catch(() => undefined);
        }
      }
      if (sprite.texture !== Texture.EMPTY) sprite.setSize(a.width, a.height);
      // Mirrored (E-96): the picture's own x flips before it is turned.
      sprite.scale.x = Math.abs(sprite.scale.x) * (a.flip ? -1 : 1);
    });
    // Files no placement shows any more are freed (GPU memory; videos stop decoding).
    // Pictures still shown while their placement crossfades count as shown.
    const used = new Set([
      ...next.map(assetKey),
      ...fadingOut.map((f) => f.key),
      // The storey below's (DC-179) share the files.
      ...belowAssetKeys,
      ...[...builtAssets.values()].flatMap((b) => (b.previous ? [b.previous.key] : [])),
    ]);
    for (const [url, entry] of assetTextures) {
      if (used.has(url)) continue;
      entry.video?.pause();
      entry.video?.removeAttribute("src");
      void entry.texture.then((tex) => tex?.destroy(true));
      assetTextures.delete(url);
    }
    playingVideos = next.filter((a) => a.video).length;
  };
  // Lighting (Dungeon Crucible): above the grid, below the tokens and the fog.
  const lightLayer = new Container();
  world.addChild(lightLayer);
  let lightInput: Lighting | null = null;
  let lightBuiltFrom: string | null = null;
  let glowTexture: Texture | null = null;
  // Tokens (T-107a): above the grid, below the fog.
  const tokenLayer = new Container();
  world.addChild(tokenLayer);
  // Memory fog (Dungeon Crucible): above the tokens, below the fog (added last).
  const memoryLayer = new Container();
  world.addChild(memoryLayer);
  // The fog on top of everything, in the map's own space like the other area layers (E-33).
  const fogHost = new Container();
  world.addChild(fogHost);
  // Roofs over the fog (DC-160): a roof seen in part shows whole, as from outside a house.
  const roofLayer = createRoofLayer();
  world.addChild(roofLayer.container);
  // Figures standing on a storey above the one shown: on its ground, which the ceilings show.
  const highTokenLayer = new Container();
  world.addChild(highTokenLayer);
  let memoryInput: { readonly clear: readonly Polygon[]; readonly opacity: number; readonly softEdge: number } | null = null;
  let memoryBuiltFrom: string | null = null;
  // Per token id: what its look was built from, and the container drawn at its centre.
  const builtTokens = new Map<
    string,
    { look: string; view: Container; label: Text | null }
  >();
  // Tokens gliding to their new place, by id: from where they were shown, to where they go.
  const glides = new Map<
    string,
    {
      readonly view: Container;
      readonly from: { x: number; y: number };
      readonly to: { x: number; y: number };
      readonly start: number;
      readonly duration: number;
    }
  >();
  const stepGlides = () => {
    for (const [id, glide] of glides) {
      const progress = fadeProgress(glide.start, glide.duration, now());
      const mix = easeOut(progress);
      glide.view.position.set(
        glide.from.x + (glide.to.x - glide.from.x) * mix,
        glide.from.y + (glide.to.y - glide.from.y) * mix,
      );
      if (progress >= 1) glides.delete(id);
    }
  };
  // Labels are rasterised for the current zoom, so initials stay sharp when the DM zooms in.
  let tokenLabelResolution = labelResolution(1, options.resolution ?? 1);
  // Token pictures (DC-171), apart from the assets' textures (those are dropped once no asset uses them).
  const tokenTextures = new Map<string, Promise<Texture | null>>();
  const tokenTexture = (url: string) => {
    let t = tokenTextures.get(url);
    if (!t) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url.split("#")[0]!;
      t = img.decode().then(() => Texture.from(img), () => null);
      tokenTextures.set(url, t);
    }
    return t;
  };
  const buildToken = (token: TokenShape) => {
    const radius = Math.min(token.width, token.height) / 2;
    const view = new Container();
    // A little inside its footprint, so neighbours never touch.
    view.addChild(
      new Graphics()
        .circle(0, 0, radius * 0.9)
        .fill(token.color ? "#2a2620" : tokenColor(token.id))
        .stroke({ width: radius * (token.color ? 0.14 : 0.08), color: token.color ?? TOKEN_RING }),
    );
    // The turn's token: a bright ring outside its own, with a dark edge on any map.
    if (token.active === true)
      view.addChild(
        new Graphics()
          .circle(0, 0, radius * 1.08)
          .stroke({ width: radius * 0.2, color: "#000000", alpha: 0.6 })
          .circle(0, 0, radius * 1.08)
          .stroke({ width: radius * 0.12, color: TOKEN_ACTIVE_RING }),
      );
    if (token.selected === true)
      view.addChild(
        new Graphics()
          .circle(0, 0, radius * 1.02)
          .stroke({ width: radius * 0.1, color: TOKEN_SELECTED_RING }),
      );
    const initials = tokenInitials(token.name);
    let label: Text | null = null;
    if (token.image) {
      // Its picture, round inside the ring, once loaded (on the dark disc until then).
      const picture = new Container();
      view.addChildAt(picture, 1);
      void tokenTexture(token.image).then((texture) => {
        if (!texture || picture.destroyed) return;
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5);
        const r = radius * 0.83;
        sprite.scale.set((2 * r) / Math.min(texture.width, texture.height));
        const round = new Graphics().circle(0, 0, r).fill(0xffffff);
        sprite.mask = round;
        picture.addChild(round, sprite);
        requestDraw();
      });
    } else if (initials !== "") {
      label = new Text({
        text: initials,
        style: {
          fill: "#ffffff",
          fontFamily: "system-ui, sans-serif",
          fontWeight: "600",
          fontSize: radius * (initials.length > 2 ? 0.55 : 0.8),
        },
        resolution: tokenLabelResolution,
      });
      label.anchor.set(0.5);
      view.addChild(label);
    }
    view.alpha = (token.hidden === true ? TOKEN_HIDDEN_ALPHA : 1) * (token.elsewhere === true ? TOKEN_ELSEWHERE_ALPHA : 1);
    return { view, label };
  };
  const drawTokens = (tokens: readonly TokenShape[], glide = 0) => {
    const wanted = new Set(tokens.map((token) => token.id));
    for (const [id, built] of builtTokens)
      if (!wanted.has(id)) {
        glides.delete(id);
        built.view.removeFromParent();
        built.view.destroy({ children: true, context: true, style: true });
        builtTokens.delete(id);
      }
    const placed = { low: 0, high: 0 };
    tokens.forEach((token) => {
      const layer = token.above ? highTokenLayer : tokenLayer;
      const look = JSON.stringify([
        token.name,
        token.width,
        token.height,
        token.selected === true,
        token.hidden === true,
        token.elsewhere === true,
        token.active === true,
        token.color,
        token.image ?? null,
      ]);
      let built = builtTokens.get(token.id);
      // Where it is shown now, mid-glide too: a new glide starts from there.
      const shownAt = built
        ? { x: built.view.position.x, y: built.view.position.y }
        : null;
      if (built?.look !== look) {
        if (built) {
          built.view.removeFromParent();
          built.view.destroy({ children: true, context: true, style: true });
        }
        built = { look, ...buildToken(token) };
        builtTokens.set(token.id, built);
      }
      if (built.view.parent !== layer) layer.addChild(built.view);
      const to = {
        x: token.x + token.width / 2,
        y: token.y + token.height / 2,
      };
      const moves = shownAt && (shownAt.x !== to.x || shownAt.y !== to.y);
      const running = glides.get(token.id);
      // Already on its way there (another message during the glide): it goes on as it was.
      if (
        running?.view === built.view &&
        running.to.x === to.x &&
        running.to.y === to.y
      )
        return;
      if (glide > 0 && moves) {
        glides.set(token.id, {
          view: built.view,
          from: shownAt,
          to,
          start: now(),
          duration: glide,
        });
        built.view.position.set(shownAt.x, shownAt.y);
      } else {
        glides.delete(token.id);
        built.view.position.set(to.x, to.y);
      }
      // The order given is the drawing order (later tokens on top), within its layer.
      layer.setChildIndex(built.view, token.above ? placed.high++ : placed.low++);
    });
  };
  // What the drawn lines were built from: an equal request (the player view gets the whole
  // state with every message) keeps them instead of rebuilding.
  let gridBuiltFrom: string | null = null;
  // The map: one sprite, or a container of tiles for a map larger than the texture limit (T-127).
  let map: Container | null = null;
  let mapImageSize: Size | null = null;
  let fog: Container | null = null;
  // The last fog asked for: rebuilt when the map changes, as soft edges follow the map's size.
  let fogInput: {
    readonly revealed: readonly Polygon[];
    readonly options: FogOptions;
  } | null = null;
  let mapSize: Size | null = null;
  // The size without picture or video (`setMapSize`), and the built storey's picture over the map.
  let fallbackSize: Size | null = null;
  let picture: { node: Container; width: number; height: number } | null = null;
  /** The storey below (DC-160): its pictures, each with its size. */
  let below: { node: Container; parts: { node: Container; width: number; height: number }[] } | null = null;
  let pictureCuts: readonly Polygon[] = [];
  let pictureCutsKey = "[]";
  let cutMask: Graphics | null = null;
  const dropCuts = () => {
    if (!cutMask) return;
    if (picture) picture.node.mask = null;
    world.removeChild(cutMask);
    cutMask.destroy();
    cutMask = null;
  };
  // The cuts as an inverse mask of the picture, in map pixels (the picture's parent's space).
  const applyCuts = () => {
    dropCuts();
    const open = cutouts?.areas ?? [];
    if (!picture || (pictureCuts.length === 0 && open.length === 0)) return;
    const g = new Graphics();
    for (const p of pictureCuts) g.poly(p.outer.flatMap(([x, y]) => [x, y])).fill(0xffffff);
    // The cutouts (DC-199) too: the picture is open there.
    for (const p of open) {
      g.poly(p.outer.flatMap(([x, y]) => [x, y])).fill(0xffffff);
      for (const h of p.holes) g.poly(h.flatMap(([x, y]) => [x, y])).cut();
    }
    world.addChild(g);
    picture.node.setMask({ mask: g, inverse: true });
    cutMask = g;
  };
  // Cutouts (DC-199): the storey shown is open there.
  let cutouts: Cutouts | null = null;
  let cutoutsKey = "";
  let belowOnlyInCutouts = false;
  /** The darkening and the edge's shadow: over the storey below, under the one shown. */
  const cutoutShade = new Container();
  cutoutShade.label = "cutout-shade";
  world.addChildAt(cutoutShade, world.getChildIndex(belowExtras) + 1);
  /** How many bands make the edge's shadow: enough for none to show on its own. */
  const RIM_STEPS = 8;
  /** How much of the light each of them leaves. */
  const RIM_LIGHT = 0.93;
  /** The longer side of the texture the edge's shadow is drawn into, at most. */
  const RIM_TEXTURE = 2048;
  /** The masks made for the cutouts, each with what it masks. */
  let cutoutMasks: { target: Container; mask: Container }[] = [];
  const placeShade = () => {
    world.removeChild(cutoutShade);
    world.addChildAt(cutoutShade, world.getChildIndex(belowExtras) + 1);
  };
  const maskWith = (target: Container, areas: readonly Polygon[], inverse: boolean) => {
    const mask = drawAreas(areas);
    world.addChild(mask);
    target.setMask({ mask, inverse });
    cutoutMasks.push({ target, mask });
  };
  /**
   * The darkening of what shows in a storey's open part, with the edge's shadow: the outline drawn as
   * lines with round corners, the widest first and lightest, each narrower one darker over it – once,
   * into a small texture that darkens what lies under it (DM 2026-12-05: no polygons worked out for it;
   * along a jagged outline those threw spikes).
   */
  const shadeOf = (c: Cutouts): Container => {
    const shade = new Container();
    const rings = c.areas.flatMap((p) => [p.outer, ...p.holes]);
    if (c.shade > 0) {
      const g = new Graphics();
      for (const p of c.areas) {
        g.poly(p.outer.flatMap(([x, y]) => [x, y])).fill({ color: 0x000000, alpha: c.shade });
        for (const h of p.holes) g.poly(h.flatMap(([x, y]) => [x, y])).cut();
      }
      shade.addChild(g);
    }
    if (c.rimPx > 0 && rings.length) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const ring of rings) for (const [x, y] of ring) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      const g = new Graphics();
      // White darkens nothing; a line of width 2 d reaches d into the open part.
      g.rect(x0 - c.rimPx, y0 - c.rimPx, x1 - x0 + 2 * c.rimPx, y1 - y0 + 2 * c.rimPx).fill({ color: 0xffffff });
      for (let i = RIM_STEPS; i >= 1; i--) {
        const grey = Math.round(255 * RIM_LIGHT ** (RIM_STEPS + 1 - i));
        for (const ring of rings) g.poly(ring.flatMap(([x, y]) => [x, y])).stroke({ width: (2 * c.rimPx * i) / RIM_STEPS, color: (grey << 16) | (grey << 8) | grey, join: "round", alignment: 0.5 });
      }
      // Soft anyway: a texture of at most RIM_TEXTURE px a side, drawn once.
      const frame = new Rectangle(x0 - c.rimPx, y0 - c.rimPx, x1 - x0 + 2 * c.rimPx, y1 - y0 + 2 * c.rimPx);
      const texture = app.renderer.generateTexture({ target: g, frame, resolution: Math.min(1, RIM_TEXTURE / Math.max(1, frame.width, frame.height)), antialias: true });
      g.destroy();
      const rim = new Sprite(texture);
      rim.position.set(frame.x, frame.y);
      rim.setSize(frame.width, frame.height);
      rim.blendMode = "multiply";
      rim.on("destroyed", () => texture.destroy(true));
      const mask = drawAreas(c.areas);
      shade.addChild(rim, mask);
      rim.setMask({ mask });
    }
    return shade;
  };
  const applyCutouts = () => {
    for (const { target, mask } of cutoutMasks) {
      if (!target.destroyed) target.mask = null;
      world.removeChild(mask);
      mask.destroy({ children: true });
    }
    cutoutMasks = [];
    for (const child of cutoutShade.removeChildren()) child.destroy({ children: true });
    const areas = cutouts?.areas ?? [];
    if (below) below.node.visible = mapSize !== null && !(belowOnlyInCutouts && areas.length === 0);
    if (areas.length && cutouts) {
      // What is built on the storey shown is not drawn inside (the picture: with its own cuts, below).
      const closed = [map, terrainLayer.container, caveLayer.container, materialFillLayer.container, materialEdgeLayer.container, patternLayer.container, waterLayer.container, pathLayer.container, wallLayer.container];
      for (const target of closed) if (target) maskWith(target, areas, true);
      if (below && belowOnlyInCutouts) maskWith(below.node, areas, false);
      cutoutShade.addChild(shadeOf(cutouts));
      maskWith(cutoutShade, areas, false);
    }
    applyCuts();
  };
  const placeBelow = () => {
    if (!below) return;
    below.node.visible = mapSize !== null && !(belowOnlyInCutouts && !cutouts?.areas.length);
    if (mapSize) for (const p of below.parts) p.node.scale.set(mapSize.width / p.width, mapSize.height / p.height);
  };
  const placePicture = () => {
    placeBelow();
    if (!picture) return;
    picture.node.visible = mapSize !== null;
    if (mapSize) picture.node.scale.set(mapSize.width / picture.width, mapSize.height / picture.height);
  };
  // What the current fog was built from: an equal request (the player view gets the whole
  // scene with every message, also for a rotation) keeps it instead of rebuilding.
  let fogBuiltFrom: string | null = null;
  // The fog shown before the current request, and the map size it was shown on: fades start
  // from it.
  let shownFog: {
    readonly revealed: readonly Polygon[];
    readonly options: FogOptions;
    readonly map: Size;
    /** Its mask, kept when it came by a fade: the next fade starts from it without building it again. */
    readonly mask: GpuMask | null;
  } | null = null;
  const setShownFog = (next: typeof shownFog) => {
    if (shownFog?.mask && shownFog.mask !== next?.mask) shownFog.mask.texture.destroy(true);
    shownFog = next;
  };
  /** When the fog last changed (ms): a change that follows a figure fades no longer than since then. */
  let fogChangedAt = 0;
  let fade: Fade | null = null;
  // The living fog's clock (seconds of drift at speed 1) and when it last moved.
  let livingTime = 0;
  let livingAt = now();
  const rootResolution = options.resolution ?? 1;
  /** The light layer's darkness (a fog layer of its own, freed like the fog). */
  let darknessLayer: Container | null = null;
  let size = options.size;
  let camera: Camera | null = null;
  let frame: number | null = null;
  let waiting: (() => void)[] = [];
  let destroyed = false;

  const applyCamera = () => {
    if (!camera) return;
    world.pivot.set(camera.centerX, camera.centerY);
    world.position.set(size.width / 2, size.height / 2);
    world.scale.set(camera.zoom);
    world.rotation = (camera.rotation * Math.PI) / 180;
  };

  let video: HTMLVideoElement | null = null;
  const gate = createVideoGate();
  // Hide first, decide later: the video may only show once the gate allows it again.
  const showVideo = () => {
    if (!video) return;
    if (camera) video.style.transform = cssTransform(camera, size);
    video.style.visibility = gate.visible() ? "visible" : "hidden";
  };
  const hideVideo = () => {
    if (video) video.style.visibility = "hidden";
  };
  // The element keeps the map size it had when handed over: fog and camera are in those map
  // pixels. Later frames of another resolution are stretched onto it (object-fit: fill).
  let videoSize = { width: 0, height: 0 };
  const onVideoResize = () => {
    if (!video) return;
    const frames = { width: video.videoWidth, height: video.videoHeight };
    gate.videoResized(sameAspect(frames, videoSize));
    if (!gate.visible()) hideVideo();
  };
  const onContextLost = () => {
    gate.contextLost();
    hideVideo();
  };
  const onContextRestored = () => {
    gate.contextRestored();
    // The masks were drawn by the graphics card and went with its context: built anew.
    rebuildMasks();
    requestDraw();
  };
  options.canvas.addEventListener("webglcontextlost", onContextLost);
  options.canvas.addEventListener("webglcontextrestored", onContextRestored);

  const drawLighting = () => {
    // The areas by their keys: the explored map's are large and mostly the same from change to change.
    const key = lightInput
      ? JSON.stringify([lightInput.darkness, lightInput.softEdge, areasKey(lightInput.lit), lightInput.glows.map((g) => [g.x, g.y, g.brightPx, g.dimPx, g.color, g.animation, areasKey(g.area)]), mapSize])
      : "none";
    if (key === lightBuiltFrom) return;
    lightBuiltFrom = key;
    flickering = [];
    // The darkness is a fog layer and goes with its mask texture; the glows share their texture,
    // so they go without it.
    for (const child of lightLayer.removeChildren()) {
      if (child === darknessLayer) disposeFog(child);
      // A glow's mask shares its shapes (`drawAreas`) and its sprite the glow texture: neither goes with it.
      else child.destroy({ children: true });
    }
    darknessLayer = null;
    if (!lightInput) return;
    if (lightInput.darkness > 0) {
      darknessLayer = drawFog(lightInput.lit, { opacity: Math.min(0.95, lightInput.darkness), softEdge: lightInput.softEdge }, mapSize, rootResolution, masks);
      lightLayer.addChild(darknessLayer);
    }
    if (lightInput.glows.length === 0) return;
    glowTexture ??= radialGlowTexture();
    for (const glow of lightInput.glows) {
      if (glow.dimPx <= 0 || glow.area.length === 0) continue;
      const sprite = new Sprite(glowTexture);
      sprite.anchor.set(0.5);
      sprite.position.set(glow.x, glow.y);
      sprite.width = sprite.height = glow.dimPx * 2;
      sprite.tint = glow.color;
      sprite.blendMode = "add";
      // Brighter where the bright radius is a larger share of the dim one.
      sprite.alpha = 0.22 + 0.25 * Math.min(1, glow.brightPx / glow.dimPx);
      if (glow.animation && glow.animation.kind !== 'steady') flickering.push({ sprite, base: sprite.alpha, animation: glow.animation, color: glow.color, seed: glow.x * 0.013 + glow.y * 0.029 });
      const mask = drawAreas(glow.area);
      sprite.mask = mask;
      lightLayer.addChild(mask, sprite);
    }
  };

  const drawMemory = () => {
    const key = memoryInput ? JSON.stringify([areasKey(memoryInput.clear), memoryInput.opacity, memoryInput.softEdge, mapSize]) : "none";
    if (key === memoryBuiltFrom) return;
    memoryBuiltFrom = key;
    for (const child of memoryLayer.removeChildren()) disposeFog(child as Container);
    if (!memoryInput || memoryInput.opacity <= 0) return;
    memoryLayer.addChild(
      drawFog(memoryInput.clear, { opacity: Math.min(0.99, memoryInput.opacity), softEdge: memoryInput.softEdge }, mapSize, rootResolution, masks),
    );
  };

  const drawGrid = () => {
    const key = JSON.stringify([gridInput, mapSize]);
    if (key === gridBuiltFrom) return;
    gridBuiltFrom = key;
    gridLayer.clear();
    if (!gridInput || !mapSize) return;
    const { cellSizePx, offsetXPx, offsetYPx } = gridInput;
    for (const x of gridLinePositions(mapSize.width, cellSizePx, offsetXPx))
      gridLayer.moveTo(x, 0).lineTo(x, mapSize.height);
    for (const y of gridLinePositions(mapSize.height, cellSizePx, offsetYPx))
      gridLayer.moveTo(0, y).lineTo(mapSize.width, y);
    // One device pixel wide at any zoom.
    gridLayer.stroke({
      width: 1,
      pixelLine: true,
      color: gridInput.color ?? "#ffffff",
      alpha: gridInput.alpha ?? 0.35,
    });
  };

  // The fog shown before a change of its look alone (a biome, T-168), fading out over the new
  // one. Both cover the same polygons, so nothing hidden shows while they blend.
  let outgoing: {
    readonly layer: Container;
    readonly start: number;
    readonly duration: number;
  } | null = null;
  const dropOutgoing = () => {
    if (!outgoing) return;
    fogHost.removeChild(outgoing.layer);
    disposeFog(outgoing.layer);
    outgoing = null;
  };
  /** Shows `next` under the fog on screen, which then fades out over `duration` ms. */
  const blendFog = (next: Container, duration: number) => {
    dropOutgoing();
    const old = fog;
    fog = next;
    fogHost.addChild(next);
    if (!old) return;
    // On top of the new layer, fading out.
    fogHost.removeChild(old);
    fogHost.addChild(old);
    outgoing = { layer: old, start: now(), duration };
  };
  const stepOutgoing = () => {
    if (!outgoing) return;
    const progress = fadeProgress(outgoing.start, outgoing.duration, now());
    if (progress >= 1) dropOutgoing();
    else outgoing.layer.alpha = 1 - progress;
  };

  const replaceFog = (next: Container | null) => {
    dropOutgoing();
    if (fog) {
      fogHost.removeChild(fog);
      disposeFog(fog);
    }
    fog = next;
    if (fog) fogHost.addChild(fog);
  };

  /** A fade from the fog on screen to `target`, or `null` if this change must not fade. */
  const startFade = (target: NonNullable<typeof fogInput>): Fade | null => {
    const transition = target.options.fade ?? 0;
    const speed = target.options.speed;
    const previous = shownFog;
    // Nothing to animate: no transition, and no finite speed to travel at.
    const spreads =
      speed !== undefined && Number.isFinite(speed.cellsPerSecond);
    if (transition <= 0 && !spreads) return null;
    if (!previous || !mapSize || !fog) return null;
    if (!sameSize(previous.map, mapSize)) return null;
    // Only the look changed (soft edges, living fog): nothing spreads, it switches at once.
    if (areasKey(previous.revealed) === areasKey(target.revealed))
      return null;
    // A change that follows a moving figure: no front to travel, and no longer than since the last one.
    const follows = target.options.follow === true && !spreads;
    // While the changes come one frame after the other (a figure being dragged), such a fade would be
    // over before the next frame: the fog is set as it is, without the masks and layers a fade takes.
    if (follows && now() - fogChangedAt < FOLLOW_DIRECT_MS) return null;
    const made: GpuMask[] = [];
    const make = (mask: GpuMask) => {
      made.push(mask);
      return mask;
    };
    let orderTexture: Texture | null = null;
    let drawn: ReturnType<typeof drawFadeFog> | null = null;
    try {
      const to = make(masks.soft(target.revealed, mapSize, maskEdge(target.options)));
      // From what is on screen: mid-fade, the mix reached so far.
      const from = make(
        fade
          ? masks.mixed(fade, fadeMix(fade, now()), to)
          : previous.mask
            ? masks.copy(previous.mask)
            : masks.soft(previous.revealed, mapSize, maskEdge(previous.options)),
      );
      let timing: { duration: number; shares: SpreadShares };
      let order: Grid | null = null;
      if (follows) timing = { duration: Math.min(transition, Math.max(0, now() - fogChangedAt)), shares: TOGETHER };
      else {
        const factor = orderFactor(to.width, to.height);
        // "Sofort" turns everything over together: no order to build.
        const spread = coarseOrder(
          masks.coarse(from, factor),
          masks.coarse(to, factor),
          factor,
          speed && spreads
            ? {
                cellsPerTexel: to.texel / speed.cellSizePx,
                seed: speed.seed ?? mapSeed(mapSize),
              }
            : undefined,
          // From the point the device chose (T-249); used only when the whole map ends fogged –
          // decided on the mask, so revealed slivers beyond the map's border do not count.
          target.options.coverFrom === "random"
            ? shareOf(areasKey(previous.revealed), mapSeed(mapSize))
            : undefined,
        );
        order = spread;
        timing = speed
          ? spreadAtSpeed(
              spread.longest * to.texel,
              speed.cellSizePx,
              speed.cellsPerSecond,
              transition,
            )
          : { duration: transition, shares: DURATION_SHARES };
      }
      if (timing.duration <= 0) {
        for (const mask of made) mask.texture.destroy(true);
        return null;
      }
      // Fogged in every state of the fade: the exact hard fog covers it all along.
      const revealedAll = unique([
        ...(fade?.revealedAll ?? previous.revealed),
        ...target.revealed,
      ]);
      // The target again: kept for the next fade, and for the exact fog after this one if it shows a mask.
      const settled = make(masks.copy(to));
      const after = showsMask(target.options) ? make(masks.copy(to)) : undefined;
      orderTexture = order ? alphaTexture(order, 1) : settledOrder();
      drawn = drawFadeFog(
        revealedAll,
        from,
        to,
        orderTexture,
        target.options,
        mapSize,
        rootResolution,
        timing.shares,
      );
      return {
        ...drawn,
        from: from.texture,
        to: to.texture,
        order: orderTexture,
        settled,
        revealedAll,
        start: now(),
        duration: timing.duration,
        shares: timing.shares,
        // At a speed the front travels evenly, as does a change following a figure; a fixed
        // duration eases out (T-136b).
        eased: !speed && !follows,
        final: drawFog(
          target.revealed,
          target.options,
          mapSize,
          rootResolution,
          masks,
          after,
        ),
      };
    } catch (error) {
      // The fade's layer with what it took, then what no layer took: freed, the fog on screen
      // stays as it is.
      if (drawn) disposeFog(drawn.layer);
      for (const mask of made) if (!mask.texture.destroyed) mask.texture.destroy(true);
      if (orderTexture && !orderTexture.destroyed) orderTexture.destroy(true);
      throw error;
    }
  };

  /** Stops a running fade; its unused final layer goes. */
  const dropFade = () => {
    if (fade) disposeFog(fade.final);
    fade = null;
  };

  const applyFog = () => {
    // The fade duration is how to get there, not what is shown: it is not part of the key.
    const key = fogInput
      ? JSON.stringify([
          areasKey(fogInput.revealed),
          {
            ...fogInput.options,
            fade: undefined,
            // How fast a change travels is how to get there too (T-246).
            speed: undefined,
            follow: undefined,
            coverFrom: undefined,
            // The drift's speed is read every frame; changing it rebuilds nothing.
            living: fogInput.options.living && {
              ...fogInput.options.living,
              motion: undefined,
            },
          },
          mapSize,
        ])
      : null;
    if (key !== null && key === fogBuiltFrom && fog) return;
    // Build the new fog first: if that fails, the old fog stays in place and counts.
    const fading = fogInput ? startFade(fogInput) : null;
    const next = fading
      ? fading.layer
      : fogInput
        ? drawFog(fogInput.revealed, fogInput.options, mapSize, rootResolution, masks)
        : null;
    // Only the look changed (the same polygons on the same map): blend over (T-168), quickly
    // (T-261) – unless the device turned fades off, then it switches at once.
    const blend =
      !fading &&
      next !== null &&
      fogInput !== null &&
      shownFog !== null &&
      mapSize !== null &&
      sameSize(shownFog.map, mapSize) &&
      (fogInput.options.fade ?? 0) > 0 &&
      areasKey(shownFog.revealed) === areasKey(fogInput.revealed);
    if (blend) blendFog(next, LOOK_BLEND_MS);
    else replaceFog(next);
    dropFade();
    fade = fading;
    fogBuiltFrom = key;
    setShownFog(fogInput && mapSize ? { ...fogInput, map: mapSize, mask: fading?.settled ?? null } : null);
    fogChangedAt = now();
  };

  /** Fog, memory and darkness drawn again from what was asked for (after a lost graphics context). */
  const rebuildMasks = () => {
    try {
      dropFade();
      setShownFog(null);
      fogBuiltFrom = null;
      memoryBuiltFrom = null;
      lightBuiltFrom = null;
      if (fogInput) applyFog();
      drawMemory();
      drawLighting();
    } catch (error) {
      // The player view's exact hard fog still covers (soft edges, memory and darkness may be
      // missing); the next change of the fog tries again.
      console.error("The fog could not be rebuilt.", error);
    }
  };

  /** Advances a running fade; at its end the exact fog takes over. */
  const stepFade = () => {
    if (!fade) return;
    const progress = fadeProgress(fade.start, fade.duration, now());
    if (progress < 1) {
      fade.setMix(fadeMix(fade, now()));
      return;
    }
    // Shows the target, should swapping in the final layer fail.
    fade.setMix(1);
    const final = fade.final;
    fade = null;
    replaceFog(final);
  };

  /** The living fog shown now (a fade's or the settled one's), if any. */
  const livingShown = () => (fog ? livingLayers.get(fog) : undefined);
  const drifting = () =>
    animate && livingShown() !== undefined && (fogInput?.options.living?.motion ?? 0) > 0;
  /** Moves the living fog's clock on by the time since the last frame, at its speed. */
  const stepLiving = () => {
    const at = now();
    // Animations off: the fog's clock stands (DM 2026-12-01).
    if (animate) livingTime +=
      (Math.max(0, at - livingAt) / 1000) *
      (fogInput?.options.living?.motion ?? 0);
    livingAt = at;
    livingShown()?.setTime(livingTime);
    if (outgoing) livingLayers.get(outgoing.layer)?.setTime(livingTime);
  };

  /** The last frame could not be drawn: the canvas is hidden until one is. */
  let failedDraw = false;
  const requestDraw = () => {
    if (frame !== null || destroyed) return;
    frame = requestAnimationFrame(draw);
  };
  const draw = () => {
    {
      frame = null;
      try {
        stepFade();
        stepLiving();
        stepOutgoing();
        stepGlides();
        stepFlicker();
        stepAssetFades();
        applyCamera();
        // Looping asset videos: their frames go to the GPU, and the next draw follows.
        if (playingVideos > 0) for (const t of assetTextures.values()) if (t.video) t.ready?.source.update();
        app.render();
        if (failedDraw) {
          failedDraw = false;
          options.canvas.style.visibility = "";
        }
        gate.drawn();
        showVideo();
        if (assetsFading() || (animate && (playingVideos > 0 || flickering.length > 0))) requestDraw();
      } catch (error) {
        // ADR-0010: on renderer errors the raw video must not stay visible.
        gate.renderFailed();
        hideVideo();
        // The canvas too (DC-166): what was drawn of this frame may lack its fog.
        failedDraw = true;
        options.canvas.style.visibility = "hidden";
        console.error("The renderer failed to draw a frame.", error);
      }
      const done = waiting;
      waiting = [];
      done.forEach((resolve) => {
        resolve();
      });
      // A fade, a glide or drifting fog draws every frame; otherwise drawing stays on demand.
      if (fade || outgoing || glides.size > 0 || drifting()) requestDraw();
    }
  };

  return {
    setMap(image) {
      if (image && video) {
        // An image map replaces a video map: hide it and make the canvas opaque again.
        hideVideo();
        video.removeEventListener("resize", onVideoResize);
        video = null;
        app.renderer.background.color = background;
        app.renderer.background.alpha = 1;
      }
      if (map) {
        world.removeChild(map);
        map.destroy({ children: true, texture: true, textureSource: true });
        map = null;
      }
      mapImageSize = null;
      if (image) {
        map = mapSprites(image, maxTextureSize);
        world.addChildAt(map, 0);
        mapImageSize = { width: image.width, height: image.height };
      }
      // The new picture is open in the cutouts too (DC-199).
      if (cutouts?.areas.length) applyCutouts();
      mapSize = mapImageSize ? mapImageSize : video ? videoSize : fallbackSize;
      placePicture();
      // A new map never fades: its fog is there at once, also if the map's size and fog are
      // the same as before (a running fade must not freeze half-way).
      dropFade();
      setShownFog(null);
      fogBuiltFrom = null;
      if (fogInput) applyFog();
      drawMemory();
      drawLighting();
      drawGrid();
      requestDraw();
    },
    setMapSize(size) {
      const same = size && fallbackSize ? size.width === fallbackSize.width && size.height === fallbackSize.height : size === fallbackSize;
      if (same) return;
      fallbackSize = size;
      if (mapImageSize || video) return;
      mapSize = fallbackSize;
      placePicture();
      dropFade();
      setShownFog(null);
      fogBuiltFrom = null;
      if (fogInput) applyFog();
      drawMemory();
      drawLighting();
      drawGrid();
      requestDraw();
    },
    setPicture(image) {
      dropCuts();
      if (picture) {
        world.removeChild(picture.node);
        picture.node.destroy({ children: true, texture: true, textureSource: true });
        picture = null;
      }
      if (image) {
        const node = mapSprites(image, maxTextureSize);
        // Over the map (index 0 when there is one), under the painted ground and all else.
        world.addChildAt(node, world.getChildIndex(terrainLayer.container));
        picture = { node, width: image.width, height: image.height };
        placePicture();
        applyCuts();
      }
      requestDraw();
    },
    setBelowExtras(assets, openings) {
      drawBelowExtras(assets, openings);
    },
    setCutouts(next) {
      const key = next?.areas.length ? `${areasKey(next.areas)}|${next.shade}|${next.rimPx}` : "";
      if (key === cutoutsKey) return;
      cutoutsKey = key;
      cutouts = key ? next : null;
      applyCutouts();
      requestDraw();
    },
    setBelow(images, alpha = 0.4, onlyInCutouts = false, deeper) {
      belowOnlyInCutouts = onlyInCutouts;
      if (below) {
        world.removeChild(below.node);
        below.node.destroy({ children: true, texture: true, textureSource: true });
        below = null;
      }
      if (images.length) {
        const node = new Container();
        const parts: { node: Container; width: number; height: number }[] = [];
        // A storey with, under it, the darkening of what shows where it is open – it is not drawn there itself.
        const addStorey = (pictures: readonly MapImage[], open: Cutouts | null) => {
          const storey = new Container();
          for (const image of pictures) {
            const part = mapSprites(image, maxTextureSize);
            storey.addChild(part);
            parts.push({ node: part, width: image.width, height: image.height });
          }
          if (open?.areas.length) {
            node.addChild(shadeOf(open));
            const mask = drawAreas(open.areas);
            node.addChild(mask);
            storey.setMask({ mask, inverse: true });
          }
          node.addChild(storey);
        };
        // The deepest first (E-114): each storey over what shows through it.
        for (const u of [...(deeper?.under ?? [])].reverse()) addStorey(u.images, u.cutouts);
        addStorey(images, deeper?.under.length ? deeper.own : null);
        node.alpha = alpha;
        // Over the map, under the storey picture, the painted ground and all else.
        world.addChildAt(node, world.getChildIndex(picture ? picture.node : terrainLayer.container));
        // Its assets and doors right over it (DC-179): taken out first, so the place is counted without them.
        world.removeChild(belowExtras);
        world.addChildAt(belowExtras, world.getChildIndex(node) + 1);
        below = { node, parts };
        placeShade();
        placeBelow();
      }
      // Its mask (shown in the cutouts only) is made with the others.
      applyCutouts();
      requestDraw();
    },
    setPictureCuts(cuts) {
      const key = JSON.stringify(cuts);
      if (key === pictureCutsKey) return;
      pictureCutsKey = key;
      pictureCuts = cuts;
      applyCuts();
      requestDraw();
    },
    setVideo(next) {
      hideVideo();
      video?.removeEventListener("resize", onVideoResize);
      video = next;
      next?.addEventListener("resize", onVideoResize);
      gate.newVideo();
      // A video map lies under the canvas, so the canvas must be see-through around the fog –
      // cleared to black: with premultiplied alpha, any other colour at alpha 0 would be added
      // onto the video.
      app.renderer.background.color = next ? 0x000000 : background;
      app.renderer.background.alpha = next ? 0 : 1;
      if (next) {
        next.style.position = "absolute";
        next.style.left = "0";
        next.style.top = "0";
        videoSize = { width: next.videoWidth, height: next.videoHeight };
        next.style.width = `${String(videoSize.width)}px`;
        next.style.height = `${String(videoSize.height)}px`;
        next.style.objectFit = "fill";
        next.style.transformOrigin = "0 0";
        next.style.visibility = "hidden";
        mapSize = videoSize;
      } else mapSize = mapImageSize ?? fallbackSize;
      placePicture();
      dropFade();
      setShownFog(null);
      fogBuiltFrom = null;
      if (fogInput) applyFog();
      drawMemory();
      drawLighting();
      drawGrid();
      requestDraw();
    },
    setFog(revealed, fogOptions) {
      // The clock only runs while the fog drifts: an idle spell is no jump.
      if (!drifting()) livingAt = now();
      fogInput = revealed ? { revealed, options: fogOptions ?? {} } : null;
      applyFog();
      gate.fogSet();
      requestDraw();
    },
    setLighting(next) {
      lightInput = next;
      drawLighting();
      requestDraw();
    },
    setMemory(clear, memoryOptions) {
      memoryInput = clear ? { clear, opacity: memoryOptions?.opacity ?? 0.5, softEdge: memoryOptions?.softEdge ?? 0 } : null;
      drawMemory();
      requestDraw();
    },
    setTerrain(terrain) {
      terrainLayer.set(terrain);
      requestDraw();
    },
    setCave(cave) {
      caveLayer.set(cave);
      // Walls cast no shadow onto the rock (DC-197): their shadows are cut by the cave's mask.
      wallLayer.setShadowMask(caveLayer.mask());
      requestDraw();
    },
    setPatterns(patterns) {
      patternLayer.set(patterns);
      requestDraw();
    },
    setMaterials(fills, edges) {
      materialFillLayer.set(fills);
      materialEdgeLayer.set(edges);
      requestDraw();
    },
    setPatternStroke(stroke) {
      patternLayer.setStroke(stroke);
      requestDraw();
    },
    setWalls(groups, openings) {
      wallLayer.set(groups, openings);
      requestDraw();
    },
    setPaths(paths) {
      pathLayer.set(paths);
      requestDraw();
    },
    setWaters(waters) {
      waterLayer.set(waters);
      requestDraw();
    },
    setRoofs(roofs, alpha = 1) {
      roofLayer.set(roofs, alpha);
      requestDraw();
    },
    setAnimations(on) {
      if (animate === on) return;
      animate = on;
      // Looping videos – the map's and the assets' – pause and go on.
      const videos = [video, ...[...assetTextures.values()].map((t) => t.video)].filter((v): v is HTMLVideoElement => !!v && v.loop);
      for (const v of videos) {
        if (on) void v.play().catch(() => undefined);
        else v.pause();
      }
      requestDraw();
    },
    paintPicture(input, options) {
      return paintMapPicture(app.renderer, input, options);
    },
    setAssets(next) {
      drawAssets(next);
      requestDraw();
    },
    setTokens(next, tokenOptions) {
      drawTokens(next, tokenOptions?.glide ?? 0);
      requestDraw();
    },
    setGrid(next) {
      gridInput = next;
      drawGrid();
      requestDraw();
    },
    setCamera(next) {
      // The same view again (the player view sets it with every frame): nothing to draw – unless the
      // last draw failed, then it is tried again.
      if (camera && !failedDraw && camera.centerX === next.centerX && camera.centerY === next.centerY && camera.zoom === next.zoom && camera.rotation === next.rotation) return;
      camera = next;
      const resolution = labelResolution(next.zoom, options.resolution ?? 1);
      if (resolution !== tokenLabelResolution) {
        tokenLabelResolution = resolution;
        for (const built of builtTokens.values())
          if (built.label) built.label.resolution = resolution;
      }
      requestDraw();
    },
    resize(next) {
      if (next.width === size.width && next.height === size.height) return;
      size = next;
      gate.resized();
      hideVideo();
      app.renderer.resize(next.width, next.height);
      requestDraw();
    },
    flush() {
      if (frame === null || destroyed) return;
      cancelAnimationFrame(frame);
      draw();
    },
    drawn() {
      if (destroyed) return Promise.resolve();
      return new Promise<void>((resolve) => {
        waiting.push(resolve);
        requestDraw();
      });
    },
    drawFailed: () => failedDraw,
    snapshot() {
      const out = document.createElement("canvas");
      out.width = options.canvas.width;
      out.height = options.canvas.height;
      const g = out.getContext("2d");
      if (!g) return out;
      g.fillStyle = video ? "#000000" : background;
      g.fillRect(0, 0, out.width, out.height);
      const scale = out.width / Math.max(1, size.width);
      // The video map lies under the canvas: its frame goes first, placed as its CSS places it.
      if (video && camera && video.style.visibility === "visible") {
        const angle = (camera.rotation * Math.PI) / 180;
        const cos = Math.cos(angle) * camera.zoom;
        const sin = Math.sin(angle) * camera.zoom;
        g.setTransform(cos * scale, sin * scale, -sin * scale, cos * scale, (size.width / 2 - (cos * camera.centerX - sin * camera.centerY)) * scale, (size.height / 2 - (sin * camera.centerX + cos * camera.centerY)) * scale);
        g.drawImage(video, 0, 0, videoSize.width, videoSize.height);
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      // Drawn now, read in the same task: WebGL keeps the picture until the browser shows it.
      try {
        applyCamera();
        app.render();
        g.drawImage(options.canvas, 0, 0);
      } catch (error) {
        console.error("The renderer could not take a still.", error);
      }
      return out;
    },
    destroy() {
      destroyed = true;
      dropFade();
      setShownFog(null);
      // The fog's graphics contexts too, as on every rebuild; and the grid's (Pixi keeps a
      // Graphics' own context when destroyed with options).
      replaceFog(null);
      memoryInput = null;
      drawMemory();
      lightInput = null;
      drawLighting();
      glowTexture?.destroy(true);
      world.removeChild(wallLayer.container);
      wallLayer.destroy();
      cutouts = null;
      applyCutouts();
      cutoutShade.destroy({ children: true });
      drawBelowExtras([], []);
      belowDoors.destroy();
      belowExtras.destroy({ children: true });
      world.removeChild(pathLayer.container);
      pathLayer.destroy();
      world.removeChild(waterLayer.container);
      waterLayer.destroy();
      world.removeChild(roofLayer.container);
      roofLayer.destroy();
      world.removeChild(patternLayer.container);
      patternLayer.destroy();
      materialFillLayer.destroy();
      materialEdgeLayer.destroy();
      world.removeChild(terrainLayer.container);
      terrainLayer.destroy();
      caveLayer.destroy();
      world.removeChild(gridLayer);
      gridLayer.destroy({ context: true });
      drawTokens([]);
      for (const t of tokenTextures.values()) void t.then((texture) => texture?.destroy(true));
      tokenTextures.clear();
      drawAssets([]);
      for (const entry of assetTextures.values()) {
        entry.video?.pause();
        entry.video?.removeAttribute("src");
        void entry.texture.then((tex) => tex?.destroy(true));
      }
      assetTextures.clear();
      gate.destroyed();
      hideVideo();
      video?.removeEventListener("resize", onVideoResize);
      options.canvas.removeEventListener("webglcontextlost", onContextLost);
      options.canvas.removeEventListener(
        "webglcontextrestored",
        onContextRestored,
      );
      if (frame !== null) cancelAnimationFrame(frame);
      waiting.forEach((resolve) => {
        resolve();
      });
      waiting = [];
      masks.destroy();
      // Keep the canvas element: React owns and removes it.
      app.destroy(
        { removeView: false },
        { children: true, texture: true, textureSource: true },
      );
    },
  };
}

/**
 * How long a change of the fog's look alone (a biome, its strength) blends over, in ms (T-261,
 * DM decision 2026-11-22): quick, whatever the fog's fade takes for reveals.
 */
export const LOOK_BLEND_MS = 300;

/**
 * A placed asset's picture as its texture key says (E-96): tinted (`#tint:<hue>,<value>`);
 * otherwise the picture itself. Worked out once per key on a canvas, so drawing costs no filter.
 */
function filteredPicture(img: HTMLImageElement, key: string): HTMLImageElement | HTMLCanvasElement {
  const tint = /#tint:(-?[\d.]+),(-?[\d.]+)$/.exec(key);
  if (!tint) return img;
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const g = canvas.getContext("2d");
  if (!g) return img;
  g.filter = `hue-rotate(${Number(tint[1])}deg) brightness(${1 + Number(tint[2])})`;
  g.drawImage(img, 0, 0);
  return canvas;
}

/** Living fog layers (T-245) by the fog layer that shows them: the frame loop moves their clock. */
const livingLayers = new WeakMap<Container, LivingHandle>();

/** The soft mask's edge for `options`: the living fog's band, else the soft edge (or none). */
function maskEdge(options: FogOptions): number {
  return options.living
    ? livingReach(options.living).band
    : (options.softEdge ?? 0);
}

/** Whether the settled fog for `options` shows a mask (living fog, a soft edge) – on a map with a size. */
function showsMask(options: FogOptions): boolean {
  return options.living !== undefined || (options.softEdge ?? 0) > 0;
}

/** A 1×1 spread order of 0: everything has turned over (a settled living fog). */
function settledOrder(): Texture {
  return alphaTexture({ width: 1, height: 1, data: new Uint8Array(1) }, 1);
}

/**
 * Living fog over `map` (T-245): over the map and, for the player view, far around it, so a
 * fitted or panned view never shows its edge; the see-through DM view tints only the map.
 */
function livingLayer(
  layer: Container,
  // Owned from here on: the living fog frees them.
  masks: {
    readonly from: GpuMask;
    readonly to: GpuMask;
    readonly order: Texture;
  },
  living: LivingFog,
  opacity: number,
  map: Size,
  rootResolution: number,
): LivingHandle {
  const handle = drawLivingFog({
    from: masks.from.texture,
    to: masks.to.texture,
    order: masks.order,
    maskSize: {
      width: masks.to.width * masks.to.texel,
      height: masks.to.height * masks.to.texel,
    },
    map,
    margin: opacity < 1 ? 0 : Math.max(map.width, map.height),
    living,
    opacity,
    rootResolution,
  });
  layer.addChild(handle.mesh);
  livingLayers.set(layer, handle);
  return handle;
}

/** Fog reaches far beyond any map, so panning or rotating never shows an uncovered edge. */
const FOG_EXTENT = 1_000_000;
const FOG_COLOUR = 0x000000;


/**
 * Fog: an opaque area with the revealed polygons as an inverse stencil mask. Each polygon is
 * filled on its own (holes cut only from their own outer ring), and the stencil adds them up, so
 * nested shapes (an island revealed inside a hidden hole), touching corners and overlaps are all
 * drawn correctly – no hole ever has to fit inside one shared outer shape.
 */
function drawHardFog(revealed: readonly Polygon[], opacity: number): Container {
  const layer = new Container();
  const cover = new Graphics()
    .rect(-FOG_EXTENT, -FOG_EXTENT, 2 * FOG_EXTENT, 2 * FOG_EXTENT)
    .fill({ color: FOG_COLOUR, alpha: opacity });
  // Kept shapes (`areas.ts`): the explored map is not cut into triangles again with every change.
  const open = drawAreas(revealed);
  layer.addChild(cover, open);
  cover.setMask({ mask: open, inverse: true });
  return layer;
}

/** The polygons without repeats (a fade restarted many times repeats the same areas). */
function unique(polygons: readonly Polygon[]): Polygon[] {
  const seen = new Set<string>();
  return polygons.filter((polygon) => {
    const key = polygonKey(polygon);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const sameSize = (a: Size, b: Size) =>
  a.width === b.width && a.height === b.height;

/** `grid` as the alpha of a black texture (times `scale`), linearly filtered. */
function alphaTexture(grid: Grid, scale: number): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = grid.width;
  canvas.height = grid.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas for the fog mask.");
  const pixels = context.createImageData(grid.width, grid.height);
  for (let index = 0; index < grid.data.length; index++)
    pixels.data[index * 4 + 3] = Math.round((grid.data[index] ?? 255) * scale);
  context.putImageData(pixels, 0, 0);
  return Texture.from(canvas);
}

/**
 * Soft fog over the map (T-136a): the revealed polygons as a small mask, softened inside the
 * revealed area (`MaskMaker.soft`) and stretched over the map with linear filtering. Owns the mask.
 */
function drawSoftFog(mask: GpuMask, opacity: number): Sprite {
  const sprite = new Sprite(mask.texture);
  sprite.alpha = opacity;
  sprite.scale.set(mask.texel);
  return sprite;
}

/**
 * A change that follows a figure and comes sooner than this after the one before (ms: two frames at
 * 60 Hz) is shown at once, without a fade (DC-186).
 */
export const FOLLOW_DIRECT_MS = 34;
/** Everything turns over together over the whole duration: a change that follows a figure (DC-182). */
const TOGETHER: SpreadShares = { spread: 0, front: 1 };

/** A running fade (T-136b, spreading since T-167): its layer, where it goes, and how. */
interface Fade {
  readonly layer: Container;
  readonly setMix: (t: number) => void;
  /** The masks before and after and when each part turns over (coarse, see `coarseOrder`): the fade layer's own textures, there while it is. */
  readonly from: Texture;
  readonly to: Texture;
  readonly order: Texture;
  /** The target as a mask of its own: the next fade starts from it once this one is over. */
  readonly settled: GpuMask;
  /** Every revealed area of the fade's states: the hard fog covers the rest throughout. */
  readonly revealedAll: readonly Polygon[];
  readonly start: number;
  readonly duration: number;
  /** How the duration splits into the travel of the front and each spot's turn (T-246). */
  readonly shares: SpreadShares;
  /** Eased (a fixed duration) or even (at a speed). */
  readonly eased: boolean;
  /** The exact fog shown once the fade is over, built at its start (no work at its end). */
  readonly final: Container;
}

/** How far `fade` is at `at`, 0…1, as the shaders take it. */
function fadeMix(fade: Fade, at: number): number {
  const progress = fadeProgress(fade.start, fade.duration, at);
  return fade.eased ? easeOut(progress) : progress;
}

/** A share 0…1 from `text` and `seed` (FNV-1a): random-looking, the same in every window. */
function shareOf(text: string, seed: number): number {
  let hash = (0x811c9dc5 ^ seed) | 0;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 4294967296;
}

/** A seed from the map's size, when the caller gives none. */
function mapSeed(map: Size): number {
  return (
    (Math.imul(Math.round(map.width), 73856093) ^
      Math.imul(Math.round(map.height), 19349663)) |
    0
  );
}

// Blends two fog masks texel by texel on the GPU while a front passes in the spread order
// (`MaskMaker.mixed` does the same into a texture): linear, so fog in both stays fog.
const FADE_VERTEX = `in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;
const FADE_FRAGMENT = `in vec2 vUV;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform sampler2D uOrder;
uniform float uMix;
uniform float uSpread;
uniform float uFront;
uniform float uOpacity;
out vec4 finalColor;
void main() {
  float local = clamp((uMix - texture(uOrder, vUV).a * uSpread) / uFront, 0.0, 1.0);
  float alpha = mix(texture(uFrom, vUV).a, texture(uTo, vUV).a, local);
  finalColor = vec4(0.0, 0.0, 0.0, alpha * uOpacity);
}`;

/**
 * The fog during a fade: the exact hard fog over everything fogged in all of the fade's states
 * (player view), and over the map the masks before and after, mixed along `order`. Owns the masks
 * and the order.
 */
/** Exported for its disposal test (DC-004). */
export function drawFadeFog(
  revealedAll: readonly Polygon[],
  from: GpuMask,
  to: GpuMask,
  order: Texture,
  options: FogOptions,
  map: Size,
  rootResolution: number,
  shares: SpreadShares,
): { readonly layer: Container; readonly setMix: (t: number) => void } {
  const opacity = options.opacity ?? 1;
  if (options.living) {
    const layer = opacity < 1 ? new Container() : drawHardFog(revealedAll, 1);
    const handle = livingLayer(
      layer,
      { from, to, order },
      options.living,
      opacity,
      map,
      rootResolution,
    );
    handle.setShares(shares);
    handle.setMix(0);
    return { layer, setMix: handle.setMix };
  }
  const fromTexture = from.texture;
  const toTexture = to.texture;
  const orderTexture = order;
  const uniforms = new UniformGroup({
    uOpacity: { value: opacity, type: "f32" },
    uMix: { value: 0, type: "f32" },
    uSpread: { value: shares.spread, type: "f32" },
    uFront: { value: shares.front, type: "f32" },
  });
  const width = to.width * to.texel;
  const height = to.height * to.texel;
  const geometry = new MeshGeometry({
    positions: new Float32Array([0, 0, width, 0, width, height, 0, height]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const shader = Shader.from({
    gl: { vertex: FADE_VERTEX, fragment: FADE_FRAGMENT },
    resources: {
      uFrom: fromTexture.source,
      uTo: toTexture.source,
      uOrder: orderTexture.source,
      fadeUniforms: uniforms,
    },
  });
  const mesh = new Mesh({
    geometry,
    // Its own texture (the target): destroying the mesh with its texture must never reach a
    // shared default texture.
    texture: toTexture,
    shader,
  });
  const layer = opacity < 1 ? new Container() : drawHardFog(revealedAll, 1);
  layer.addChild(mesh);
  // The target texture goes with the mesh; the others, the geometry and the shader are not
  // destroyed by PixiJS with the mesh. On the mesh itself, as PixiJS emits "destroyed" before
  // the mesh frees its texture (a layer would only go after its children): the shader first,
  // so no texture is destroyed while still bound to it (DC-004).
  mesh.on("destroyed", () => {
    shader.destroy();
    fromTexture.destroy(true);
    orderTexture.destroy(true);
    geometry.destroy();
  });
  return {
    layer,
    setMix: (t) => {
      uniforms.uniforms.uMix = t;
    },
  };
}

/**
 * The fog layer. Soft edges need the map's size; without it (fog set before the map) the fog is
 * hard until the map arrives. The player view keeps the exact hard fog underneath the soft
 * one, so the result never shows more than the hard polygons. The see-through DM view gets the
 * soft layer alone, as two see-through layers would darken the hidden area.
 */
function drawFog(
  revealed: readonly Polygon[],
  options: FogOptions,
  map: Size | null,
  rootResolution: number,
  masks: MaskMaker,
  /** The soft mask if already made (the target of a fade); owned from here on. */
  known?: GpuMask,
): Container {
  const opacity = options.opacity ?? 1;
  const softEdge = options.softEdge ?? 0;
  // A mask that cannot be made (a graphics card without what the shaders need): hard fog instead.
  const made = (edge: number): GpuMask | null => {
    if (known) return known;
    if (!map) return null;
    try {
      return masks.soft(revealed, map, edge);
    } catch (error) {
      console.error("The fog mask could not be made; the fog is drawn with hard edges.", error);
      return null;
    }
  };
  const living = options.living && map && map.width > 0 && map.height > 0 ? made(maskEdge(options)) : null;
  if (options.living && map && living) {
    const mask = living;
    const layer =
      opacity < 1 ? new Container() : drawHardFog(revealed, opacity);
    livingLayer(
      layer,
      { from: mask, to: mask, order: settledOrder() },
      options.living,
      opacity,
      map,
      rootResolution,
    );
    return layer;
  }
  // A map without size yet (e.g. a video before its metadata) gets hard fog for now.
  const softMask = softEdge > 0 && map && map.width > 0 && map.height > 0 && !options.living ? made(softEdge) : null;
  if (!softMask) {
    // Hard fog shows no mask: one handed over is not needed.
    known?.texture.destroy(true);
    return drawHardFog(revealed, opacity);
  }
  const soft = drawSoftFog(softMask, opacity);
  if (opacity < 1) {
    const layer = new Container();
    layer.addChild(soft);
    return layer;
  }
  const layer = drawHardFog(revealed, opacity);
  layer.addChild(soft);
  return layer;
}

/** A white radial glow (bright core, soft falloff) to be tinted per light. */
function radialGlowTexture(): Texture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas for the light glow.");
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.45, "rgba(255,255,255,0.55)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/** Pixels a tile carries from its neighbours, so scaled sampling at its edge sees the real map. */
const TILE_PAD = 2;

/**
 * The map as sprites (T-127): one for an image within the texture limit, else one per tile. Each
 * tile is cut from the image on a canvas of its own with `TILE_PAD` pixels of its neighbours
 * around it, and shows only its own part: when the map is scaled, the GPU samples across a tile's
 * edge into those pixels, so no seams appear. Nothing is scaled when cutting.
 */
function mapSprites(image: MapImage, maxTextureSize: number): Container {
  if (Math.max(image.width, image.height) <= maxTextureSize)
    return new Sprite(Texture.from(image, true));
  // Room for the pixels each tile carries from its neighbours.
  const tiles = mapTiles(
    image.width,
    image.height,
    maxTextureSize - 2 * TILE_PAD,
  );
  const container = new Container();
  try {
    for (const tile of tiles) {
      const left = Math.max(0, tile.x - TILE_PAD);
      const top = Math.max(0, tile.y - TILE_PAD);
      const right = Math.min(image.width, tile.x + tile.width + TILE_PAD);
      const bottom = Math.min(image.height, tile.y + tile.height + TILE_PAD);
      const canvas = document.createElement("canvas");
      canvas.width = right - left;
      canvas.height = bottom - top;
      const context = canvas.getContext("2d");
      if (!context)
        throw new Error("A map tile could not be drawn (no 2D canvas).");
      context.drawImage(image, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      const source = Texture.from(canvas, true).source;
      const texture = new Texture({
        source,
        frame: new Rectangle(
          tile.x - left,
          tile.y - top,
          tile.width,
          tile.height,
        ),
      });
      const sprite = new Sprite(texture);
      sprite.position.set(tile.x, tile.y);
      container.addChild(sprite);
    }
  } catch (error) {
    // Tiles made so far would otherwise keep their textures.
    container.destroy({ children: true, texture: true, textureSource: true });
    throw error;
  }
  return container;
}
