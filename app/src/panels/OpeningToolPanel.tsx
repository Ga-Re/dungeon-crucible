/**
 * Panel "Öffnungen" (E-102, DC-149), as Dungeondraft's portal tool: the kind (door, window, secret
 * door, hole) and, apart from it (E-102), the look; width, "Umdrehen" (Dungeondraft's "Rotate
 * 180"), a door's start state, and free-standing instead of on a wall. Changing anything makes the
 * tool active.
 */
import { useMemo, useState } from 'react';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { OPENING_WIDTH, setOpeningOption, type OpeningOptions } from '../app/openings';
import { textureUrl } from '../app/textureLibrary';
import { SubkindSelect } from './TextureSubkind';

export const OPENING_KINDS: { id: OpeningOptions['kind']; icon: IconName; label: MessageKey }[] = [
  { id: 'door', icon: 'door', label: 'wall.kind.door' },
  { id: 'window', icon: 'window', label: 'wall.kind.window' },
  { id: 'secret-door', icon: 'secretdoor', label: 'wall.kind.secret-door' },
  { id: 'hole', icon: 'close', label: 'openings.hole' },
];

export function OpeningToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.openingOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const entries = useStore((s) => s.textures.entries);
  const [query, setQuery] = useState('');
  const [sub, setSub] = useState('');
  const looks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => e.art === 'openings' && (!sub || e.subkind === sub) && (!q || e.path.toLowerCase().includes(q)));
  }, [entries, query, sub]);
  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('openings.noMap')}</p></div>;
  const door = o.kind === 'door' || o.kind === 'secret-door';
  return (
    <div className="panel-body tool-panel pattern-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('openings.kind')}>
        {OPENING_KINDS.map((k) => (
          <button key={k.id} type="button" role="radio" aria-checked={o.kind === k.id} className={`cmd-icon ${o.kind === k.id ? 'on' : ''}`} title={t(k.label)} aria-label={t(k.label)} onClick={() => setOpeningOption({ kind: k.id })}>
            <Icon name={k.icon} />
          </button>
        ))}
      </div>
      <p className="hint">{t(o.freestanding ? 'openings.freeHint' : 'openings.wallHint')}</p>

      <div className="sec">{t('openings.options')}</div>
      {!o.freestanding && (
        <div className="row">
          <label htmlFor="o-width">{t('openings.width')}</label>
          <span className="range-value">
            <input id="o-width" type="range" min={OPENING_WIDTH.min} max={OPENING_WIDTH.max} step={0.25} value={o.width} onChange={(e) => setOpeningOption({ width: Number(e.target.value) })} />
            <output htmlFor="o-width">{t('ground.cells', { n: o.width })}</output>
          </span>
        </div>
      )}
      <label className="cmd-check"><input type="checkbox" checked={o.flipped} onChange={(e) => setOpeningOption({ flipped: e.target.checked })} />{t('openings.flip')}</label>
      {door && <label className="cmd-check"><input type="checkbox" checked={o.open} onChange={(e) => setOpeningOption({ open: e.target.checked })} />{t('openings.startOpen')}</label>}
      <label className="cmd-check"><input type="checkbox" checked={o.freestanding} onChange={(e) => setOpeningOption({ freestanding: e.target.checked })} />{t('openings.freestanding')}</label>

      <div className="sec">{t('openings.looks')}</div>
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('openings.search')} aria-label={t('openings.search')} onChange={(e) => setQuery(e.target.value)} />
        <SubkindSelect art="openings" entries={entries} value={sub} onChange={setSub} />
      </div>
      <ul className="picker-grid pattern-grid" role="listbox" aria-label={t('openings.looks')}>
        <li role="option" aria-selected={o.look === null}>
          <button type="button" className={`picker-tile texture-tile ${o.look === null ? 'on' : ''}`} title={t('openings.noLookHint')} onClick={() => setOpeningOption({ look: null })}>
            <span className="vault-thumb"><Icon name="door" /></span>
            <span>{t('openings.noLook')}</span>
          </button>
        </li>
        {looks.map((e) => {
          const url = textureUrl(e);
          const on = o.look === e.ref;
          return (
            <li key={e.ref} role="option" aria-selected={on}>
              <button type="button" className={`picker-tile texture-tile ${on ? 'on' : ''}`} title={`${e.pack} · ${e.path}`} onClick={() => setOpeningOption({ look: e.ref })}>
                <span className="vault-thumb">{url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <Icon name="door" />}</span>
                <span>{e.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
