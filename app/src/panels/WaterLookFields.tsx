/**
 * A water's or lava's look (E-104, E-105): shallow and deep colour, how far in it turns deep, the
 * shore line (lava: its crust) – in cells, as the water tool's panel and the Properties panel of a
 * chosen water show it.
 */
import { useI18n } from '../i18n/i18n';
import { WATER_DEPTH, WATER_SHORE, type WaterLookInCells } from '../app/waters';
import { useStore } from '../app/store';

export function WaterLookFields({ idPrefix, look, onChange }: {
  idPrefix: string;
  look: WaterLookInCells;
  onChange: (patch: Partial<WaterLookInCells>) => void;
}) {
  const { t } = useI18n();
  const id = (name: string) => `${idPrefix}-${name}`;
  const lava = look.kind === 'lava';
  // Lava's crust may be a path texture (DM 2026-12-01).
  const crusts = useStore((s) => s.textures.entries).filter((e) => e.art === 'paths');
  return (
    <>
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
      <label className="cmd-check"><input type="checkbox" checked={look.shore} onChange={(e) => onChange({ shore: e.target.checked })} />{t(lava ? 'lava.crust' : 'water.shore')}</label>
      {lava && <div className="row">
        <label htmlFor={id('crust')}>{t('lava.crustTexture')}</label>
        <select id={id('crust')} value={look.crustTexture ?? ''} disabled={!look.shore} onChange={(e) => onChange({ crustTexture: e.target.value || null })}>
          <option value="">{t('lava.crustColourOnly')}</option>
          {look.crustTexture && !crusts.some((c) => c.ref === look.crustTexture) && <option value={look.crustTexture}>{look.crustTexture}</option>}
          {crusts.map((c) => <option key={c.ref} value={c.ref}>{c.name}</option>)}
        </select>
      </div>}
      <div className="row">
        <label htmlFor={id('shore-color')}>{t(lava ? 'lava.crustColor' : 'water.shoreColor')}</label>
        <input id={id('shore-color')} type="color" value={look.shoreColor} disabled={!look.shore} onChange={(e) => onChange({ shoreColor: e.target.value })} />
      </div>
      <div className="row">
        <label htmlFor={id('shore-width')}>{t(lava ? 'lava.crustWidth' : 'water.shoreWidth')}</label>
        <span className="range-value">
          <input id={id('shore-width')} type="range" min={WATER_SHORE.min} max={WATER_SHORE.max} step={0.02} value={look.shoreWidth} disabled={!look.shore} onChange={(e) => onChange({ shoreWidth: Number(e.target.value) })} />
          <output htmlFor={id('shore-width')}>{t('ground.cells', { n: Math.round(look.shoreWidth * 100) / 100 })}</output>
        </span>
      </div>
    </>
  );
}
