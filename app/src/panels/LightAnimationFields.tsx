/**
 * How a light moves (DC-172, L-10): its kind – steady, flickering, pulsing, candle, strobe, shifting
 * colour – with strength and speed, and for a shift its second colour. For an asset's light (the
 * asset editor) and a light source of the map (Properties).
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { LIGHT_KINDS, type LightAnimation, type LightKind } from '../core/lightAnimation';

export function LightAnimationFields({ idPrefix, value, color, onChange }: {
  idPrefix: string;
  value: LightAnimation | undefined;
  /** The light's own colour: where a shift starts. */
  color: string;
  /** undefined: steady. */
  onChange: (next: LightAnimation | undefined) => void;
}) {
  const { t } = useI18n();
  const kind: LightKind = value?.kind ?? 'steady';
  const anim = (patch: Partial<LightAnimation>) => onChange({ kind, strength: value?.strength ?? 0.5, speed: value?.speed ?? 1, ...(value?.color2 ? { color2: value.color2 } : {}), ...patch });
  return (
    <>
      <div className="row">
        <label htmlFor={`${idPrefix}-kind`}>{t('light.kind')}</label>
        <select id={`${idPrefix}-kind`} value={kind} onChange={(e) => {
          const k = e.target.value as LightKind;
          if (k === 'steady') onChange(undefined);
          else anim({ kind: k, ...(k === 'shift' && !value?.color2 ? { color2: color } : {}) });
        }}>
          {LIGHT_KINDS.map((k) => <option key={k} value={k}>{t(`light.kind.${k}` as MessageKey)}</option>)}
        </select>
      </div>
      {kind !== 'steady' && (
        <>
          <div className="row">
            <label htmlFor={`${idPrefix}-str`}>{t('light.strength')}</label>
            <input id={`${idPrefix}-str`} type="range" min={0} max={1} step={0.05} value={value?.strength ?? 0.5} onChange={(e) => anim({ strength: Number(e.target.value) })} />
          </div>
          <div className="row">
            <label htmlFor={`${idPrefix}-spd`}>{t('light.speed')}</label>
            <input id={`${idPrefix}-spd`} type="range" min={0.1} max={5} step={0.1} value={value?.speed ?? 1} onChange={(e) => anim({ speed: Number(e.target.value) })} />
          </div>
          {kind === 'shift' && (
            <div className="row">
              <label htmlFor={`${idPrefix}-c2`}>{t('light.color2')}</label>
              <input id={`${idPrefix}-c2`} type="color" value={value?.color2 ?? color} onChange={(e) => anim({ color2: e.target.value })} />
            </div>
          )}
        </>
      )}
    </>
  );
}
