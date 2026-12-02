/**
 * Sends player frames to the table window: one right after every change (DC-181: a figure being
 * dragged moves on the TV without delay), paced by `frameDelay`, and one at least every
 * `HEARTBEAT_MS` so the table's freshness check (heartbeat) stays satisfied; when the DM app stalls
 * or closes, the table goes black on its own.
 */
import { closeTableWindow, listMonitors, moveTableToMonitor, onMonitorsChanged, onTableClosed, onTableReady, openTableWindow, sendFrame } from '../platform/bridge';
import { frameDelay, HEARTBEAT_MS } from '../core/framePacing';
import { emit, log, produceFrame, state, subscribe } from './store';

let timer: ReturnType<typeof setInterval> | null = null;
/** The frame waiting to go out after a change. */
let soon: ReturnType<typeof setTimeout> | null = null;
let lastSentAt = 0;
let lastCostMs = 0;
let producing = false;

/** Builds the frame as it is now (the DM's preview shows it too) and sends it to an open table. */
function frameNow(): void {
  if (soon) clearTimeout(soon);
  soon = null;
  const started = performance.now();
  producing = true;
  try {
    const frame = produceFrame(Date.now());
    if (state.tableOpen) send(frame);
  } finally {
    producing = false;
    lastCostMs = performance.now() - started;
    lastSentAt = Date.now();
  }
}

export function startFrameLoop(): void {
  if (timer) return;
  onTableReady(frameNow);
  onTableClosed(() => {
    state.tableOpen = false;
    emit();
  });
  onMonitorsChanged(() => void refreshMonitors());
  timer = setInterval(frameNow, HEARTBEAT_MS);
  // A change goes out without waiting for the heartbeat; several close together share a frame.
  // A change made while a frame is built is not answered with another one (no loop): the heartbeat carries it.
  subscribe(() => {
    if (soon || producing) return;
    soon = setTimeout(frameNow, frameDelay(Date.now(), lastSentAt, lastCostMs));
  });
}

function send(frame: ReturnType<typeof produceFrame>): void {
  void sendFrame(frame).catch(() => undefined);
}

export async function refreshMonitors(): Promise<void> {
  try {
    state.monitors = await listMonitors();
  } catch {
    state.monitors = [];
  }
  emit();
}

/** The table defaults to the first monitor that is not the DM's primary (index 0). */
export function defaultTableMonitor(): number {
  return state.monitors.find((m) => m.index !== 0)?.index ?? 0;
}

export async function openTable(monitorIndex = defaultTableMonitor()): Promise<void> {
  if (state.tableOpen) {
    await moveTableTo(monitorIndex);
    return;
  }
  try {
    await openTableWindow(monitorIndex);
  } catch (e) {
    log('log.tableFailed', { error: String(e) });
    emit();
    return;
  }
  state.tableOpen = true;
  state.tableMonitor = monitorIndex;
  emit();
}

export async function moveTableTo(monitorIndex: number): Promise<void> {
  if (!state.tableOpen) {
    await openTable(monitorIndex);
    return;
  }
  // Black while moving: the window is briefly non-fullscreen on its way.
  const wasBlack = state.scene.table.blackout;
  state.scene.table.blackout = true;
  emit();
  try {
    await moveTableToMonitor(monitorIndex);
    state.tableMonitor = monitorIndex;
  } finally {
    setTimeout(() => {
      state.scene.table.blackout = wasBlack;
      emit();
    }, 400);
  }
}

export async function closeTable(): Promise<void> {
  await closeTableWindow();
  state.tableOpen = false;
  emit();
}
