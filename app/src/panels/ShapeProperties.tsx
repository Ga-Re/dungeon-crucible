/**
 * The pattern or wall chosen with "Auswählen" (DC-150) in the Properties panel: its style or texture
 * swapped, its look changed – the same options its tool has – and delete. A slider dragged is one
 * undo step.
 */
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { state, useStore } from '../app/store';
import { deleteSelectedShape, selectedOpening, selectedPattern, selectedWallLine, updateSelectedOpening, updateSelectedPattern, updateSelectedWall } from '../app/shapeSelection';
import { openingWidth } from '../core/openings';
import { OPENING_KINDS } from './OpeningToolPanel';
import { OPENING_WIDTH } from '../app/openings';
import { wallThickness } from '../core/wallLines';

/** A texture of the library to pick by its name, the one in use first if the library lacks it. */
function TextureSelect({ id, art, value, sightOnly, noLook, onChange }: { id: string; art: 'patterns' | 'walls' | 'openings'; value: string | null; sightOnly?: boolean; noLook?: boolean; onChange: (ref: string | null) => void }) {
  const { t } = useI18n();
  const entries = useStore((s) => s.textures.entries);
  const list = entries.filter((e) => e.art === art);
  const known = value === null || list.some((e) => e.ref === value);
  return (
    <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {sightOnly && <option value="">{t('walls.sightOnly')}</option>}
      {noLook && <option value="">{t('openings.noLook')}</option>}
      {!known && value && <option value={value}>{value.slice(value.lastIndexOf('/') + 1)}</option>}
      {list.map((e) => <option key={e.ref} value={e.ref}>{e.name} · {e.pack}</option>)}
    </select>
  );
}

function ColorRow({ id, value, onChange }: { id: string; value: string | null; onChange: (c: string | null) => void }) {
  const { t } = useI18n();
  return (
    <div className="row">
      <label htmlFor={id}>{t('patterns.color')}</label>
      <span className="range-value">
        <input id={id} type="color" value={value ?? '#ffffff'} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn sm icon" disabled={!value} title={t('patterns.colorReset')} aria-label={t('patterns.colorReset')} onClick={() => onChange(null)}><Icon name="reset" /></button>
      </span>
    </div>
  );
}

function PatternProperties() {
  const { t } = useI18n();
  const p = useStore(() => selectedPattern());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!p) return null;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('patterns.one')}</span></div>
      <div className="row"><label htmlFor="sp-tex">{t('patterns.texture')}</label><TextureSelect id="sp-tex" art="patterns" value={p.texture} onChange={(ref) => ref && updateSelectedPattern({ texture: ref })} /></div>
      <div className="row">
        <label htmlFor="sp-rot">{t('patterns.rotation')}</label>
        <span className="range-value">
          <input id="sp-rot" type="range" min={0} max={345} step={15} value={p.rotation} onChange={(e) => updateSelectedPattern({ rotation: Number(e.target.value) })} />
          <output htmlFor="sp-rot">{p.rotation}°</output>
        </span>
      </div>
      <ColorRow id="sp-color" value={p.color ?? null} onChange={(color) => updateSelectedPattern({ color })} />
      <div className="row">
        <label htmlFor="sp-op">{t('patterns.opacity')}</label>
        <span className="range-value">
          <input id="sp-op" type="range" min={0.05} max={1} step={0.05} value={p.opacity} onChange={(e) => updateSelectedPattern({ opacity: Number(e.target.value) })} />
          <output htmlFor="sp-op">{Math.round(p.opacity * 100)} %</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="sp-soft">{t('patterns.softEdge')}</label>
        <span className="range-value">
          <input id="sp-soft" type="range" min={0} max={cell} step={cell / 20} value={p.softEdge} onChange={(e) => updateSelectedPattern({ softEdge: Number(e.target.value) })} />
          <output htmlFor="sp-soft">{p.softEdge ? t('ground.cells', { n: Math.round((p.softEdge / cell) * 100) / 100 }) : t('patterns.softOff')}</output>
        </span>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={p.outline} onChange={(e) => updateSelectedPattern({ outline: e.target.checked })} />{t('patterns.outline')}</label>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('patterns.delete')}</button>
    </div>
  );
}

const ALIGNS: { id: 'left' | 'center' | 'right'; label: MessageKey }[] = [
  { id: 'left', label: 'walls.alignLeft' },
  { id: 'center', label: 'walls.alignCenter' },
  { id: 'right', label: 'walls.alignRight' },
];

function WallLineProperties() {
  const { t } = useI18n();
  const w = useStore(() => selectedWallLine());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!w) return null;
  const thick = wallThickness(w, cell) / cell;
  const align = w.align ?? 'center';
  const order = w.order ?? 'over';
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('walls.one')}</span></div>
      <div className="row"><label htmlFor="sw-style">{t('walls.style')}</label><TextureSelect id="sw-style" art="walls" sightOnly value={w.style} onChange={(style) => updateSelectedWall({ style })} /></div>
      <div className="row">
        <label htmlFor="sw-thick">{t('walls.thickness')}</label>
        <span className="range-value">
          <input id="sw-thick" type="range" min={0.0625} max={1} step={0.0625} value={thick} onChange={(e) => updateSelectedWall({ thickness: Number(e.target.value) * state.scene.map.grid.cellWidth })} />
          <output htmlFor="sw-thick">{t('ground.cells', { n: Math.round(thick * 1000) / 1000 })}</output>
        </span>
      </div>
      <div className="row">
        <span className="label">{t('walls.align')}</span>
        <div className="seg" role="radiogroup" aria-label={t('walls.align')}>
          {ALIGNS.map((a) => <button key={a.id} type="button" role="radio" aria-checked={align === a.id} className={align === a.id ? 'on' : ''} onClick={() => updateSelectedWall({ align: a.id })}>{t(a.label)}</button>)}
        </div>
      </div>
      <ColorRow id="sw-color" value={w.color ?? null} onChange={(color) => updateSelectedWall({ color })} />
      <div className="row">
        <span className="label">{t('walls.order')}</span>
        <div className="seg" role="radiogroup" aria-label={t('walls.order')}>
          <button type="button" role="radio" aria-checked={order === 'over'} className={order === 'over' ? 'on' : ''} onClick={() => updateSelectedWall({ order: 'over' })}>{t('walls.over')}</button>
          <button type="button" role="radio" aria-checked={order === 'under'} className={order === 'under' ? 'on' : ''} onClick={() => updateSelectedWall({ order: 'under' })}>{t('walls.under')}</button>
        </div>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={!!w.shadow} onChange={(e) => updateSelectedWall({ shadow: e.target.checked })} />{t('walls.shadow')}</label>
      <label className="cmd-check"><input type="checkbox" checked={!!w.rounded} onChange={(e) => updateSelectedWall({ rounded: e.target.checked })} />{t('walls.rounded')}</label>
      <label className="cmd-check"><input type="checkbox" checked={w.sight !== 'none'} onChange={(e) => updateSelectedWall({ sight: e.target.checked ? 'block' : 'none' })} />{t('walls.sight')}</label>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('walls.delete')}</button>
    </div>
  );
}

function OpeningProperties() {
  const { t } = useI18n();
  const o = useStore(() => selectedOpening());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!o) return null;
  const door = o.kind === 'door' || o.kind === 'secret-door';
  const width = openingWidth(o, cell) / cell;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('openings.one')}</span></div>
      <div className="row">
        <span className="label">{t('openings.kind')}</span>
        <div className="cmd-row" role="radiogroup" aria-label={t('openings.kind')}>
          {OPENING_KINDS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={o.kind === k.id} className={`cmd-icon ${o.kind === k.id ? 'on' : ''}`} title={t(k.label)} aria-label={t(k.label)} onClick={() => updateSelectedOpening({ kind: k.id })}>
              <Icon name={k.icon} />
            </button>
          ))}
        </div>
      </div>
      <div className="row"><label htmlFor="so-look">{t('openings.looks')}</label><TextureSelect id="so-look" art="openings" noLook value={o.look} onChange={(look) => updateSelectedOpening({ look })} /></div>
      {o.wall !== undefined && (
        <div className="row">
          <label htmlFor="so-width">{t('openings.width')}</label>
          <span className="range-value">
            <input id="so-width" type="range" min={OPENING_WIDTH.min} max={OPENING_WIDTH.max} step={0.25} value={width} onChange={(e) => updateSelectedOpening({ width: Number(e.target.value) * state.scene.map.grid.cellWidth })} />
            <output htmlFor="so-width">{t('ground.cells', { n: Math.round(width * 100) / 100 })}</output>
          </span>
        </div>
      )}
      <label className="cmd-check"><input type="checkbox" checked={!!o.flipped} onChange={(e) => updateSelectedOpening({ flipped: e.target.checked })} />{t('openings.flip')}</label>
      {door && <label className="cmd-check"><input type="checkbox" checked={!!o.open} onChange={(e) => updateSelectedOpening({ open: e.target.checked })} />{t('openings.startOpen')}</label>}
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('openings.delete')}</button>
    </div>
  );
}

/** The pattern, wall or opening chosen, if any (Map Forge). */
export function ShapeProperties() {
  const kind = useStore((s) => (s.layer === 'map' ? s.shapeSelection?.kind ?? null : null));
  return kind === 'pattern' ? <PatternProperties /> : kind === 'wall' ? <WallLineProperties /> : kind === 'opening' ? <OpeningProperties /> : null;
}
