import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { exploredShare } from '../core/fogModel';
import { DockHost } from '../dock/DockHost';
import { floatingBackend } from '../platform/bridge';
import { draftChanged, importVaultAssets, startPackImport } from './vault';
import { showMapCatalog } from './library';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { mapCommands } from '../panels/MapView';
import { MonitorMenu } from '../panels/panels';
import { PANEL_TITLES, WORKSPACES, WORKSPACE_ORDER, forgeToolPanel, layoutDef, layoutName, layoutOf, type LayoutId, type PanelId, type RibbonButton } from './workspaces';
import { BOTTOM_SPANS_FULL_WIDTH, PANEL_CONTENT, activateLayout, currentLayout, dock, focusPanel, layoutPanels, offerPanel, openToolPanel, removeLegacyLayouts } from './docking';
import { choosablePanels } from './panelChoice';
import type { DocTab } from './store';
import {
  applyDeviceCalibration, clearTemplates, emit, fogAll, getContentVersion, log, nextTurn, openMapSettings, openSettings, setTableRotation, showCheckSquare, placeParty, startCalibration, startPasteCommand, canPaste, redo, rotateTable, setFogMode, setRoomNamer, setTestToken, setTool, setWorkspace, state, toggle, toggleBlackout, toggleDmFog, undo, useStore,
} from './store';
import { stopAll } from './soundboard';
import { canCopy, copyNow, cutNow } from './chosen';
import { setMasterVolume, unlockAudioOnGesture } from './audio';
import { startMapSound } from './mapSound';
import { closeCampaign, closeTab, importMapIntoCampaign, newCreature, newSceneOnMap, putOnTv, refreshRoot, saveCampaign, setEditStart, showTab, startAutosave } from './campaign';
import { ResetSceneDialog } from './ResetSceneDialog';
import { MapSettingsDialog } from './MapSettingsDialog';
import { ExportDialog } from './ExportDialog';
import { SettingsDialog } from './SettingsDialog';
import { loadTextureLibrary } from './textureLibrary';
import { CheckSquarePanel } from './CheckSquarePanel';
import { StartScreen } from './StartScreen';
import { isDesktop } from '../platform/bridge';
import { closeTable, moveTableTo, openTable, refreshMonitors, startFrameLoop } from './tableOutput';
import { importMapFile } from './importMap';
import { startRunMarker } from './rescue';
import { RescueDialog } from './RescueDialog';
import { MissingDialog } from './MissingDialog';

export function App() {
  const ws = useStore((s) => s.ws);
  // Rooms made by themselves (DC-189) are named in the DM's language.
  const { t: tr } = useI18n();
  useEffect(() => setRoomNamer((n) => tr('rooms.name', { n })), [tr]);
  const rootDir = useStore((s) => s.root?.root ?? null);
  // A root folder there (first start, or another chosen): the starter set into it, then the packs (E-102).
  useEffect(() => {
    if (rootDir) void loadTextureLibrary();
  }, [rootDir]);
  // The Map Forge's library and its editor have layouts of their own (E-101); one canvas, kept.
  const layout = useStore((s) => layoutOf(s.ws, s.forgeCatalog));
  // In the map editor only the panel of the tool chosen is shown (E-102, DM 2026-12-01), the others
  // hidden (on entering the editor: DockArea). A command started
  // (ribbon, shortcut, double click) shows its panel; one ended leaves it: placing assets ends, their
  // panel stays for the next.
  const toolPanel = useStore((s) => (layoutOf(s.ws, s.forgeCatalog) === 'forge' ? forgeToolPanel(s.tool) : undefined));
  useEffect(() => {
    if (toolPanel !== undefined) openToolPanel(toolPanel);
  }, [toolPanel]);
  const command = useStore((s) => (layoutOf(s.ws, s.forgeCatalog) !== 'forge' ? null : s.wallCommand ? (s.wallCommand.target === 'path' ? 'toolPaths' : 'toolWalls') : s.areaCommand ? 'toolAreas' : s.calibration ? 'toolCalibrate' : s.pasteCommand ? 'toolSelect' : s.placing ? 'assets' : null));
  useEffect(() => {
    if (command) openToolPanel(command);
  }, [command]);
  const home = useStore((s) => s.home);
  useEffect(() => {
    applyDeviceCalibration();
    startFrameLoop();
    startAutosave();
    unlockAudioOnGesture();
    startMapSound();
    setMasterVolume(state.soundboard.master);
    void refreshMonitors();
    // Without the desktop app (plain browser) the sample campaign is what is open.
    if (!isDesktop()) log('log.opened');
    emit();
    // The desktop app starts on the start screen (recent campaigns, new, open, import).
    if (isDesktop()) {
      state.home = true;
      // Not closed cleanly last time: say so; documents that could not be saved are offered when their campaign opens.
      if (startRunMarker()) state.notice = { key: 'start.crashed' };
      void refreshRoot();
    }
    removeLegacyLayouts();
    const flush = () => dock.flush();
    window.addEventListener('pagehide', flush);
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      // The rescue and settings dialogs are modal: nothing behind them changes or closes the campaign.
      if (state.rescueOffer.length || state.settingsOpen) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
      else if (k === 's') { e.preventDefault(); void saveCampaign(true); }
      // Copy, cut and paste in the Map Forge (E-96).
      // An area selected, else what "Auswählen" chose (DC-150).
      else if (k === 'c' && state.ws === 'forge' && canCopy()) { e.preventDefault(); copyNow(); }
      else if (k === 'x' && state.ws === 'forge' && canCopy()) { e.preventDefault(); cutNow(); }
      else if (k === 'v' && state.ws === 'forge' && canPaste()) { e.preventDefault(); startPasteCommand(); }
      // Campaigns live in the root folder: Ctrl/⌘+O goes to the start screen.
      else if (k === 'o' && isDesktop()) { e.preventDefault(); void closeCampaign(); }
    };
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
  if (home) return <><StartScreen /><SettingsDialog /><CheckSquarePanel /></>;
  return (
    <div className="app">
      <AppBar />
      <Ribbon />
      <div className="dock-area">
        <DockArea key={ws} layout={layout} />
      </div>
      <StatusBar />
      <RescueDialog />
      <MissingDialog />
      <SettingsDialog />
      <CheckSquarePanel />
    </div>
  );
}

function AppBar() {
  const { t } = useI18n();
  const tableOpen = useStore((s) => s.tableOpen);
  const blackout = useStore((s) => s.scene.table.blackout);
  const rotation = useStore((s) => s.scene.table.rotation);
  const monitor = useStore((s) => s.monitors.find((m) => m.index === s.tableMonitor));
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const [tableMenu, setTableMenu] = useState<{ x: number; y: number } | null>(null);
  const [panelsMenu, setPanelsMenu] = useState<DOMRect | null>(null);
  const campaign = useStore((s) => s.campaign);
  const dirty = useStore((s) => s.dirty);
  const saving = useStore((s) => s.saving);
  const canUndo = useStore((s) => s.canUndo);
  const canRedo = useStore((s) => s.canRedo);
  const [exporting, setExporting] = useState(false);
  return (
    <header className="appbar">
      <div className="brand"><span className="mark"><Icon name="anvil" /></span>{t('app.name')}</div>
      {isDesktop() && <button className="ab-btn" title={`${t('start.home')} (Ctrl/⌘+O)`} aria-label={t('start.home')} onClick={() => void closeCampaign()}><Icon name="home" /></button>}
      <button className="ab-btn" title={`${t('app.save')} (Ctrl+S)`} disabled={!campaign} onClick={() => void saveCampaign(true)}><Icon name="save" /></button>
      <button className="ab-btn" title={t('campaign.export')} aria-label={t('campaign.export')} disabled={!campaign} onClick={() => setExporting(true)}><Icon name="export" /></button>
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      <button className="ab-btn" title={`${t('app.undo')} (Ctrl+Z)`} disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
      <button className="ab-btn" title={`${t('app.redo')} (Ctrl+Shift+Z)`} disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
      <span className="doc-name">
        <Icon name="folder" />
        <b>{campaign?.name ?? t('campaign.none')}</b>
        <span className="hint">{campaign ? (saving ? t('campaign.saving') : dirty ? t('campaign.unsaved') : t('campaign.saved')) : t('campaign.notSaved')}</span>
      </span>
      {campaign && <DocTabs />}
      <button className="ab-btn" title={t('panels.menu')} onClick={(e) => setPanelsMenu(panelsMenu ? null : e.currentTarget.getBoundingClientRect())}><Icon name="list" /><span>{t('panels.menu')}</span></button>
      {panelsMenu && <PanelsMenu anchor={panelsMenu} onClose={() => setPanelsMenu(null)} />}
      <div className="ab-right">
        <button
          className={`pill ${!tableOpen ? 'off' : blackout ? 'black' : ''}`}
          onClick={(e) => { setTableMenu(null); setMenu(menu ? null : e.currentTarget.getBoundingClientRect()); }}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu(null);
            // From the keyboard (context menu key, Shift+F10) there is no mouse position: under the status.
            const r = e.currentTarget.getBoundingClientRect();
            setTableMenu(e.clientX === 0 && e.clientY === 0 ? { x: r.right, y: r.bottom } : { x: e.clientX, y: e.clientY });
          }}
        >
          <span className="dot" />
          {tableOpen ? `${monitor?.name ?? t('table.monitor')} · ${rotation}°${blackout ? ` · ${t('tool.blackout')}` : ''}` : t('status.tableOff')}
        </button>
        <button className="ab-btn" title={t('settings.open')} aria-label={t('settings.open')} onClick={() => openSettings('appearance')}><Icon name="gear" /></button>
      </div>
      {menu && <MonitorMenu anchor={menu} onClose={() => setMenu(null)} />}
      {tableMenu && <TableMenu at={tableMenu} onClose={() => setTableMenu(null)} />}
    </header>
  );
}

function Ribbon() {
  const { t } = useI18n();
  const ws = useStore((s) => s.ws);
  const tool = useStore((s) => s.tool);
  const flags = useStore((s) => ({ snap: s.snap, testToken: !!s.testToken, viewAsPlayer: s.viewAsPlayer, moveLock: s.moveLock, tvGrid: s.tvGrid, blackout: s.scene.table.blackout, fogMode: s.fogMode, dmFogHidden: s.dmFogHidden, editStart: s.editStart, onTv: !!s.scenePath && s.scenePath === s.tvScenePath }));
  const [resetting, setResetting] = useState(false);
  const mapSettings = useStore((s) => s.mapSettingsOpen);
  const [tab, setTab] = useState(0);
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<DOMRect | null>(null);
  const def = WORKSPACES[ws];
  // Every workspace has at least one ribbon tab.
  const activeTab = def.tabs[Math.min(tab, def.tabs.length - 1)]!;
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setTab(0), [ws]);

  const isActive = (b: RibbonButton): boolean => {
    if (b.tool) return tool === b.tool;
    if (b.id === 'toggle:snap') return flags.snap;
    if (b.id === 'toggle:viewAsPlayer') return flags.viewAsPlayer;
    if (b.id === 'toggle:testToken') return flags.testToken;
    if (b.id === 'toggle:moveLock') return flags.moveLock;
    if (b.id === 'toggle:blackout') return flags.blackout;
    if (b.id === 'toggle:tvGrid') return flags.tvGrid;
    if (b.id === 'fogmode:reveal') return flags.fogMode === 'reveal';
    if (b.id === 'fogmode:hide') return flags.fogMode === 'hide';
    if (b.id === 'fog:dmHide') return flags.dmFogHidden;
    if (b.id === 'toggle:editStart') return flags.editStart;
    if (b.id === 'scene:toTv') return flags.onTv;
    if (b.id === 'edit:paste') return tool === 'paste';
    if (b.id === 'grid:calibrate') return tool === 'calibrate';
    return false;
  };

  const run = (b: RibbonButton, el: HTMLElement) => {
    // In the Map Forge a tool's panel opens on the right (E-102).
    if (b.panel && state.ws === 'forge') openToolPanel(b.panel);
    if (b.tool) return setTool(b.tool);
    switch (b.id) {
      case 'toggle:snap': return toggle('snap');
      case 'toggle:viewAsPlayer': return toggle('viewAsPlayer');
      case 'toggle:testToken': return setTestToken(!state.testToken, mapCommands.centre() ?? undefined);
      case 'toggle:moveLock': return toggle('moveLock');
      case 'toggle:blackout': return toggleBlackout();
      case 'toggle:tvGrid': return toggle('tvGrid');
      case 'toggle:editStart': return void setEditStart(!flags.editStart);
      case 'scene:reset': return setResetting(true);
      case 'scene:toTv': return void (state.scenePath && putOnTv(state.scenePath));
      case 'party:place': return placeParty();
      case 'map:settings': return openMapSettings();
      case 'fit': return mapCommands.fit();
      case 'fog:hideAll': return fogAll(false);
      case 'fog:dmHide': return toggleDmFog();
      case 'fogmode:reveal': return setFogMode('reveal');
      case 'fogmode:hide': return setFogMode('hide');
      case 'panel:fog': return focusPanel('fog', currentLayout());
      case 'panel:sound': return focusPanel('sound', currentLayout());
      case 'panel:mapSound': return focusPanel('mapSound', currentLayout());
      case 'panel:handouts': return focusPanel('handouts', currentLayout());
      case 'audio:stop': return stopAll();
      case 'fog:revealAll': return fogAll(true);
      case 'edit:copy': return void copyNow();
      case 'edit:cut': return void cutNow();
      case 'edit:paste': return void startPasteCommand();
      case 'grid:calibrate': return startCalibration();
      case 'vault:import': return void importVaultAssets();
      case 'vault:pack': return void startPackImport();
      case 'turn:next': return nextTurn();
      case 'templates:clear': return clearTemplates();
      case 'table:open': return void openTable();
      case 'table:rotate': return rotateTable();
      case 'table:move': return setMenu(el.getBoundingClientRect());
      // The table's calibration is a device setting now (E-101).
      case 'panel:table': return openSettings('table');
      case 'panel:encounter': return focusPanel('encounter', currentLayout());
      case 'panel:assets': return;
      case 'map:import':
        void importMapIntoCampaign().then((handled) => { if (!handled) fileRef.current?.click(); });
        return;
      case 'creature:new':
      case 'creature:newPc': return newCreature(b.id === 'creature:newPc' ? 'pc' : 'monster', t(b.id === 'creature:newPc' ? 'tool.newPc' : 'tool.newCreature'));
    }
  };

  return (
    <section className="ribbon">
      <div className="ws-switch">
        <span className="lbl">{t('app.workspace')}</span>
        <button className="ws-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="wsic"><Icon name={def.icon} /></span>{t(def.name)}<Icon name="chev" />
        </button>
        {open && (
          <div className="ws-menu" onMouseLeave={() => setOpen(false)}>
            {WORKSPACE_ORDER.map((id) => (
              <button key={id} className={`ws-item ${id === ws ? 'on' : ''}`} onClick={() => { setWorkspace(id); setOpen(false); }}>
                <span className="wsic"><Icon name={WORKSPACES[id].icon} /></span>
                <span><b>{t(WORKSPACES[id].name)}</b><span>{t(WORKSPACES[id].desc)}</span></span>
              </button>
            ))}
          </div>
        )}
      </div>
      <nav className="r-tabs" role="tablist">
        {def.tabs.map((tb, i) => (
          <button key={tb.label} role="tab" aria-selected={tb === activeTab} className={`r-tab ${tb === activeTab ? 'on' : ''}`} onClick={() => setTab(i)}>{t(tb.label)}</button>
        ))}
      </nav>
      <div className="r-tools">
        {activeTab.groups.map((g) => (
          <div key={g.label} className="r-group">
            <div className="tools">
              {g.buttons.map((b) => (
                <button key={b.id} className={`tool ${isActive(b) ? (b.tool ? 'on' : 'active') : ''}`} disabled={!!b.soon} title={b.soon ? t('tool.soon', { tool: t(b.label), n: b.soon }) : t(b.label)} onClick={(e) => run(b, e.currentTarget)}>
                  <Icon name={b.icon} /><span>{t(b.label)}</span>
                </button>
              ))}
            </div>
            <div className="glabel">{t(g.label)}</div>
          </div>
        ))}
      </div>
      <input ref={fileRef} type="file" hidden accept=".png,.jpg,.jpeg,.webp,.mp4,.webm,image/png,image/jpeg,image/webp,video/mp4,video/webm" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importMapFile(f); e.target.value = ''; }} />
      {menu && <MonitorMenu anchor={menu} onClose={() => setMenu(null)} />}
      {resetting && <ResetSceneDialog onClose={() => setResetting(false)} />}
      {mapSettings && <MapSettingsDialog onClose={() => openMapSettings(false)} />}
    </section>
  );
}

/**
 * Right click on the table status (E-101): the table's most used commands – open or close it,
 * blackout, rotation, the monitor it is on, and its calibration.
 */
function TableMenu({ at, onClose }: { at: { x: number; y: number }; onClose: () => void }) {
  const { t } = useI18n();
  const tableOpen = useStore((s) => s.tableOpen);
  const blackout = useStore((s) => s.scene.table.blackout);
  const rotation = useStore((s) => s.scene.table.rotation);
  const monitors = useStore((s) => s.monitors);
  const current = useStore((s) => s.tableMonitor);
  const ref = useRef<HTMLDivElement>(null);
  // Set up once: the title bar renders often, and the menu keeps its focus meanwhile.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) closeRef.current(); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    const id = setTimeout(() => { document.addEventListener('mousedown', close); document.addEventListener('contextmenu', close); }, 0);
    document.addEventListener('keydown', esc);
    ref.current?.querySelector('button')?.focus();
    return () => { clearTimeout(id); document.removeEventListener('mousedown', close); document.removeEventListener('contextmenu', close); document.removeEventListener('keydown', esc); };
  }, []);
  const run = (fn: () => unknown) => () => { void fn(); onClose(); };
  return (
    <div ref={ref} className="menu" role="menu" aria-label={t('table.menu')} style={{ left: Math.max(8, Math.min(at.x - 250, innerWidth - 288)), top: at.y + 4 }}>
      <div className="mh">{t('table.menu')}</div>
      <button role="menuitem" onClick={run(() => (tableOpen ? closeTable().catch((err: unknown) => { log('log.tableCloseFailed', { error: String(err) }); emit(); }) : openTable()))}><Icon name="monitor" /><span>{t(tableOpen ? 'table.close' : 'table.open')}</span></button>
      <button role="menuitemcheckbox" aria-checked={blackout} className={blackout ? 'on' : ''} onClick={run(toggleBlackout)}><Icon name="blackout" /><span>{t('tool.blackout')}</span></button>
      <div className="mh">{t('table.rotation')}</div>
      <div className="seg menu-seg" role="group" aria-label={t('table.rotation')}>
        {([0, 90, 180, 270] as const).map((r) => <button key={r} role="menuitemradio" aria-checked={rotation === r} className={rotation === r ? 'on' : ''} onClick={() => setTableRotation(r)}>{r}°</button>)}
      </div>
      {monitors.length > 0 && <div className="mh">{t('table.moveTo')}</div>}
      {monitors.map((m) => (
        <button key={m.index} role="menuitemradio" aria-checked={tableOpen && m.index === current} className={tableOpen && m.index === current ? 'on' : ''} onClick={run(() => (tableOpen ? moveTableTo(m.index) : openTable(m.index)))}>
          <Icon name="monmove" /><span><b>{m.name}</b><small>{m.width}×{m.height}</small></span>
        </button>
      ))}
      <div className="mh" />
      <button role="menuitem" disabled={!tableOpen} title={tableOpen ? undefined : t('checkSquare.needsTable')} onClick={run(() => showCheckSquare(true))}><Icon name="ruler" /><span>{t('settings.tableLink')}</span></button>
      <button role="menuitem" onClick={run(() => openSettings('table'))}><Icon name="gear" /><span>{t('settings.tableSettings')}</span></button>
    </div>
  );
}

/**
 * Menu "Windows": the panels this workspace offers, with their state – a click shows a closed one
 * or closes an open one. "Choose panels …" sets which panels the workspace offers (DC-120).
 */
function PanelsMenu({ anchor, onClose }: { anchor: DOMRect; onClose: () => void }) {
  const { t } = useI18n();
  const layout = useStore((s) => layoutOf(s.ws, s.forgeCatalog));
  useSyncExternalStore(dock.subscribe, dock.getLayout);
  const [choosing, setChoosing] = useState(false);
  const offered = layoutPanels(layout);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.menu')) onClose(); };
    const id = setTimeout(() => document.addEventListener('click', close), 0);
    return () => { clearTimeout(id); document.removeEventListener('click', close); };
  }, [onClose]);
  const item = (id: PanelId) => {
    const open = dock.isVisible(id);
    return (
      <button key={id} className={open ? 'on' : ''} aria-pressed={open} onClick={() => { if (open) dock.hide(id); else focusPanel(id); onClose(); }}>
        <Icon name={open ? 'eye' : 'eyeoff'} /><span>{t(PANEL_TITLES[id])}</span>
      </button>
    );
  };
  if (choosing) {
    return (
      <div className="menu" style={{ left: Math.max(8, anchor.left), top: anchor.bottom + 4 }}>
        <div className="mh">{t('panels.chooseTitle', { ws: t(layoutName(layout)) })}</div>
        {choosablePanels(layout).map((id) => (
          <label key={id} className="menu-check">
            <input type="checkbox" checked={offered.includes(id)} onChange={(e) => offerPanel(layout, id, e.target.checked)} />
            <span>{t(PANEL_TITLES[id])}</span>
          </label>
        ))}
        <div className="mh" />
        <button onClick={() => offerPanel(layout, null, true)}><Icon name="undo" /><span>{t('panels.chooseDefault')}</span></button>
        <button onClick={() => setChoosing(false)}><Icon name="check" /><span>{t('panels.chooseDone')}</span></button>
      </div>
    );
  }
  return (
    <div className="menu" style={{ left: Math.max(8, anchor.left), top: anchor.bottom + 4 }}>
      <div className="mh">{t('panels.workspace')}</div>
      {offered.map(item)}
      <div className="mh" />
      <button onClick={() => setChoosing(true)}><Icon name="sliders" /><span>{t('panels.choose')}</span></button>
      <button onClick={() => { dock.resetLayout(); onClose(); }}><Icon name="undo" /><span>{t('panels.reset')}</span></button>
    </div>
  );
}

function DockArea({ layout }: { layout: LayoutId }) {
  const { t } = useI18n();
  // The first layout before the first render, so a workspace never shows the previous one; a switch
  // between the Map Forge's two layouts (E-101) after rendering, before the screen shows it – the dock's
  // subscribers then update outside another component's render.
  const shown = useRef<LayoutId | null>(null);
  if (shown.current === null) {
    activateLayout(layout);
    shown.current = layout;
  }
  useLayoutEffect(() => {
    if (shown.current === layout) return;
    activateLayout(layout);
    shown.current = layout;
  }, [layout]);
  // The map editor shows only the chosen tool's panel from the start (E-102, DM 2026-12-01).
  useLayoutEffect(() => {
    if (layout === 'forge') openToolPanel(forgeToolPanel(state.tool));
  }, [layout]);
  const labels = useMemo(
    () => ({ collapse: t('panels.collapse'), expand: t('panels.expand'), close: t('panels.close'), collapseZone: t('panels.collapseZone'), expandZone: t('panels.expandZone'), pin: t('panels.pin'), resize: t('panels.resize') }),
    [t],
  );
  const titleOf = useMemo(() => (id: string) => t(PANEL_TITLES[id as PanelId] ?? 'panel.map'), [t]);
  return <DockHost manager={dock} canvas={PANEL_CONTENT[layoutDef(layout).center]()} labels={labels} titleOf={titleOf} floating={floatingBackend()} bottomSpansFullWidth={BOTTOM_SPANS_FULL_WIDTH} />;
}

function StatusBar() {
  const { t } = useI18n();
  const ws = useStore((s) => s.ws);
  const tableOpen = useStore((s) => s.tableOpen);
  const blackout = useStore((s) => s.scene.table.blackout);
  const fog = useStore((s) => s.scene.fog);
  const visible = useStore((s) => s.visible);
  const map = useStore((s) => s.scene.map);
  const round = useStore((s) => s.round);
  const grid = useStore((s) => s.scene.map.grid);
  // Counted again when something changed, not with every step of a dragged figure (it is put down with a
  // change): on its way the fog is another object with every step, so the fog itself is no reason to count.
  const content = useStore(() => getContentVersion());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const explored = useMemo(() => Math.round(exploredShare(fog, visible, map.widthPx, map.heightPx, 40) * 100), [content, map.widthPx, map.heightPx]);
  // Grid and explored share belong to a map: not shown where none is worked on (assets, creatures).
  const onMap = ws !== 'vault' && ws !== 'creatures';
  return (
    <footer className="statusbar">
      <span>{t(WORKSPACES[ws].name)}</span>
      {onMap && (
        <>
          <span className="sep" />
          <span>{t('props.grid')} {grid.feetPerCell} ft · <span className="mono">{grid.cellWidth.toFixed(1)} px</span></span>
          <span className="sep" />
          <span>{t('status.explored')} <span className="mono">{explored} %</span></span>
        </>
      )}
      {ws === 'play' && (<><span className="sep" /><span>{t('init.round', { n: round })}</span></>)}
      <span className="sep" />
      <span className={!tableOpen ? '' : blackout ? 'bad' : 'safe'}>● {!tableOpen ? t('status.tableOff') : blackout ? t('status.tableBlack') : t('status.tableSafe')}</span>
    </footer>
  );
}

/**
 * The open documents as tabs in the title bar (E-30, DC-034): a click shows one, the ✕ (or a
 * middle click) closes it, the context menu puts it on the TV. The TV's scene carries a TV mark;
 * a tab a dot while its changes are not saved yet. Closing the TV's scene asks first.
 */
function DocTabs() {
  const { t } = useI18n();
  const tabs = useStore((s) => s.tabs);
  // In the Creatures workspace the creature shown; elsewhere the scene or map behind the tabs.
  const catalogOn = useStore((s) => s.ws === 'forge' && s.forgeCatalog);
  const active = useStore((s) => (s.ws === 'creatures' ? s.creatureTab : s.ws === 'vault' ? s.assetTab : (s.ws === 'forge' && !s.forgeCatalog) || s.ws === 'play' ? s.activeTab : null));
  const creatures = useStore((s) => s.creatures);
  const assets = useStore((s) => s.vault.items);
  // Asset tabs whose draft has changes not saved with OK.
  const editor = useStore((s) => s.vault.editor);
  const drafts = useStore((s) => s.vault.drafts);
  const changed = new Set([...(editor ? [editor] : []), ...Object.values(drafts)].filter(draftChanged).map((e) => `asset:${e.relPath}`));
  const tv = useStore((s) => s.tvScenePath);
  const pending = useStore((s) => s.dirty || s.saving);
  const [menu, setMenu] = useState<{ id: string; at: DOMRect } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; at: DOMRect; draft?: boolean } | null>(null);
  // More tabs than fit (DC-212): no scroll bar over them – the wheel moves them, the tab shown comes into view.
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector('.doc-tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, catalogOn, tabs.length]);
  const close = (id: string, el: HTMLElement) => {
    const at = el.closest('.doc-tab')!.getBoundingClientRect();
    // The TV's scene and an asset with an unsaved draft ask first.
    if (id === tv) setConfirm({ id, at });
    else if (changed.has(id)) setConfirm({ id, at, draft: true });
    else void closeTab(id);
  };
  // A creature's tab carries its name as it is now (renamed in its stat block).
  const nameOf = (tab: DocTab) =>
    tab.kind === 'creature' ? creatures.find((c) => `creature:${c.id}` === tab.id)?.name ?? tab.name
    : tab.kind === 'asset' ? assets.find((a) => `asset:${a.relPath}` === tab.id)?.asset.name ?? tab.name
    : tab.name;
  return (
    <div
      ref={strip}
      className="doc-tabs"
      role="tablist"
      aria-label={t('tabs.label')}
      onWheel={(e) => {
        if (e.deltaY && !e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
      }}
    >
      {/* The map catalog (E-32): always first, opens the Map Forge on it. */}
      <div className={`doc-tab doc-tab-fixed ${catalogOn ? 'on' : ''}`}>
        <button role="tab" aria-selected={catalogOn} className="doc-tab-name" title={t('mapCatalog.tabHint')} onClick={() => { if (state.ws !== 'forge') setWorkspace('forge'); showMapCatalog(); }}>
          <Icon name="grid" /><span>{t('mapCatalog.tab')}</span>
        </button>
      </div>
      {tabs.map((tab) => {
        const on = tab.id === active;
        const name = nameOf(tab);
        return (
          <div
            key={tab.id}
            className={`doc-tab ${on ? 'on' : ''}`}
            onAuxClick={(e) => e.button === 1 && close(tab.id, e.currentTarget)}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({ id: tab.id, at: e.currentTarget.getBoundingClientRect() });
            }}
          >
            <button role="tab" aria-selected={on} className="doc-tab-name" title={name} onClick={() => void showTab(tab.id)}>
              <Icon name={tab.kind === 'map' ? 'map' : tab.kind === 'creature' ? 'token' : tab.kind === 'asset' ? 'cube' : 'flag'} />
              <span>{name}</span>
              {tab.id === tv && <span className="doc-tab-tv" title={t('tabs.onTv')} aria-label={t('tabs.onTv')}><Icon name="monitor" /></span>}
              {((on && pending && (tab.kind === 'scene' || tab.kind === 'map')) || tab.unsaved || changed.has(tab.id)) && <span className="doc-tab-dot" aria-label={t('tabs.unsaved')} />}
            </button>
            <button className="doc-tab-close" title={t('tabs.close')} aria-label={`${t('tabs.close')}: ${name}`} onClick={(e) => close(tab.id, e.currentTarget)}><Icon name="close" /></button>
          </div>
        );
      })}
      {menu && (
        <TabMenu at={menu.at} onClose={() => setMenu(null)}>
          {menu.id.startsWith('creature:') || menu.id.startsWith('asset:') ? null : menu.id.startsWith('map:') ? (
            <button onClick={() => { void newSceneOnMap(menu.id.slice(4)); setMenu(null); }}><Icon name="plus" /><span>{t('tabs.newScene')}</span></button>
          ) : (
            <button disabled={menu.id === tv} onClick={() => { void putOnTv(menu.id); setMenu(null); }}><Icon name="monitor" /><span>{t('tool.sceneToTv')}</span></button>
          )}
          <button onClick={(e) => { const at = menu.at; setMenu(null); if (menu.id === tv) setConfirm({ id: menu.id, at }); else if (changed.has(menu.id)) setConfirm({ id: menu.id, at, draft: true }); else void closeTab(menu.id); e.stopPropagation(); }}><Icon name="close" /><span>{t('tabs.close')}</span></button>
        </TabMenu>
      )}
      {confirm && (
        <TabMenu at={confirm.at} onClose={() => setConfirm(null)}>
          <p className="tab-confirm">{t(confirm.draft ? 'tabs.closeDraft' : 'tabs.closeTv')}</p>
          <div className="library-buttons tab-confirm-buttons">
            <button className="btn sm danger" onClick={() => { void closeTab(confirm.id); setConfirm(null); }}>{t(confirm.draft ? 'tabs.discard' : 'tabs.closeAnyway')}</button>
            <button className="btn sm" autoFocus onClick={() => setConfirm(null)}>{t('start.cancel')}</button>
          </div>
        </TabMenu>
      )}
    </div>
  );
}

/** A small menu under a tab; a click elsewhere or Esc closes it. */
function TabMenu({ at, onClose, children }: { at: DOMRect; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const doc = ref.current?.ownerDocument ?? document;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    // Keys in the menu stay there: an editor behind it must not take Esc (cancel) or Enter (OK).
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && !ref.current?.contains(e.target as Node)) return;
      e.stopPropagation();
      if (e.key === 'Escape') onClose();
    };
    const id = setTimeout(() => doc.addEventListener('click', click), 0);
    doc.addEventListener('keydown', key);
    return () => { clearTimeout(id); doc.removeEventListener('click', click); doc.removeEventListener('keydown', key); };
  }, [onClose]);
  return <div ref={ref} className="menu tab-menu" role="menu" style={{ left: at.left, top: at.bottom + 2 }}>{children}</div>;
}
