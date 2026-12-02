/**
 * The wall tool's panel (E-102, DC-148), as Dungeondraft's wall tool: what a new wall looks like –
 * thickness, where it lies to the line drawn (DM 2026-11-30), colour, shadow, rounded corners, over or
 * under other walls, whether it blocks sight – then its style: a wall texture, or a sight line without
 * a picture. Changing anything makes the tool active. While a wall is drawn: done and discard.
 */
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { cancelWallCommand, finishWallCommand, setWallOption, useStore, type WallOptions } from '../app/store';
import { AutoRooms } from './AutoRooms';
import { TextureField } from './TextureField';

const ALIGNS: { id: WallOptions['align']; label: MessageKey }[] = [
  { id: 'left', label: 'walls.alignLeft' },
  { id: 'center', label: 'walls.alignCenter' },
  { id: 'right', label: 'walls.alignRight' },
];

export function WallCommandPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.wallOptions);
  const drawing = useStore((s) => (s.wallCommand?.target === 'wall' ? s.wallCommand.points.length : 0));
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const entries = useStore((s) => s.textures.entries);
  // No style chosen yet: the first wall texture of the library (DM 2026-11-30: new walls always with a texture).
  const chosen = o.style ?? entries.find((e) => e.art === 'walls')?.ref ?? null;

  if (!onMap) return <p className="hint">{t('walls.noMap')}</p>;
  return (
    <div className="wall-panel">
      {drawing > 0 && (
        <div className="cmd-line">
          <span className="hint" role="status">{t('walls.points', { n: drawing })}</span>
          <button type="button" className="btn sm" onClick={cancelWallCommand}>{t('start.cancel')}</button>
          <button type="button" className="btn sm pri" disabled={drawing < 2} onClick={() => finishWallCommand()}>{t('walls.done')}</button>
        </div>
      )}
      <p className="hint">{t('toolHint.walls')}</p>
      <AutoRooms />

      <div className="sec">{t('patterns.look')}</div>
      <div className="row">
        <label htmlFor="w-thick">{t('walls.thickness')}</label>
        <span className="range-value">
          <input id="w-thick" type="range" min={0.0625} max={1} step={0.0625} value={o.thickness} onChange={(e) => setWallOption({ thickness: Number(e.target.value) })} />
          <output htmlFor="w-thick">{t('ground.cells', { n: o.thickness })}</output>
        </span>
      </div>
      <div className="row">
        <span className="label">{t('walls.align')}</span>
        <div className="seg" role="radiogroup" aria-label={t('walls.align')}>
          {ALIGNS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={o.align === a.id} className={o.align === a.id ? 'on' : ''} onClick={() => setWallOption({ align: a.id })}>{t(a.label)}</button>
          ))}
        </div>
      </div>
      <div className="row">
        <label htmlFor="w-color">{t('patterns.color')}</label>
        <span className="range-value">
          <input id="w-color" type="color" value={o.color ?? '#ffffff'} onChange={(e) => setWallOption({ color: e.target.value })} />
          <button type="button" className="btn sm icon" disabled={!o.color} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => setWallOption({ color: null })}><Icon name="reset" /></button>
        </span>
      </div>
      <div className="row">
        <span className="label">{t('walls.order')}</span>
        <div className="seg" role="radiogroup" aria-label={t('walls.order')}>
          <button type="button" role="radio" aria-checked={o.order === 'over'} className={o.order === 'over' ? 'on' : ''} onClick={() => setWallOption({ order: 'over' })}>{t('walls.over')}</button>
          <button type="button" role="radio" aria-checked={o.order === 'under'} className={o.order === 'under' ? 'on' : ''} onClick={() => setWallOption({ order: 'under' })}>{t('walls.under')}</button>
        </div>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={o.shadow} onChange={(e) => setWallOption({ shadow: e.target.checked })} />{t('walls.shadow')}</label>
      {o.shadow && (
        <div className="row">
          <label htmlFor="w-height" title={t('walls.heightHint')}>{t('walls.height')}</label>
          <span className="range-value">
            <input id="w-height" type="range" min={0} max={40} step={1} value={o.height} onChange={(e) => setWallOption({ height: Number(e.target.value) })} />
            <output htmlFor="w-height">{t('walls.feet', { n: o.height })}</output>
          </span>
        </div>
      )}
      <label className="cmd-check"><input type="checkbox" checked={o.rounded} onChange={(e) => setWallOption({ rounded: e.target.checked })} />{t('walls.rounded')}</label>
      <label className="cmd-check"><input type="checkbox" checked={o.sight} onChange={(e) => setWallOption({ sight: e.target.checked })} />{t('walls.sight')}</label>

      {/* The style (DC-176): a field – a click opens the texture window; "sight only" is its "none". */}
      <div className="row"><label htmlFor="wc-style">{t('walls.style')}</label><TextureField id="wc-style" fieldKey="tool:walls" label="walls.style" art="walls" none="walls.sightOnly" value={o.style === 'sight' ? null : chosen} onChange={(ref) => setWallOption({ style: ref ?? 'sight' })} /></div>
    </div>
  );
}
