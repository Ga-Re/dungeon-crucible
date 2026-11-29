/**
 * The picture of an export (E-98): the scene drawn by the real renderer on a canvas nobody sees, at
 * the pixels per cell asked, tile by tile – map or picture, terrain, assets, stairs and, as chosen,
 * the grid, the mood and weather (held still), light baked in, roofs and crowns. Never figures, fog,
 * notes, labels or anything hidden (those are not in what the renderer gets). The clock stands still,
 * so water and weather match across tiles. WebP while it fits one canvas, else PNG written band by
 * band. Cancelled by `signal`.
 */
import { moodLook } from '../../core/mood';
import { drawnPlacements } from '../../core/interiors';
import { assetShapes } from '../../core/placement';
import { DARKNESS } from '../../core/projection';
import type { Scene } from '../../core/scene';
import { stairsOn } from '../../core/stairs';
import { litSources } from '../../core/vision';
import type { TerrainState } from '../../core/build/terrain/state';
import type { ExportArea } from '../../core/export/area';
import { createMapVideo, loadMapImage } from '../../render/mapImages';
import { lookedPicture } from '../../render/mapBinding';
import { createRenderer, type Renderer } from '../../render/pixi/renderer';
import { stairShapes } from '../../render/stairPicture';
import { assetExtras, pictureOf, shownMoodOf, shownPlacements, state, terrainShapeOf, withAssetDoors } from '../store';
import { assetUrlsFound } from '../vault';
import { encodePng } from './png';

/** What the picture shows besides the map (E-98). */
export interface PictureLook {
  readonly grid: boolean;
  /** Mood and weather, held still; off: noon, clear, no season. */
  readonly mood: boolean;
  /** Lights baked in (on a dark map: its darkness, lit where lights shine). */
  readonly light: boolean;
  /** Roofs and crowns; off: the insides of houses, no crowns. */
  readonly roofs: boolean;
}

export interface PictureSource {
  readonly scene: Scene;
  readonly terrain: TerrainState | null;
}

/** A tile's side (px): well inside what any GPU draws. */
const TILE = 2048;
/** Largest picture written as WebP (one canvas holds it): above, PNG. */
const WEBP_MAX_PIXELS = 100_000_000;
/** Grid lines baked in: clearer than on screen, where they lie over the live map. */
const GRID_ALPHA = 0.3;

/** The scene without its mood: noon, clear, no season (the map's and the scene's own both taken away). */
function withoutMood(sc: Scene): Scene {
  const { moodOverride: _gone, ...rest } = sc;
  const intent = sc.map.intent;
  if (!intent?.mood) return rest;
  const { mood: _m, ...plain } = intent;
  return { ...rest, map: { ...sc.map, intent: plain } };
}

/** The first frame of a video map, as a picture. */
async function videoFrame(url: string): Promise<HTMLCanvasElement> {
  const v = await createMapVideo(url);
  try {
    if (v.readyState < 2) await new Promise<void>((done, fail) => {
      v.addEventListener('loadeddata', () => done(), { once: true });
      v.addEventListener('error', () => fail(new Error('video')), { once: true });
    });
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(v, 0, 0);
    return c;
  } finally {
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
}

/** Gives the renderer everything of `src` the picture shows. */
async function feed(r: Renderer, src: PictureSource, look: PictureLook): Promise<void> {
  const sc = look.mood ? src.scene : withoutMood(src.scene);
  const cell = sc.map.grid.cellWidth;
  const origin = sc.map.origin ?? { x: 0, y: 0 };
  if (sc.map.drawn) r.setMap({ blank: true, width: sc.map.widthPx, height: sc.map.heightPx }, origin);
  else {
    const pic = pictureOf(sc);
    if (pic.url) {
      const img = pic.isVideo ? await videoFrame(pic.url) : await loadMapImage(pic.url);
      const looked = lookedPicture(img, sc.map.look);
      r.setMap(looked.image, looked.origin);
    }
  }
  r.setTerrain(terrainShapeOf(sc, src.terrain));
  const mood = moodLook(shownMoodOf(sc));
  r.setMood(look.mood ? mood : null, { cell, animated: false });
  r.setGrid(look.grid ? { cellSizePx: cell, offsetXPx: sc.map.grid.originX, offsetYPx: sc.map.grid.originY, alpha: GRID_ALPHA } : null);
  const placements = shownPlacements(sc);
  await assetUrlsFound([...new Set([...placements.map((a) => a.assetPath), ...placements.flatMap((a) => state.assetInfo[a.assetPath]?.interior?.asset ?? [])])]);
  // Roofs off: every house shows its inside.
  const inside = look.roofs ? sc.interiorsOn : Object.fromEntries(placements.map((a) => [a.id, true]));
  const drawn = drawnPlacements(placements, state.assetInfo, inside, false);
  r.setAssets([...stairShapes(stairsOn(sc.map.stairs ?? [], sc.map.storey ?? '')), ...assetShapes(drawn, state.assetInfo, sc.map.grid, { effectsOn: sc.effectsOn, runs: {} }, sc.map.lightAngle, mood.sunElevation)]);
  r.setCanopy(look.roofs);
  r.setTokens([]);
  r.setMemory(null);
  r.setFog(null);
  if (look.light && sc.ambient !== 'lit') {
    // Lights of the map and its assets; figures are not in the export, nor the light they carry.
    const seen = withAssetDoors({ ...sc, tokens: [] }, src.terrain);
    const lights = litSources(seen, assetExtras(sc));
    r.setLighting({ darkness: DARKNESS, lit: lights.flatMap((l) => l.area), glows: lights.map((l) => ({ x: l.x, y: l.y, brightPx: l.brightPx, dimPx: l.dimPx, color: l.color, area: l.area })), softEdge: cell * 0.35 });
  } else r.setLighting(null);
}

/** A renderer holding the scene of an export: draws any part of the picture. */
export interface PictureSession {
  /** Draws the part of the picture at `rect` (picture px) into `g` at (dx, dy), tile by tile. */
  region(rect: { x: number; y: number; width: number; height: number }, g: CanvasRenderingContext2D, dx: number, dy: number, signal?: AbortSignal): Promise<void>;
  destroy(): void;
}

export async function openPicture(src: PictureSource, area: ExportArea, look: PictureLook): Promise<PictureSession> {
  const canvas = document.createElement('canvas');
  canvas.width = TILE;
  canvas.height = TILE;
  // The clock stands still: water and weather look the same in every tile.
  const r = await createRenderer({ canvas, size: { width: TILE, height: TILE }, resolution: 1, background: '#000000', now: () => 0 });
  try {
    await feed(r, src, look);
  } catch (e) {
    r.destroy();
    throw e;
  }
  const s = area.pxPerCell / area.cell;
  return {
    async region(rect, g, dx, dy, signal) {
      for (let y = rect.y; y < rect.y + rect.height; y += TILE)
        for (let x = rect.x; x < rect.x + rect.width; x += TILE) {
          signal?.throwIfAborted();
          const w = Math.min(TILE, rect.x + rect.width - x);
          const h = Math.min(TILE, rect.y + rect.height - y);
          r.setCamera({ centerX: area.x + (x + TILE / 2) / s, centerY: area.y + (y + TILE / 2) / s, zoom: s, rotation: 0 });
          await r.drawn();
          g.drawImage(r.snapshot(), 0, 0, w, h, dx + x - rect.x, dy + y - rect.y, w, h);
        }
    },
    destroy: () => r.destroy(),
  };
}

export interface PictureResult {
  readonly format: 'png' | 'webp';
  readonly bytes: Uint8Array;
}

/**
 * The picture of `src` over `area`: WebP if asked and it fits one canvas, else PNG. `progress`
 * gets 0…1 as bands are drawn.
 */
export async function renderPicture(src: PictureSource, area: ExportArea, look: PictureLook, asked: 'png' | 'webp', progress: (done: number) => void, signal?: AbortSignal): Promise<PictureResult> {
  const session = await openPicture(src, area, look);
  try {
    const bands = Math.ceil(area.height / TILE);
    if (asked === 'webp' && area.width * area.height <= WEBP_MAX_PIXELS) {
      const whole = document.createElement('canvas');
      whole.width = area.width;
      whole.height = area.height;
      const g = whole.getContext('2d');
      if (!g) throw new Error('No 2D context for the export');
      for (let b = 0; b < bands; b++) {
        const y = b * TILE;
        await session.region({ x: 0, y, width: area.width, height: Math.min(TILE, area.height - y) }, g, 0, y, signal);
        progress((b + 1) / bands);
      }
      const blob = await new Promise<Blob | null>((ok) => whole.toBlob(ok, 'image/webp', 0.9));
      if (!blob) throw new Error('WebP could not be written');
      return { format: 'webp', bytes: new Uint8Array(await blob.arrayBuffer()) };
    }
    // A band across the picture, read back as rows.
    const band = document.createElement('canvas');
    band.width = area.width;
    band.height = TILE;
    const bg = band.getContext('2d', { willReadFrequently: true });
    if (!bg) throw new Error('No 2D context for the export');
    const bytes = await encodePng(
      area.width,
      area.height,
      TILE,
      async (y0, rows) => {
        bg.clearRect(0, 0, band.width, band.height);
        await session.region({ x: 0, y: y0, width: area.width, height: rows }, bg, 0, 0, signal);
        progress(Math.min(1, (y0 + rows) / area.height));
        return new Uint8Array(bg.getImageData(0, 0, area.width, rows).data.buffer);
      },
      signal,
    );
    return { format: 'png', bytes };
  } finally {
    session.destroy();
  }
}
