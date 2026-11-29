/**
 * Lets a panel ask for another panel to be shown (the catalog for its details, E-100) without
 * importing the docking, which imports every panel. The docking answers it.
 */
import type { PanelId } from './workspaces';

let opener: ((id: PanelId) => void) | null = null;

export function setPanelOpener(fn: (id: PanelId) => void): void {
  opener = fn;
}

/** Shows panel `id` in the current workspace: brought back, expanded, its zone opened. */
export function showPanel(id: PanelId): void {
  opener?.(id);
}
