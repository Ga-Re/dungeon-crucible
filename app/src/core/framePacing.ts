/**
 * When the next frame for the TV may go out after a change (DC-181): at once, but no more often than
 * the display draws, and a frame that is slow to build leaves the DM window at least as much time
 * again. Without changes a frame still goes out every `HEARTBEAT_MS` (the table's freshness check).
 */

/** A frame goes out at least this often, changed or not. */
export const HEARTBEAT_MS = 100;
/** Frames after changes are at least this far apart: one picture of a 60 Hz display. */
export const MIN_FRAME_GAP_MS = 16;

/** How long (ms) to wait before the frame for a change at `now`; `costMs`: what the last frame took to build. */
export function frameDelay(now: number, lastSentAt: number, costMs: number): number {
  const gap = Math.min(HEARTBEAT_MS, Math.max(MIN_FRAME_GAP_MS, costMs * 2));
  // Never longer than the gap: a clock set back must not hold frames up.
  return Math.min(gap, Math.max(0, lastSentAt + gap - now));
}
