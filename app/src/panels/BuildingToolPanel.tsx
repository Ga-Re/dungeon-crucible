/**
 * Panel "Gebäude" (E-102, DC-154), as Dungeondraft's building tool: the shape (rectangle, circle,
 * freeform), the walls – thickness, colour, shadow, rounded corners – and the floor's turn and colour,
 * then the wall styles and floor textures to pick from ("only a floor" and "no floor" among them).
 * Changing anything makes the tool active. Points are edited with "Auswählen".
 */
import { useMemo } from 'react';
import { TextureField } from './TextureField';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { AutoRooms } from './AutoRooms';
import { setBuildingOption, type BuildingOptions } from '../app/buildings';

const SHAPES: { id: BuildingOptions['shape']; icon: IconName; label: MessageKey }[] = [
  { id: 'rect', icon: 'rect', label: 'patterns.rect' },
  { id: 'ellipse', icon: 'circle', label: 'patterns.ellipse' },
  { id: 'free', icon: 'polygon', label: 'patterns.free' },
];

export function BuildingToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.buildingOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const entries = useStore((s) => s.textures.entries);
  const walls = useMemo(() => entries.filter((e) => e.art === 'walls'), [entries]);
  const floors = useMemo(() => entries.filter((e) => e.art === 'patterns'), [entries]);
  // None chosen yet: the library's first (as the wall tool, DM 2026-11-30).
  const wall = o.wall === 'none' ? null : (o.wall ?? walls[0]?.ref ?? null);
  const floor = o.floor === 'none' ? null : (o.floor ?? floors[0]?.ref ?? null);

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('buildings.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel">
      <div className="cmd-row" role="radiogroup" aria-label={t('patterns.shape')}>
        {SHAPES.map((s) => {
          const on = o.shape === s.id;
          return (
            <button key={s.id} type="button" role="radio" aria-checked={on} className={`cmd-icon ${on ? 'on' : ''}`} title={t(s.label)} aria-label={t(s.label)} onClick={() => setBuildingOption({ shape: s.id })}>
              <Icon name={s.icon} />
            </button>
          );
        })}
      </div>
      <p className="hint">{t(o.shape === 'free' ? 'patterns.freeHint' : 'buildings.dragHint')}</p>

      <AutoRooms />
      <div className="sec">{t('buildings.walls')}</div>
      <div className="row">
        <label htmlFor="b-thick">{t('walls.thickness')}</label>
        <span className="range-value">
          <input id="b-thick" type="range" min={0.0625} max={1} step={0.0625} value={o.thickness} disabled={!wall} onChange={(e) => setBuildingOption({ thickness: Number(e.target.value) })} />
          <output htmlFor="b-thick">{t('ground.cells', { n: o.thickness })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="b-wcolor">{t('patterns.color')}</label>
        <span className="range-value">
          <input id="b-wcolor" type="color" value={o.wallColor ?? '#ffffff'} disabled={!wall} onChange={(e) => setBuildingOption({ wallColor: e.target.value })} />
          <button type="button" className="btn sm icon" disabled={!o.wallColor} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => setBuildingOption({ wallColor: null })}><Icon name="reset" /></button>
        </span>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={o.shadow} disabled={!wall} onChange={(e) => setBuildingOption({ shadow: e.target.checked })} />{t('walls.shadow')}</label>
      {o.shadow && wall && (
        <div className="row">
          <label htmlFor="b-height" title={t('walls.heightHint')}>{t('walls.height')}</label>
          <span className="range-value">
            <input id="b-height" type="range" min={0} max={40} step={1} value={o.height} onChange={(e) => setBuildingOption({ height: Number(e.target.value) })} />
            <output htmlFor="b-height">{t('walls.feet', { n: o.height })}</output>
          </span>
        </div>
      )}
      <label className="cmd-check"><input type="checkbox" checked={o.rounded} disabled={!wall} onChange={(e) => setBuildingOption({ rounded: e.target.checked })} />{t('walls.rounded')}</label>

      <div className="sec">{t('buildings.floor')}</div>
      <div className="row">
        <label htmlFor="b-rot">{t('patterns.rotation')}</label>
        <span className="range-value">
          <input id="b-rot" type="range" min={0} max={345} step={15} value={o.floorRotation} disabled={!floor} onChange={(e) => setBuildingOption({ floorRotation: Number(e.target.value) })} />
          <output htmlFor="b-rot">{o.floorRotation}°</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="b-fcolor">{t('patterns.color')}</label>
        <span className="range-value">
          <input id="b-fcolor" type="color" value={o.floorColor ?? '#ffffff'} disabled={!floor} onChange={(e) => setBuildingOption({ floorColor: e.target.value })} />
          <button type="button" className="btn sm icon" disabled={!o.floorColor} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => setBuildingOption({ floorColor: null })}><Icon name="reset" /></button>
        </span>
      </div>

      {/* Walls and floor (DC-176): fields – a click opens the texture window; each may be none while the other is not. */}
      <div className="sec">{t('buildings.looks')}</div>
      <div className="row"><label htmlFor="b-wall">{t('walls.styles')}</label><TextureField id="b-wall" fieldKey="tool:buildings:wall" label="walls.styles" art="walls" {...(floor ? { none: 'buildings.noWalls' as const } : {})} value={wall} onChange={(ref) => setBuildingOption({ wall: ref ?? 'none' })} /></div>
      <div className="row"><label htmlFor="b-floor">{t('buildings.floors')}</label><TextureField id="b-floor" fieldKey="tool:buildings:floor" label="buildings.floors" art="patterns" {...(wall ? { none: 'buildings.noFloor' as const } : {})} value={floor} onChange={(ref) => setBuildingOption({ floor: ref ?? 'none' })} /></div>

      <p className="hint">{t('toolHint.buildings')}</p>
    </div>
  );
}
