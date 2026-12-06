/**
 * The Orchestrator's "Handouts" panel (DC-059): the library's handouts, found by name or tag; a click
 * shows one on the TV, another click (or "Hide") takes it away again.
 */
import { useEffect, useMemo, useState } from 'react';
import { filterAssets } from '../core/assets';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { useGridWindow } from '../ui/useGridWindow';
import { hideHandout, toggleHandout } from '../app/handouts';
import { useStore } from '../app/store';
import { refreshVault, shownUnder, type VaultItem } from '../app/vault';
import { useThumbnail } from './VaultPanels';

/** The tiles' spacing (`.picker-grid`). */
const GRID = { gap: 6, pad: 0, nameLine: 20 };

export function HandoutsPanel() {
  const { t } = useI18n();
  const items = useStore((s) => s.vault.items);
  const root = useStore((s) => s.root?.root);
  const shownPath = useStore((s) => s.tvHandout?.path ?? null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    void refreshVault();
  }, [root]);
  const handouts = useMemo(() => items.filter((i) => i.asset.assetKind === 'handout'), [items]);
  const found = useMemo(() => {
    const match = new Set(filterAssets(handouts, { query }, undefined, shownUnder));
    return handouts.filter((i) => match.has(i));
  }, [handouts, query]);
  const grid = useGridWindow<HTMLDivElement>(found.length, 96, GRID);
  const shown = handouts.find((i) => i.relPath === shownPath);
  return (
    <div className="panel-body asset-picker">
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('vault.search')} aria-label={t('vault.search')} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="handout-now" role="status">
        {shown ? (
          <>
            <span><Icon name="monitor" />{t('handouts.showing', { name: shown.asset.name })}</span>
            <button type="button" className="btn sm" onClick={hideHandout}>{t('handouts.hide')}</button>
          </>
        ) : (
          <span className="hint">{t('handouts.none')}</span>
        )}
      </div>
      <div ref={grid.ref} className="picker-scroll">
        {handouts.length === 0 && <p className="hint">{t('handouts.empty')}</p>}
        <ul className="picker-grid windowed" style={grid.style}>
          {found.slice(grid.first, grid.last).map((i) => <HandoutTile key={i.relPath} item={i} on={i.relPath === shownPath} />)}
        </ul>
      </div>
    </div>
  );
}

function HandoutTile({ item, on }: { item: VaultItem; on: boolean }) {
  const { t } = useI18n();
  const thumb = useThumbnail(item);
  const name = item.asset.handout?.title ?? item.asset.name;
  return (
    <li className={`picker-tile handout-tile ${on ? 'on' : ''}`}>
      <button type="button" aria-pressed={on} title={`${name}: ${t(on ? 'handouts.hide' : 'handouts.show')}`} onClick={() => void toggleHandout(item.relPath)}>
        <div className="vault-thumb">{thumb ? <img src={thumb} alt="" draggable={false} /> : <Icon name="list" />}</div>
        <span>{name}</span>
      </button>
    </li>
  );
}
