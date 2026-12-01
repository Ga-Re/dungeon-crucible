import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPlayerFrame, MAX_FRAME_AGE_MS, type PlayerFrame } from '../core/projection';
import { visiblePolygons, updateVision } from '../core/vision';
import { createSampleScene } from '../sample/crypt';
import { TableApp } from './TableApp';
import { TableView, type FrameSource } from './TableView';

/**
 * The table window fails closed (DC-166): without a fresh, valid frame – or with one that cannot be
 * applied or drawn – the view is hidden on black. The renderer is a stand-in (jsdom has no WebGL).
 */
const calls: string[] = [];
let throwIn: string | null = null;
let drawFailed = false;
let received: ((data: unknown) => void) | null = null;

vi.mock('../render/pixi/renderer', async (original) => ({
  ...(await original<typeof import('../render/pixi/renderer')>()),
  createRenderer: async () =>
    new Proxy(
      {},
      {
        get: (_t, name: string) => {
          if (name === 'then') return undefined;
          if (name === 'drawFailed') return () => drawFailed;
          if (name === 'snapshot') return () => document.createElement('canvas');
          return () => {
            calls.push(name);
            if (name === throwIn) throw new Error(`${name} failed`);
          };
        },
      },
    ),
}));
vi.mock('../render/mapBinding', () => ({
  bindMap: () => ({
    set: async () => {
      calls.push('map.set');
    },
    dispose: () => {},
  }),
}));
vi.mock('../platform/bridge', () => ({
  onFrame: async (cb: (data: unknown) => void) => {
    received = cb;
    return () => {};
  },
}));

function frame(seq: number): PlayerFrame {
  const scene = createSampleScene();
  return buildPlayerFrame(scene, {
    seq, now: Date.now(), showGrid: true, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: visiblePolygons(updateVision(scene)), quick: false, activeTokenId: null, seedKey: 'builtin:crypt', lights: [],
    look: { softEdges: true, fadeSeconds: 0.65, quality: 'medium', edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' },
  });
}

/** Runs the animation frames due, the renderer's start included. */
async function frames(n = 3): Promise<void> {
  for (let i = 0; i < n; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(20)));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'Date', 'performance'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  calls.length = 0;
  throwIn = null;
  drawFailed = false;
  received = null;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function shown(source: FrameSource) {
  const { container } = render(<TableView source={source} />);
  return { host: () => container.firstElementChild!.firstElementChild as HTMLElement };
}

describe('TableView', () => {
  it('is black without a frame and shows a fresh one', async () => {
    let latest: ReturnType<FrameSource['current']> = null;
    const view = shown({ current: () => latest });
    await frames();
    expect(view.host().style.visibility).toBe('hidden');
    latest = { frame: frame(1), receivedAt: Date.now() };
    await frames();
    expect(view.host().style.visibility).toBe('visible');
  });

  it('goes black when no frame arrived for too long (heartbeat)', async () => {
    const latest = { frame: frame(1), receivedAt: Date.now() };
    const view = shown({ current: () => latest });
    await frames();
    expect(view.host().style.visibility).toBe('visible');
    await act(async () => void (await vi.advanceTimersByTimeAsync(MAX_FRAME_AGE_MS + 50)));
    expect(view.host().style.visibility).toBe('hidden');
  });

  it('goes black on a blackout frame', async () => {
    const latest = { frame: { ...frame(1), blackout: true }, receivedAt: Date.now() };
    const view = shown({ current: () => latest });
    await frames();
    expect(view.host().style.visibility).toBe('hidden');
  });

  it('sets the fog before the map, assets and tokens', async () => {
    const latest = { frame: frame(1), receivedAt: Date.now() };
    shown({ current: () => latest });
    await frames();
    const at = (name: string) => calls.indexOf(name);
    expect(at('setFog')).toBeGreaterThanOrEqual(0);
    for (const later of ['map.set', 'setAssets', 'setTokens', 'setWalls']) expect(at('setFog')).toBeLessThan(at(later));
  });

  it.each(['setFog', 'setMemory', 'setLighting', 'setTokens', 'setCamera'])('goes black when %s fails, until another frame works', async (step) => {
    let latest = { frame: frame(1), receivedAt: Date.now() };
    const view = shown({ current: () => latest });
    await frames();
    expect(view.host().style.visibility).toBe('visible');
    throwIn = step;
    latest = { frame: frame(2), receivedAt: Date.now() };
    await frames();
    expect(view.host().style.visibility).toBe('hidden');
    // The same frame is not tried again: it stays black also once the step would work.
    throwIn = null;
    const tried = calls.length;
    await frames();
    expect(view.host().style.visibility).toBe('hidden');
    expect(calls.length).toBe(tried);
    latest = { frame: frame(3), receivedAt: Date.now() };
    await frames();
    expect(view.host().style.visibility).toBe('visible');
    // Applied whole again: nothing of the failed frame is kept.
    expect(calls.slice(tried)).toEqual(expect.arrayContaining(['setFog', 'setTokens', 'map.set']));
  });

  it('stays hidden while the renderer cannot draw', async () => {
    const latest = { frame: frame(1), receivedAt: Date.now() };
    const view = shown({ current: () => latest });
    drawFailed = true;
    await frames();
    expect(view.host().style.visibility).toBe('hidden');
    drawFailed = false;
    await frames();
    expect(view.host().style.visibility).toBe('visible');
  });
});

describe('TableApp', () => {
  const tableHost = (container: HTMLElement) => container.firstElementChild!.firstElementChild!.firstElementChild as HTMLElement;

  it('drops the picture at once on data that is no frame, and ignores a frame out of order', async () => {
    const { container } = render(<TableApp />);
    await frames();
    expect(tableHost(container).style.visibility).toBe('hidden');
    received!(frame(5));
    await frames();
    expect(tableHost(container).style.visibility).toBe('visible');
    // An older frame is not shown; the picture stays.
    const before = calls.length;
    received!(frame(4));
    await frames();
    expect(tableHost(container).style.visibility).toBe('visible');
    expect(calls.slice(before)).not.toContain('setFog');
    received!({ ...frame(6), tokens: 'all of them' });
    await frames();
    expect(tableHost(container).style.visibility).toBe('hidden');
    received!({ ...frame(7), hiddenNotes: 'unknown fields do not show' });
    await frames();
    expect(tableHost(container).style.visibility).toBe('visible');
  });
});
