import { describe, expect, it } from 'vitest';
import { frameDelay, HEARTBEAT_MS, MIN_FRAME_GAP_MS } from './framePacing';

describe('frames after a change (DC-181)', () => {
  it('goes out at once when the last one is a while ago', () => {
    expect(frameDelay(1000, 900, 1)).toBe(0);
  });

  it('keeps one display picture between frames', () => {
    expect(frameDelay(1000, 995, 1)).toBe(MIN_FRAME_GAP_MS - 5);
  });

  it('leaves a slow frame as much time again, never more than the heartbeat', () => {
    expect(frameDelay(1000, 1000, 20)).toBe(40);
    expect(frameDelay(1000, 1000, 400)).toBe(HEARTBEAT_MS);
  });

  it('does not wait longer than the gap when the clock was set back', () => {
    expect(frameDelay(1000, 900_000, 1)).toBe(MIN_FRAME_GAP_MS);
  });
});
