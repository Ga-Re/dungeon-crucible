/**
 * The Properties of a mixed choice (DC-150): what is chosen, by kind with how many – a kind chosen alone
 * shows its own fields; all of it hidden, locked or deleted together.
 */
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { useStore } from '../app/store';
import { chooseRefs, deleteChosen, setChosenFlags } from '../app/chosen';
import { BROWSER_KINDS } from '../app/mapBrowser';
import { GROUPS } from './browserKinds';

export function MixedProperties() {
  const { t } = useI18n();
  const chosen = useStore((s) => s.chosenMixed);
  const kinds = BROWSER_KINDS.map((kind) => ({ kind, refs: chosen.filter((r) => r.kind === kind) })).filter((k) => k.refs.length > 0);
  return (
    <>
      <div className="sec">{t('chosen.title', { n: chosen.length })}</div>
      {/* A kind clicked: only it chosen – its own fields show. */}
      <ul className="tree" aria-label={t('chosen.title', { n: chosen.length })}>
        {kinds.map(({ kind, refs }) => (
          <li key={kind}>
            <button type="button" className="tn" title={t('chosen.only')} aria-label={`${t('chosen.only')}: ${t(GROUPS[kind].label)}`} onClick={() => chooseRefs(refs)}>
              <Icon name={GROUPS[kind].icon} /><span className="nm">{t(GROUPS[kind].label)}</span><span className="meta">{refs.length}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="chips chosen-actions">
        <button type="button" className="btn sm" onClick={() => setChosenFlags({ editorHidden: true })}><Icon name="eyeoff" />{t('chosen.hide')}</button>
        <button type="button" className="btn sm" onClick={() => setChosenFlags({ locked: true })}><Icon name="lock" />{t('chosen.lock')}</button>
        <button type="button" className="btn sm danger" onClick={() => deleteChosen()}><Icon name="trash" />{t('chosen.delete')}</button>
      </div>
      <p className="hint">{t('chosen.hint')}</p>
    </>
  );
}
