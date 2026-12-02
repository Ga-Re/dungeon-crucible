/**
 * The Map Forge's browser (DC-177, E-110): the map's name – a click shows its properties – then its
 * storeys, the top one first, each with what lies on it by kind. A click on an element shows its
 * storey, chooses it and brings it into view; pointing at one marks it on the map.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { chooseNothing, chosenAssetIds, state, useStore, type AppState } from '../app/store';
import { browserTree, chooseInBrowser, elementMarks, hasFlags, marksCenter, setBrowserHover, setElementFlags, type BrowserItem, type BrowserKind } from '../app/mapBrowser';
import { updateZone } from '../app/shapeSelection';
import { showStorey, tvStorey } from '../app/storeys';
import { PopupMenu } from '../ui/PopupMenu';
import { StoreyRow, useNewStorey } from './StoreyRows';
import { mapCommands } from './MapView';

export const GROUPS: Record<BrowserKind, { label: MessageKey; icon: IconName }> = {
  building: { label: 'select.kind.buildings', icon: 'home' },
  wall: { label: 'select.kind.walls', icon: 'wall' },
  opening: { label: 'select.kind.openings', icon: 'door' },
  roof: { label: 'select.kind.roofs', icon: 'roof' },
  pattern: { label: 'select.kind.patterns', icon: 'grid' },
  path: { label: 'select.kind.paths', icon: 'line' },
  water: { label: 'select.kind.water', icon: 'water' },
  material: { label: 'select.kind.materials', icon: 'eraser' },
  asset: { label: 'select.kind.assets', icon: 'box' },
  light: { label: 'select.kind.lights', icon: 'light' },
  sound: { label: 'select.kind.sounds', icon: 'music' },
  zone: { label: 'select.kind.areas', icon: 'zone' },
  transition: { label: 'select.kind.transitions', icon: 'up' },
};

const SHAPE_KINDS: Partial<Record<BrowserKind, string>> = { building: 'building', wall: 'wall', opening: 'opening', roof: 'roof', pattern: 'pattern', path: 'path', water: 'water', material: 'material', transition: 'transition', zone: 'zone' };

/** Whether `item` is among what is chosen now. */
function isChosen(s: AppState, item: BrowserItem): boolean {
  if (s.chosenMixed.some((r) => r.kind === item.kind && r.id === item.id)) return true;
  const shape = s.shapeSelection;
  if (shape && SHAPE_KINDS[item.kind] === shape.kind && (shape.id === item.id || s.shapeMore.includes(item.id))) return true;
  switch (item.kind) {
    case 'light': return s.selectedLightId === item.id;
    case 'sound': return s.selectedSoundId === item.id;
    case 'asset': return chosenAssetIds().includes(item.id);
    case 'zone': return s.selectedZoneId === item.id;
    case 'wall': return s.selectedWallIds.includes(item.id);
    default: return false;
  }
}

export function MapForgeTree() {
  const { t } = useI18n();
  const mapName = useStore((s) => s.scene.map.name);
  // What lies on the map changes with every edit: read again then.
  useStore((s) => s.scene);
  useStore((s) => s.assetInfo);
  // What is chosen (marked in the tree).
  useStore((s) => JSON.stringify([s.shapeSelection, s.shapeMore, s.selectedLightId, s.selectedSoundId, s.selectedAssetId, s.assetMore, s.selectedZoneId, s.selectedWallIds, s.chosenMixed]));
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const newStorey = useNewStorey();
  const inScene = useStore((s) => s.layer !== 'map' && !!s.sceneDoc);
  const tv = tvStorey();
  const tree = browserTree();
  const toggle = (key: string) => setOpen((o) => {
    const next = new Set(o);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const label = (item: BrowserItem) => {
    const l = item.label;
    if (!l.key) return l.text ?? item.id;
    if (l.key.startsWith('browser.')) return t(l.key as MessageKey, { n: l.n ?? '', text: l.text ?? '' });
    return l.n ? `${t(l.key as MessageKey)} ${l.n}` : t(l.key as MessageKey);
  };
  const choose = async (storey: string, shown: boolean, item: BrowserItem) => {
    if (!shown) await showStorey(storey);
    chooseInBrowser(item);
    const at = marksCenter(elementMarks(item.kind, item.id) ?? { areas: [], lines: [], points: [] });
    if (at) mapCommands.show(at);
  };
  return (
    <li>
      <button
        className="tn"
        title={t('browser.mapHint')}
        onClick={chooseNothing}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        <Icon name="map" /><span className="nm">{mapName}</span>
      </button>
      {menu && (
        <PopupMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <button role="menuitem" onClick={() => { setMenu(null); newStorey(); }}><Icon name="plus" /><span>{t('storeys.add')}</span></button>
        </PopupMenu>
      )}
      <ul>
        {[...tree].reverse().map((st) => {
          const stKey = `s:${st.id}`;
          // The storey shown is open unless closed; the others closed unless opened.
          const stOpen = st.shown !== open.has(stKey);
          return (
            <StoreyRow key={st.id} id={st.id} name={st.name} index={tree.indexOf(st)} shown={st.shown} inScene={inScene} tv={tv} expand={{ open: stOpen, toggle: () => toggle(stKey) }}>
              {stOpen && (
                <ul>
                  {st.groups.map((g) => {
                    const gKey = `${st.id}:${g.kind}`;
                    const gOpen = open.has(gKey);
                    return (
                      <li key={g.kind}>
                        <div className="tn">
                          <button type="button" className="library-open" aria-expanded={gOpen} onClick={() => toggle(gKey)}>
                            <Icon name={GROUPS[g.kind].icon} /><span className="nm">{t(GROUPS[g.kind].label)}</span><span className="meta">{g.items.length}</span>
                          </button>
                          {st.shown && <GroupFlags kind={g.kind} items={g.items} label={t(GROUPS[g.kind].label)} />}
                        </div>
                        {gOpen && (
                          <ul>
                            {g.items.map((item) => (
                              <ElementRow key={item.id} item={item} label={label(item)} shown={st.shown} chosen={isChosen(state, item)} onChoose={() => void choose(st.id, st.shown, item)} />
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                  {st.groups.length === 0 && <li className="hint">{t('browser.emptyStorey')}</li>}
                </ul>
              )}
            </StoreyRow>
          );
        })}
      </ul>
    </li>
  );
}

/** The eye and the lock of a group (E-110): all of it hidden or shown, locked or free. */
function GroupFlags({ kind, items, label }: { kind: BrowserKind; items: readonly BrowserItem[]; label: string }) {
  const { t } = useI18n();
  const flagged = items.filter((i) => hasFlags(kind, i.id));
  if (!flagged.length) return null;
  const allHidden = flagged.every((i) => i.hidden);
  const allLocked = flagged.every((i) => i.locked);
  const ids = flagged.map((i) => i.id);
  return (
    <>
      <button type="button" className={`ab-btn ${allHidden ? 'on' : ''}`} aria-pressed={allHidden} title={t(allHidden ? 'browser.showAll' : 'browser.hideAll')} aria-label={`${t(allHidden ? 'browser.showAll' : 'browser.hideAll')}: ${label}`} onClick={() => setElementFlags(kind, ids, { editorHidden: !allHidden })}><Icon name={allHidden ? 'eyeoff' : 'eye'} /></button>
      <button type="button" className={`ab-btn ${allLocked ? 'on' : ''}`} aria-pressed={allLocked} title={t(allLocked ? 'browser.unlockAll' : 'browser.lockAll')} aria-label={`${t(allLocked ? 'browser.unlockAll' : 'browser.lockAll')}: ${label}`} onClick={() => setElementFlags(kind, ids, { locked: !allLocked })}><Icon name="lock" /></button>
    </>
  );
}

/** An element: chosen by a click; on the storey shown its eye, lock and name (double click, F2, right click). */
function ElementRow({ item, label, shown, chosen, onChoose }: { item: BrowserItem; label: string; shown: boolean; chosen: boolean; onChoose: () => void }) {
  const { t } = useI18n();
  const [naming, setNaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const flags = shown && hasFlags(item.kind, item.id);
  const rename = () => flags && setNaming(label);
  const finish = (value: string | null) => {
    if (value !== null && value !== label) {
      if (item.kind === 'zone') updateZone(item.id, { name: value });
      else setElementFlags(item.kind, [item.id], { name: value });
    }
    setNaming(null);
  };
  if (naming !== null) {
    return (
      <li>
        <input autoFocus maxLength={120} value={naming} aria-label={t('browser.rename')} onChange={(e) => setNaming(e.target.value)} onBlur={() => finish(naming)}
          onKeyDown={(e) => { if (e.key === 'Enter') finish(naming); if (e.key === 'Escape') finish(null); }} />
      </li>
    );
  }
  return (
    <li>
      <div className={`tn ${chosen ? 'sel' : ''} ${item.hidden ? 'off' : ''}`}
        onContextMenu={(e) => { if (!flags) return; e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}>
        <button
          type="button"
          className="library-open"
          onClick={onChoose}
          onDoubleClick={rename}
          onKeyDown={(e) => {
            if (e.key === 'F2') rename();
            if (flags && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ x: r.left, y: r.bottom });
            }
          }}
          onMouseEnter={() => shown && setBrowserHover(item)}
          onMouseLeave={() => setBrowserHover(null)}
          onFocus={() => shown && setBrowserHover(item)}
          onBlur={() => setBrowserHover(null)}
        >
          <span className="nm">{label}</span>
        </button>
        {flags && (
          <>
            <button type="button" className={`ab-btn ${item.hidden ? 'on' : ''}`} aria-pressed={!!item.hidden} title={t(item.hidden ? 'browser.show' : 'browser.hide')} aria-label={`${t(item.hidden ? 'browser.show' : 'browser.hide')}: ${label}`} onClick={() => setElementFlags(item.kind, [item.id], { editorHidden: !item.hidden })}><Icon name={item.hidden ? 'eyeoff' : 'eye'} /></button>
            <button type="button" className={`ab-btn ${item.locked ? 'on' : ''}`} aria-pressed={!!item.locked} title={t(item.locked ? 'browser.unlock' : 'browser.lock')} aria-label={`${t(item.locked ? 'browser.unlock' : 'browser.lock')}: ${label}`} onClick={() => setElementFlags(item.kind, [item.id], { locked: !item.locked })}><Icon name="lock" /></button>
          </>
        )}
      </div>
      {menu && (
        <PopupMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <button role="menuitem" onClick={() => { setMenu(null); rename(); }}><Icon name="tag" /><span>{t('browser.rename')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); setElementFlags(item.kind, [item.id], { editorHidden: !item.hidden }); }}><Icon name={item.hidden ? 'eye' : 'eyeoff'} /><span>{t(item.hidden ? 'browser.show' : 'browser.hide')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); setElementFlags(item.kind, [item.id], { locked: !item.locked }); }}><Icon name="lock" /><span>{t(item.locked ? 'browser.unlock' : 'browser.lock')}</span></button>
        </PopupMenu>
      )}
    </li>
  );
}
