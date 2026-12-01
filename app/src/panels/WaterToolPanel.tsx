/**
 * Panels "Wasser" and "Lava" (E-104, E-105, DC-157), as Dungeondraft's water tool: the shape
 * (rectangle, circle, freeform, brush), presets that set the whole look, then the look itself –
 * shallow and deep colour, how far in it turns deep, the waves, bubbles or light, the shore line or
 * crust. Changing anything makes the tool active. Points are edited with "Auswählen"; the look stays
 * editable in the Properties panel.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { applyWaterPreset, setWaterOption, WATER_BRUSH, waterPresets, type WaterKind, type WaterOptions } from '../app/waters';
import { WATER_PRESETS } from '../core/waters';
import { WaterLookFields } from './WaterLookFields';

const SHAPES: { id: WaterOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
  { id: 'brush', icon: 'brush', label: 'patterns.brush' },
];

export function WaterToolPanel({ kind }: { kind: WaterKind }) {
  const { t } = useI18n();
  const o = useStore((s) => (kind === 'lava' ? s.lavaOptions : s.waterOptions));
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const presets = useStore(() => waterPresets(kind));
  const set = (patch: Partial<WaterOptions>) => setWaterOption(patch, kind);

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t(kind === 'lava' ? 'lava.noMap' : 'water.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => set({ shape: s.id })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <p className="hint">{t(o.shape === 'free' ? 'patterns.freeHint' : o.shape === 'brush' ? 'patterns.brushHint' : 'buildings.dragHint')}</p>
      {o.shape === 'brush' && (
        <div className="row">
          <label htmlFor="w-brush">{t('ground.size')}</label>
          <span className="range-value">
            <input id="w-brush" type="range" min={WATER_BRUSH.min} max={WATER_BRUSH.max} step={0.5} value={o.brushSize} onChange={(e) => set({ brushSize: Number(e.target.value) })} />
            <output htmlFor="w-brush">{t('ground.cells', { n: o.brushSize })}</output>
          </span>
        </div>
      )}

      <div className="sec">{t('water.presets')}</div>
      <ul className="picker-grid water-presets" role="listbox" aria-label={t('water.presets')}>
        {presets.map((id) => {
          const p = WATER_PRESETS[id];
          const on = o.preset === id;
          return (
            <li key={id} role="option" aria-selected={on}>
              <button type="button" className={`picker-tile texture-tile ${on ? 'on' : ''}`} title={t('water.presetHint')} onClick={() => applyWaterPreset(id)}>
                {/* The preset's own colours, shore to deep: content, not theme. */}
                <span className="vault-thumb" style={{ background: `radial-gradient(circle at 50% 50%, ${p.deepColor} 15%, ${p.shallowColor} 75%)` }} />
                <span>{t(`water.preset.${id}` as MessageKey)}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="sec">{t('water.look')}</div>
      <WaterLookFields idPrefix={kind === 'lava' ? 'lv' : 'w'} look={o} onChange={(patch) => set({ ...patch, preset: null })} />

      <p className="hint">{t(kind === 'lava' ? 'toolHint.lava' : 'toolHint.water')}</p>
    </div>
  );
}
