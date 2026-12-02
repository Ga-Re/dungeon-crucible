/**
 * Table window preload: the table may only receive player frames, nothing else – through the main
 * process, or on the channel straight from the DM's window the main process hands over (DC-185).
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { DcTableApi } from '../src/platform/desktop-api';

const listeners = new Set<(frame: unknown) => void>();
const deliver = (frame: unknown) => {
  for (const cb of listeners) cb(frame);
};

ipcRenderer.on('player-frame', (_e: IpcRendererEvent, frame: unknown) => deliver(frame));
ipcRenderer.on('player-port', (e: IpcRendererEvent) => {
  const port = e.ports[0];
  if (!port) return;
  port.onmessage = (message) => deliver(message.data);
});

const api: DcTableApi = {
  onFrame(cb) {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
};

contextBridge.exposeInMainWorld('dcTable', api);
