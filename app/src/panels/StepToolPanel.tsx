/**
 * Panel of the tools "Erhebung" and "Vertiefung" (E-113): the shape (rectangle, circle, freeform,
 * brush) and where a shape started on the storey shown lands.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { STEP_BRUSH, setStepOption, type StepOptions } from '../app/land';
import { storeyHeights } from '../core/storeys';
import { setRiseRock, shownCave } from '../app/cave';
import { TextureSelect } from './ShapeProperties';

const SHAPES: { id: StepOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
  { id: 'brush', icon: 'brush', label: 'patterns.brush' },
];

export function StepToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.stepOptions);
  const lowers = useStore((s) => s.tool === 'lower');
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  // The storey next to the one shown in the tool's direction, with its height; none: one is made.
  const next = useStore((s) => {
    const aside = s.scene.mapAside;
    const list = aside?.storeys ?? [];
    const at = list.findIndex((x) => x.id === aside?.storey);
    const to = list[at + (s.tool === 'lower' ? -1 : 1)];
    return to && at >= 0 ? `${to.name} · ${storeyHeights(list)[list.indexOf(to)]} ft` : '';
  });

  // The rock under the rises of the storey shown: its look lives in the storey.
  useStore((s) => s.scene.mapAside);
  const rock = shownCave()?.rockTexture ?? null;

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('steps.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => setStepOption({ shape: s.id })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <p className="hint">{t(o.shape === 'free' ? 'patterns.freeHint' : o.shape === 'brush' ? 'patterns.brushHint' : 'steps.dragHint')}</p>
      {o.shape === 'brush' && (
        <div className="row">
          <label htmlFor="st-brush">{t('ground.size')}</label>
          <span className="range-value">
            <input id="st-brush" type="range" min={STEP_BRUSH.min} max={STEP_BRUSH.max} step={0.5} value={o.brushSize} onChange={(e) => setStepOption({ brushSize: Number(e.target.value) })} />
            <output htmlFor="st-brush">{t('ground.cells', { n: o.brushSize })}</output>
          </span>
        </div>
      )}
      <div className="row"><label>{t(lowers ? 'steps.lowersTo' : 'steps.raisesTo')}</label><span>{next || t(lowers ? 'steps.newBelow' : 'steps.newAbove')}</span></div>
      {!lowers && (
        <>
          <div className="row"><label htmlFor="st-rock">{t('steps.rock')}</label><TextureSelect id="st-rock" label="steps.rock" art="patterns" none="steps.rockNone" value={rock} onChange={setRiseRock} /></div>
          <p className="hint">{t('steps.rockHint')}</p>
        </>
      )}
      <p className="hint">{t(lowers ? 'toolHint.lower' : 'toolHint.raise')}</p>
      <p className="hint">{t('steps.startHint')}</p>
    </div>
  );
}
