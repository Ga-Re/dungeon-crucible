/**
 * Sends player frames to the table window: one right after every change (DC-181: a figure being
 * dragged moves on the TV without delay), paced by `frameDelay`. Between changes only a heartbeat
 * goes out every `HEARTBEAT_MS` – the frame the table has is still the one. A frame names the large
 * areas the table already has by their keys (`frameWire.ts`); the whole frame goes out
 * again every `RESEND_MS`, so a table that missed one catches up before it goes black. When the DM
 * app stalls or closes, the table goes black on its own.
 *
 * Frames are built only while someone shows them: the table window, or a preview in the DM's window
 * (`wantFrame`).
 */
import { closeTableWindow, listMonitors, moveTableToMonitor, onMonitorsChanged, onTableClosed, onTableReady, openTableWindow, sendFrame } from '../platform/bridge';
import { frameDelay, HEARTBEAT_MS } from '../core/framePacing';
import { packFrame } from '../core/frameWire';
import type { PlayerFrame } from '../core/projection';
import { emit, log, produceFrame, state, subscribe } from './store';

/** The whole frame goes out again at least this often, changed or not (well within the table's `MAX_FRAME_AGE_MS`). */
export const RESEND_MS = 1500;
/** A preview that has not asked for this long no longer shows frames. */
const WANTED_MS = 1000;

let timer: ReturnType<typeof setInterval> | null = null;
/** The frame waiting to go out after a change. */
let soon: ReturnType<typeof setTimeout> | null = null;
let lastSentAt = 0;
let lastCostMs = 0;
let producing = false;
/** The number of the frame the table has, and when it was last sent whole. */
let sentSeq = -1;
let sentWholeAt = 0;
/** The large areas the table has: those of the last frame sent, by key. */
let tableKnows: ReadonlySet<string> = new Set();
/** When the table last heard anything: a frame or a heartbeat. */
let toldAt = 0;
/** When a preview last asked for the frame. */
let wantedAt = 0;

/** Builds the frame as it is now (the DM's preview shows it too) and sends it to an open table; `whole`: also when it is the one the table has. */
function frameNow(whole = false): void {
  if (soon) clearTimeout(soon);
  soon = null;
  // Nobody shows it: none is built. What the store holds is not the picture of now any more.
  if (!state.tableOpen && Date.now() - wantedAt > WANTED_MS) {
    state.frame = null;
    return;
  }
  const started = performance.now();
  producing = true;
  try {
    const now = Date.now();
    const again = whole || now - sentWholeAt >= RESEND_MS;
    // Sent whole again, it is a new frame (the table takes none twice).
    const frame = produceFrame(now, !again);
    if (!state.tableOpen) {
      sentSeq = -1;
      tableKnows = new Set();
    } else if (frame.seq !== sentSeq) {
      // Areas the table got with the frame before go as their keys (`frameWire.ts`); sent whole, all go.
      const packed = packFrame(frame, again ? new Set() : tableKnows);
      send(packed.wire);
      tableKnows = packed.known;
      sentSeq = frame.seq;
      if (again) sentWholeAt = now;
      toldAt = now;
    } else if (now - toldAt >= HEARTBEAT_MS / 2) {
      // Changes that show nothing new on the TV come often; the heartbeat need not.
      send({ beat: frame.seq });
      toldAt = now;
    }
  } finally {
    producing = false;
    lastCostMs = performance.now() - started;
    lastSentAt = Date.now();
  }
}

/**
 * A preview in the DM's window asks for the frame of now (with every picture it draws). The first
 * time after a pause the frame is built at once.
 */
export function wantFrame(): PlayerFrame | null {
  const idle = Date.now() - wantedAt > WANTED_MS;
  wantedAt = Date.now();
  if ((idle || !state.frame) && !producing && !state.tableOpen) frameNow();
  return state.frame;
}

export function startFrameLoop(): void {
  if (timer) return;
  onTableReady(() => frameNow(true));
  onTableClosed(() => {
    state.tableOpen = false;
    emit();
  });
  onMonitorsChanged(() => void refreshMonitors());
  timer = setInterval(() => frameNow(), HEARTBEAT_MS);
  // A change goes out without waiting for the heartbeat; several close together share a frame.
  // A change made while a frame is built is not answered with another one (no loop): the heartbeat carries it.
  subscribe(() => {
    if (soon || producing) return;
    soon = setTimeout(() => frameNow(), frameDelay(Date.now(), lastSentAt, lastCostMs));
  });
}

function send(frame: unknown): void {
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
