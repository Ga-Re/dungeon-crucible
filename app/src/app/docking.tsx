/**
 * The app's docking setup: every panel is registered once; each workspace has its own layout
 * (stored as `dc.dock.<layout>`) whose canvas is the workspace's central panel – the Map Forge two,
 * one for its map library and one for editing a map (E-101).
 */
import type { ReactNode } from 'react';
import { MapSoundPanel } from '../panels/SoundPanels';
import { DockManager } from '../dock/manager';
import type { DefaultSpec } from '../dock/persist';
import { translate, type Locale } from '../i18n/i18n';
import { onMonitorsChanged, screenSetup, screenSetupSync } from '../platform/bridge';
import { MapView } from '../panels/MapView';
import {
  BrowserPanel, CreaturePanel, DicePanel, EncounterPanel, FogPanel, InitiativePanel, LogPanel, PreviewPanel, PropertiesPanel, SoonPanel, SoundPanel, TablePanel,
} from '../panels/panels';
import { PartyPanel } from '../panels/PartyPanel';
import { AssetPropertiesPanel, VaultPanel } from '../panels/VaultPanels';
import { AssetPicker } from '../panels/AssetPicker';
import { HistoryPanel } from '../panels/HistoryPanel';
import { TexturesPanel } from '../panels/TexturesPanel';
import { AreasToolPanel, CalibrateToolPanel, LightToolPanel, SelectToolPanel, WallsToolPanel } from '../panels/ToolPanels';
import { TransitionToolPanel } from '../panels/TransitionToolPanel';
import { RoofToolPanel } from '../panels/RoofToolPanel';
import { CutoutToolPanel } from '../panels/CutoutToolPanel';
import { CeilingToolPanel } from '../panels/CeilingToolPanel';
import { MaterialToolPanel } from '../panels/MaterialToolPanel';
import { CaveToolPanel } from '../panels/CaveToolPanel';
import { GroundToolPanel } from '../panels/GroundToolPanel';
import { PatternToolPanel } from '../panels/PatternToolPanel';
import { OpeningToolPanel } from '../panels/OpeningToolPanel';
import { PathToolPanel } from '../panels/PathToolPanel';
import { BuildingToolPanel } from '../panels/BuildingToolPanel';
import { WaterToolPanel } from '../panels/WaterToolPanel';
import { ScatterToolPanel } from '../panels/ScatterToolPanel';
import { SoundToolPanel } from '../panels/SoundToolPanel';
import { state } from './store';
import { setPanelOpener } from './panelRequests';
import { PANEL_TITLES, layoutDef, layoutOf, type LayoutId, type PanelId } from './workspaces';
import { excludedPanels, offeredPanels, setOffered } from './panelChoice';

export const PANEL_CONTENT: Record<PanelId, () => ReactNode> = {
  map: () => <MapView />,
  browser: () => <BrowserPanel />,
  properties: () => <PropertiesPanel />,
  fog: () => <FogPanel />,
  initiative: () => <InitiativePanel />,
  preview: () => <PreviewPanel />,
  table: () => <TablePanel />,
  dice: () => <DicePanel />,
  log: () => <LogPanel />,
  encounter: () => <EncounterPanel />,
  creature: () => <CreaturePanel />,
  atlas: () => <SoonPanel text="soon.atlas" />,
  vault: () => <VaultPanel />,
  asset: () => <AssetPropertiesPanel />,
  assets: () => <AssetPicker />,
  sound: () => <SoundPanel />,
  party: () => <PartyPanel />,
  mapSound: () => <MapSoundPanel />,
  history: () => <HistoryPanel />,
  textures: () => <TexturesPanel />,
  toolSelect: () => <SelectToolPanel />,
  toolWalls: () => <WallsToolPanel />,
  toolGround: () => <GroundToolPanel />,
  toolCave: () => <CaveToolPanel />,
  toolTransitions: () => <TransitionToolPanel />,
  toolRoofs: () => <RoofToolPanel />,
  toolMaterials: () => <MaterialToolPanel />,
  toolCutouts: () => <CutoutToolPanel />,
  toolCeilings: () => <CeilingToolPanel />,
  toolPatterns: () => <PatternToolPanel />,
  toolOpenings: () => <OpeningToolPanel />,
  toolAreas: () => <AreasToolPanel />,
  toolLight: () => <LightToolPanel />,
  toolPaths: () => <PathToolPanel />,
  toolBuildings: () => <BuildingToolPanel />,
  toolWater: () => <WaterToolPanel kind="water" />,
  toolLava: () => <WaterToolPanel kind="lava" />,
  toolScatter: () => <ScatterToolPanel />,
  toolSounds: () => <SoundToolPanel />,
  toolCalibrate: () => <CalibrateToolPanel />,
};

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const dock = new DockManager<ReactNode>(storage());

// Floating windows are placed on the screens that exist: known before the first layout loads,
// and again whenever a display is plugged in or removed.
dock.setScreens(screenSetupSync());
onMonitorsChanged(() => {
  void screenSetup().then((s) => dock.setScreens(s));
});

const currentLocale = (): Locale => (document.documentElement.lang === 'de' ? 'de' : 'en');

for (const id of Object.keys(PANEL_TITLES) as PanelId[]) {
  dock.registerPanel({ id, title: () => translate(currentLocale(), PANEL_TITLES[id]), create: PANEL_CONTENT[id] });
}

const GROUP_SIZES = { left: 270, right: 320, bottom: 200 };

/**
 * false: the left and right zones run the full height and the bottom zone sits between them.
 * true: the bottom zone runs the full width under them.
 */
export const BOTTOM_SPANS_FULL_WIDTH = false;

export function layoutDefaults(layout: LayoutId): DefaultSpec {
  const l = layoutDef(layout);
  return { left: l.left, right: l.right, bottom: l.bottom, floating: l.floating ?? [], sizes: GROUP_SIZES };
}

/** Activates a layout. Default floating panels start near the main window's top right. */
export function activateLayout(layout: LayoutId): void {
  dock.useWorkspace({
    key: `dc.dock.${layout}`,
    defaults: layoutDefaults(layout),
    // The canvas, and the panels the DM does not want in this layout (DC-120).
    exclude: excludedPanels(layout, storage()),
    place: (i, width) => ({
      x: window.screenX + window.outerWidth - GROUP_SIZES.right - width - 40 - 40 * i,
      y: window.screenY + 180 + 40 * i,
    }),
  });
}

/** The layout shown now. */
export function currentLayout(): LayoutId {
  return layoutOf(state.ws, state.forgeCatalog);
}

/**
 * Shows a panel: brings a closed one back, expands it and its zone. The canvas is always shown.
 * Asked for by a ribbon button in `layout`, a panel the layout does not offer is offered again.
 */
export function focusPanel(id: PanelId, layout?: LayoutId): void {
  if (layout && !offeredPanels(layout, storage()).includes(id)) offerPanel(layout, id, true);
  dock.focus(id);
}

setPanelOpener((id) => focusPanel(id, currentLayout()));

/** The tools' panels of the Map Forge (E-102): only the one of the tool chosen is shown (DM 2026-12-01). */
export const TOOL_PANELS: readonly PanelId[] = ['toolSelect', 'toolWalls', 'toolOpenings', 'toolPatterns', 'toolBuildings', 'toolAreas', 'toolGround', 'toolCave', 'toolTransitions', 'toolRoofs', 'toolMaterials', 'toolCutouts', 'toolCeilings', 'toolWater', 'toolLava', 'toolPaths', 'toolLight', 'toolScatter', 'toolSounds', 'toolCalibrate', 'assets', 'fog'];

/**
 * Shows a tool's panel (offered again if the DM had left it out) and hides the other tools' panels;
 * they come back at their place with their tool. Null: a tool without a panel, none is shown.
 */
export function openToolPanel(id: PanelId | null): void {
  const layout = currentLayout();
  if (id && !offeredPanels(layout, storage()).includes(id)) offerPanel(layout, id, true);
  dock.showOnlyAmong(id, TOOL_PANELS);
}

/** The panels `layout` offers on this device (DC-120). */
export function layoutPanels(layout: LayoutId): PanelId[] {
  return offeredPanels(layout, storage());
}

/** Offers panel `id` in `layout` or not; `id` null: its default again. The active layout follows. */
export function offerPanel(layout: LayoutId, id: PanelId | null, on: boolean): void {
  setOffered(layout, id, on, storage());
  if (dock.workspaceKey() === `dc.dock.${layout}`) dock.setExcluded(excludedPanels(layout, storage()));
}

/** Layouts of the former dockview-based docking; no longer read. */
export function removeLegacyLayouts(): void {
  const s = storage();
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k?.startsWith('dc.layout.')) s.removeItem(k);
  }
}
