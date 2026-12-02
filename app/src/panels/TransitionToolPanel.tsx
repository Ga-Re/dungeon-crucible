/**
 * Panel "Übergang" (DC-160, E-109): how the tool works, and while its first end is set, the storeys to
 * go to for the other end (shown at once, so the next click there makes the pair).
 */
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { useStore } from '../app/store';
import { cancelTransition } from '../app/transitions';
import { showStorey, shownStorey, shownStoreys } from '../app/storeys';

export function TransitionToolPanel() {
  const { t } = useI18n();
  const draft = useStore((s) => s.transitionDraft);
  useStore((s) => s.scene.mapAside);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('walls.noMap')}</p></div>;
  const list = shownStoreys();
  const from = list.find((x) => x.id === draft?.storey);
  return (
    <div className="panel-body tool-panel">
      <p className="hint">{t('toolHint.transitions')}</p>
      {list.length < 2 && <p className="hint warn">{t('transitions.oneStorey')}</p>}
      {draft && from && (
        <>
          <div className="sec">{t('transitions.target')}</div>
          <p className="hint">{t(draft.storey === shownStorey() ? 'transitions.chooseTarget' : 'transitions.clickEnd', { name: from.name })}</p>
          <div className="tool-start">
            {list.filter((x) => x.id !== draft.storey).map((x) => (
              <button key={x.id} type="button" className={`btn ${x.id === shownStorey() ? 'pri' : ''}`} onClick={() => void showStorey(x.id)}><Icon name="map" />{x.name}</button>
            ))}
            <button type="button" className="btn" onClick={cancelTransition}>{t('start.cancel')}</button>
          </div>
        </>
      )}
    </div>
  );
}
