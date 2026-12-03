/**
 * Which panels a layout offers (DC-120, E-39, E-101): a sensible default per workspace – and for the
 * Map Forge's map library – that the DM changes in the "Windows" menu. A device setting (local storage
 * of the app, never the root folder), kept per layout. Panels a layout does not offer are not in it at all.
 */
import { PANEL_TITLES, layoutDef, type LayoutId, type PanelId } from './workspaces';

export interface PanelStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** What each layout offers until the DM chooses: its own panels and those that fit its work. */
export const DEFAULT_PANELS: Record<LayoutId, PanelId[]> = {
  forge: ['browser', 'properties', 'toolSelect', 'toolWalls', 'toolOpenings', 'toolPatterns', 'toolBuildings', 'toolAreas', 'toolGround', 'toolCave', 'toolTransitions', 'toolRoofs', 'toolMaterials', 'toolCutouts', 'toolCeilings', 'toolWater', 'toolLava', 'toolPaths', 'toolLight', 'toolScatter', 'toolSounds', 'toolCalibrate', 'assets', 'textures', 'fog', 'log', 'history', 'preview', 'table'],
  catalog: ['browser', 'properties'],
  vault: ['browser', 'asset', 'log'],
  creatures: ['browser', 'dice', 'log', 'party', 'encounter'],
  atlas: ['browser', 'encounter', 'party', 'log'],
  play: ['browser', 'assets', 'fog', 'initiative', 'party', 'mapSound', 'table', 'sound', 'dice', 'log', 'preview', 'properties', 'encounter'],
};

export const panelsKey = (layout: LayoutId): string => `dc.panels.${layout}`;

/** Every panel the DM may offer in `layout`: all but its canvas. */
export function choosablePanels(layout: LayoutId): PanelId[] {
  return (Object.keys(PANEL_TITLES) as PanelId[]).filter((id) => id !== layoutDef(layout).center);
}

/** The panels `layout` offers on this device. */
export function offeredPanels(layout: LayoutId, storage: PanelStorage | null): PanelId[] {
  let raw: unknown = null;
  try {
    const text = storage?.getItem(panelsKey(layout));
    raw = text ? JSON.parse(text) : null;
  } catch {
    raw = null;
  }
  if (!Array.isArray(raw)) return [...DEFAULT_PANELS[layout]];
  const choosable = new Set<string>(choosablePanels(layout));
  return raw.filter((id): id is PanelId => typeof id === 'string' && choosable.has(id));
}

/** Offers panel `id` in `layout` or not; `id` null with `on` true: back to the default. */
export function setOffered(layout: LayoutId, id: PanelId | null, on: boolean, storage: PanelStorage | null): void {
  try {
    if (id === null) {
      storage?.removeItem(panelsKey(layout));
      return;
    }
    const now = offeredPanels(layout, storage).filter((x) => x !== id);
    storage?.setItem(panelsKey(layout), JSON.stringify(on ? [...now, id] : now));
  } catch {
    // Storage unavailable (blocked): the choice is not kept; the layout offers what it did.
  }
}

/** What `layout` leaves out: its canvas and the panels it does not offer. */
export function excludedPanels(layout: LayoutId, storage: PanelStorage | null): PanelId[] {
  const offered = new Set(offeredPanels(layout, storage));
  return [layoutDef(layout).center, ...choosablePanels(layout).filter((id) => !offered.has(id))];
}
