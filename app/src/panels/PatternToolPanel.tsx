/**
 * Panel "Muster" (E-102, DC-147), as Dungeondraft's pattern tool: the shape (rectangle, circle,
 * freeform, brush), "Punkte bearbeiten", what is set before drawing – rotation, colour, opacity,
 * outline, our soft edge – right under the shapes (DM 2026-11-30), then the pattern textures to
 * pick from. Changing anything makes the tool active.
 */
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { PATTERN_BRUSH, patternTexture, setPatternOption, type PatternOptions } from '../app/patterns';
import { textureUrl } from '../app/textureLibrary';

const SHAPES: { id: PatternOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
  { id: 'brush', icon: 'brush', label: 'patterns.brush' },
];

/** Opacity and soft edge sliders work in steps; the soft edge in cells of the grid. */
const SOFT_EDGE_MAX_CELLS = 1;

export function PatternToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.patternOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const entries = useStore((s) => s.textures.entries);
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  const chosen = useStore(() => patternTexture());
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => e.art === 'patterns' && (!q || e.path.toLowerCase().includes(q)));
  }, [entries, query]);

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('patterns.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel pattern-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = !o.editPoints && o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => setPatternOption({ shape: s.id, editPoints: false })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <button type="button" className={`btn sm ${o.editPoints ? 'on' : ''}`} aria-pressed={o.editPoints} onClick={() => setPatternOption({ editPoints: !o.editPoints })}>
        <Icon name="poi" />{t('patterns.editPoints')}
      </button>
      <p className="hint">{t(o.editPoints ? 'patterns.editHint' : o.shape === 'free' ? 'patterns.freeHint' : o.shape === 'brush' ? 'patterns.brushHint' : 'patterns.dragHint')}</p>

      <div className="sec">{t('patterns.look')}</div>
      {o.shape === 'brush' && !o.editPoints && (
        <div className="row">
          <label htmlFor="p-brush">{t('ground.size')}</label>
          <span className="range-value">
            <input id="p-brush" type="range" min={PATTERN_BRUSH.min} max={PATTERN_BRUSH.max} step={0.5} value={o.brushSize} onChange={(e) => setPatternOption({ brushSize: Number(e.target.value) })} />
            <output htmlFor="p-brush">{t('ground.cells', { n: o.brushSize })}</output>
          </span>
        </div>
      )}
      <div className="row">
        <label htmlFor="p-rot">{t('patterns.rotation')}</label>
        <span className="range-value">
          <input id="p-rot" type="range" min={0} max={345} step={15} value={o.rotation} onChange={(e) => setPatternOption({ rotation: Number(e.target.value) })} />
          <output htmlFor="p-rot">{o.rotation}°</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="p-color">{t('patterns.color')}</label>
        <span className="range-value">
          <input id="p-color" type="color" value={o.color ?? '#ffffff'} onChange={(e) => setPatternOption({ color: e.target.value })} />
          <button type="button" className="btn sm icon" disabled={!o.color} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => setPatternOption({ color: null })}><Icon name="reset" /></button>
        </span>
      </div>
      <div className="row">
        <label htmlFor="p-opacity">{t('patterns.opacity')}</label>
        <span className="range-value">
          <input id="p-opacity" type="range" min={0.05} max={1} step={0.05} value={o.opacity} onChange={(e) => setPatternOption({ opacity: Number(e.target.value) })} />
          <output htmlFor="p-opacity">{Math.round(o.opacity * 100)} %</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="p-soft">{t('patterns.softEdge')}</label>
        <span className="range-value">
          <input id="p-soft" type="range" min={0} max={SOFT_EDGE_MAX_CELLS * cell} step={cell / 20} value={o.softEdge} onChange={(e) => setPatternOption({ softEdge: Number(e.target.value) })} />
          <output htmlFor="p-soft">{o.softEdge ? t('ground.cells', { n: Math.round((o.softEdge / cell) * 100) / 100 }) : t('patterns.softOff')}</output>
        </span>
      </div>
      <label className="cmd-check">
        <input type="checkbox" checked={o.outline} onChange={(e) => setPatternOption({ outline: e.target.checked })} />
        {t('patterns.outline')}
      </label>
      <div className="sec">{t('patterns.textures')}</div>
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('patterns.search')} aria-label={t('patterns.search')} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {shown.length === 0 ? <p className="hint">{t('patterns.noTextures')}</p> : (
        <ul className="picker-grid pattern-grid" role="listbox" aria-label={t('patterns.textures')}>
          {shown.map((e) => {
            const url = textureUrl(e);
            const on = chosen === e.ref;
            return (
              <li key={e.ref} role="option" aria-selected={on}>
                <button type="button" className={`picker-tile texture-tile ${on ? 'on' : ''}`} title={`${e.pack} · ${e.path}`} onClick={() => setPatternOption({ texture: e.ref })}>
                  <span className="vault-thumb">{url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <Icon name="grid" />}</span>
                  <span>{e.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <p className="hint">{t('toolHint.patterns')}</p>
    </div>
  );
}
