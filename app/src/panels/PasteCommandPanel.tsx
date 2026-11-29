/**
 * Command panel of "Einfügen" (E-96, E-6): over the map at its top right, not modal. How the copy
 * goes in – turned in quarter turns, mirrored, steps up or down, a soft edge; each paste is one
 * step of undo. OK or Escape ends it. No R/F shortcuts (A.10): the buttons turn and mirror.
 */
import type { KeyboardEvent } from 'react';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { endPasteCommand, updatePasteCommand, useStore } from '../app/store';

export function PasteCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.pasteCommand);
  if (!c) return null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      endPasteCommand();
    }
  };
  return (
    <form className="command-panel" aria-labelledby="paste-cmd-title" onKeyDown={onKey} onSubmit={(e) => { e.preventDefault(); endPasteCommand(); }}>
      <div className="cmd-head">
        <b id="paste-cmd-title">{t('paste.cmd.title')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={endPasteCommand}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <div className="cmd-row">
          <button type="button" className="btn sm" onClick={() => updatePasteCommand({ rotation: ((c.rotation + 90) % 360) as 0 | 90 | 180 | 270 })}><Icon name="rotate" />{t('paste.rotate')} <span className="mono hint">{c.rotation}°</span></button>
          <button type="button" className={`btn sm${c.flip ? ' on' : ''}`} aria-pressed={c.flip} onClick={() => updatePasteCommand({ flip: !c.flip })}>{t('paste.flip')}</button>
        </div>
        <label className="cmd-field">
          <span>{t('paste.step')}</span>
          <input type="number" min={-20} max={20} step={1} value={c.stepOffset} onChange={(e) => updatePasteCommand({ stepOffset: Math.round(Number(e.target.value) || 0) })} />
        </label>
        <label className="cmd-field">
          <span>{t('paste.feather')}</span>
          <input type="number" min={0} max={10} step={0.5} value={c.featherCells} onChange={(e) => updatePasteCommand({ featherCells: Number(e.target.value) || 0 })} />
        </label>
        <p className="hint">{t('paste.cmd.hint')}</p>
      </div>
      <div className="cmd-buttons">
        <button type="submit" className="btn pri">{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
