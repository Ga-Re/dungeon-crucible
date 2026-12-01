/**
 * Panel "Streuen" (E-102, DC-151, DM 2026-11-30): how the scatter tool puts things down – along a
 * stroke or filling the brush, its size, density or spacing, the ranges of turn and size, mirroring –
 * and the assets it scatters (several can be chosen). Changing anything makes the tool active.
 */
import { useEffect, useMemo, useState } from 'react';
import { filterAssets } from '../core/assets';
import { catalogEntries, type CatalogEntry } from '../core/assetObjects';
import type { AssetKind } from '../core/sidecar';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { useStore } from '../app/store';
import { setScatterOption, toggleScatterAsset } from '../app/scatter';
import { refreshVault, shownUnder, type VaultItem } from '../app/vault';
import { KIND_ICONS, useThumbnail } from './VaultPanels';

/** What can be scattered: things to see (no sounds, no handouts). */
const SCATTERABLE: readonly AssetKind[] = ['prop', 'tile', 'effect', 'light'];

export function ScatterToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.scatterOptions);
  const chosen = useStore((s) => s.scatterPaths);
  const items = useStore((s) => s.vault.items);
  const objects = useStore((s) => s.vault.objects);
  const root = useStore((s) => s.root?.root);
  const [query, setQuery] = useState('');
  useEffect(() => {
    void refreshVault();
  }, [root]);
  const scatterable = useMemo(() => items.filter((i) => SCATTERABLE.includes(i.asset.assetKind)), [items]);
  const entries = useMemo(() => catalogEntries(scatterable, objects), [scatterable, objects]);
  const shown = useMemo(() => {
    const match = new Set(filterAssets(scatterable, { query, kinds: [] }, undefined, shownUnder));
    return entries.filter((e) => e.variants.some((v) => match.has(v)));
  }, [entries, scatterable, query]);
  const area = o.mode === 'area';

  return (
    <div className="panel-body tool-panel scatter-panel">
      <p className="hint">{t('toolHint.scatter')}</p>
      <div className="row">
        <span className="label">{t('scatter.mode')}</span>
        <div className="seg" role="radiogroup" aria-label={t('scatter.mode')}>
          <button type="button" role="radio" aria-checked={!area} className={!area ? 'on' : ''} onClick={() => setScatterOption({ mode: 'stroke' })}>{t('scatter.stroke')}</button>
          <button type="button" role="radio" aria-checked={area} className={area ? 'on' : ''} onClick={() => setScatterOption({ mode: 'area' })}>{t('scatter.area')}</button>
        </div>
      </div>
      <div className="row">
        <label htmlFor="sc-size">{t('scatter.size')}</label>
        <span className="range-value">
          <input id="sc-size" type="range" min={1} max={12} step={0.5} value={o.sizeCells} onChange={(e) => setScatterOption({ sizeCells: Number(e.target.value) })} />
          <output htmlFor="sc-size">{t('ground.cells', { n: o.sizeCells })}</output>
        </span>
      </div>
      {area && (
        <div className="row">
          <label htmlFor="sc-density">{t('scatter.density')}</label>
          <span className="range-value">
            <input id="sc-density" type="range" min={0.05} max={3} step={0.05} value={o.density} onChange={(e) => setScatterOption({ density: Number(e.target.value) })} />
            <output htmlFor="sc-density">{t('scatter.perCell', { n: o.density })}</output>
          </span>
        </div>
      )}
      {/* The spacing in both (DC-151): along the stroke, and the least distance in the area – 0: by the objects' size. */}
      <div className="row">
        <label htmlFor="sc-spacing">{t('scatter.spacing')}</label>
        <span className="range-value">
          <input id="sc-spacing" type="range" min={0} max={6} step={0.25} value={o.spacingCells} onChange={(e) => setScatterOption({ spacingCells: Number(e.target.value) })} />
          <output htmlFor="sc-spacing">{o.spacingCells ? t('ground.cells', { n: o.spacingCells }) : t('scatter.spacingAuto')}</output>
        </span>
      </div>
      <Range id="sc-rot" label={t('scatter.rotation')} min={-180} max={180} step={15} value={o.rotation} unit="°" onChange={(rotation) => setScatterOption({ rotation })} />
      <Range id="sc-scale" label={t('scatter.scale')} min={0.1} max={4} step={0.05} value={o.scale} unit="×" onChange={(scale) => setScatterOption({ scale })} />
      <label className="cmd-check"><input type="checkbox" checked={o.randomFlip} onChange={(e) => setScatterOption({ randomFlip: e.target.checked })} />{t('scatter.flip')}</label>

      <div className="sec">{t('scatter.assets')}</div>
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('scatter.search')} aria-label={t('scatter.search')} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="cmd-line">
        <span className="hint" role="status">{t('scatter.chosen', { n: chosen.length })}</span>
        <button type="button" className="btn sm" disabled={!chosen.length} onClick={() => chosen.forEach(toggleScatterAsset)}>{t('scatter.clear')}</button>
      </div>
      {scatterable.length === 0 ? (
        <p className="hint">{t('scatter.noAssets')}</p>
      ) : (
        <ul className="picker-grid pattern-grid" role="listbox" aria-multiselectable="true" aria-label={t('scatter.assets')}>
          {shown.map((e) => <ScatterTile key={e.key} entry={e} on={chosen.includes(e.variants[0].relPath)} />)}
        </ul>
      )}
    </div>
  );
}

/** A range from–to: two number fields. */
function Range({ id, label, min, max, step, value, unit, onChange }: { id: string; label: string; min: number; max: number; step: number; value: readonly [number, number]; unit: string; onChange: (v: [number, number]) => void }) {
  const { t } = useI18n();
  const clamp = (v: number) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
  return (
    <div className="row">
      <label htmlFor={`${id}-a`}>{label}</label>
      <span className="range-pair">
        <input id={`${id}-a`} type="number" min={min} max={max} step={step} value={value[0]} aria-label={`${label} ${t('scatter.from')}`} onChange={(e) => { const a = clamp(Number(e.target.value)); onChange([a, Math.max(a, value[1])]); }} />
        <span className="hint">–</span>
        <input type="number" min={min} max={max} step={step} value={value[1]} aria-label={`${label} ${t('scatter.to')}`} onChange={(e) => { const b = clamp(Number(e.target.value)); onChange([Math.min(value[0], b), b]); }} />
        <span className="hint">{unit}</span>
      </span>
    </div>
  );
}

function ScatterTile({ entry, on }: { entry: CatalogEntry<VaultItem>; on: boolean }) {
  const item = entry.variants[0];
  const thumb = useThumbnail(item);
  return (
    <li role="option" aria-selected={on}>
      <button type="button" className={`picker-tile ${on ? 'on' : ''}`} title={entry.name} onClick={() => toggleScatterAsset(item.relPath)}>
        <span className="vault-thumb">{thumb ? <img src={thumb} alt="" draggable={false} /> : <Icon name={KIND_ICONS[item.asset.assetKind]} />}</span>
        <span>{entry.name}</span>
      </button>
    </li>
  );
}
