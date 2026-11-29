/**
 * Command panel of "Als Prefab speichern" (E-96, E-6): over the map at its top right, not modal.
 * Asks for the prefab's name; OK writes what the selection holds – its terrain and assets – as a
 * new file in the library, Escape or ✕ cancels.
 */
import type { KeyboardEvent } from 'react';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { endSavePrefab, updateSavePrefab, useStore } from '../app/store';
import { savePrefab } from '../app/vault';

export function SavePrefabPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.savePrefabCommand);
  if (!c) return null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      endSavePrefab();
    }
  };
  const ok = c.name.trim().length > 0;
  return (
    <form
      className="command-panel"
      aria-labelledby="save-prefab-title"
      onKeyDown={onKey}
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        void savePrefab(c.name).then((path) => path && endSavePrefab());
      }}
    >
      <div className="cmd-head">
        <b id="save-prefab-title">{t('tool.savePrefab')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={endSavePrefab}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <label className="cmd-field">
          <span>{t('props.name')}</span>
          <input autoFocus value={c.name} maxLength={60} onChange={(e) => updateSavePrefab(e.target.value)} />
        </label>
        <p className="hint">{t('prefab.saveHint')}</p>
      </div>
      <div className="cmd-buttons">
        <button type="button" className="btn" onClick={endSavePrefab}>{t('start.cancel')}</button>
        <button type="submit" className="btn pri" disabled={!ok}>{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
