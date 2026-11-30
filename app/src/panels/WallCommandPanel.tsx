/**
 * The wall tool's panel (DC-014, E-102): its options – kind (wall, door, secret door, window, cliff),
 * chain, a cliff's side – are always there; changing one makes the tool active. While drawing, the
 * pieces count and OK saves them (the tool stays for the next); Cancel or Escape discards them.
 */
import type { KeyboardEvent } from 'react';
import type { WallKind } from '../core/scene';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon, type IconName } from '../ui/Icon';
import { cancelWallCommand, finishWallCommand, undoWallPoint, updateWallCommand, useStore } from '../app/store';

const KINDS: { id: WallKind; icon: IconName }[] = [
  { id: 'wall', icon: 'wall' },
  { id: 'door', icon: 'door' },
  { id: 'secret-door', icon: 'secretdoor' },
  { id: 'window', icon: 'window' },
  { id: 'cliff', icon: 'cliff' },
];

export function WallCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.wallCommand);
  const o = useStore((s) => s.wallOptions);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cancelWallCommand();
    }
  };
  return (
    <form
      className="command-panel"
      aria-label={t('panel.toolWalls')}
      onKeyDown={onKey}
      onSubmit={(e) => {
        e.preventDefault();
        finishWallCommand();
      }}
    >
      <div className="cmd-body">
        <div className="cmd-row" role="radiogroup" aria-label={t('wall.cmd.kind')}>
          {KINDS.map((k) => {
            const label = t(`wall.kind.${k.id}` as MessageKey);
            return (
              <button key={k.id} type="button" role="radio" aria-checked={o.kind === k.id} className={`cmd-icon ${o.kind === k.id ? 'on' : ''}`} title={label} aria-label={label} onClick={() => updateWallCommand({ kind: k.id })}>
                <Icon name={k.icon} />
              </button>
            );
          })}
        </div>
        <p className="hint"><b>{t(`wall.kind.${o.kind}` as MessageKey)}:</b> {t(`wall.about.${o.kind}` as MessageKey)}</p>
        {o.kind === 'cliff' && (
          <button type="button" className="btn sm" aria-pressed={o.flip} onClick={() => updateWallCommand({ flip: !o.flip })}><Icon name="redo" />{t('wall.flip')}</button>
        )}
        <label className="cmd-check">
          <input type="checkbox" checked={o.chain} onChange={(e) => updateWallCommand({ chain: e.target.checked })} />
          {t('wall.cmd.chain')}
        </label>
        <p className="hint">{t(c ? 'wall.cmd.hint' : 'toolHint.walls')}</p>
        {c && (
          <div className="cmd-line">
            <span className="hint" role="status">{t('wall.cmd.count', { n: c.walls.length })}</span>
            <button type="button" className="btn sm" disabled={c.walls.length === 0} onClick={undoWallPoint}><Icon name="undo" />{t('wall.cmd.undo')}</button>
          </div>
        )}
      </div>
      {c && (
        <div className="cmd-buttons">
          <button type="button" className="btn" disabled={c.walls.length === 0} onClick={cancelWallCommand}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri" disabled={c.walls.length === 0}>{t('area.cmd.ok')}</button>
        </div>
      )}
    </form>
  );
}
