/**
 * Panel "Stockwerke" (DC-160, E-109), as Dungeondraft's levels: the map's storeys, the top one first;
 * a click shows one, a double click renames it, the arrows order them, the bin removes one (asked
 * first: everything on it goes). In a scene the TV button chooses the storey the TV shows. "Darunter
 * zeigen" lays the storey below under the one shown, dimmed (the DM's window only). Under "Dächer"
 * the DM's view shows roofs not at all, see-through or full; in a scene each roof of the storey is
 * open or closed on the TV as the figures make it, or by hand.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { setShowBelow, useStore } from '../app/store';
import { roofClosedNow, setRoofOpen, setRoofView, shownRoofs, type RoofView } from '../app/roofs';
import type { MessageKey } from '../i18n/en';
import { addStorey, moveStorey, removeStorey, renameStorey, setTvStorey, showStorey, shownStorey, shownStoreys, tvStorey } from '../app/storeys';

const ROOF_VIEWS: { id: RoofView; label: MessageKey }[] = [
  { id: 'off', label: 'roofs.viewOff' },
  { id: 'translucent', label: 'roofs.viewTranslucent' },
  { id: 'full', label: 'roofs.viewFull' },
];

/** The roofs: how the DM's view shows them; in a scene, each one open or closed on the TV. */
function RoofsSection({ inScene }: { inScene: boolean }) {
  const { t } = useI18n();
  const view = useStore((s) => s.roofView);
  // Open or closed follows the figures.
  useStore((s) => s.scene.tokens);
  const byHand = useStore((s) => s.scene.roofsOpen);
  const roofs = shownRoofs();
  return (
    <>
      <div className="sec">{t('roofs.title')}</div>
      {/* Alone on its line: three choices do not fit beside a label in a narrow panel. */}
      <div className="seg" role="radiogroup" aria-label={t('roofs.view')} title={t('roofs.view')}>
        {ROOF_VIEWS.map((v) => (
          <button key={v.id} type="button" role="radio" aria-checked={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => setRoofView(v.id)}>{t(v.label)}</button>
        ))}
      </div>
      {inScene && roofs.length > 0 && (
        <>
          <p className="hint">{t('roofs.tvHint')}</p>
          {roofs.map((r, i) => {
            const by = byHand[r.id] === undefined ? 'auto' : byHand[r.id] ? 'open' : 'closed';
            const name = t('roofs.numbered', { n: i + 1 });
            return (
              <div className="row" key={r.id}>
                <label htmlFor={`roof-tv-${r.id}`}>{name}</label>
                <select id={`roof-tv-${r.id}`} value={by} onChange={(e) => setRoofOpen(r.id, e.target.value === 'auto' ? undefined : e.target.value === 'open')}>
                  <option value="auto">{t('roofs.auto', { now: t(roofClosedNow(r) ? 'roofs.closed' : 'roofs.open') })}</option>
                  <option value="open">{t('roofs.open')}</option>
                  <option value="closed">{t('roofs.closed')}</option>
                </select>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}

export function StoreysPanel() {
  const { t } = useI18n();
  // The storeys live in the map's documents: read again with every change.
  useStore((s) => s.scene.mapAside);
  useStore((s) => s.scene.sceneAside);
  const hasMap = useStore((s) => !!s.mapDoc && !s.forgeCatalog);
  const inScene = useStore((s) => s.layer !== 'map' && !!s.sceneDoc);
  const below = useStore((s) => s.showBelow);
  const [naming, setNaming] = useState<{ id: string; value: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  if (!hasMap) return <div className="panel-body"><p className="hint">{t('storeys.noMap')}</p></div>;
  const list = shownStoreys();
  const shown = shownStorey();
  const tv = tvStorey();
  // The top storey first, as they stand.
  const top = [...list].reverse();
  return (
    <div className="panel-body storeys-panel">
      <ul className="tree" aria-label={t('panel.storeys')}>
        {top.map((x) => {
          const i = list.findIndex((y) => y.id === x.id);
          return (
            <li key={x.id}>
              {naming?.id === x.id ? (
                <input
                  autoFocus
                  value={naming.value}
                  aria-label={t('storeys.rename')}
                  onChange={(e) => setNaming({ id: x.id, value: e.target.value })}
                  onBlur={() => { renameStorey(x.id, naming.value); setNaming(null); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { renameStorey(x.id, naming.value); setNaming(null); }
                    if (e.key === 'Escape') setNaming(null);
                  }}
                />
              ) : (
                <div className={`tn ${x.id === shown ? 'sel' : ''}`}>
                  <button className="library-open" aria-pressed={x.id === shown} title={t('storeys.showHint')} onClick={() => void showStorey(x.id)} onDoubleClick={() => setNaming({ id: x.id, value: x.name })}>
                    <Icon name="map" /><span className="nm">{x.name}</span>
                  </button>
                  {inScene && (
                    <button className={`ab-btn ${x.id === tv ? 'on' : ''}`} aria-pressed={x.id === tv} title={t('storeys.tv')} aria-label={`${t('storeys.tv')}: ${x.name}`} onClick={() => setTvStorey(x.id)}><Icon name="monitor" /></button>
                  )}
                  <button className="ab-btn" disabled={i === list.length - 1} title={t('storeys.up')} aria-label={`${t('storeys.up')}: ${x.name}`} onClick={() => moveStorey(x.id, 1)}><Icon name="up" /></button>
                  <button className="ab-btn" disabled={i === 0} title={t('storeys.down')} aria-label={`${t('storeys.down')}: ${x.name}`} onClick={() => moveStorey(x.id, -1)}><Icon name="down" /></button>
                  <button className="ab-btn" disabled={list.length < 2} title={t('storeys.remove')} aria-label={`${t('storeys.remove')}: ${x.name}`} onClick={() => setAsking(x.id)}><Icon name="trash" /></button>
                </div>
              )}
              {asking === x.id && (
                <div className="cmd-line" role="alertdialog" aria-label={t('storeys.removeAsk', { name: x.name })}>
                  <span className="hint">{t('storeys.removeAsk', { name: x.name })}</span>
                  <button type="button" className="btn sm" onClick={() => setAsking(null)}>{t('start.cancel')}</button>
                  <button type="button" className="btn sm danger" onClick={() => { setAsking(null); void removeStorey(x.id); }}>{t('storeys.remove')}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {adding === null ? (
        <div className="tool-start"><button type="button" className="btn" onClick={() => setAdding('')}><Icon name="plus" />{t('storeys.add')}</button></div>
      ) : (
        <div className="row">
          <input autoFocus value={adding} placeholder={t('storeys.newName')} aria-label={t('storeys.newName')}
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { void addStorey(adding); setAdding(null); }
              if (e.key === 'Escape') setAdding(null);
            }} />
          <button type="button" className="btn sm pri" onClick={() => { void addStorey(adding); setAdding(null); }}>{t('storeys.add')}</button>
        </div>
      )}
      <label className="cmd-check"><input type="checkbox" checked={below} onChange={(e) => setShowBelow(e.target.checked)} />{t('storeys.showBelow')}</label>
      <RoofsSection inScene={inScene} />
    </div>
  );
}
