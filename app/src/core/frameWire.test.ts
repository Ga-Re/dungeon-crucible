import { describe, expect, it } from 'vitest';
import { createFrameReceiver, packFrame } from './frameWire';
import { polygonKey } from './poly/key';
import type { Polygon } from './poly/types';
import { buildPlayerFrame, type PlayerFrame } from './projection';
import { litSources, updateVision, visiblePolygons } from './vision';
import { createSampleScene } from '../sample/crypt';

const circle = (cx: number, cy: number, r: number, n = 60): Polygon => ({ outer: Array.from({ length: n }, (_, i): [number, number] => [cx + Math.cos((i / n) * 6.283) * r, cy + Math.sin((i / n) * 6.283) * r]), holes: [] });

/** A frame of the dark sample scene with a large explored area; `dx` moves a figure (its sight and light change). */
function frame(seq: number, dx = 0, explored: Polygon = circle(500, 500, 400, 400)): PlayerFrame {
  const scene = createSampleScene();
  scene.ambient = 'dark';
  scene.fog = { revealed: scene.fog.revealed, remembered: [explored] };
  const pc = scene.tokens.find((t) => t.kind === 'pc')!;
  pc.x += dx;
  pc.lightFt = 20;
  return buildPlayerFrame(scene, {
    seq, now: 1000, showGrid: true, memoryOpacity: 0.6, movementLocked: false, zoom: 1, visible: visiblePolygons(updateVision(scene)), quick: true, activeTokenId: null, seedKey: 'x', lights: litSources(scene),
    look: { softEdges: true, fadeSeconds: 0.65, quality: 'medium', edge: 1.2, motion: 1, speed: 5, coverFrom: 'middle' },
  });
}

/** As a message arrives: a copy with nothing shared. */
const sent = (wire: unknown) => structuredClone(wire);
const size = (x: unknown) => JSON.stringify(x).length;

describe('frames on their way to the table (DC-185)', () => {
  it('a whole frame arrives as it was built', () => {
    const f = frame(1);
    const { wire, known } = packFrame(f, new Set());
    expect(wire).toEqual(f);
    expect(known.size).toBeGreaterThan(0);
    const r = createFrameReceiver().receive(sent(wire), 1000, 0);
    expect(r.ok && r.frame).toEqual(f);
    // Packing leaves the frame as it is.
    expect(f.fog.open.every((p) => typeof p === 'object')).toBe(true);
  });

  it('the next frame names the areas the table has by key, is much smaller, and arrives whole – the kept areas the very same objects', () => {
    const explored = circle(500, 500, 400, 400);
    const receiver = createFrameReceiver();
    const first = packFrame(frame(1, 0, explored), new Set());
    const a = receiver.receive(sent(first.wire), 1000, 0);
    const f2 = frame(2, 12, explored);
    const second = packFrame(f2, first.known);
    expect(size(second.wire)).toBeLessThan(size(f2) / 2);
    const b = receiver.receive(sent(second.wire), 1000, 1);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(b.frame).toEqual(f2);
    const key = polygonKey(explored);
    const kept = (f: PlayerFrame) => f.fog.open.find((p) => polygonKey(p) === key);
    expect(kept(b.frame)).toBe(kept(a.frame));
  });

  it('a frame naming an area the table does not have is not shown; the whole frame puts it right', () => {
    const receiver = createFrameReceiver();
    const first = packFrame(frame(1), new Set());
    const f2 = frame(2, 12);
    // The table never got the first frame.
    const lost = receiver.receive(sent(packFrame(f2, first.known).wire), 1000, 0);
    expect(lost).toEqual({ ok: false, reason: 'unknown-area' });
    const whole = receiver.receive(sent(packFrame(frame(3, 12), new Set()).wire), 1000, 0);
    expect(whole.ok).toBe(true);
  });

  it('what the table knows is what the last frame held: an area gone from it must come whole again', () => {
    const receiver = createFrameReceiver();
    const big = circle(500, 500, 400, 400);
    const first = packFrame(frame(1, 0, big), new Set());
    receiver.receive(sent(first.wire), 1000, 0);
    const second = packFrame(frame(2, 0, circle(100, 100, 50, 80)), first.known);
    expect(receiver.receive(sent(second.wire), 1000, 1).ok).toBe(true);
    expect(second.known.has(polygonKey(big))).toBe(false);
    // Named all the same (a sender gone wrong): unknown.
    const third = packFrame(frame(3, 0, big), first.known);
    expect(receiver.receive(sent(third.wire), 1000, 2)).toEqual({ ok: false, reason: 'unknown-area' });
  });

  it('rejects what is no frame, a broken area, an old or stale frame – and a key never stands for anything but what arrived under it', () => {
    const receiver = createFrameReceiver();
    const f = frame(5);
    expect(receiver.receive(null, 1000, 0)).toEqual({ ok: false, reason: 'invalid-frame' });
    expect(receiver.receive({ ...f, fog: undefined }, 1000, 0)).toEqual({ ok: false, reason: 'invalid-frame' });
    expect(receiver.receive({ ...f, tokens: 'all' }, 1000, 0)).toEqual({ ok: false, reason: 'invalid-frame' });
    expect(receiver.receive({ ...f, fog: { ...f.fog, open: [{ outer: [[0, 0], [1, 'x'], [2, 2]], holes: [] }] } }, 1000, 0)).toEqual({ ok: false, reason: 'invalid-frame' });
    expect(receiver.receive({ ...f, fog: { ...f.fog, open: 'everything' } }, 1000, 0)).toEqual({ ok: false, reason: 'invalid-frame' });
    expect(receiver.receive(sent(f), 1000, 5)).toEqual({ ok: false, reason: 'out-of-order' });
    expect(receiver.receive(sent(f), 1000 + 60_000, 0)).toEqual({ ok: false, reason: 'stale' });
    expect(receiver.receive(sent(f), 1000, 0).ok).toBe(true);
    receiver.forget();
    const known = packFrame(f, new Set()).known;
    expect(receiver.receive(sent(packFrame({ ...f, seq: 6 }, known).wire), 1000, 5)).toEqual({ ok: false, reason: 'unknown-area' });
  });
});
