/**
 * Panel "Material" (DC-161, E-111): how the material tool paints – brush (its size), rectangle, circle
 * or freeform –, the fill (texture, turn, colour, opacity, soft edge) and the edge strip (texture, width,
 * outside / centred / inside, or none). Changing anything makes the tool active. A material chosen is
 * changed in the Properties.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useEffect, useState } from 'react';
import { state, useStore } from '../app/store';
import { loadLibrarySettings, materialPresets, removeMaterialPreset, saveMaterialPreset } from '../app/textureChoice';
import { materialEdgeNow, materialFillNow, setMaterialOption, type MaterialOptions } from '../app/materials';
import { TextureField } from './TextureField';
import { MAX_SOFT_EDGE } from '../core/materials';

const SHAPES: { id: MaterialOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'brush', icon: 'brush', label: 'patterns.brush' },
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
  { id: 'fill', icon: 'room', label: 'material.fillRoom' },
];

export const EDGE_SIDES: { id: MaterialOptions['edgeSide']; label: MessageKey }[] = [
  { id: 'outside', label: 'material.outside' },
  { id: 'center', label: 'material.center' },
  { id: 'inside', label: 'material.inside' },
];

export function MaterialToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.materialOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const fill = useStore(() => materialFillNow());
  const edge = useStore(() => materialEdgeNow());
  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('patterns.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => setMaterialOption({ shape: s.id })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <p className="hint">{t('toolHint.material')}</p>
      <PresetRows />
      {o.shape === 'brush' && (
        <div className="row">
          <label htmlFor="mt-size">{t('ground.size')}</label>
          <span className="range-value">
            <input id="mt-size" type="range" min={0.5} max={12} step={0.5} value={o.brushSize} onChange={(e) => setMaterialOption({ brushSize: Number(e.target.value) })} />
            <output htmlFor="mt-size">{t('ground.cells', { n: o.brushSize })}</output>
          </span>
        </div>
      )}

      <div className="sec">{t('material.fill')}</div>
      <div className="row"><label htmlFor="mt-fill">{t('patterns.texture')}</label><TextureField id="mt-fill" fieldKey="tool:materials:fill" label="material.fill" art="patterns" value={fill} onChange={(ref) => ref && setMaterialOption({ fill: ref })} /></div>
      <MaterialLookRows idPrefix="mt" rotation={o.rotation} color={o.color} opacity={o.opacity} softEdge={o.softEdge} onChange={setMaterialOption} />

      <div className="sec">{t('material.edge')}</div>
      <div className="row"><label htmlFor="mt-edge">{t('patterns.texture')}</label><TextureField id="mt-edge" fieldKey="tool:materials:edge" label="material.edge" art="materials" none="material.noEdge" value={edge} onChange={(ref) => setMaterialOption({ edge: ref ?? 'none' })} /></div>
      <EdgeRows idPrefix="mt" disabled={!edge} width={o.edgeWidth} side={o.edgeSide} onChange={setMaterialOption} />
    </div>
  );
}

/** The material presets of the library (E-111): one chosen sets the tool; the tool's look kept under a name; one taken away. */
function PresetRows() {
  const { t } = useI18n();
  useStore(() => materialPresets());
  const presets = materialPresets();
  const [chosen, setChosen] = useState('');
  const [name, setName] = useState('');
  useEffect(() => void loadLibrarySettings(), []);
  const apply = (n: string) => {
    setChosen(n);
    const p = presets.find((x) => x.name === n);
    if (p) setMaterialOption({ fill: p.fill, rotation: p.rotation, color: p.color, opacity: p.opacity, softEdge: p.softEdge, edge: p.edge ?? 'none', edgeWidth: p.edgeWidth, edgeSide: p.edgeSide });
  };
  const save = () => {
    const fill = materialFillNow();
    const n = name.trim();
    if (!fill || !n) return;
    const o = state.materialOptions;
    saveMaterialPreset({ name: n, fill, rotation: o.rotation, color: o.color, opacity: o.opacity, softEdge: o.softEdge, edge: materialEdgeNow(), edgeWidth: o.edgeWidth, edgeSide: o.edgeSide });
    setChosen(n);
    setName('');
  };
  return (
    <>
      <div className="sec">{t('material.presets')}</div>
      <div className="preset-row">
        <select aria-label={t('material.presets')} value={chosen} disabled={!presets.length} onChange={(e) => apply(e.target.value)}>
          <option value="">{presets.length ? t('material.choosePreset') : t('material.noPresets')}</option>
          {presets.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
        <button type="button" className="btn sm icon" disabled={!chosen} title={t('material.removePreset')} aria-label={t('material.removePreset')} onClick={() => { removeMaterialPreset(chosen); setChosen(''); }}><Icon name="trash" /></button>
      </div>
      <div className="preset-row">
        <input value={name} maxLength={80} placeholder={t('material.presetName')} aria-label={t('material.presetName')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        <button type="button" className="btn sm" disabled={!name.trim()} onClick={save}><Icon name="save" />{t('material.savePreset')}</button>
      </div>
    </>
  );
}

/** Turn, colour, opacity and soft edge of a material's fill (in cells, as the tool takes them). */
export function MaterialLookRows({ idPrefix, rotation, color, opacity, softEdge, onChange }: { idPrefix: string; rotation: number; color: string | null; opacity: number; softEdge: number; onChange: (patch: { rotation?: number; color?: string | null; opacity?: number; softEdge?: number }) => void }) {
  const { t } = useI18n();
  const id = (n: string) => `${idPrefix}-${n}`;
  return (
    <>
      <div className="row">
        <label htmlFor={id('rot')}>{t('patterns.rotation')}</label>
        <span className="range-value">
          <input id={id('rot')} type="range" min={0} max={345} step={15} value={rotation} onChange={(e) => onChange({ rotation: Number(e.target.value) })} />
          <output htmlFor={id('rot')}>{rotation}°</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor={id('color')}>{t('patterns.color')}</label>
        <span className="range-value">
          <input id={id('color')} type="color" value={color ?? '#ffffff'} onChange={(e) => onChange({ color: e.target.value })} />
          <button type="button" className="btn sm icon" disabled={!color} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => onChange({ color: null })}><Icon name="reset" /></button>
        </span>
      </div>
      <div className="row">
        <label htmlFor={id('opacity')}>{t('patterns.opacity')}</label>
        <span className="range-value">
          <input id={id('opacity')} type="range" min={0.05} max={1} step={0.05} value={opacity} onChange={(e) => onChange({ opacity: Number(e.target.value) })} />
          <output htmlFor={id('opacity')}>{Math.round(opacity * 100)} %</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor={id('soft')}>{t('material.softEdge')}</label>
        <span className="range-value">
          <input id={id('soft')} type="range" min={0} max={MAX_SOFT_EDGE} step={0.05} value={softEdge} onChange={(e) => onChange({ softEdge: Number(e.target.value) })} />
          <output htmlFor={id('soft')}>{t('ground.cells', { n: softEdge })}</output>
        </span>
      </div>
    </>
  );
}

/** The edge strip's width (cells) and side. */
export function EdgeRows({ idPrefix, disabled, width, side, onChange }: { idPrefix: string; disabled: boolean; width: number; side: MaterialOptions['edgeSide']; onChange: (patch: { edgeWidth?: number; edgeSide?: MaterialOptions['edgeSide'] }) => void }) {
  const { t } = useI18n();
  return (
    <>
      <div className="row">
        <label htmlFor={`${idPrefix}-ew`}>{t('material.edgeWidth')}</label>
        <span className="range-value">
          <input id={`${idPrefix}-ew`} type="range" min={0.1} max={4} step={0.05} value={width} disabled={disabled} onChange={(e) => onChange({ edgeWidth: Number(e.target.value) })} />
          <output htmlFor={`${idPrefix}-ew`}>{t('ground.cells', { n: width })}</output>
        </span>
      </div>
      <div className="seg" role="radiogroup" aria-label={t('material.side')}>
        {EDGE_SIDES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={side === x.id} disabled={disabled} className={side === x.id ? 'on' : ''} onClick={() => onChange({ edgeSide: x.id })}>{t(x.label)}</button>
        ))}
      </div>
    </>
  );
}
