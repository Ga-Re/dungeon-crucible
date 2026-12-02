/** What the previews in the DM's window (the preview panel, "view as player") draw: the TV's frames. */
import { wantFrame } from '../app/tableOutput';
import type { FrameSource } from '../table/TableView';

/** The frame of now, asked for with every picture drawn: built only while a preview shows it. Its pings are as old as it is. */
export const PREVIEW_SOURCE: FrameSource = {
  current: () => {
    const frame = wantFrame();
    return frame ? { frame, receivedAt: frame.issuedAt, freshAt: Date.now() } : null;
  },
};
