/**
 * Panel "Decke" (DC-200): the shape (rectangle, circle, freeform, brush) and what a ceiling does.
 * What it shows is the level above.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { CEILING_BRUSH, setCeilingOption, type CeilingOptions } from '../app/ceilings';

const SHAPES: { id: CeilingOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
  { id: 'brush', icon: 'brush', label: 'patterns.brush' },
];

export function CeilingToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.ceilingOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const top = useStore((s) => {
    const aside = s.scene.mapAside;
    return !aside || aside.storeys.findIndex((x) => x.id === aside.storey) >= aside.storeys.length - 1;
  });

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('ceilings.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => setCeilingOption({ shape: s.id })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <p className="hint">{t(o.shape === 'free' ? 'patterns.freeHint' : o.shape === 'brush' ? 'patterns.brushHint' : 'buildings.dragHint')}</p>
      {o.shape === 'brush' && (
        <div className="row">
          <label htmlFor="ce-brush">{t('ground.size')}</label>
          <span className="range-value">
            <input id="ce-brush" type="range" min={CEILING_BRUSH.min} max={CEILING_BRUSH.max} step={0.5} value={o.brushSize} onChange={(e) => setCeilingOption({ brushSize: Number(e.target.value) })} />
            <output htmlFor="ce-brush">{t('ground.cells', { n: o.brushSize })}</output>
          </span>
        </div>
      )}
      {top && <p className="hint">{t('ceilings.top')}</p>}
      <p className="hint">{t('toolHint.ceilings')}</p>
    </div>
  );
}
