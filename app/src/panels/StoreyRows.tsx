/**
 * The storeys in the browser (DC-160, DC-177, E-110), in the Map Forge and at the table: a click shows
 * one, a double click or F2 renames it, dragging one onto another puts it there, the right mouse
 * button (or the menu key) offers "rename", "new storey" and "delete" (asked first). In a scene the
 * TV button chooses the storey the TV shows. Below them: "Darunter zeigen" and the roofs – how the
 * DM's view shows them and, in a scene, each one open or closed on the TV.
 */
import { useState, type ReactNode } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon } from '../ui/Icon';
import { PopupMenu } from '../ui/PopupMenu';
import { setShowBelow, useStore } from '../app/store';
import { addStorey, moveStoreyTo, removeStorey, renameStorey, setTvStorey, showStorey, shownStoreys, tvFollowsParty, tvStorey } from '../app/storeys';
import { roofClosedNow, setRoofOpen, setRoofView, shownRoofs, type RoofView } from '../app/roofs';

/** What a storey dragged carries (only within the browser). */
const STOREY_DRAG = 'application/x-dc-storey';

/**
 * A new level, named by its number (renamed with a double click or F2): on top, or with `below` under
 * the lowest one – that one lies under the map and is hollowed out (E-113).
 */
export function useNewStorey(): (below?: boolean) => void {
  const { t } = useI18n();
  return (below = false) => void addStorey(t(below ? 'storeys.defaultBelow' : 'storeys.defaultName', { n: below ? shownStoreys().filter((s) => s.height < 0).length + 1 : shownStoreys().length + 1 }), below);
}

export function StoreyRow({ id, name, index, shown, inScene, tv, expand, children }: {
  id: string;
  name: string;
  /** Its place, 0 the lowest. */
  index: number;
  shown: boolean;
  inScene: boolean;
  /** The storey the TV shows. */
  tv: string;
  /** In the Map Forge: open or closed, with what lies on it as `children`. */
  expand?: { open: boolean; toggle: () => void };
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const newStorey = useNewStorey();
  const [naming, setNaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [dropping, setDropping] = useState(false);
  const count = shownStoreys().length;
  const finish = (value: string | null) => {
    if (value !== null) renameStorey(id, value);
    setNaming(null);
  };
  return (
    <li>
      {naming !== null ? (
        <input
          autoFocus
          value={naming}
          aria-label={t('storeys.rename')}
          onChange={(e) => setNaming(e.target.value)}
          onBlur={() => finish(naming)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') finish(naming);
            if (e.key === 'Escape') finish(null);
          }}
        />
      ) : (
        <div
          className={`tn ${shown ? 'sel' : ''} ${dropping ? 'drop' : ''}`}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(STOREY_DRAG, id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(STOREY_DRAG)) return;
            e.preventDefault();
            setDropping(true);
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => {
            setDropping(false);
            const dragged = e.dataTransfer.getData(STOREY_DRAG);
            if (dragged && dragged !== id) moveStoreyTo(dragged, index);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ x: e.clientX, y: e.clientY });
          }}
        >
          {expand && <button type="button" className="ab-btn" aria-expanded={expand.open} aria-label={name} onClick={expand.toggle}><Icon name="chev" /></button>}
          <button
            type="button"
            className="library-open"
            aria-pressed={shown}
            title={t('storeys.showHint')}
            onClick={() => void showStorey(id)}
            onDoubleClick={() => setNaming(name)}
            onKeyDown={(e) => {
              if (e.key === 'F2') setNaming(name);
              if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setMenu({ x: r.left, y: r.bottom });
              }
            }}
          >
            <Icon name="map" /><span className="nm">{name}</span>
          </button>
          {inScene && (
            <button className={`ab-btn ${id === tv ? 'on' : ''}`} aria-pressed={id === tv} title={t('storeys.tv')} aria-label={`${t('storeys.tv')}: ${name}`} onClick={() => setTvStorey(id)}><Icon name="monitor" /></button>
          )}
        </div>
      )}
      {asking && (
        <div className="cmd-line" role="alertdialog" aria-label={t('storeys.removeAsk', { name })}>
          <span className="hint">{t('storeys.removeAsk', { name })}</span>
          <button type="button" className="btn sm" onClick={() => setAsking(false)}>{t('start.cancel')}</button>
          <button type="button" className="btn sm danger" onClick={() => { setAsking(false); void removeStorey(id); }}>{t('storeys.remove')}</button>
        </div>
      )}
      {menu && (
        <PopupMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <button role="menuitem" onClick={() => { setMenu(null); setNaming(name); }}><Icon name="tag" /><span>{t('storeys.rename')}</span></button>
          {/* From the keyboard too: dragging is not the only way to order them. */}
          <button role="menuitem" disabled={index >= count - 1} onClick={() => { setMenu(null); moveStoreyTo(id, index + 1); }}><Icon name="up" /><span>{t('storeys.up')}</span></button>
          <button role="menuitem" disabled={index === 0} onClick={() => { setMenu(null); moveStoreyTo(id, index - 1); }}><Icon name="down" /><span>{t('storeys.down')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); newStorey(); }}><Icon name="plus" /><span>{t('storeys.add')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); newStorey(true); }}><Icon name="down" /><span>{t('storeys.addBelow')}</span></button>
          <button role="menuitem" className="danger" disabled={count < 2} onClick={() => { setMenu(null); setAsking(true); }}><Icon name="trash" /><span>{t('storeys.remove')}</span></button>
        </PopupMenu>
      )}
      {children}
    </li>
  );
}

const ROOF_VIEWS: { id: RoofView; label: MessageKey }[] = [
  { id: 'off', label: 'roofs.viewOff' },
  { id: 'translucent', label: 'roofs.viewTranslucent' },
  { id: 'full', label: 'roofs.viewFull' },
];

/** Below the storeys: the one below shown dimmed, and the roofs – here and, in a scene, on the TV. */
export function StoreyViewOptions({ inScene }: { inScene: boolean }) {
  const { t } = useI18n();
  const below = useStore((s) => s.showBelow);
  const view = useStore((s) => s.roofView);
  // Open or closed follows the figures.
  useStore((s) => s.scene.tokens);
  useStore((s) => s.scene.mapAside);
  const byHand = useStore((s) => s.scene.roofsOpen);
  const roofs = shownRoofs();
  const follows = useStore(() => tvFollowsParty());
  return (
    <div className="storey-options">
      {/* The TV's level (DC-202): the party's, or the one set by hand with the screen button of a level. */}
      {inScene && <label className="cmd-check" title={t('storeys.tvFollowsHint')}><input type="checkbox" checked={follows} onChange={(e) => setTvStorey(e.target.checked ? null : tvStorey())} />{t('storeys.tvFollows')}</label>}
      <label className="cmd-check"><input type="checkbox" checked={below} onChange={(e) => setShowBelow(e.target.checked)} />{t('storeys.showBelow')}</label>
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
            return (
              <div className="row" key={r.id}>
                <label htmlFor={`roof-tv-${r.id}`}>{t('roofs.numbered', { n: i + 1 })}</label>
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
    </div>
  );
}
