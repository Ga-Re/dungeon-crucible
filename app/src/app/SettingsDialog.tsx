/**
 * The settings dialog (E-101): settings of this device, by section – the look (theme, language),
 * the fog's look and the table's calibration. A change holds at once; nothing to confirm.
 */
import { useEffect, useState } from 'react';
import { cellSizeIn, cellsVisibleOnTable, inchesPerCellFrom, MEASURE_UNITS, pixelsPerInch, type MeasureUnit } from '../core/grid';
import { LOCALES, resolveLocale, useI18n, type LocaleSetting } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { FADE_MAX_SECONDS, FADE_STEP_SECONDS, FOG_EDGE, FOG_MOTION, FOG_QUALITIES, FOG_SPEED, speedOfStep, stepOfSpeed } from './fog-settings';
import { SETTINGS_SECTIONS, openSettings, setDrawGuide, setStepFollows, setCaveBelowGuide, setRoomAsk, setFogLook, showCheckSquare, updateCalibration, useStore, type SettingsSection } from './store';
import { SKINS, applySkin, readSkin, type Skin } from './skin';
import { deviceStorage } from './deviceStorage';
import { readMeasureUnit, saveMeasureUnit } from './tableDevice';
import './start.css';

const SECTIONS: Record<SettingsSection, { icon: IconName; label: MessageKey }> = {
  appearance: { icon: 'palette', label: 'settings.appearance' },
  fog: { icon: 'fog', label: 'settings.fog' },
  table: { icon: 'monitor', label: 'settings.table' },
};

export function SettingsDialog() {
  const { t } = useI18n();
  const section = useStore((s) => s.settingsOpen);
  const open = section !== null;
  useEffect(() => {
    if (!open) return;
    // Closed, the focus goes back where the dialog was opened from (the gear, a panel's button).
    const from = document.activeElement as HTMLElement | null;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && openSettings(null);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('keydown', esc);
      from?.focus();
    };
  }, [open]);
  if (!section) return null;
  return (
    <div className="start-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && openSettings(null)}>
      <div className="start-dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <h2 id="settings-title">{t('settings.title')}</h2>
        <nav className="settings-nav" role="tablist" aria-orientation="vertical">
          {SETTINGS_SECTIONS.map((id) => (
            <button
              key={id}
              role="tab"
              id={`settings-tab-${id}`}
              aria-selected={id === section}
              aria-controls="settings-panel"
              className={id === section ? 'on' : ''}
              autoFocus={id === section}
              onClick={() => openSettings(id)}
            >
              <Icon name={SECTIONS[id].icon} /><span>{t(SECTIONS[id].label)}</span>
            </button>
          ))}
        </nav>
        <div className="settings-body" role="tabpanel" id="settings-panel" aria-labelledby={`settings-tab-${section}`}>
          {section === 'appearance' && <AppearanceSettings />}
          {section === 'fog' && <FogDeviceSettings />}
          {section === 'table' && <TableCalibrationSettings />}
        </div>
        <div className="start-buttons settings-buttons">
          <button type="button" className="btn pri" onClick={() => openSettings(null)}>{t('settings.close')}</button>
        </div>
      </div>
    </div>
  );
}

function AppearanceSettings() {
  const { t, setting, setLocale } = useI18n();
  const system = LOCALES.find((l) => l.id === resolveLocale('system'))!.label;
  const [skin, setSkin] = useState<Skin>(() => readSkin(deviceStorage()));
  const pick = (s: Skin) => {
    setSkin(s);
    applySkin(s, deviceStorage());
  };
  return (
    <>
      <div className="sec">{t('settings.appearance')}</div>
      <div className="row"><label id="set-theme">{t('app.theme')}</label>
        <div className="seg" role="group" aria-labelledby="set-theme">
          {SKINS.map((s) => <button key={s} className={skin === s ? 'on' : ''} aria-pressed={skin === s} onClick={() => pick(s)}>{t(`theme.${s}`)}</button>)}
        </div>
      </div>
      <div className="row"><label htmlFor="set-lang">{t('app.language')}</label>
        <select id="set-lang" value={setting} onChange={(e) => setLocale(e.target.value as LocaleSetting)}>
          <option value="system">{t('app.languageSystem', { language: system })}</option>
          {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
      </div>
      <MapEditorSettings />
    </>
  );
}

/** How the Map Forge draws (DM 2026-12-01): the dashed guide to the pointer while drawing. */
function MapEditorSettings() {
  const { t } = useI18n();
  const guide = useStore((s) => s.drawGuide);
  const follows = useStore((s) => s.stepFollows);
  const below = useStore((s) => s.caveBelowGuide);
  const roomAsk = useStore((s) => s.roomAsk);
  return (
    <>
      <div className="sec">{t('settings.mapEditor')}</div>
      <label className="settings-check"><input type="checkbox" checked={guide} onChange={(e) => setDrawGuide(e.target.checked)} />{t('settings.drawGuide')}</label>
      <label className="settings-check"><input type="checkbox" checked={follows} onChange={(e) => setStepFollows(e.target.checked)} />{t('settings.stepFollows')}</label>
      <label className="settings-check"><input type="checkbox" checked={below} onChange={(e) => setCaveBelowGuide(e.target.checked)} />{t('settings.caveBelowGuide')}</label>
      <label className="settings-check"><input type="checkbox" checked={roomAsk} onChange={(e) => setRoomAsk(e.target.checked)} />{t('settings.roomAsk')}</label>
    </>
  );
}

/** How the fog looks and spreads on this device (T-136, T-245, T-246, T-249). */
function FogDeviceSettings() {
  const { t } = useI18n();
  const look = useStore((s) => s.fogLook);
  const step = stepOfSpeed(look.speed);
  const living = look.quality !== 'off';
  return (
    <>
      <p className="hint">{t('settings.fogHint')}</p>
      <div className="sec">{t('fog.spread')}</div>
      <div className="row"><label htmlFor="f-speed">{t('fog.speed')}</label>
        <div className="settings-slider">
          <input id="f-speed" type="range" min={0} max={FOG_SPEED.steps} step={1} value={step} onChange={(e) => setFogLook({ speed: speedOfStep(Number(e.target.value)) })} />
          <span className="mono hint">{Number.isFinite(look.speed) ? `${look.speed} ${t('fog.cellsPerSecond')}` : t('fog.instant')}</span>
        </div>
      </div>
      <div className="row"><label htmlFor="f-fade">{t('fog.transition')}</label>
        <div className="settings-slider">
          <input id="f-fade" type="range" min={0} max={FADE_MAX_SECONDS} step={FADE_STEP_SECONDS} value={look.fadeSeconds} onChange={(e) => setFogLook({ fadeSeconds: Number(e.target.value) })} />
          <span className="mono hint">{look.fadeSeconds.toFixed(2)} s</span>
        </div>
      </div>
      <div className="row"><label>{t('fog.coverFrom')}</label>
        <div className="seg">
          <button className={look.coverFrom === 'middle' ? 'on' : ''} onClick={() => setFogLook({ coverFrom: 'middle' })}>{t('fog.middle')}</button>
          <button className={look.coverFrom === 'random' ? 'on' : ''} onClick={() => setFogLook({ coverFrom: 'random' })}>{t('fog.random')}</button>
        </div>
      </div>

      <div className="sec">{t('fog.animation')}</div>
      <div className="row"><label>{t('fog.quality')}</label>
        <div className="seg">
          {FOG_QUALITIES.map((q) => <button key={q} className={look.quality === q ? 'on' : ''} onClick={() => setFogLook({ quality: q })}>{t(`fog.quality.${q}`)}</button>)}
        </div>
      </div>
      <div className="row"><label htmlFor="f-edge">{t('fog.edge')}</label><input id="f-edge" type="range" min={0} max={FOG_EDGE.max} step={FOG_EDGE.step} value={look.edge} disabled={!living} onChange={(e) => setFogLook({ edge: Number(e.target.value) })} /></div>
      <div className="row"><label htmlFor="f-motion">{t('fog.motion')}</label><input id="f-motion" type="range" min={0} max={FOG_MOTION.max} step={FOG_MOTION.step} value={look.motion} disabled={!living} onChange={(e) => setFogLook({ motion: Number(e.target.value) })} /></div>
      <label className="settings-check"><input type="checkbox" checked={look.softEdges} disabled={living} onChange={(e) => setFogLook({ softEdges: e.target.checked })} />{t('fog.softEdges')}</label>
      {living && <p className="hint">{t('fog.softEdgesLiving')}</p>}
    </>
  );
}

/**
 * How large a cell of the map is on the table (DC-054): one inch at first, or whatever the DM's
 * miniatures and tiles need – typed in centimetres or inches. The unit is the device's, the same
 * the check square is measured in; the size itself is kept in inches as before.
 */
function CellSizeField({ inchesPerCell }: { inchesPerCell: number }) {
  const { t, locale } = useI18n();
  const show = (inches: number, u: MeasureUnit) => cellSizeIn(inches, u).toLocaleString(locale, { maximumFractionDigits: 2, useGrouping: false });
  const [unit, setUnit] = useState<MeasureUnit>(() => readMeasureUnit(deviceStorage()));
  // What is typed stays as typed (a size half typed is no size yet); the table follows every valid one.
  // Read once: nothing else changes the size while this section of the modal dialog is shown.
  const [text, setText] = useState(() => show(inchesPerCell, unit));
  const valid = inchesPerCellFrom(text, unit) !== null;
  const pick = (u: MeasureUnit) => {
    setUnit(u);
    saveMeasureUnit(deviceStorage(), u);
    setText(show(inchesPerCell, u));
  };
  return (
    <>
      <div className="row"><label htmlFor="t-cell">{t('table.cellSize')}</label>
        <div className="settings-pair">
          <input
            id="t-cell"
            type="text"
            inputMode="decimal"
            value={text}
            aria-invalid={!valid}
            aria-describedby="t-cell-hint"
            onChange={(e) => {
              setText(e.target.value);
              const inches = inchesPerCellFrom(e.target.value, unit);
              if (inches !== null) updateCalibration({ inchesPerCell: inches });
            }}
          />
          <div className="seg" role="group" aria-label={t('checkSquare.unit')}>
            {MEASURE_UNITS.map((u) => <button key={u} type="button" className={u === unit ? 'on' : ''} aria-pressed={u === unit} onClick={() => pick(u)}>{t(u === 'cm' ? 'checkSquare.cm' : 'checkSquare.in')}</button>)}
          </div>
        </div>
      </div>
      <div className="row"><label />
        {valid
          ? <span className="hint" id="t-cell-hint">{t('table.cellSizeHint')}</span>
          : <span className="hint setting-refused" id="t-cell-hint" role="alert">{t('table.cellSizeInvalid')}</span>}
      </div>
    </>
  );
}

/**
 * The table's calibration on this device (E-101): the TV's resolution and the size of a cell; the
 * scale comes from measuring the check square on the TV (DC-054).
 */
function TableCalibrationSettings() {
  const { t, locale } = useI18n();
  const table = useStore((s) => s.scene.table);
  const tableOpen = useStore((s) => s.tableOpen);
  const ppi = pixelsPerInch(table.display) * table.ppiCorrection;
  const fit = cellsVisibleOnTable(table.display, table.inchesPerCell, table.ppiCorrection);
  return (
    <>
      <p className="hint">{t('settings.tableHint')}</p>
      <div className="sec">{t('table.physical')}</div>
      <div className="row"><label>{t('table.resolution')}</label>
        <div className="settings-pair">
          <input aria-label={t('table.width')} type="number" min={1} value={table.display.widthPx} onChange={(e) => updateCalibration({ display: { ...table.display, widthPx: Math.max(1, Math.round(Number(e.target.value))) } })} />
          <input aria-label={t('table.height')} type="number" min={1} value={table.display.heightPx} onChange={(e) => updateCalibration({ display: { ...table.display, heightPx: Math.max(1, Math.round(Number(e.target.value))) } })} />
        </div>
      </div>
      <CellSizeField inchesPerCell={table.inchesPerCell} />
      <div className="row"><label>{t('table.ppi')}</label><span className="mono">{ppi.toLocaleString(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 })}</span></div>
      <div className="row"><label /><span className="hint">{t('table.cellsFit', { cols: fit.cols, rows: fit.rows })}</span></div>
      <div className="row"><label />
        <div>
          <button className="btn" disabled={!tableOpen} onClick={() => { openSettings(null); showCheckSquare(true); }}><Icon name="ruler" />{t('checkSquare.start')}</button>
          {!tableOpen && <p className="hint">{t('checkSquare.needsTable')}</p>}
        </div>
      </div>
    </>
  );
}
