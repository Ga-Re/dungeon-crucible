/**
 * Command panel of "Quelle" (E-93, E-6, Teil B §12.2): over the map at its top right, not modal.
 * The river's width at its source and "Neu würfeln" for another meander; where the river proposed
 * ends. OK (Enter) paints it as water – one step of undo – and the tool stays for the next river;
 * Cancel (Escape) drops the proposal, then ends the tool.
 */
import { useState, type KeyboardEvent } from 'react';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { acceptSource, cancelSource, rerollSource, sourceGhost, updateSourceCommand, useStore } from '../app/store';

export function SourceCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.sourceCommand);
  // The width as typed: taken once it is a width (on leaving the field or with Enter).
  const [typed, setTyped] = useState<string | null>(null);
  if (!c) return null;
  const takeWidth = () => {
    const w = Number(typed);
    if (typed !== null && Number.isFinite(w) && w > 0) updateSourceCommand({ widthCells: w });
    setTyped(null);
  };
  const river = sourceGhost();
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cancelSource();
    }
  };
  return (
    <form className="command-panel" aria-labelledby="source-cmd-title" onKeyDown={onKey} onSubmit={(e) => { e.preventDefault(); if (typed !== null) takeWidth(); else acceptSource(); }}>
      <div className="cmd-head">
        <b id="source-cmd-title">{t('source.cmd.title')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={cancelSource}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <label className="cmd-field">
          <span>{t('source.width')}</span>
          <input type="number" min={0.5} max={6} step={0.25} value={typed ?? c.widthCells} onChange={(e) => setTyped(e.target.value)} onBlur={takeWidth} />
        </label>
        <button type="button" className="btn" onClick={rerollSource} disabled={!c.at}>{t('source.reroll')}</button>
        <p className="hint">{river ? t(`source.end.${river.end}` as MessageKey) : t('source.cmd.hint')}</p>
      </div>
      <div className="cmd-buttons">
        <button type="button" className="btn" onClick={cancelSource}>{t('start.cancel')}</button>
        <button type="submit" className="btn pri" disabled={!river}>{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
