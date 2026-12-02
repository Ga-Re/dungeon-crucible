// Renderer benchmark, ported from Dungeon-Manager (T-105d, ARCHITECTURE §11): the real renderer
// draws the benchmark scene – a 4K video map, soft fog with holes, 20 tokens, a camera that never
// stands still – in the table window on the TV, while the DM window is open. Developer tool: its
// text is English on purpose.
//
// Dungeon Crucible addition: the fog is drawn as living fog at the device's default quality
// (Mittel) unless VITE_BENCH_QUALITY says "off" (Dungeon-Manager's still soft fog) or "high".
//
// What is measured: the intervals between animation frames (requestAnimationFrame cadence), not
// GPU completion; and the video's dropped frames.
import { assetUrlFor } from '../platform/asset-url';
import { createRenderer, type FogOptions } from '../render/pixi/renderer';
import type { Size } from '../render/pixi/camera';
import { createMapVideo, loadImageOnce } from '../render/mapImages';
import { fitCamera } from '../render/pixi/camera';
import { benchDrag, DRAG_EXPLORE_STEPS, DRAG_EXPLORE_STRIDE } from './bench-drag';
import { BENCH_CELL, BENCH_MAP, BENCH_SOFT_EDGE, benchCamera, benchFog, benchTokens } from './bench-scene';
import { MAX_MISSED_PERCENT, TARGET_FPS, summarize, verdict, type FrameStats } from './frame-stats';
import { checkMasks } from './mask-check';

const WARM_UP_MS = 5_000;
const MEASURE_MS = Number(import.meta.env.VITE_BENCH_SECONDS ?? '30') * 1000;
const REFRESH_SAMPLE_MS = 2_000;
/** How long the dragged figure is measured (DC-183); 0 leaves it out. */
const DRAG_MS = Number(import.meta.env.VITE_BENCH_DRAG_SECONDS ?? '15') * 1000;
/** The figure is put down every this many steps (1.5 s at 60 steps a second): drags are short, what was seen on the way joins the explored map. */
const DRAG_PUT_EVERY = 90;
/** Whether the drag is measured part by part as well: when the budget is missed (`auto`), `always` or `never`. */
const DRAG_PARTS = (import.meta.env.VITE_BENCH_DRAG_PARTS ?? 'auto') as 'auto' | 'always' | 'never';
const DRAG_PART_MS = 4_000;
const STABLE_MS = 1_500;
/** Absolute path of the 4K video map inside the root folder's library (served through the dc-asset protocol). */
const VIDEO_PATH: string = import.meta.env.VITE_BENCH_VIDEO ?? '';
/** Absolute path of a storey picture (DC-152, e.g. a large `<map>.data/eg.render.webp`) drawn over the video; none: without. */
const PICTURE_PATH: string = import.meta.env.VITE_BENCH_PICTURE ?? '';
const QUALITY = (import.meta.env.VITE_BENCH_QUALITY ?? 'medium') as 'off' | 'medium' | 'high';
const TARGET_BACKING = { width: 3840, height: 2160 };
const MISSED_LISTED = 50;

const report = document.querySelector<HTMLPreElement>('#report');
const stage = document.querySelector<HTMLDivElement>('#stage');
const say = (text: string) => {
  if (report) report.textContent = text;
};

const viewSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight });
const describeWindow = () => `${window.innerWidth}×${window.innerHeight}@${window.devicePixelRatio}`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until the table window is visible and its size has settled on the TV. */
async function waitForStableWindow() {
  let last = '';
  let stableSince = performance.now();
  for (;;) {
    const current = describeWindow();
    if (current !== last) {
      last = current;
      stableSince = performance.now();
    }
    if (document.visibilityState === 'visible' && performance.now() - stableSince > STABLE_MS) return;
    await sleep(100);
  }
}

function recordFrames(ms: number, onFrame: (elapsed: number) => void = () => undefined): Promise<{ intervals: number[]; at: number[] }> {
  return new Promise((resolve) => {
    const intervals: number[] = [];
    const at: number[] = [];
    let start: number | null = null;
    let last: number | null = null;
    const step = (now: number) => {
      start ??= now;
      if (last !== null) {
        intervals.push(now - last);
        at.push(now - start);
      }
      last = now;
      // Asked for before the work, as the app's views do: this step then runs before the renderer's
      // own animation frame, and a step that draws at once (`flush`) draws once – not once more for
      // the frame the renderer had asked for.
      const more = now - start < ms;
      if (more) requestAnimationFrame(step);
      onFrame(now - start);
      if (!more) resolve({ intervals, at });
    };
    requestAnimationFrame(step);
  });
}

const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 16.7;

function describeGpu(canvas: HTMLCanvasElement): string {
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) return 'unknown';
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

interface BenchReport {
  readonly date: string;
  readonly userAgent: string;
  readonly gpu: string;
  readonly window: string;
  readonly canvas: string;
  readonly refreshHz: number;
  readonly measureSeconds: number;
  readonly scene: string;
  readonly fog: string;
  readonly video: string;
  /** The storey picture over the video (DC-152), if any. */
  readonly picture: string;
  /** The fog masks from this graphics card against the reference (DC-182). */
  readonly masks: string;
  readonly frames: FrameStats;
  /** A figure dragged across a widely explored map (DC-183); null: left out. */
  readonly drag: DragReport | null;
  readonly missedAtMs: readonly number[];
  readonly droppedVideoFrames: number | null;
  readonly warnings: readonly string[];
  readonly verdict: string;
}

/** What a dragged figure costs (DC-183), per step: one animation frame. */
interface DragReport {
  readonly steps: number;
  readonly walls: number;
  /** Corners of the explored area at the end. */
  readonly fogVertices: number;
  /** Sight, light and what is remembered (the DM's window), ms. */
  readonly sightMs: FrameStats;
  /** Fog, memory, light and the figure set and drawn (each window), ms. */
  readonly drawMs: FrameStats;
  readonly frames: FrameStats;
  /** The same drag with only some parts set (when asked for or the budget is missed). */
  readonly parts: readonly DragPart[];
  readonly verdict: string;
}

/** One part of the drag on its own: the frame rate with only it set, and what a step takes. */
interface DragPart {
  readonly name: string;
  readonly fps: number;
  readonly missedPercent: number;
  /** Setting and drawing, as the page sees it (ms, median). */
  readonly setMs: number;
  /** The whole step – sight, setting, drawing – until the graphics card is done (ms, median); null: not measurable. */
  readonly stepWithGpuMs: number | null;
}

/**
 * Drags a character across a widely explored map: with every animation frame its sight is worked
 * out and remembered, and fog, memory, light and the figure are set and drawn – as the DM's window
 * and the TV do while a figure moves, here in one window.
 */
async function measureDrag(renderer: Awaited<ReturnType<typeof createRenderer>>, fog: FogOptions, refreshMs: number): Promise<DragReport> {
  const drag = benchDrag();
  const cell = BENCH_CELL;
  for (let n = 0; n < DRAG_EXPLORE_STEPS; n += DRAG_EXPLORE_STRIDE) {
    drag.step(n, true);
    if (n % (DRAG_EXPLORE_STRIDE * 10) === 0) {
      say(`Dragged figure: exploring the map first (${Math.round((n / DRAG_EXPLORE_STEPS) * 100)} %) …`);
      await sleep(0);
    }
  }
  say(`Dragged figure: measuring (${DRAG_MS / 1000} s) – don't touch the windows …`);
  // Without a video map the size comes from here.
  renderer.setMapSize(BENCH_MAP);
  renderer.setCamera(fitCamera(BENCH_MAP, viewSize(), 0));
  const sight: number[] = [];
  const draw: number[] = [];
  let n = DRAG_EXPLORE_STEPS;
  type Part = 'fog' | 'memory' | 'light' | 'token';
  /** One step of the drag: the figure moves (put down every so often, as drags are) and the parts named are set and drawn. */
  const stepWith = (parts: readonly Part[], look: FogOptions = fog) => {
    const t0 = performance.now();
    const step = drag.step(n, n % DRAG_PUT_EVERY === 0);
    n++;
    const t1 = performance.now();
    // As a change that follows a figure is shown (`fogOptions` with `quick`).
    if (parts.includes('fog')) renderer.setFog(step.open, { ...look, fade: 150, follow: true });
    if (parts.includes('memory')) renderer.setMemory(step.clear, { opacity: 0.6, softEdge: cell * 0.25 });
    if (parts.includes('light')) renderer.setLighting({ darkness: 0.45, lit: step.lights.flatMap((l) => l.area), glows: step.lights, softEdge: cell * 0.35 });
    if (parts.includes('token')) renderer.setTokens([{ id: 'bench-pc', name: 'Aria', x: step.token.x - cell / 2, y: step.token.y - cell / 2, width: cell, height: cell }]);
    renderer.flush();
    return { sight: t1 - t0, draw: performance.now() - t1 };
  };
  const ALL: readonly Part[] = ['fog', 'memory', 'light', 'token'];
  const { intervals } = await recordFrames(DRAG_MS, () => {
    const took = stepWith(ALL);
    sight.push(took.sight);
    draw.push(took.draw);
  });
  // Which part costs the frames (asked for, or when the budget is missed): the same drag with only
  // some parts set, each for a few seconds; and what the graphics card needs for a step, measured by
  // waiting for it (reading one pixel back) – that wait is not part of a normal frame.
  const threshold = refreshMs * 1.5;
  const frames = summarize(intervals, threshold);
  const parts: DragPart[] = [];
  if (DRAG_PARTS === 'always' || (DRAG_PARTS === 'auto' && frames.missedPercent > MAX_MISSED_PERCENT)) {
    const gl = canvasOf(renderer);
    const pixel = new Uint8Array(4);
    const variants: { name: string; parts: readonly Part[]; look?: FogOptions }[] = [
      { name: 'sight only, nothing set', parts: [] },
      { name: 'figure', parts: ['token'] },
      { name: 'fog', parts: ['fog'] },
      { name: 'fog without living fog', parts: ['fog'], look: { opacity: 1, softEdge: BENCH_SOFT_EDGE } },
      { name: 'memory', parts: ['memory'] },
      { name: 'light', parts: ['light'] },
      { name: 'all', parts: ALL },
    ];
    for (const v of variants) {
      say(`Dragged figure: which part costs – ${v.name} …`);
      const setMs: number[] = [];
      const run = await recordFrames(DRAG_PART_MS, () => void setMs.push(stepWith(v.parts, v.look).draw));
      const gpuMs: number[] = [];
      for (let i = 0; i < 40 && gl; i++) {
        await new Promise((next) => requestAnimationFrame(next));
        const t = performance.now();
        stepWith(v.parts, v.look);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        gpuMs.push(performance.now() - t);
      }
      const f = summarize(run.intervals, threshold);
      parts.push({ name: v.name, fps: f.averageFps, missedPercent: f.missedPercent, setMs: median(setMs), stepWithGpuMs: gpuMs.length ? median(gpuMs) : null });
    }
  }
  return {
    steps: sight.length,
    walls: drag.scene.walls.length,
    fogVertices: drag.vertices(),
    // Counted as missed: a step that alone takes longer than one refresh.
    sightMs: summarize(sight, refreshMs),
    drawMs: summarize(draw, refreshMs),
    frames,
    parts,
    verdict: verdict(frames, 1000 / refreshMs),
  };
}

/** The WebGL context the renderer draws with (the benchmark's own canvas). */
function canvasOf(_renderer: unknown): WebGL2RenderingContext | null {
  return document.querySelector<HTMLCanvasElement>('#stage canvas')?.getContext('webgl2') ?? null;
}

async function main() {
  if (!stage) throw new Error('#stage is missing in bench.html');
  say('Waiting for the table window to settle on the TV …');
  await waitForStableWindow();
  say("Measuring the display's refresh rate …");
  const refreshMs = median((await recordFrames(REFRESH_SAMPLE_MS)).intervals);
  const refreshHz = 1000 / refreshMs;

  const canvas = document.createElement('canvas');
  stage.appendChild(canvas);
  const renderer = await createRenderer({ canvas, size: viewSize(), resolution: window.devicePixelRatio });
  const onResize = () => renderer.resize(viewSize());
  window.addEventListener('resize', onResize);
  const cell = BENCH_CELL;
  const fog: FogOptions =
    QUALITY === 'off'
      ? { opacity: 1, softEdge: BENCH_SOFT_EDGE }
      : { opacity: 1, living: { quality: QUALITY, cellSizePx: cell, edge: 1.2, motion: 1, biome: 'nebel', strength: 1 } };
  // Fog first, then the map (ADR-0010: never a map without its fog).
  renderer.setFog(benchFog(), fog);
  renderer.setTokens(benchTokens());
  let video: HTMLVideoElement | null = null;
  let videoNote: string;
  try {
    if (!VIDEO_PATH) throw new Error('VITE_BENCH_VIDEO is not set');
    video = await createMapVideo(assetUrlFor(VIDEO_PATH));
    canvas.before(video);
    renderer.setVideo(video);
    videoNote = `${video.videoWidth}×${video.videoHeight} (${VIDEO_PATH})`;
  } catch (error) {
    videoNote = `none – ${VIDEO_PATH || '(no path)'} could not be played (${String(error)}); see README "Renderer benchmark"`;
  }
  let pictureNote = 'none';
  if (PICTURE_PATH) {
    try {
      const picture = await loadImageOnce(assetUrlFor(PICTURE_PATH));
      renderer.setPicture(picture);
      pictureNote = `${picture.naturalWidth}×${picture.naturalHeight} (${PICTURE_PATH})`;
    } catch (error) {
      pictureNote = `none – ${PICTURE_PATH} could not be loaded (${String(error)})`;
    }
  }

  const moveCamera = (elapsed: number) => {
    const size = viewSize();
    renderer.setCamera(benchCamera(elapsed, size));
  };
  say(`Warming up (${WARM_UP_MS / 1000} s) …`);
  await recordFrames(WARM_UP_MS, moveCamera);
  say(`Measuring (${MEASURE_MS / 1000} s) – don't touch the windows …`);
  const windowBefore = describeWindow();
  const before = video?.getVideoPlaybackQuality().droppedVideoFrames ?? null;
  const { intervals, at } = await recordFrames(MEASURE_MS, (elapsed) => moveCamera(WARM_UP_MS + elapsed));
  const after = video?.getVideoPlaybackQuality().droppedVideoFrames ?? null;
  const windowAfter = describeWindow();

  // A frame later than 1.5 refresh intervals missed at least one refresh.
  const threshold = refreshMs * 1.5;
  const frames = summarize(intervals, threshold);
  const warnings: string[] = [];
  const top = canvas;
  if (windowAfter !== windowBefore) warnings.push(`The window changed during the measurement (${windowBefore} → ${windowAfter}).`);
  if (top.width !== TARGET_BACKING.width || top.height !== TARGET_BACKING.height)
    warnings.push(`The picture is ${top.width}×${top.height}, not 3840×2160: the budget is for 4K.`);
  if (!video) warnings.push('No video map: only fog, tokens and camera were measured.');
  const result: BenchReport = {
    date: new Date().toISOString(),
    userAgent: navigator.userAgent,
    gpu: describeGpu(canvas),
    window: windowAfter,
    canvas: `${top.width}×${top.height}`,
    refreshHz,
    measureSeconds: MEASURE_MS / 1000,
    scene: 'video map',
    fog: QUALITY === 'off' ? 'soft edges (still)' : `living fog, quality ${QUALITY}`,
    video: videoNote,
    picture: pictureNote,
    masks: await checkMasks(),
    frames,
    drag: DRAG_MS > 0 ? await measureDrag(renderer, fog, refreshMs) : null,
    missedAtMs: at.filter((_, i) => (intervals[i] ?? 0) > threshold).slice(0, MISSED_LISTED).map((ms) => Math.round(ms)),
    droppedVideoFrames: before === null || after === null ? null : after - before,
    warnings,
    verdict: verdict(frames, refreshHz),
  };
  video?.pause();
  const dragged = result.drag;
  window.removeEventListener('resize', onResize);
  say(
    [
      `Budget: ${TARGET_FPS} FPS, at most ${MAX_MISSED_PERCENT} % missed refreshes`,
      `Verdict: ${result.verdict}`,
      ...warnings.map((w) => `Warning: ${w}`),
      `Display: ${refreshHz.toFixed(1)} Hz, window ${result.window}, picture ${result.canvas}`,
      `GPU: ${result.gpu}`,
      `Scene: ${result.scene}`,
      `Fog: ${result.fog}`,
      `Video map: ${result.video}`,
      `Fog masks: ${result.masks}`,
      `Frames: ${frames.frames} in ${result.measureSeconds} s, ${frames.averageFps.toFixed(1)} FPS average`,
      `Intervals ms: p50 ${frames.p50.toFixed(1)}, p95 ${frames.p95.toFixed(1)}, p99 ${frames.p99.toFixed(1)}, max ${frames.max.toFixed(1)}`,
      `Missed refreshes: ${frames.missed} (${frames.missedPercent.toFixed(2)} %)`,
      `Dropped video frames: ${result.droppedVideoFrames === null ? '–' : result.droppedVideoFrames}`,
      ...(dragged
        ? [
            `Dragged figure (${dragged.walls} walls, ${dragged.fogVertices} fog corners, ${dragged.steps} steps): ${dragged.verdict}`,
            `  Frames: ${dragged.frames.averageFps.toFixed(1)} FPS average, missed refreshes ${dragged.frames.missedPercent.toFixed(2)} %, max ${dragged.frames.max.toFixed(1)} ms`,
            `  Sight and memory ms: p50 ${dragged.sightMs.p50.toFixed(1)}, p95 ${dragged.sightMs.p95.toFixed(1)}, max ${dragged.sightMs.max.toFixed(1)}`,
            `  Fog, light and figure set and drawn ms: p50 ${dragged.drawMs.p50.toFixed(1)}, p95 ${dragged.drawMs.p95.toFixed(1)}, max ${dragged.drawMs.max.toFixed(1)}`,
            ...dragged.parts.map((p) => `  Only ${p.name}: ${p.fps.toFixed(1)} FPS, missed ${p.missedPercent.toFixed(1)} %, set ${p.setMs.toFixed(1)} ms, step with graphics card ${p.stepWithGpuMs === null ? '–' : `${p.stepWithGpuMs.toFixed(1)} ms`}`),
          ]
        : []),
      'Saved by the dev server in app/bench-results/.',
    ].join('\n'),
  );
  await fetch('/__bench/results', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(result) }).catch(() => undefined);
}

main().catch((error: unknown) => say(`The benchmark failed: ${String(error)}`));
