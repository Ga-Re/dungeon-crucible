/**
 * Command panel of "Öffnung" (E-92, E-6): over the map at its top right, not modal. The kind of the
 * next opening and its look: material, secret (doors only), hinge and the side it opens to (doors).
 * Each opening placed is one step of undo; OK or Escape ends the tool.
 */
import type { KeyboardEvent } from 'react';
import { OPENING_KINDS } from '../core/build/terrainKeys';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { endOpeningCommand, updateOpeningCommand, useStore, type OpeningCommand } from '../app/store';

export function OpeningCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.openingCommand);
  if (!c) return null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      endOpeningCommand();
    }
  };
  return (
    <form className="command-panel" aria-labelledby="opening-cmd-title" onKeyDown={onKey} onSubmit={(e) => { e.preventDefault(); endOpeningCommand(); }}>
      <div className="cmd-head">
        <b id="opening-cmd-title">{t('opening.cmd.title')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={endOpeningCommand}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        <OpeningFields value={c} onChange={updateOpeningCommand} />
        <p className="hint">{t('opening.cmd.hint')}</p>
      </div>
      <div className="cmd-buttons">
        <button type="submit" className="btn pri">{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}

/** Kind, material, secret, hinge and opening side – for the tool and for a selected opening. */
export function OpeningFields({ value, onChange }: { value: OpeningCommand; onChange: (patch: Partial<OpeningCommand>) => void }) {
  const { t } = useI18n();
  const door = value.kind === 'door' || value.kind === 'double-door';
  const select = <K extends keyof OpeningCommand>(key: K, label: MessageKey, options: readonly string[], prefix: string) => (
    <label className="cmd-field">
      <span>{t(label)}</span>
      <select value={String(value[key])} onChange={(e) => onChange({ [key]: e.target.value } as Partial<OpeningCommand>)}>
        {options.map((o) => <option key={o} value={o}>{t(`${prefix}.${o}` as MessageKey)}</option>)}
      </select>
    </label>
  );
  return (
    <>
      {select('kind', 'opening.kind', OPENING_KINDS, 'opening.kind')}
      {(door || value.kind === 'portcullis' || value.kind === 'window') && select('material', 'opening.material', ['wood', 'iron', 'stone'], 'opening.material')}
      {door && (
        <>
          <label className="cmd-check">
            <input type="checkbox" checked={value.secret} onChange={(e) => onChange({ secret: e.target.checked })} />
            {t('opening.secret')}
          </label>
          {select('hinge', 'opening.hinge', ['start', 'end'], 'opening.hinge')}
          {select('opensTo', 'opening.opensTo', ['left', 'right'], 'opening.opensTo')}
        </>
      )}
    </>
  );
}
