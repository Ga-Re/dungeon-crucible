import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HEARTBEAT_MS } from '../core/framePacing';

const sent: unknown[] = [];
vi.mock('../platform/bridge', async (original) => ({
  ...(await original<typeof import('../platform/bridge')>()),
  sendFrame: async (frame: unknown) => void sent.push(frame),
  onTableReady: () => () => {},
  onTableClosed: () => () => {},
  onMonitorsChanged: () => () => {},
  listMonitors: async () => [],
  openTableWindow: async () => {},
  closeTableWindow: async () => {},
  moveTableToMonitor: async () => {},
}));

import { emit, moveToken, state } from './store';
import { RESEND_MS, startFrameLoop, wantFrame } from './tableOutput';

const isBeat = (x: unknown) => typeof (x as { beat?: number }).beat === 'number';

describe('frames for the table', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
    sent.length = 0;
  });
  afterEach(() => vi.useRealTimers());

  it('builds none while nobody shows them; sends frames after changes and heartbeats between', () => {
    vi.setSystemTime(100_000);
    startFrameLoop();
    state.tableOpen = false;
    emit();
    vi.advanceTimersByTime(HEARTBEAT_MS * 3);
    expect(state.frame).toBeNull();
    const frame = wantFrame();
    expect(frame).not.toBeNull();
    expect(state.frame).toBe(frame);
    expect(sent).toEqual([]);
    // No longer asked for: none is kept.
    vi.advanceTimersByTime(2000);
    expect(state.frame).toBeNull();

    // The table opens: a frame after a change, heartbeats while nothing changes, the whole frame again in time.
    state.tableOpen = true;
    emit();
    vi.advanceTimersByTime(HEARTBEAT_MS);
    const frames = () => sent.filter((x) => !isBeat(x)) as { seq: number }[];
    expect(frames().length).toBeGreaterThanOrEqual(1);
    const first = frames().length;
    sent.length = 0;
    vi.advanceTimersByTime(HEARTBEAT_MS * 5);
    expect(sent.length).toBeGreaterThanOrEqual(4);
    expect(sent.every(isBeat)).toBe(true);
    expect((sent[0] as { beat: number }).beat).toBe(state.frame!.seq);
    // A figure moved: a frame, at once.
    const t = state.scene.tokens.find((x) => x.kind === 'pc')!;
    sent.length = 0;
    moveToken(t.id, { x: t.x + 10, y: t.y }, false);
    vi.advanceTimersByTime(HEARTBEAT_MS);
    expect(frames().length).toBe(1);
    // Nothing changes: still the whole frame again before the table would go black.
    sent.length = 0;
    vi.advanceTimersByTime(RESEND_MS + HEARTBEAT_MS);
    expect(frames().length).toBe(1);
    expect(first).toBeGreaterThan(0);
    state.tableOpen = false;
  });
});
