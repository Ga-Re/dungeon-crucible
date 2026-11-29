/**
 * "Verlauf" (E-56, E-96): the steps of the tab shown, oldest first – the start, each step done,
 * then those undone that can be redone (dimmed). A click goes back or forward to just after that
 * step, as often undo or redo.
 */
import { useI18n } from '../i18n/i18n';
import { historySteps, jumpHistory, useStore } from '../app/store';

export function HistoryPanel() {
  const { t } = useI18n();
  // Drawn again on every change of the store; the lists come from the history itself.
  useStore((s) => s.canUndo);
  const { done, undone } = historySteps();
  const row = (label: string, offset: number, state: 'done' | 'now' | 'undone', key: string) => (
    <li key={key}>
      <button type="button" className={`history-step ${state}`} aria-current={state === 'now' ? 'step' : undefined} disabled={offset === 0} onClick={() => jumpHistory(offset)}>
        {label}
      </button>
    </li>
  );
  return (
    <div className="panel-body">
      {!done.length && !undone.length ? (
        <p className="hint">{t('history.empty')}</p>
      ) : (
        <ol className="history-list">
          {row(t('history.start'), -done.length, done.length ? 'done' : 'now', 'start')}
          {done.map((label, i) => row(t(label), i + 1 - done.length, i === done.length - 1 ? 'now' : 'done', `d${i}`))}
          {undone.map((label, i) => row(t(label), i + 1, 'undone', `u${i}`))}
        </ol>
      )}
    </div>
  );
}
