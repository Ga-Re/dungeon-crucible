import type { MessageKey } from '../i18n/en';
import type { IconName } from '../ui/Icon';
import type { ToolId, WorkspaceId } from './store';

/** A ribbon button either selects a tool or runs a command; toggles show an active state. */
export interface RibbonButton {
  id: string;
  icon: IconName;
  label: MessageKey;
  tool?: ToolId;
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
  | 'dice' | 'log' | 'encounter' | 'creature' | 'atlas' | 'vault' | 'asset' | 'assets' | 'sound' | 'party' | 'mapSound' | 'history' | 'mood';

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
    tabs: [
      {
        label: 'tab.map',
        groups: [
          { label: 'group.create', buttons: [{ id: 'map:import', icon: 'import', label: 'tool.importMap' }] },
          { label: 'group.mapData', buttons: [{ id: 'map:settings', icon: 'sliders', label: 'tool.mapSettings' }, { id: 'map:look', icon: 'rotate', label: 'tool.adjustPicture' }] },
          {
            // E-96: select an area, copy, cut and paste the intent.
            label: 'group.edit',
            buttons: [
              { id: 'selection:rect', icon: 'selection', label: 'tool.selectRect' },
              { id: 'selection:lasso', icon: 'lasso', label: 'tool.selectLasso' },
              { id: 'edit:copy', icon: 'copy', label: 'tool.copy' },
              { id: 'edit:cut', icon: 'cut', label: 'tool.cut' },
              { id: 'edit:paste', icon: 'paste', label: 'tool.paste' },
              { id: 'edit:savePrefab', icon: 'prefab', label: 'tool.savePrefab' },
            ],
          },
          {
            label: 'group.grid',
            buttons: [
              { id: 'grid:calibrate', icon: 'calib', label: 'tool.calibrate' },
              { id: 'toggle:snap', icon: 'magnet', label: 'tool.snap' },
            ],
          },
          view,
        ],
      },
      {
        // E-87: on drawn maps only for now; greyed out on picture and video maps.
        label: 'tab.terrain',
        groups: [
          {
            label: 'group.terrain',
            buttons: [
              { id: 'terrain:step', icon: 'terrain', label: 'tool.terrainStep' },
              { id: 'terrain:ground', icon: 'ground', label: 'tool.terrainGround' },
              { id: 'terrain:biome', icon: 'leaf', label: 'tool.terrainBiome' },
              { id: 'terrain:fill', icon: 'bucket', label: 'tool.terrainFill' },
              { id: 'terrain:relief', icon: 'hill', label: 'tool.terrainRelief' },
              { id: 'terrain:slope', icon: 'ramp', label: 'tool.terrainSlope' },
            ],
          },
          {
            label: 'group.snapping',
            buttons: [
              { id: 'toggle:quarter', icon: 'quarter', label: 'tool.quarterSnap' },
              { id: 'toggle:heightLines', icon: 'contour', label: 'tool.heightLines' },
            ],
          },
        ],
      },
      {
        // Water (E-47, E-93).
        label: 'tab.water',
        groups: [
          {
            label: 'group.water',
            buttons: [
              { id: 'terrain:water', icon: 'water', label: 'tool.water' },
              { id: 'terrain:source', icon: 'source', label: 'tool.source' },
              { id: 'terrain:flow', icon: 'flow', label: 'tool.flow' },
              { id: 'terrain:waterBody', icon: 'select', label: 'tool.waterBody' },
            ],
          },
        ],
      },
      {
        // Paths and crossings (E-63, E-95).
        label: 'tab.paths',
        groups: [{ label: 'group.paths', buttons: [{ id: 'path:draw', icon: 'contour', label: 'tool.path' }, { id: 'crossing:draw', icon: 'ramp', label: 'tool.crossing' }] }],
      },
      {
        // Details the rules scatter (E-94).
        label: 'tab.details',
        groups: [
          {
            label: 'group.scatter',
            buttons: [
              { id: 'detail:density', icon: 'brush', label: 'tool.density' },
              { id: 'detail:reroll', icon: 'dice', label: 'tool.reroll' },
              { id: 'detail:object', icon: 'select', label: 'tool.scatterObject' },
            ],
          },
        ],
      },
      {
        // Rock, dungeons and wall lines (E-48, E-92).
        label: 'tab.build',
        groups: [
          {
            label: 'group.rock',
            buttons: [
              { id: 'tool:select', icon: 'select', label: 'tool.select', tool: 'select' },
              { id: 'terrain:carve', icon: 'pickaxe', label: 'tool.rockCarve' },
              { id: 'terrain:rockFill', icon: 'boulder', label: 'tool.rockFill' },
              { id: 'terrain:room', icon: 'room', label: 'tool.rockRoom' },
            ],
          },
          { label: 'group.wallLines', buttons: [{ id: 'wallline:draw', icon: 'wallline', label: 'tool.wallLine' }] },
          { label: 'group.openings', buttons: [{ id: 'opening:place', icon: 'door', label: 'tool.opening' }] },
          { label: 'group.underground', buttons: [{ id: 'tool:entrance', icon: 'down', label: 'tool.entrance', tool: 'entrance' }] },
          { label: 'group.snapping', buttons: [{ id: 'toggle:quarter', icon: 'quarter', label: 'tool.quarterSnap' }] },
        ],
      },
      {
        label: 'tab.zones',
        groups: [{ label: 'group.zones', buttons: [{ id: 'tool:select', icon: 'select', label: 'tool.select', tool: 'select' }, { id: 'area:create', icon: 'zone', label: 'tool.createArea' }] }],
      },
      {
        label: 'tab.walls',
        groups: [
          {
            label: 'group.draw',
            buttons: [
              { id: 'tool:select', icon: 'select', label: 'tool.select', tool: 'select' },
              { id: 'walls:draw', icon: 'wall', label: 'tool.drawWalls' },
            ],
          },
          { label: 'group.light', buttons: [{ id: 'tool:light', icon: 'light', label: 'tool.light', tool: 'light' }] },
          { label: 'group.stairs', buttons: [{ id: 'tool:stair', icon: 'up', label: 'tool.stair', tool: 'stair' }] },
          { label: 'group.check', buttons: [{ id: 'leak:check', icon: 'eye', label: 'tool.leakCheck' }] },
        ],
      },
      fogTools,
    ],
    layout: { center: 'map', left: ['browser', 'assets'], right: ['properties', 'fog', 'mood'], bottom: ['log', 'history'] },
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
      right: ['initiative', 'party', 'mapSound', 'mood', 'table'],
      bottom: ['sound', 'dice', 'log'],
      floating: [{ id: 'preview', width: 360, height: 260 }],
    },
  },
};

export const WORKSPACE_ORDER: WorkspaceId[] = ['forge', 'vault', 'creatures', 'atlas', 'play'];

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
  history: 'panel.history',
  mood: 'panel.mood',
};
