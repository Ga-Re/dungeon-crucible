/**
 * The path tool's panel (E-102, DC-156), as Dungeondraft's path tool: path or cliff, width,
 * smoothing, how it begins and ends, over or under the other paths, whether it blocks light – then
 * its look: a path texture of the library (Dungeondraft's format). Paths are drawn as walls are.
 * Changing anything makes the tool active. While a path is drawn: done and discard.
 */
import { useMemo, useState } from 'react';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { cancelWallCommand, finishWallCommand, setPathOption, useStore, type PathOptions } from '../app/store';
import { textureUrl } from '../app/textureLibrary';
import { SubkindSelect } from './TextureSubkind';

const ENDS: { id: PathOptions['start']; label: MessageKey }[] = [
  { id: 'hard', label: 'paths.hard' },
  { id: 'fade', label: 'paths.fade' },
  { id: 'grow', label: 'paths.grow' },
];

export function PathToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.pathOptions);
  const drawing = useStore((s) => (s.wallCommand?.target === 'path' ? s.wallCommand.points.length : 0));
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const entries = useStore((s) => s.textures.entries);
  const [query, setQuery] = useState('');
  const [sub, setSub] = useState('');
  const textures = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => e.art === 'paths' && (!sub || e.subkind === sub) && (!q || e.path.toLowerCase().includes(q)));
  }, [entries, query, sub]);
  // None chosen yet: the first path texture of the library.
  const chosen = o.texture ?? entries.find((e) => e.art === 'paths')?.ref ?? null;
  const cliff = o.kind === 'cliff';

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('walls.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel wall-panel">
      {drawing > 0 && (
        <div className="cmd-line">
          <span className="hint" role="status">{t('walls.points', { n: drawing })}</span>
          <button type="button" className="btn sm" onClick={cancelWallCommand}>{t('start.cancel')}</button>
          <button type="button" className="btn sm pri" disabled={drawing < 2} onClick={() => finishWallCommand()}>{t('walls.done')}</button>
        </div>
      )}
      <p className="hint">{t(cliff ? 'toolHint.cliffs' : 'toolHint.paths')}</p>

      <div className="sec">{t('patterns.look')}</div>
      <div className="row">
        <span className="label">{t('paths.kind')}</span>
        <div className="seg" role="radiogroup" aria-label={t('paths.kind')}>
          <button type="button" role="radio" aria-checked={!cliff} className={!cliff ? 'on' : ''} onClick={() => setPathOption({ kind: 'path' })}>{t('paths.path')}</button>
          <button type="button" role="radio" aria-checked={cliff} className={cliff ? 'on' : ''} onClick={() => setPathOption({ kind: 'cliff' })}>{t('paths.cliff')}</button>
        </div>
      </div>
      <div className="row">
        <label htmlFor="p-width">{t('paths.width')}</label>
        <span className="range-value">
          <input id="p-width" type="range" min={0.25} max={8} step={0.25} value={o.width} onChange={(e) => setPathOption({ width: Number(e.target.value) })} />
          <output htmlFor="p-width">{t('ground.cells', { n: o.width })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="p-smooth">{t('paths.smooth')}</label>
        <span className="range-value">
          <input id="p-smooth" type="range" min={0} max={1} step={0.05} value={o.smooth} onChange={(e) => setPathOption({ smooth: Number(e.target.value) })} />
          <output htmlFor="p-smooth">{Math.round(o.smooth * 100)} %</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="p-start">{t('paths.start')}</label>
        <select id="p-start" value={o.start} onChange={(e) => setPathOption({ start: e.target.value as PathOptions['start'] })}>
          {ENDS.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
        </select>
      </div>
      <div className="row">
        <label htmlFor="p-end">{t('paths.end')}</label>
        <select id="p-end" value={o.end} onChange={(e) => setPathOption({ end: e.target.value as PathOptions['end'] })}>
          {ENDS.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
        </select>
      </div>
      <div className="row">
        <span className="label">{t('walls.order')}</span>
        <div className="seg" role="radiogroup" aria-label={t('walls.order')}>
          <button type="button" role="radio" aria-checked={o.order === 'over'} className={o.order === 'over' ? 'on' : ''} onClick={() => setPathOption({ order: 'over' })}>{t('walls.over')}</button>
          <button type="button" role="radio" aria-checked={o.order === 'under'} className={o.order === 'under' ? 'on' : ''} onClick={() => setPathOption({ order: 'under' })}>{t('walls.under')}</button>
        </div>
      </div>
      {/* A cliff always blocks sight from below. */}
      {!cliff && <label className="cmd-check"><input type="checkbox" checked={o.blockLight} onChange={(e) => setPathOption({ blockLight: e.target.checked })} />{t('paths.blockLight')}</label>}

      <div className="sec">{t('paths.textures')}</div>
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('paths.search')} aria-label={t('paths.search')} onChange={(e) => setQuery(e.target.value)} />
        <SubkindSelect art="paths" entries={entries} value={sub} onChange={setSub} />
      </div>
      {textures.length === 0 ? (
        <p className="hint">{t('paths.none')}</p>
      ) : (
        <ul className="picker-grid pattern-grid" role="listbox" aria-label={t('paths.textures')}>
          {textures.map((e) => {
            const url = textureUrl(e);
            const on = chosen === e.ref;
            return (
              <li key={e.ref} role="option" aria-selected={on}>
                <button type="button" className={`picker-tile texture-tile ${on ? 'on' : ''}`} title={`${e.pack} · ${e.path}`} onClick={() => setPathOption({ texture: e.ref })}>
                  <span className="vault-thumb">{url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <Icon name="line" />}</span>
                  <span>{e.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
