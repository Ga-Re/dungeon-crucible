/**
 * Panel "Durchblick" (DC-199): the shape (rectangle, circle, freeform, brush) and what a cutout
 * does. Its depth comes from the heights of the levels.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { CUTOUT_BRUSH, setCutoutOption, type CutoutOptions } from '../app/cutouts';
import { depthBelow } from '../core/storeys';

const SHAPES: { id: CutoutOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
  { id: 'brush', icon: 'brush', label: 'patterns.brush' },
];

export function CutoutToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.cutoutOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const lowest = useStore((s) => (s.scene.mapAside?.storeys.findIndex((x) => x.id === s.scene.mapAside?.storey) ?? 0) <= 0);
  const depth = useStore((s) => depthBelow(s.scene.mapAside, s.scene.mapAside?.storey ?? 'eg'));

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('cutouts.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => setCutoutOption({ shape: s.id })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <p className="hint">{t(o.shape === 'free' ? 'patterns.freeHint' : o.shape === 'brush' ? 'patterns.brushHint' : 'buildings.dragHint')}</p>
      {o.shape === 'brush' && (
        <div className="row">
          <label htmlFor="co-brush">{t('ground.size')}</label>
          <span className="range-value">
            <input id="co-brush" type="range" min={CUTOUT_BRUSH.min} max={CUTOUT_BRUSH.max} step={0.5} value={o.brushSize} onChange={(e) => setCutoutOption({ brushSize: Number(e.target.value) })} />
            <output htmlFor="co-brush">{t('ground.cells', { n: o.brushSize })}</output>
          </span>
        </div>
      )}
      <p className="hint">{t(lowest ? 'cutouts.lowest' : 'cutouts.depth', { n: depth })}</p>
      <p className="hint">{t('toolHint.cutouts')}</p>
    </div>
  );
}
