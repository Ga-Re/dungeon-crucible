/**
 * "Tisch kalibrieren" (DC-054, E-8): while open, the TV shows only a check square on black. The DM
 * measures one side with a ruler and types it in, in centimetres or inches; OK gives the TV that
 * scale, Cancel or Escape leaves it as it was. A small command panel, not modal.
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import { MEASURE_UNITS, TV_DIAGONAL_INCHES, cellsVisibleOnTable, checkSquareSide, pixelsPerInch, ppiCorrectionFromCheckSquare, type MeasureUnit } from '../core/grid';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { finishCheckSquare, showCheckSquare, useStore } from './store';
import { readMeasureUnit, saveMeasureUnit } from './tableDevice';
import { deviceStorage } from './deviceStorage';

export function CheckSquarePanel() {
  const on = useStore((s) => s.checkSquare);
  const tableOpen = useStore((s) => s.tableOpen);
  // The table window closed: nothing left to measure.
  useEffect(() => {
    if (on && !tableOpen) showCheckSquare(false);
  }, [on, tableOpen]);
  return on ? <CheckSquareForm /> : null;
}

function CheckSquareForm() {
  const { t, locale } = useI18n();
  const table = useStore((s) => s.scene.table);
  const [unit, setUnit] = useState<MeasureUnit>(() => readMeasureUnit(deviceStorage()));
  const [text, setText] = useState('');
  const format = (n: number, digits: number) => n.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const unitLabel = t(unit === 'cm' ? 'checkSquare.cm' : 'checkSquare.in');
  // A comma is a decimal point too.
  const measured = Number(text.trim().replace(',', '.'));
  const correction = text.trim() ? ppiCorrectionFromCheckSquare(table.display, measured, unit) : null;
  const pick = (u: MeasureUnit) => {
    setUnit(u);
    saveMeasureUnit(deviceStorage(), u);
  };
  const onKey = (e: KeyboardEvent) => {
    // Keys typed here are not for the map or the app's shortcuts behind it.
    e.stopPropagation();
    if (e.key === 'Escape') showCheckSquare(false);
  };
  return (
    <form
      className="command-panel check-square-panel"
      noValidate
      aria-labelledby="check-square-title"
      onKeyDown={onKey}
      onSubmit={(e) => {
        e.preventDefault();
        if (correction !== null) finishCheckSquare(measured, unit);
      }}
    >
      <div className="cmd-head">
        <b id="check-square-title">{t('checkSquare.title')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={() => showCheckSquare(false)}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <p className="hint">{t('checkSquare.hint')}</p>
        <label className="cmd-field">
          <span>{t('checkSquare.measured')}</span>
          <div className="check-square-input">
            <input type="text" inputMode="decimal" value={text} autoFocus aria-invalid={correction === null && text.trim() !== ''} onChange={(e) => setText(e.target.value)} />
            <div className="seg" role="group" aria-label={t('checkSquare.unit')}>
              {MEASURE_UNITS.map((u) => <button key={u} type="button" className={u === unit ? 'on' : ''} aria-pressed={u === unit} onClick={() => pick(u)}>{t(u === 'cm' ? 'checkSquare.cm' : 'checkSquare.in')}</button>)}
            </div>
          </div>
        </label>
        <p className="hint">{t('checkSquare.now', { length: format(checkSquareSide(table.display, table.ppiCorrection, unit), 1), unit: unitLabel })}</p>
        {text.trim() !== '' && correction === null && (
          <p className="hint check-square-refused" role="alert">{t('checkSquare.refused', { min: TV_DIAGONAL_INCHES.min, max: TV_DIAGONAL_INCHES.max })}</p>
        )}
        {correction !== null && (() => {
          const fit = cellsVisibleOnTable(table.display, table.inchesPerCell, correction);
          return <p className="hint">{t('checkSquare.result', { ppi: format(pixelsPerInch(table.display) * correction, 1), cols: fit.cols, rows: fit.rows })}</p>;
        })()}
      </div>
      <div className="cmd-buttons">
        <button type="button" className="btn" onClick={() => showCheckSquare(false)}>{t('start.cancel')}</button>
        <button type="submit" className="btn pri" disabled={correction === null}>{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
