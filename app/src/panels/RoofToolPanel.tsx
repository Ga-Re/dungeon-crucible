/**
 * Panel "Dach" (DC-160, E-109): the roof tool's form, overhang, colour and texture – a click on a
 * building roofs it, a rectangle dragged gets a roof of its own –, and the map's sun lighting every
 * roof. Changing an option makes the tool active. A roof chosen is changed in the Properties.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { useStore } from '../app/store';
import { setRoofOption, setSun } from '../app/roofs';
import { DEFAULT_SUN } from '../core/roofs';
import { ROOF_FORMS, type RoofForm } from '../core/sidecar';
import { TextureField } from './TextureField';
import { Icon } from '../ui/Icon';

export const ROOF_FORM_LABELS: Record<RoofForm, MessageKey> = { gable: 'roofs.gable', hip: 'roofs.hip', flat: 'roofs.flat', cone: 'roofs.cone' };


/** The form as buttons. */
export function RoofFormButtons({ value, onChange }: { value: RoofForm; onChange: (f: RoofForm) => void }) {
  const { t } = useI18n();
  return (
    // Alone on its line: four forms do not fit beside a label in a narrow panel.
    <div className="seg" role="radiogroup" aria-label={t('roofs.form')} title={t('roofs.form')}>
      {ROOF_FORMS.map((f) => (
        <button key={f} type="button" role="radio" aria-checked={value === f} className={value === f ? 'on' : ''} onClick={() => onChange(f)}>{t(ROOF_FORM_LABELS[f])}</button>
      ))}
    </div>
  );
}

/** Where the light comes from for the map's roofs. */
export function SunRow() {
  const { t } = useI18n();
  const sun = useStore((s) => s.scene.map.sun ?? DEFAULT_SUN);
  return (
    <div className="row">
      <label htmlFor="roof-sun">{t('roofs.sun')}</label>
      <span className="range-value">
        <input id="roof-sun" type="range" min={0} max={345} step={15} value={sun} onChange={(e) => setSun(Number(e.target.value))} />
        <output htmlFor="roof-sun">{sun}°</output>
      </span>
    </div>
  );
}

export function RoofToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.roofOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('buildings.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <p className="hint">{t('toolHint.roofs')}</p>
      <RoofFormButtons value={o.form} onChange={(form) => setRoofOption({ form })} />
      <div className="row">
        <label htmlFor="roof-over">{t('roofs.overhang')}</label>
        <span className="range-value">
          <input id="roof-over" type="range" min={0} max={1} step={0.05} value={o.overhang} onChange={(e) => setRoofOption({ overhang: Number(e.target.value) })} />
          <output htmlFor="roof-over">{t('ground.cells', { n: o.overhang })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="roof-color">{t('patterns.color')}</label>
        <span className="range-value">
          <input id="roof-color" type="color" value={o.color ?? '#8a4b38'} onChange={(e) => setRoofOption({ color: e.target.value })} />
          <button type="button" className="btn sm icon" disabled={!o.color} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => setRoofOption({ color: null })}><Icon name="reset" /></button>
        </span>
      </div>
      <SunRow />
      {/* The texture (DC-176): a field – a click opens the texture window; none: tiles in the colour. */}
      <div className="row"><label htmlFor="roof-tex">{t('roofs.textures')}</label><TextureField id="roof-tex" fieldKey="tool:roofs" label="roofs.textures" art="patterns" none="roofs.tiles" subkind="roofs" value={o.texture} onChange={(texture) => setRoofOption({ texture })} /></div>
    </div>
  );
}
