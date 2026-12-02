/**
 * Table window. Shows only validated PlayerFrames; everything else is black.
 * This module must not import DM-side state (src/app/store.ts and friends).
 */
import { useMemo } from 'react';
import { createFrameReceiver } from '../core/frameWire';
import { isFrameBeat, type PlayerFrame } from '../core/projection';
import { onFrame } from '../platform/bridge';
import { TableView, type FrameSource } from './TableView';

export function TableApp() {
  const source = useMemo<FrameSource>(() => {
    let latest: { frame: PlayerFrame; receivedAt: number; freshAt: number } | null = null;
    let lastSeq = -1;
    const receiver = createFrameReceiver();
    void onFrame((data) => {
      const now = Date.now();
      // The heartbeat between frames: the frame shown is still the one. For any other frame it counts for nothing.
      if (isFrameBeat(data)) {
        if (latest && data.beat === lastSeq) latest.freshAt = now;
        return;
      }
      const r = receiver.receive(data, now, lastSeq);
      if (r.ok) {
        latest = { frame: r.frame, receivedAt: now, freshAt: now };
        lastSeq = r.frame.seq;
      } else if (r.reason === 'invalid-frame') {
        // Unknown or broken data: drop the picture at once.
        latest = null;
        receiver.forget();
      }
    });
    return { current: () => latest };
  }, []);
  return (
    <div style={{ position: 'fixed', inset: 0, cursor: 'none' }}>
      <TableView source={source} />
    </div>
  );
}
