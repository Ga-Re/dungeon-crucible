/**
 * Command panel of "Wandlinie" (E-92, E-6): over the map at its top right, not modal. The style
 * of the next line and whether it is a castle wall (battlements, towers). Every line drawn is one
 * step of undo; OK draws the line being drawn and ends, Cancel or Escape drops it.
 */
import type { KeyboardEvent } from 'react';
import { WALL_LINE_STYLES } from '../core/build/terrainKeys';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { cancelWallLineCommand, finishWallLineCommand, updateWallLineCommand, useStore } from '../app/store';

export function WallLineCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.wallLineCommand);
  if (!c) return null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cancelWallLineCommand();
    }
  };
  return (
    <form
      className="command-panel"
      aria-labelledby="wall-line-cmd-title"
      onKeyDown={onKey}
      onSubmit={(e) => {
        e.preventDefault();
        finishWallLineCommand();
      }}
    >
      <div className="cmd-head">
        <b id="wall-line-cmd-title">{t('wallLine.cmd.title')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={cancelWallLineCommand}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <label className="cmd-field">
          <span>{t('wallLine.style')}</span>
          <select value={c.style} onChange={(e) => updateWallLineCommand({ style: e.target.value as (typeof WALL_LINE_STYLES)[number] })}>
            {WALL_LINE_STYLES.map((s) => (
              <option key={s} value={s}>{t(`wallLine.style.${s}` as MessageKey)}</option>
            ))}
          </select>
        </label>
        <label className="cmd-check">
          <input type="checkbox" checked={c.fortified} onChange={(e) => updateWallLineCommand({ fortified: e.target.checked })} />
          {t('wallLine.fortified')}
        </label>
        <p className="hint">{t('wallLine.cmd.hint')}</p>
      </div>
      <div className="cmd-buttons">
        <button type="button" className="btn" onClick={cancelWallLineCommand}>{t('start.cancel')}</button>
        <button type="submit" className="btn pri">{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
