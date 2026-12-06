/**
 * Draws PlayerFrames with the PixiJS renderer from Dungeon-Manager. Used by the table window
 * and by the DM's preview panel, so the preview is exactly what the TV shows.
 *
 * Fail-closed: without a fresh, valid, non-blackout frame the whole view is hidden on black – also
 * when a frame cannot be applied or drawn (DC-166): black until another frame works.
 * Scene transitions (DC-105) lay only a still of what this view already showed, and black, over
 * the new scene; a stale frame ends them at once. While the TV is calibrated (DC-054) the frame
 * carries an empty, blacked-out scene and the check square, drawn on top at its pixel size.
 * With a frame, the opaque fog covers everything outside `fog.open`; memory fog and the living
 * fog only ever darken. Templates are clipped to the open area. This module must not import
 * DM-side state (src/app/store.ts and friends).
 */
import { useEffect, useRef, useState } from 'react';
import { MAX_FRAME_AGE_MS, type PlayerFrame } from '../core/projection';
import { sameData } from '../core/sameData';
import { HandoutView } from '../ui/HandoutView';
import { tokenGlideMs } from '../core/tokenGlide';
import { transitionLook, type TransitionPlay } from '../core/transition';
import type { Polygon } from '../core/poly/types';
import { fogOptions, lookFromWire } from '../render/fogOptions';
import { bindMap } from '../render/mapBinding';
import { loadImageOnce, loadMapImage } from '../render/mapImages';
import type { OpeningPicture } from '../render/pixi/wall-layer';
import type { RoofShape } from '../render/pixi/roof-layer';
import { createRenderer, type MapImage, type Renderer, type TokenShape } from '../render/pixi/renderer';
import { rendererCanvas } from '../render/pixi/gl-canvas';
import { templatePath } from '../render/shared';

export interface FrameSource {
  /**
   * Latest frame, when it arrived and when it was last known to be the one to show – by itself or by
   * a heartbeat – (ms, `Date.now()`), or null.
   */
  current(): { frame: PlayerFrame; receivedAt: number; freshAt: number } | null;
}

/** A picture of the frame (a door, a roof texture) that could not be loaded is tried again after this long. */
const PICTURE_RETRY_MS = 10_000;

export function TableView({ source }: { source: FrameSource }) {
  const hostRef = useRef<HTMLDivElement>(null);
  /** Holds the renderer's canvas, one per renderer (`gl-canvas.ts`): this view sets up again when its source changes. */
  const glRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const cutRef = useRef<HTMLCanvasElement>(null);
  const checkRef = useRef<HTMLCanvasElement>(null);
  /** The handout of the frame shown; none while the view is black. */
  const [handout, setHandout] = useState<PlayerFrame['handout']>(null);

  useEffect(() => {
    const host = hostRef.current!;
    /** The view itself: `host` is hidden on purpose while there is nothing to show. */
    const root = host.parentElement!;
    const gl = rendererCanvas(glRef.current!);
    const canvas = gl.canvas;
    const overlay = overlayRef.current!;
    const cutCanvas = cutRef.current!;
    const checkCanvas = checkRef.current!;
    let renderer: Renderer | null = null;
    /** The last change of picture played, and the one playing (with the still of the picture before). */
    let lastCut = -1;
    let cut: { play: TransitionPlay; ms: number; start: number; still: HTMLCanvasElement | null } | null = null;
    let disposed = false;
    let raf = 0;
    let lastSeq = -1;
    /** The figures as last applied: where they moved from (DC-181). */
    let shownTokens: PlayerFrame['tokens'] = [];
    /** A frame that could not be applied (DC-166): black until another one comes. */
    let failedSeq = -1;
    /**
     * What each part of the picture was last set from. Most frames change little (a figure moved, the
     * view moved): a part that is as it was is not handed to the renderer again.
     */
    const applied = new Map<string, unknown>();
    const changed = (part: string, from: unknown): boolean => {
      if (applied.has(part) && sameData(applied.get(part), from)) return false;
      applied.set(part, from);
      return true;
    };
    let map: ReturnType<typeof bindMap> | null = null;
    /** The storey picture shown (DC-152): its URL; a new version replaces it once loaded. */
    let pictureUrl: string | null = null;
    let pictureToken = 0;
    /** Door and window pictures (DC-152) and roof textures (DC-160), by URL (a failed one: when, to try again later); a newly loaded one has the frame applied again. */
    const frameImages = new Map<string, HTMLImageElement | 'loading' | { failedAt: number }>();
    let picturesLoaded = false;

    const size = () => ({ width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight) });

    void createRenderer({ canvas, size: size(), resolution: window.devicePixelRatio || 1, background: '#000000' }).then((r) => {
      if (disposed) {
        r.destroy();
        return;
      }
      renderer = r;
      map = bindMap(r, host);
    });

    /** The handout laid over the map; set anew only when it changed (this runs every animation frame). */
    let shownHandout: PlayerFrame['handout'] = null;
    const showHandout = (h: PlayerFrame['handout']) => {
      if (sameData(h, shownHandout)) return;
      shownHandout = h;
      setHandout(h);
    };
    const blank = () => {
      host.style.visibility = 'hidden';
      showHandout(null);
      lastSeq = -1;
    };

    /**
     * The storey picture: another map's goes at once (it must never show over the next scene); a
     * newer one of the same map replaces it once loaded.
     */
    const showPicture = (r: Renderer, url: string | null) => {
      if (url === pictureUrl) return;
      const sameFile = !!url && !!pictureUrl && url.split('?')[0] === pictureUrl.split('?')[0];
      pictureUrl = url;
      const mine = ++pictureToken;
      if (!sameFile) r.setPicture(null);
      if (!url) return;
      loadImageOnce(url).then(
        (img) => mine === pictureToken && r.setPicture(img),
        () => mine === pictureToken && r.setPicture(null),
      );
    };

    /** A picture of the frame (a door, a roof's texture) once loaded; asked for the first time (or again after a failure a while ago): loading starts. */
    const framePicture = (url: string): HTMLImageElement | null => {
      let img = frameImages.get(url);
      if (!img || (typeof img === 'object' && 'failedAt' in img && Date.now() - img.failedAt > PICTURE_RETRY_MS)) {
        img = 'loading';
        frameImages.set(url, img);
        loadImageOnce(url).then(
          (loaded) => {
            frameImages.set(url, loaded);
            picturesLoaded = true;
          },
          () => {
            frameImages.set(url, { failedAt: Date.now() });
            // Asked for again once it may be tried again: the frame is set whole then.
            setTimeout(() => (picturesLoaded = true), PICTURE_RETRY_MS + 100);
          },
        );
      }
      return img instanceof HTMLImageElement ? img : null;
    };

    /**
     * The storey below (DC-160), shown whole through the holes of the one above: its own picture and
     * its built picture, set once both are loaded (one that fails is left out); another goes at once.
     */
    let belowKey = '';
    let belowToken = 0;
    const showBelow = (r: Renderer, below: PlayerFrame['map']['below'], covered: boolean) => {
      // A storey with its own picture or video is open in its cutouts only (DC-199).
      const key = below ? `${below.imageUrl ?? ''}|${below.pictureUrl ?? ''}|${covered}|${below.under.length ? JSON.stringify([below.cutouts, below.under]) : ''}` : '';
      if (key === belowKey) return;
      belowKey = key;
      const mine = ++belowToken;
      // Another one replaces it once loaded (a newer picture of the same storey must not flash empty).
      if (!below) {
        r.setBelow([], 1);
        return;
      }
      const settle = (p: Promise<MapImage>) => p.then((img): MapImage | null => img, () => null);
      const pictures = (s: { imageUrl: string | null; pictureUrl: string | null }) =>
        Promise.all([s.imageUrl ? settle(loadMapImage(s.imageUrl)) : null, s.pictureUrl ? settle(loadImageOnce(s.pictureUrl)) : null]).then((images) => images.filter((x): x is MapImage => !!x));
      // The storeys further down with it (E-114): all set at once.
      void Promise.all([pictures(below), ...below.under.map(pictures)]).then(([images, ...under]) => {
        if (mine !== belowToken) return;
        r.setBelow(images!, 1, covered, { own: below.cutouts, under: under.map((u, i) => ({ images: u, cutouts: below.under[i]!.cutouts })) });
      });
    };

    /** The door and window pictures of the frame (or of the storey below), those loaded; the others ask to be loaded. */
    const doorPictures = (f: PlayerFrame, openings: PlayerFrame['openings'] = f.openings): OpeningPicture[] =>
      openings.map((o) => {
        const image = framePicture(o.url);
        return { key: `${o.url}|${o.x}|${o.y}|${o.angle}|${o.length}|${image ? 1 : 0}`, image, x: o.x, y: o.y, angle: o.angle, length: o.length };
      });

    /** The roofs of the frame (DC-160); one whose texture is still loading has tiles in its colour meanwhile. */
    const roofShapes = (f: PlayerFrame): RoofShape[] =>
      f.roofs.map((roof) => {
        const image = roof.texture ? framePicture(roof.texture) : null;
        const { brightness, level, ...look } = roof;
        const cellPx = f.map.grid.cellWidth;
        // A ceiling (DC-200): the storey above's picture over the whole map.
        const size = level ? { width: f.map.widthPx, height: f.map.heightPx } : undefined;
        return { ...look, key: JSON.stringify({ look, level, sun: f.sun, cellPx, image: !!image }), image, cellPx, sun: f.sun, brightness, level: size };
      });

    /** What this view shows now, as one still: the map with its fog, then templates and pings. */
    const still = (r: Renderer): HTMLCanvasElement => {
      const out = r.snapshot();
      out.getContext('2d')?.drawImage(overlay, 0, 0, out.width, out.height);
      return out;
    };

    /** The transition over everything: the still fading, black coming or going. Done: nothing. */
    const drawCut = (now: number, s: { width: number; height: number }) => {
      if (!cut) return;
      const g = cutCanvas.getContext('2d');
      const p = (now - cut.start) / cut.ms;
      // Done: nothing over the view (after "out" the view is hidden on the black background).
      if (!g || p >= 1) {
        cut = null;
        cutCanvas.style.visibility = 'hidden';
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      if (cutCanvas.width !== Math.round(s.width * dpr) || cutCanvas.height !== Math.round(s.height * dpr)) {
        cutCanvas.width = Math.round(s.width * dpr);
        cutCanvas.height = Math.round(s.height * dpr);
      }
      const look = transitionLook(cut.play, p);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, cutCanvas.width, cutCanvas.height);
      if (cut.still && look.old > 0) {
        g.globalAlpha = look.old;
        g.drawImage(cut.still, 0, 0, cutCanvas.width, cutCanvas.height);
      }
      if (look.black > 0) {
        g.globalAlpha = look.black;
        g.fillStyle = '#000';
        g.fillRect(0, 0, cutCanvas.width, cutCanvas.height);
      }
      g.globalAlpha = 1;
      cutCanvas.style.visibility = 'visible';
    };

    /** The check square (DC-054): a light square in the middle, `side` display pixels wide; null: none. */
    const drawCheck = (f: PlayerFrame | null, s: { width: number; height: number }) => {
      const side = f?.checkSquarePx ?? null;
      const g = checkCanvas.getContext('2d');
      if (side === null || !f || !g) {
        checkCanvas.style.visibility = 'hidden';
        return;
      }
      const dpr = window.devicePixelRatio || 1;
      if (checkCanvas.width !== Math.round(s.width * dpr) || checkCanvas.height !== Math.round(s.height * dpr)) {
        checkCanvas.width = Math.round(s.width * dpr);
        checkCanvas.height = Math.round(s.height * dpr);
      }
      // Laid out like the map: display pixels to this view's pixels.
      const fit = Math.min(s.width / f.display.widthPx, s.height / f.display.heightPx) * dpr;
      const px = side * fit;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, checkCanvas.width, checkCanvas.height);
      g.fillStyle = '#d9d9d9';
      g.fillRect(Math.round((checkCanvas.width - px) / 2), Math.round((checkCanvas.height - px) / 2), Math.round(px), Math.round(px));
      checkCanvas.style.visibility = 'visible';
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const r = renderer;
      // Not shown (a preview in a panel put away): nothing to draw, and no frame asked for.
      if (root.checkVisibility?.() === false) return;
      const latest = source.current();
      const now = Date.now();
      // Black at once, a transition and the check square included.
      const dark = () => {
        drawCheck(null, size());
        blank();
        // Whatever comes next is set whole.
        applied.clear();
        cut = null;
        cutCanvas.style.visibility = 'hidden';
        lastCut = -1;
      };
      // No fresh frame, or one that could not be applied.
      if (!r || !latest || now - latest.freshAt > MAX_FRAME_AGE_MS || latest.frame.seq === failedSeq) {
        dark();
        return;
      }
      const f = latest.frame;
      try {
        show(r, f, now, now - latest.receivedAt);
      } catch (error) {
        // Part of the frame may be applied (a new map under the fog before): nothing of it shows.
        failedSeq = f.seq;
        dark();
        console.error('The table could not show a frame.', error);
      }
    };

    /** Applies and draws a fresh frame; throws when a step fails (the caller goes black). */
    const show = (r: Renderer, f: PlayerFrame, now: number, age: number) => {
      const s = size();
      drawCheck(f, s);
      // A new change of picture (E-38): the still of what is shown now, before the new frame is drawn.
      const newCut = f.cut.n !== lastCut;
      if (newCut) {
        const first = lastCut === -1;
        lastCut = f.cut.n;
        const timed = !first && f.cut.play !== 'cut' && f.cut.ms > 0;
        const shown = host.style.visibility === 'visible';
        cut = timed ? { play: f.cut.play, ms: f.cut.ms, start: now, still: shown && f.cut.play !== 'in' ? still(r) : null } : null;
      }
      if (f.blackout) {
        blank();
        drawCut(now, s);
        return;
      }
      r.resize(s);
      // The frame is laid out for the TV's physical resolution; this view may be smaller.
      // CSS pixels per physical TV pixel; on the TV itself this is 1 / devicePixelRatio.
      const fit = Math.min(s.width / f.display.widthPx, s.height / f.display.heightPx);
      const camera = { centerX: f.center.x, centerY: f.center.y, zoom: f.zoom * fit, rotation: f.rotation };
      if (f.seq !== lastSeq || picturesLoaded) {
        // A picture that came (a door's, a roof's texture): everything is set again with it.
        if (picturesLoaded) applied.clear();
        picturesLoaded = false;
        const cell = f.map.grid.cellWidth;
        // A map built with the tools has no picture of its own: its size comes with the frame.
        r.setMapSize({ width: f.map.widthPx, height: f.map.heightPx });
        // What covers first (DC-166): if it fails, nothing of the new frame is there yet.
        const look = lookFromWire(f.fog.look);
        // Another scene's fog comes at once, never grown out of the fog before (DC-105).
        if (changed('fog', [f.fog.open, f.fog.look, f.fog.effect, f.fog.quick, cell, f.map.seedKey, f.cut.n]))
          r.setFog(f.fog.open, fogOptions({ look, cellSizePx: cell, seedKey: f.map.seedKey, effect: f.fog.effect, opacity: 1, quick: f.fog.quick, jump: newCut }));
        if (changed('memory', [f.fog.clear, f.fog.memoryOpacity, look.softEdges, cell])) r.setMemory(f.fog.clear, { opacity: f.fog.memoryOpacity, softEdge: look.softEdges ? cell * 0.25 : 0 });
        if (changed('light', [f.lighting, cell])) r.setLighting(f.lighting.darkness > 0 || f.lighting.glows.length ? { ...f.lighting, softEdge: cell * 0.35 } : null);
        void map?.set(f.map.imageUrl, f.map.isVideo);
        showPicture(r, f.map.pictureUrl);
        showBelow(r, f.map.below, !!f.map.imageUrl || f.map.isVideo);
        if (changed('cutouts', f.map.cutouts)) r.setCutouts(f.map.cutouts);
        // What of the storey below shows through the holes (DC-179): its assets and doors.
        if (changed('below', [f.map.below?.assets, f.map.below?.openings])) r.setBelowExtras((f.map.below?.assets ?? []).map((a, i) => ({ ...a, id: `below-${i}` })), doorPictures(f, f.map.below?.openings ?? []));
        if (changed('cuts', f.pictureCuts)) r.setPictureCuts(f.pictureCuts);
        if (changed('doors', f.openings)) r.setWalls([], doorPictures(f));
        if (changed('roofs', [f.roofs, f.sun, cell])) r.setRoofs(roofShapes(f));
        if (changed('grid', [f.map.showGrid, f.map.grid])) r.setGrid(f.map.showGrid && f.map.grid.type === 'square' ? { cellSizePx: cell, offsetXPx: f.map.grid.originX, offsetYPx: f.map.grid.originY, color: '#000000', alpha: 0.35 } : null);
        if (changed('assets', f.assets)) r.setAssets(f.assets.map((a, i) => ({ ...a, id: `asset-${i}` })));
        if (changed('tokens', [f.tokens, cell])) r.setTokens(f.tokens.map((t): TokenShape => ({ id: t.id, name: t.label, x: t.x - (t.size * cell) / 2, y: t.y - (t.size * cell) / 2, width: t.size * cell, height: t.size * cell, color: t.ringColor, active: t.active, image: t.image, above: t.above })), { glide: tokenGlideMs(f.map.grid, shownTokens, f.tokens) });
        shownTokens = f.tokens;
        // Applied whole: only now it counts as shown.
        lastSeq = f.seq;
      }
      r.setCamera(camera);
      // Drawn in this animation frame, not the next: the TV is a frame closer to the DM's hand.
      r.flush();
      drawOverlay(overlay, f, camera, s, age);
      // A frame the renderer could not draw stays hidden until it draws again.
      host.style.visibility = r.drawFailed() ? 'hidden' : 'visible';
      showHandout(r.drawFailed() ? null : f.handout);
      drawCut(now, s);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      map?.dispose();
      renderer?.destroy();
      gl.remove();
    };
  }, [source]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', background: '#000', overflow: 'hidden' }}>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0, visibility: 'hidden' }}>
        <div ref={glRef} style={{ position: 'absolute', inset: 0 }} />
        <canvas ref={overlayRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
      </div>
      {/* The handout the DM shows (DC-059): over the map, under a change of picture. */}
      {handout && (
        <div style={{ position: 'absolute', inset: 0 }}>
          <HandoutView image={handout.imageUrl} look={handout.look} />
        </div>
      )}
      <canvas ref={cutRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', visibility: 'hidden' }} />
      <canvas ref={checkRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', visibility: 'hidden' }} />
    </div>
  );
}

function tracePolygons(g: CanvasRenderingContext2D, polys: readonly Polygon[]): void {
  g.beginPath();
  for (const p of polys) {
    for (const ring of [p.outer, ...p.holes]) {
      ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
    }
  }
}

/** Templates (clipped to what players may see) and pings (on top, the DM points somewhere). */
function drawOverlay(c: HTMLCanvasElement, f: PlayerFrame, cam: { centerX: number; centerY: number; zoom: number; rotation: number }, s: { width: number; height: number }, elapsed: number): void {
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(s.width * dpr) || c.height !== Math.round(s.height * dpr)) {
    c.width = Math.round(s.width * dpr);
    c.height = Math.round(s.height * dpr);
  }
  const g = c.getContext('2d');
  if (!g) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  if (f.templates.length === 0 && f.pings.length === 0) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.translate(s.width / 2, s.height / 2);
  g.rotate((cam.rotation * Math.PI) / 180);
  g.scale(cam.zoom, cam.zoom);
  g.translate(-cam.centerX, -cam.centerY);
  if (f.templates.length) {
    g.save();
    tracePolygons(g, f.fog.open);
    g.clip('nonzero');
    for (const t of f.templates) {
      const p = templatePath(t, f.map.grid);
      g.fillStyle = withAlpha(t.color, 0.22);
      g.strokeStyle = withAlpha(t.color, 0.95);
      g.lineWidth = 3 / cam.zoom;
      g.beginPath();
      if (p.kind === 'circle') g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      else {
        p.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
      }
      g.fill();
      g.stroke();
    }
    g.restore();
  }
  for (const p of f.pings) {
    const k = (p.age + elapsed) / 1600;
    if (k > 1) continue;
    for (let i = 0; i < 3; i++) {
      const kk = (k * 1.4 + i * 0.18) % 1;
      g.strokeStyle = `rgba(226,160,60,${1 - kk})`;
      g.lineWidth = 4 / cam.zoom;
      g.beginPath();
      g.arc(p.x, p.y, 14 + kk * 110, 0, Math.PI * 2);
      g.stroke();
    }
  }
}

function withAlpha(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `rgba(${parseInt(m[1]!, 16)},${parseInt(m[2]!, 16)},${parseInt(m[3]!, 16)},${a})` : `rgba(255,255,255,${a})`;
}
