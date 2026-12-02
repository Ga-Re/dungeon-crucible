/**
 * The Map Forge's browser (DC-177, E-110): the map's name – a click shows its properties – then its
 * storeys, the top one first, each with what lies on it by kind. A click on an element shows its
 * storey, chooses it and brings it into view; pointing at one marks it on the map.
 */
import { useState } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { chooseNothing, state, useStore, type AppState } from '../app/store';
import { browserTree, chooseInBrowser, elementMarks, marksCenter, setBrowserHover, type BrowserItem, type BrowserKind } from '../app/mapBrowser';
import { showStorey, tvStorey } from '../app/storeys';
import { PopupMenu } from '../ui/PopupMenu';
import { StoreyRow, useNewStorey } from './StoreyRows';
import { mapCommands } from './MapView';

const GROUPS: Record<BrowserKind, { label: MessageKey; icon: IconName }> = {
  building: { label: 'select.kind.buildings', icon: 'home' },
  wall: { label: 'select.kind.walls', icon: 'wall' },
  opening: { label: 'select.kind.openings', icon: 'door' },
  roof: { label: 'select.kind.roofs', icon: 'roof' },
  pattern: { label: 'select.kind.patterns', icon: 'grid' },
  path: { label: 'select.kind.paths', icon: 'line' },
  water: { label: 'select.kind.water', icon: 'water' },
  asset: { label: 'select.kind.assets', icon: 'box' },
  light: { label: 'select.kind.lights', icon: 'light' },
  sound: { label: 'select.kind.sounds', icon: 'music' },
  zone: { label: 'select.kind.areas', icon: 'zone' },
  transition: { label: 'select.kind.transitions', icon: 'up' },
};

const SHAPE_KINDS: Partial<Record<BrowserKind, string>> = { building: 'building', wall: 'wall', opening: 'opening', roof: 'roof', pattern: 'pattern', path: 'path', water: 'water', transition: 'transition', zone: 'zone' };

/** Whether `item` is among what is chosen now. */
function isChosen(s: AppState, item: BrowserItem): boolean {
  const shape = s.shapeSelection;
  if (shape && SHAPE_KINDS[item.kind] === shape.kind && (shape.id === item.id || s.shapeMore.includes(item.id))) return true;
  switch (item.kind) {
    case 'light': return s.selectedLightId === item.id;
    case 'sound': return s.selectedSoundId === item.id;
    case 'asset': return s.selectedAssetId === item.id || s.assetMore.includes(item.id);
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
  useStore((s) => JSON.stringify([s.shapeSelection, s.shapeMore, s.selectedLightId, s.selectedSoundId, s.selectedAssetId, s.assetMore, s.selectedZoneId, s.selectedWallIds]));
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
                        <button type="button" className="tn" aria-expanded={gOpen} onClick={() => toggle(gKey)}>
                          <Icon name={GROUPS[g.kind].icon} /><span className="nm">{t(GROUPS[g.kind].label)}</span><span className="meta">{g.items.length}</span>
                        </button>
                        {gOpen && (
                          <ul>
                            {g.items.map((item) => (
                              <li key={item.id}>
                                <button
                                  type="button"
                                  className={`tn ${isChosen(state, item) ? 'sel' : ''}`}
                                  onClick={() => void choose(st.id, st.shown, item)}
                                  onMouseEnter={() => st.shown && setBrowserHover(item)}
                                  onMouseLeave={() => setBrowserHover(null)}
                                  onFocus={() => st.shown && setBrowserHover(item)}
                                  onBlur={() => setBrowserHover(null)}
                                >
                                  <span className="nm">{label(item)}</span>
                                </button>
                              </li>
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
