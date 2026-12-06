import type { MessageKey } from '../i18n/en';
import type { IconName } from '../ui/Icon';
import type { ToolId, WorkspaceId } from './store';

/** A ribbon button either selects a tool or runs a command; toggles show an active state. */
export interface RibbonButton {
  id: string;
  icon: IconName;
  label: MessageKey;
  tool?: ToolId;
  /** The tool's panel (E-102): opened when the button is used in the Map Forge. */
  panel?: PanelId;
  /** Not built yet (E-102): shown greyed with the stage it comes with. */
  soon?: 1 | 2 | 3;
}

export interface RibbonGroup {
  label: MessageKey;
  buttons: RibbonButton[];
}

export interface RibbonTab {
  label: MessageKey;
  groups: RibbonGroup[];
}

export type PanelId =
  | 'map' | 'browser' | 'properties' | 'fog' | 'initiative' | 'preview' | 'table'
  | 'dice' | 'log' | 'encounter' | 'creature' | 'atlas' | 'vault' | 'asset' | 'assets' | 'sound' | 'party' | 'mapSound' | 'history' | 'textures' | 'handouts'
  | 'toolSelect' | 'toolWalls' | 'toolAreas' | 'toolLight' | 'toolCalibrate' | 'toolGround' | 'toolCave' | 'toolTransitions' | 'toolRoofs' | 'toolMaterials' | 'toolSteps' | 'toolPatterns' | 'toolOpenings' | 'toolPaths' | 'toolBuildings' | 'toolWater' | 'toolLava' | 'toolScatter' | 'toolSounds';

export interface DefaultLayout {
  center: PanelId;
  left: PanelId[];
  right: PanelId[];
  bottom: PanelId[];
  floating?: { id: PanelId; width: number; height: number }[];
}

export interface WorkspaceDef {
  id: WorkspaceId;
  icon: IconName;
  name: MessageKey;
  desc: MessageKey;
  tabs: RibbonTab[];
  layout: DefaultLayout;
}

const view: RibbonGroup = {
  label: 'group.view',
  buttons: [
    { id: 'tool:select', icon: 'select', label: 'tool.select', tool: 'select' },
    { id: 'tool:pan', icon: 'pan', label: 'tool.pan', tool: 'pan' },
    { id: 'tool:measure', icon: 'measure', label: 'tool.measure', tool: 'measure' },
    { id: 'fit', icon: 'fit', label: 'tool.fit' },
    { id: 'toggle:viewAsPlayer', icon: 'eye', label: 'tool.playerView' },
  ],
};

/** Fog tools as in Dungeon-Manager's Nebel ribbon (T-247) plus a brush. */
const fogTools: RibbonTab = {
  label: 'tab.fog',
  groups: [
    {
      label: 'group.tools',
      buttons: [
        { id: 'tool:fog-rect', icon: 'rect', label: 'tool.fogRect', tool: 'fog-rect' },
        { id: 'tool:fog-ellipse', icon: 'sphere', label: 'tool.fogEllipse', tool: 'fog-ellipse' },
        { id: 'tool:fog-polygon', icon: 'zone', label: 'tool.fogPolygon', tool: 'fog-polygon' },
        { id: 'tool:fog-lasso', icon: 'line', label: 'tool.fogLasso', tool: 'fog-lasso' },
        { id: 'tool:fog-brush', icon: 'brush', label: 'tool.fogBrush', tool: 'fog-brush' },
        { id: 'tool:reveal-room', icon: 'room', label: 'tool.revealRoom', tool: 'reveal-room' },
      ],
    },
    {
      label: 'group.mode',
      buttons: [
        { id: 'fogmode:reveal', icon: 'eye', label: 'fog.reveal' },
        { id: 'fogmode:hide', icon: 'eyeoff', label: 'fog.hide' },
      ],
    },
    {
      label: 'group.state',
      buttons: [
        { id: 'fog:hideAll', icon: 'eyeoff', label: 'tool.hideAll' },
        { id: 'fog:revealAll', icon: 'eye', label: 'tool.revealAll' },
        { id: 'fog:dmHide', icon: 'fog', label: 'tool.fogHideDm' },
        { id: 'panel:fog', icon: 'fog', label: 'panel.fog' },
      ],
    },
  ],
};

const tableTab: RibbonTab = {
  label: 'tab.table',
  groups: [
    {
      label: 'group.output',
      buttons: [
        { id: 'table:open', icon: 'monitor', label: 'tool.openTable' },
        { id: 'table:move', icon: 'monmove', label: 'tool.moveMonitor' },
        { id: 'table:rotate', icon: 'rotate', label: 'tool.rotate' },
        { id: 'toggle:blackout', icon: 'blackout', label: 'tool.blackout' },
        { id: 'toggle:tvGrid', icon: 'grid', label: 'tool.tvGrid' },
        { id: 'panel:handouts', icon: 'list', label: 'panel.handouts' },
      ],
    },
    {
      label: 'group.calibration',
      buttons: [{ id: 'panel:table', icon: 'ruler', label: 'tool.physical' }],
    },
  ],
};

export const WORKSPACES: Record<WorkspaceId, WorkspaceDef> = {
  forge: {
    id: 'forge',
    icon: 'anvil',
    name: 'ws.forge',
    desc: 'ws.forge.desc',
    // E-102: tabs by theme, the tools below; each tool's panel opens on the right (DC-145). Tools still
    // to come show greyed with their stage, so the whole set is there from the start.
    tabs: [
      {
        label: 'tab.map',
        groups: [
          {
            label: 'group.create',
            buttons: [
              { id: 'map:import', icon: 'import', label: 'tool.importMap' },
              { id: 'soon:generator', icon: 'star', label: 'tool.generator', soon: 3 },
            ],
          },
          { label: 'group.mapData', buttons: [{ id: 'map:settings', icon: 'sliders', label: 'tool.mapSettings' }] },
          {
            label: 'group.grid',
            buttons: [
              { id: 'grid:calibrate', icon: 'calib', label: 'tool.calibrate', panel: 'toolCalibrate' },
              { id: 'toggle:snap', icon: 'magnet', label: 'tool.snap' },
            ],
          },
          view,
          // A figure to try sight, light and fog on the map being edited (DC-196).
          { label: 'group.test', buttons: [{ id: 'toggle:testToken', icon: 'token', label: 'tool.testToken' }] },
        ],
      },
      {
        label: 'tab.design',
        groups: [
          {
            label: 'group.tools',
            buttons: [
              { id: 'tool:selection', icon: 'selection', label: 'tool.select', tool: 'selection', panel: 'toolSelect' },
              { id: 'tool:patterns', icon: 'grid', label: 'tool.patterns', tool: 'patterns', panel: 'toolPatterns' },
              { id: 'tool:transitions', icon: 'up', label: 'tool.transitions', tool: 'transitions', panel: 'toolTransitions' },
            ],
          },
          {
            // E-96: copy, cut and paste what is selected.
            label: 'group.edit',
            buttons: [
              { id: 'edit:copy', icon: 'copy', label: 'tool.copy' },
              { id: 'edit:cut', icon: 'cut', label: 'tool.cut' },
              { id: 'edit:paste', icon: 'paste', label: 'tool.paste', panel: 'toolSelect' },
            ],
          },
        ],
      },
      {
        // E-110: what makes a building has a tab of its own.
        label: 'tab.buildings',
        groups: [
          {
            label: 'group.tools',
            buttons: [
              { id: 'tool:buildings', icon: 'home', label: 'tool.building', tool: 'buildings', panel: 'toolBuildings' },
              { id: 'tool:wall', icon: 'wall', label: 'tool.walls', tool: 'wall', panel: 'toolWalls' },
              { id: 'tool:openings', icon: 'door', label: 'tool.openings', tool: 'openings', panel: 'toolOpenings' },
              { id: 'tool:roofs', icon: 'roof', label: 'tool.roof', tool: 'roofs', panel: 'toolRoofs' },
            ],
          },
        ],
      },
      {
        label: 'tab.terrain',
        groups: [
          {
            label: 'group.tools',
            buttons: [
              { id: 'tool:ground', icon: 'brush', label: 'tool.ground', tool: 'ground', panel: 'toolGround' },
              { id: 'tool:cave', icon: 'terrain', label: 'tool.cave', tool: 'cave', panel: 'toolCave' },
              { id: 'tool:water', icon: 'water', label: 'tool.water', tool: 'water', panel: 'toolWater' },
              { id: 'tool:lava', icon: 'flame', label: 'tool.lava', tool: 'lava', panel: 'toolLava' },
              { id: 'tool:paths', icon: 'line', label: 'tool.paths', tool: 'paths', panel: 'toolPaths' },
              { id: 'tool:materials', icon: 'eraser', label: 'tool.material', tool: 'materials', panel: 'toolMaterials' },
              { id: 'tool:raise', icon: 'up', label: 'tool.raise', tool: 'raise', panel: 'toolSteps' },
              { id: 'tool:lower', icon: 'down', label: 'tool.lower', tool: 'lower', panel: 'toolSteps' },
              { id: 'tool:ways', icon: 'stairs', label: 'tool.ways', tool: 'ways', panel: 'toolSteps' },
            ],
          },
        ],
      },
      {
        label: 'tab.objects',
        groups: [
          {
            label: 'group.tools',
            buttons: [
              { id: 'panel:assets', icon: 'box', label: 'panel.assets', panel: 'assets' },
              { id: 'tool:scatter', icon: 'star', label: 'tool.scatter', tool: 'scatter', panel: 'toolScatter' },
              { id: 'tool:light', icon: 'light', label: 'tool.light', tool: 'light', panel: 'toolLight' },
              { id: 'tool:area', icon: 'zone', label: 'tool.areas', tool: 'area', panel: 'toolAreas' },
              { id: 'tool:sounds', icon: 'music', label: 'tool.sounds', tool: 'sounds', panel: 'toolSounds' },
            ],
          },
        ],
      },
      fogTools,
    ],
    layout: {
      center: 'map',
      left: ['browser', 'properties'],
      right: ['toolSelect', 'toolWalls', 'toolOpenings', 'toolPatterns', 'toolBuildings', 'toolAreas', 'toolGround', 'toolCave', 'toolTransitions', 'toolRoofs', 'toolWater', 'toolLava', 'toolMaterials', 'toolSteps', 'toolPaths', 'toolLight', 'toolScatter', 'toolSounds', 'toolCalibrate', 'assets', 'fog'],
      bottom: ['log', 'history'],
    },
  },
  vault: {
    id: 'vault',
    icon: 'box',
    name: 'ws.vault',
    desc: 'ws.vault.desc',
    tabs: [{ label: 'tab.asset', groups: [{ label: 'group.create', buttons: [{ id: 'vault:import', icon: 'import', label: 'vault.import' }, { id: 'vault:pack', icon: 'archive', label: 'vault.importPack' }] }] }],
    layout: { center: 'vault', left: ['browser'], right: ['asset'], bottom: ['log'] },
  },
  creatures: {
    id: 'creatures',
    icon: 'token',
    name: 'ws.creatures',
    desc: 'ws.creatures.desc',
    tabs: [
      {
        label: 'tab.creature',
        groups: [
          {
            label: 'group.create',
            buttons: [
              { id: 'creature:newPc', icon: 'users', label: 'tool.newPc' },
              { id: 'creature:new', icon: 'skull', label: 'tool.newCreature' },
            ],
          },
        ],
      },
    ],
    layout: { center: 'creature', left: ['browser'], right: [], bottom: ['dice'] },
  },
  atlas: {
    id: 'atlas',
    icon: 'graph',
    name: 'ws.atlas',
    desc: 'ws.atlas.desc',
    tabs: [{ label: 'tab.planning', groups: [{ label: 'group.tools', buttons: [{ id: 'panel:encounter', icon: 'swords', label: 'panel.encounter' }] }] }],
    layout: { center: 'atlas', left: ['browser'], right: ['encounter'], bottom: [] },
  },
  play: {
    id: 'play',
    icon: 'crown',
    name: 'ws.play',
    desc: 'ws.play.desc',
    tabs: [
      {
        label: 'tab.game',
        groups: [
          view,
          {
            label: 'group.scene',
            buttons: [
              { id: 'scene:toTv', icon: 'monitor', label: 'tool.sceneToTv' },
              { id: 'toggle:editStart', icon: 'flag', label: 'tool.editStart' },
              { id: 'scene:reset', icon: 'reset', label: 'tool.resetScene' },
              { id: 'tool:hide', icon: 'eyeoff', label: 'tool.hideElements', tool: 'hide' },
              { id: 'party:place', icon: 'users', label: 'tool.placeParty' },
            ],
          },
          {
            label: 'group.combat',
            buttons: [
              { id: 'tool:ping', icon: 'ping', label: 'tool.ping', tool: 'ping' },
              { id: 'turn:next', icon: 'next', label: 'tool.nextTurn' },
              { id: 'toggle:moveLock', icon: 'lock', label: 'tool.moveLock' },
            ],
          },
        ],
      },
      fogTools,
      {
        label: 'tab.spells',
        groups: [
          {
            label: 'group.templates',
            buttons: [
              { id: 'tool:cone', icon: 'cone', label: 'tool.cone', tool: 'cone' },
              { id: 'tool:sphere', icon: 'sphere', label: 'tool.sphere', tool: 'sphere' },
              { id: 'tool:line', icon: 'line', label: 'tool.line', tool: 'line' },
              { id: 'tool:cube', icon: 'cube', label: 'tool.cube', tool: 'cube' },
              { id: 'templates:clear', icon: 'trash', label: 'tool.clearTemplates' },
            ],
          },
        ],
      },
      tableTab,
      {
        label: 'tab.audio',
        groups: [
          {
            label: 'group.audio',
            buttons: [
              { id: 'panel:sound', icon: 'music', label: 'panel.sound' },
              { id: 'panel:mapSound', icon: 'music', label: 'panel.mapSound' },
              { id: 'audio:stop', icon: 'pause', label: 'audio.stopAll' },
            ],
          },
        ],
      },
    ],
    layout: {
      center: 'map',
      left: ['browser', 'assets', 'fog'],
      right: ['initiative', 'party', 'mapSound', 'handouts', 'table'],
      bottom: ['sound', 'dice', 'log'],
      floating: [{ id: 'preview', width: 360, height: 260 }],
    },
  },
};

/**
 * The Map Forge's panel for a tool (E-102), the only tool panel shown while it is chosen (DM
 * 2026-12-01): the one its ribbon button opens; selecting (its filter, DC-150), pasting, calibrating and the
 * fog tools have theirs too. Null: the tool has none (the map's own pan, measure …).
 */
export function forgeToolPanel(tool: ToolId): PanelId | null {
  // Selecting has its filter there (DC-150, as Dungeondraft's select tool), pasting its ghost.
  if (tool === 'paste' || tool === 'select') return 'toolSelect';
  if (tool === 'calibrate') return 'toolCalibrate';
  if (tool.startsWith('fog-') || tool === 'reveal-room') return 'fog';
  for (const tab of WORKSPACES.forge.tabs) {
    for (const group of tab.groups) {
      const b = group.buttons.find((x) => x.tool === tool && x.panel);
      if (b) return b.panel!;
    }
  }
  return null;
}

export const WORKSPACE_ORDER: WorkspaceId[] = ['forge', 'vault', 'creatures', 'atlas', 'play'];

/**
 * A docking layout (E-101): one per workspace, and a second one in the Map Forge for its map library,
 * which needs only the browser and the properties. Each keeps its own adjustments and panel choice.
 */
export type LayoutId = WorkspaceId | 'catalog';

export const LAYOUT_ORDER: LayoutId[] = [...WORKSPACE_ORDER, 'catalog'];

const CATALOG_LAYOUT: DefaultLayout = { center: 'map', left: ['browser'], right: ['properties'], bottom: [] };

export function layoutDef(id: LayoutId): DefaultLayout {
  return id === 'catalog' ? CATALOG_LAYOUT : WORKSPACES[id].layout;
}

/** The layout shown: the map library's while the Map Forge shows its catalog. */
export function layoutOf(ws: WorkspaceId, forgeCatalog: boolean): LayoutId {
  return ws === 'forge' && forgeCatalog ? 'catalog' : ws;
}

/** How the "Windows" menu names a layout: the Map Forge's two by their view. */
export function layoutName(id: LayoutId): MessageKey {
  return id === 'catalog' ? 'layout.catalog' : id === 'forge' ? 'layout.mapEditor' : WORKSPACES[id].name;
}

export const PANEL_TITLES: Record<PanelId, MessageKey> = {
  map: 'panel.map',
  browser: 'panel.browser',
  properties: 'panel.properties',
  fog: 'panel.fog',
  initiative: 'panel.initiative',
  preview: 'panel.preview',
  table: 'panel.table',
  dice: 'panel.dice',
  log: 'panel.log',
  encounter: 'panel.encounter',
  creature: 'panel.creature',
  atlas: 'panel.atlas',
  vault: 'panel.vault',
  asset: 'panel.asset',
  assets: 'panel.assets',
  sound: 'panel.sound',
  party: 'panel.party',
  mapSound: 'panel.mapSound',
  handouts: 'panel.handouts',
  history: 'panel.history',
  textures: 'panel.textures',
  toolSelect: 'panel.toolSelect',
  toolWalls: 'panel.toolWalls',
  toolGround: 'panel.toolGround',
  toolCave: 'panel.toolCave',
  toolTransitions: 'panel.toolTransitions',
  toolRoofs: 'panel.toolRoofs',
  toolMaterials: 'panel.toolMaterials',
  toolSteps: 'panel.toolSteps',
  toolPatterns: 'panel.toolPatterns',
  toolOpenings: 'panel.toolOpenings',
  toolAreas: 'panel.toolAreas',
  toolLight: 'panel.toolLight',
  toolPaths: 'panel.toolPaths',
  toolBuildings: 'panel.toolBuildings',
  toolWater: 'panel.toolWater',
  toolLava: 'panel.toolLava',
  toolScatter: 'panel.toolScatter',
  toolSounds: 'panel.toolSounds',
  toolCalibrate: 'panel.toolCalibrate',
};
