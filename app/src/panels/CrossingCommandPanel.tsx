/**
 * Command panel of "Übergang" (E-95, E-6): over the map at its top right, not modal. The kind (or
 * auto: chosen from what it spans) and width of the next crossing drawn by hand; each crossing is
 * one step of undo. OK or Escape ends the tool.
 */
import type { KeyboardEvent } from 'react';
import { CROSSING_KINDS, type CrossingKind } from '../core/build/intent';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { endCrossingCommand, updateCrossingCommand, useStore } from '../app/store';

export function CrossingCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.crossingCommand);
  if (!c) return null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      endCrossingCommand();
    }
  };
  return (
    <form className="command-panel" aria-labelledby="crossing-cmd-title" onKeyDown={onKey} onSubmit={(e) => { e.preventDefault(); endCrossingCommand(); }}>
      <div className="cmd-head">
        <b id="crossing-cmd-title">{t('crossing.cmd.title')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={endCrossingCommand}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <label className="cmd-field">
          <span>{t('crossing.kind')}</span>
          <select value={c.kind} onChange={(e) => updateCrossingCommand({ kind: e.target.value as 'auto' | CrossingKind })}>
            <option value="auto">{t('crossing.kind.auto')}</option>
            {CROSSING_KINDS.map((k) => <option key={k} value={k}>{t(`crossing.kind.${k}` as MessageKey)}</option>)}
          </select>
        </label>
        <label className="cmd-field">
          <span>{t('path.width')}</span>
          <input type="number" min={0.25} max={6} step={0.25} value={c.widthCells} onChange={(e) => updateCrossingCommand({ widthCells: Number(e.target.value) || 1 })} />
        </label>
        <p className="hint">{t('crossing.cmd.hint')}</p>
      </div>
      <div className="cmd-buttons">
        <button type="submit" className="btn pri">{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
