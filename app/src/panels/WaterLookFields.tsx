/**
 * A water's look (E-104): shallow and deep colour, how far in it turns deep, the waves and bubbles,
 * the shore line – in cells, as the water tool's panel and the Properties panel of a chosen water show it.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { WATER_DEPTH, WATER_SHORE, type WaterLookInCells } from '../app/waters';

const KINDS: { id: WaterLookInCells['kind']; label: MessageKey }[] = [
  { id: 'water', label: 'water.kind.water' },
  { id: 'lava', label: 'water.kind.lava' },
];
const EFFECTS: { id: WaterLookInCells['effect']; label: MessageKey }[] = [
  { id: 'none', label: 'water.effect.none' },
  { id: 'bubbles', label: 'water.effect.bubbles' },
];

export function WaterLookFields({ idPrefix, look, onChange }: {
  idPrefix: string;
  look: WaterLookInCells;
  onChange: (patch: Partial<WaterLookInCells>) => void;
}) {
  const { t } = useI18n();
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <>
      <div className="row">
        <label id={id('kind')}>{t('water.kind')}</label>
        <div className="seg" role="radiogroup" aria-labelledby={id('kind')}>
          {KINDS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={look.kind === k.id} className={look.kind === k.id ? 'on' : ''} onClick={() => onChange({ kind: k.id })}>{t(k.label)}</button>
          ))}
        </div>
      </div>
      <div className="row">
        <label htmlFor={id('shallow')}>{t('water.shallow')}</label>
        <input id={id('shallow')} type="color" value={look.shallowColor} onChange={(e) => onChange({ shallowColor: e.target.value })} />
      </div>
      <div className="row">
        <label htmlFor={id('deep')}>{t('water.deep')}</label>
        <input id={id('deep')} type="color" value={look.deepColor} onChange={(e) => onChange({ deepColor: e.target.value })} />
      </div>
      <div className="row">
        <label htmlFor={id('depth')}>{t('water.depth')}</label>
        <span className="range-value">
          <input id={id('depth')} type="range" min={WATER_DEPTH.min} max={WATER_DEPTH.max} step={0.5} value={look.depth} onChange={(e) => onChange({ depth: Number(e.target.value) })} />
          <output htmlFor={id('depth')}>{t('ground.cells', { n: look.depth })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor={id('motion')}>{t('water.motion')}</label>
        <span className="range-value">
          <input id={id('motion')} type="range" min={0} max={1} step={0.05} value={look.motion} onChange={(e) => onChange({ motion: Number(e.target.value) })} />
          <output htmlFor={id('motion')}>{look.motion > 0 ? `${Math.round(look.motion * 100)} %` : t('water.still')}</output>
        </span>
      </div>
      {look.kind === 'water' && <div className="row">
        <label id={id('effect')}>{t('water.effect')}</label>
        <div className="seg" role="radiogroup" aria-labelledby={id('effect')}>
          {EFFECTS.map((e) => (
            <button key={e.id} type="button" role="radio" aria-checked={look.effect === e.id} className={look.effect === e.id ? 'on' : ''} onClick={() => onChange({ effect: e.id })}>{t(e.label)}</button>
          ))}
        </div>
      </div>}
      <label className="cmd-check"><input type="checkbox" checked={look.shore} onChange={(e) => onChange({ shore: e.target.checked })} />{t('water.shore')}</label>
      <div className="row">
        <label htmlFor={id('shore-color')}>{t('water.shoreColor')}</label>
        <input id={id('shore-color')} type="color" value={look.shoreColor} disabled={!look.shore} onChange={(e) => onChange({ shoreColor: e.target.value })} />
      </div>
      <div className="row">
        <label htmlFor={id('shore-width')}>{t('water.shoreWidth')}</label>
        <span className="range-value">
          <input id={id('shore-width')} type="range" min={WATER_SHORE.min} max={WATER_SHORE.max} step={0.02} value={look.shoreWidth} disabled={!look.shore} onChange={(e) => onChange({ shoreWidth: Number(e.target.value) })} />
          <output htmlFor={id('shore-width')}>{t('ground.cells', { n: Math.round(look.shoreWidth * 100) / 100 })}</output>
        </span>
      </div>
    </>
  );
}
