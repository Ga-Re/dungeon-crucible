/**
 * Panel of the tools "Erhebung" and "Vertiefung" (E-113): the shape (rectangle, circle, freeform,
 * brush) and where a shape started on the storey shown lands.
 */
import { useI18n } from '../i18n/i18n';
import { WAY_KINDS, type WayKind } from '../core/ways';
import { setWayOption, WAY_WIDTH } from '../app/ways';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { STEP_BRUSH, rimStart, setStepOption, type StepOptions } from '../app/land';
import { storeyHeights } from '../core/storeys';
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
  const ways = useStore((s) => s.tool === 'ways');
  const way = useStore((s) => s.wayOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  // The storey next to the one shown in the tool's direction, with its height; none: one is made.
  const next = useStore((s) => {
    const aside = s.scene.mapAside;
    const list = aside?.storeys ?? [];
    const at = list.findIndex((x) => x.id === aside?.storey);
    const to = list[at + (s.tool === 'lower' ? -1 : 1)];
    return to && at >= 0 ? `${to.name} · ${storeyHeights(list)[list.indexOf(to)]} ft` : '';
  });

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('steps.noMap')}</p></div>;
  if (ways) {
    return (
      <div className="panel-body tool-panel">
        <div className="row">
          <label htmlFor="way-kind">{t('ways.kind')}</label>
          <select id="way-kind" value={way.kind} onChange={(e) => setWayOption({ kind: e.target.value as WayKind })}>
            {WAY_KINDS.map((k) => <option key={k} value={k}>{t(`ways.${k}`)}</option>)}
          </select>
        </div>
        <div className="row">
          <label htmlFor="way-width">{t('ways.width')}</label>
          <span className="range-value">
            <input id="way-width" type="range" min={WAY_WIDTH.min} max={WAY_WIDTH.max} step={0.5} value={way.width} onChange={(e) => setWayOption({ width: Number(e.target.value) })} />
            <output htmlFor="way-width">{t('ground.cells', { n: way.width })}</output>
          </span>
        </div>
        <p className="hint">{t('hint.ways')}</p>
        <p className="hint">{t('ways.hint')}</p>
      </div>
    );
  }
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
          <div className="sec">{t('steps.look')}</div>
          <RiseLook
            idPrefix="st"
            look={{ rockTexture: o.rockTexture, rockColor: o.rockColor, rimTexture: o.rimTexture === 'auto' ? rimStart('cliff') : o.rimTexture, rimWidth: o.rimWidth, roughness: o.roughness, shadow: o.shadow, darken: o.darken }}
            onChange={setStepOption}
          />
          <p className="hint">{t('steps.lookHint')}</p>
        </>
      )}
      <p className="hint">{t(lowers ? 'toolHint.lower' : 'toolHint.raise')}</p>
      <p className="hint">{t('steps.startHint')}</p>
    </div>
  );
}

/** What a rise's rock and edge look like (DM 2026-12-04): shown in the tool for the next rise, and in the properties of one chosen. Widths in cells. */
export interface RiseLookValues {
  rockTexture: string | null;
  rockColor: string | null;
  rimTexture: string | null;
  rimWidth: number;
  roughness: number;
  shadow: number;
  darken: number;
}

export function RiseLook({ idPrefix, look, edge = true, onChange }: { idPrefix: string; look: RiseLookValues; edge?: boolean; onChange: (patch: Partial<RiseLookValues>) => void }) {
  const { t } = useI18n();
  const percent = (id: string, label: MessageKey, key: 'roughness' | 'shadow' | 'darken') => (
    <div className="row">
      <label htmlFor={`${idPrefix}-${id}`}>{t(label)}</label>
      <span className="range-value">
        <input id={`${idPrefix}-${id}`} type="range" min={0} max={1} step={0.05} value={look[key]} onChange={(e) => onChange({ [key]: Number(e.target.value) })} />
        <output htmlFor={`${idPrefix}-${id}`}>{`${Math.round(look[key] * 100)} %`}</output>
      </span>
    </div>
  );
  return (
    <>
      <div className="row"><label htmlFor={`${idPrefix}-rock`}>{t('cave.rockTexture')}</label><TextureSelect id={`${idPrefix}-rock`} label="cave.rockTexture" art="patterns" none="steps.rockNone" value={look.rockTexture} onChange={(v) => onChange({ rockTexture: v })} /></div>
      <div className="row">
        <label htmlFor={`${idPrefix}-rockc`}>{t('cave.rockColor')}</label>
        <span className="range-value">
          <input id={`${idPrefix}-rockc`} type="color" value={look.rockColor ?? (look.rockTexture ? '#808080' : '#000000')} onChange={(e) => onChange({ rockColor: e.target.value })} />
          {look.rockColor && <button type="button" className="btn sm" onClick={() => onChange({ rockColor: null })}>{t('steps.rockColorAuto')}</button>}
        </span>
      </div>
      {edge && <div className="row"><label htmlFor={`${idPrefix}-rim`}>{t('cave.edge')}</label><TextureSelect id={`${idPrefix}-rim`} label="cave.edge" art="paths" none="cave.noEdge" value={look.rimTexture} onChange={(v) => onChange({ rimTexture: v })} /></div>}
      {edge && look.rimTexture && (
        <div className="row">
          <label htmlFor={`${idPrefix}-rimw`}>{t('cave.edgeWidth')}</label>
          <span className="range-value">
            <input id={`${idPrefix}-rimw`} type="range" min={0.1} max={3} step={0.05} value={look.rimWidth} onChange={(e) => onChange({ rimWidth: Number(e.target.value) })} />
            <output htmlFor={`${idPrefix}-rimw`}>{t('ground.cells', { n: Math.round(look.rimWidth * 100) / 100 })}</output>
          </span>
        </div>
      )}
      {percent('rough', 'cave.roughness', 'roughness')}
      {percent('shadow', 'steps.shadow', 'shadow')}
      {percent('darken', 'cave.rim', 'darken')}
    </>
  );
}
