/**
 * The pattern, building, water or wall chosen with "Auswählen" (DC-150) in the Properties panel: its style or texture
 * swapped, its look changed – the same options its tool has – and delete. A slider dragged is one
 * undo step.
 */
import { RiseLook } from './StepToolPanel';
import { isPit } from '../core/storeys';
import type { MessageKey } from '../i18n/en';
import { addBuildingFloor, showBuildingFloor, shownStoreys } from '../app/storeys';
import { floorsOf } from '../core/buildingFloors';
import { rimBlocks } from '../core/land';
import { rimStart } from '../app/land';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { CaveLook } from './CaveToolPanel';
import { state, useStore } from '../app/store';
import { deleteSelectedShape, selectedWater, updateSelectedWater, selectedBuilding, selectedOpening, selectedPathLine, selectedPattern, selectedWallLine, updateSelectedBuilding, updateSelectedOpening, updateSelectedPath, updateSelectedPattern, updateSelectedWall } from '../app/shapeSelection';
import { pathWidth } from '../core/pathLines';
import { openingWidth } from '../core/openings';
import { OPENING_KINDS } from './OpeningToolPanel';
import { OPENING_WIDTH } from '../app/openings';
import { wallThickness } from '../core/wallLines';
import { lookInCells, lookWithPatch } from '../app/waters';
import { WaterLookFields } from './WaterLookFields';
import { TextureField } from './TextureField';
import { MaterialLookRows, EdgeRows } from './MaterialToolPanel';
import { chosenSummary, selectedLand, updateSelectedLand, selectedMaterial, updateSelectedMaterial, reorderSelectedPattern, selectedPatternPlace, selectedRoof, selectedTransition, updateSelectedRoof } from '../app/shapeSelection';
import { showStorey } from '../app/storeys';
import { emit, selectShape } from '../app/store';
import { RoofFormButtons, SunRow } from './RoofToolPanel';

/**
 * A texture of the library for an element or option (DC-176): a texture field – a click opens the texture
 * window on `art`; the field is the element's chosen (another element chosen, another field).
 */
export function TextureSelect({ id, label, art, value, sightOnly, noLook, none, onChange }: { id: string; label: MessageKey; art: 'patterns' | 'walls' | 'openings' | 'paths' | 'terrain' | 'materials'; value: string | null; sightOnly?: boolean; noLook?: boolean; none?: MessageKey; onChange: (ref: string | null) => void }) {
  const chosen = useStore((s) => s.shapeSelection?.id ?? s.selectedAssetId ?? '');
  const noneLabel: MessageKey | undefined = sightOnly ? 'walls.sightOnly' : noLook ? 'openings.noLook' : none;
  return <TextureField id={id} fieldKey={`${id}:${chosen}`} label={label} art={art} value={value} {...(noneLabel ? { none: noneLabel } : {})} onChange={onChange} />;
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

/** The chosen pattern drawn earlier or later among the patterns (E-110). */
function PatternOrder() {
  const { t } = useI18n();
  const place = useStore(() => selectedPatternPlace());
  if (!place) return null;
  return (
    <div className="row">
      <span className="label">{t('patterns.order')}</span>
      <span className="cmd-row">
        <button type="button" className="btn sm" disabled={place.first} onClick={() => reorderSelectedPattern('bottom')}>{t('patterns.toBottom')}</button>
        <button type="button" className="btn sm icon" disabled={place.first} title={t('patterns.down')} aria-label={t('patterns.down')} onClick={() => reorderSelectedPattern(-1)}><Icon name="down" /></button>
        <button type="button" className="btn sm icon" disabled={place.last} title={t('patterns.up')} aria-label={t('patterns.up')} onClick={() => reorderSelectedPattern(1)}><Icon name="up" /></button>
        <button type="button" className="btn sm" disabled={place.last} onClick={() => reorderSelectedPattern('top')}>{t('patterns.toTop')}</button>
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
      <div className="row"><label htmlFor="sp-tex">{t('patterns.texture')}</label><TextureSelect id="sp-tex" label="patterns.texture" art="patterns" value={p.texture} onChange={(ref) => ref && updateSelectedPattern({ texture: ref })} /></div>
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
      <PatternOrder />
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('patterns.delete')}</button>
    </div>
  );
}

/** A building (DC-154): its floor and walls swapped or taken away (not both), their look changed. */
/** A building's floors (DC-201): those there, top first – a click shows one –, and a floor added above or below. */
function BuildingFloors({ id, group }: { id: string; group: string | undefined }) {
  const { t } = useI18n();
  const storeys = useStore((s) => s.scene.mapAside?.storeys);
  const floors = group && storeys ? floorsOf(storeys, group) : [];
  const levelName = () => t('storeys.defaultName', { n: shownStoreys().length + 1 });
  return (
    <>
      <div className="sec">{t('buildings.levels')}</div>
      {floors.length > 1 && (
        <div className="seg" role="list" aria-label={t('buildings.levels')}>
          {[...floors].reverse().map((f) => (
            <button key={f.building.id} type="button" role="listitem" className={f.building.id === id ? 'on' : ''} aria-current={f.building.id === id} onClick={() => void showBuildingFloor(f.storey.id, f.building.id)}>{f.storey.name}</button>
          ))}
        </div>
      )}
      <div className="cmd-row">
        <button type="button" className="btn sm" onClick={() => void addBuildingFloor(id, 1, levelName())}><Icon name="up" />{t('buildings.levelAbove')}</button>
        <button type="button" className="btn sm" onClick={() => void addBuildingFloor(id, -1, levelName())}><Icon name="down" />{t('buildings.levelBelow')}</button>
      </div>
      <p className="hint">{t('buildings.levelsHint')}</p>
    </>
  );
}

function BuildingProperties() {
  const { t } = useI18n();
  const b = useStore(() => selectedBuilding());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!b) return null;
  const thick = wallThickness(b, cell) / cell;
  const rotation = b.floorRotation ?? 0;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('tool.building')}</span></div>
      <BuildingFloors id={b.id} group={b.group} />
      <div className="sec">{t('buildings.walls')}</div>
      <div className="row"><label htmlFor="sb-wall">{t('walls.style')}</label><TextureSelect id="sb-wall" label="walls.style" art="walls" none={b.floor ? 'buildings.noWalls' : undefined} value={b.wall} onChange={(wall) => updateSelectedBuilding({ wall })} /></div>
      {b.wall && (
        <>
          <div className="row">
            <label htmlFor="sb-thick">{t('walls.thickness')}</label>
            <span className="range-value">
              <input id="sb-thick" type="range" min={0.0625} max={1} step={0.0625} value={thick} onChange={(e) => updateSelectedBuilding({ thickness: Number(e.target.value) * state.scene.map.grid.cellWidth })} />
              <output htmlFor="sb-thick">{t('ground.cells', { n: Math.round(thick * 1000) / 1000 })}</output>
            </span>
          </div>
          <ColorRow id="sb-wcolor" value={b.wallColor ?? null} onChange={(wallColor) => updateSelectedBuilding({ wallColor })} />
          <label className="cmd-check"><input type="checkbox" checked={!!b.shadow} onChange={(e) => updateSelectedBuilding({ shadow: e.target.checked })} />{t('walls.shadow')}</label>
          {b.shadow && (
            <div className="row">
              <label htmlFor="sb-height" title={t('walls.heightHint')}>{t('walls.height')}</label>
              <span className="range-value">
                <input id="sb-height" type="range" min={0} max={40} step={1} value={b.height ?? 0} onChange={(e) => updateSelectedBuilding({ height: Number(e.target.value) || null })} />
                <output htmlFor="sb-height">{t('walls.feet', { n: b.height ?? 0 })}</output>
              </span>
            </div>
          )}
          <label className="cmd-check"><input type="checkbox" checked={!!b.rounded} onChange={(e) => updateSelectedBuilding({ rounded: e.target.checked })} />{t('walls.rounded')}</label>
        </>
      )}
      <div className="sec">{t('buildings.floor')}</div>
      <div className="row"><label htmlFor="sb-floor">{t('patterns.texture')}</label><TextureSelect id="sb-floor" label="patterns.texture" art="patterns" none={b.wall ? 'buildings.noFloor' : undefined} value={b.floor} onChange={(floor) => updateSelectedBuilding({ floor })} /></div>
      {b.floor && (
        <>
          <div className="row">
            <label htmlFor="sb-rot">{t('patterns.rotation')}</label>
            <span className="range-value">
              <input id="sb-rot" type="range" min={0} max={345} step={15} value={rotation} onChange={(e) => updateSelectedBuilding({ floorRotation: Number(e.target.value) })} />
              <output htmlFor="sb-rot">{rotation}°</output>
            </span>
          </div>
          <ColorRow id="sb-fcolor" value={b.floorColor ?? null} onChange={(floorColor) => updateSelectedBuilding({ floorColor })} />
        </>
      )}
      <p className="hint">{t('buildings.editHint')}</p>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('buildings.delete')}</button>
    </div>
  );
}

function WaterProperties() {
  const { t } = useI18n();
  const w = useStore(() => selectedWater());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!w) return null;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t(w.kind === 'lava' ? 'tool.lava' : 'tool.water')}</span></div>
      <WaterLookFields idPrefix="sw" look={lookInCells(w, cell)} onChange={(patch) => updateSelectedWater(lookWithPatch(w, patch, cell))} />
      <p className="hint">{t('water.editHint')}</p>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t(w.kind === 'lava' ? 'lava.delete' : 'water.delete')}</button>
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
      <div className="row"><label htmlFor="sw-style">{t('walls.style')}</label><TextureSelect id="sw-style" label="walls.style" art="walls" sightOnly value={w.style} onChange={(style) => updateSelectedWall({ style })} /></div>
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
      {w.shadow && (
        <div className="row">
          <label htmlFor="sw-height" title={t('walls.heightHint')}>{t('walls.height')}</label>
          <span className="range-value">
            <input id="sw-height" type="range" min={0} max={40} step={1} value={w.height ?? 0} onChange={(e) => updateSelectedWall({ height: Number(e.target.value) || null })} />
            <output htmlFor="sw-height">{t('walls.feet', { n: w.height ?? 0 })}</output>
          </span>
        </div>
      )}
      <label className="cmd-check"><input type="checkbox" checked={!!w.rounded} onChange={(e) => updateSelectedWall({ rounded: e.target.checked })} />{t('walls.rounded')}</label>
      <label className="cmd-check"><input type="checkbox" checked={!!w.closed} onChange={(e) => updateSelectedWall({ closed: e.target.checked })} />{t('props.closed')}</label>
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
      <div className="row"><label htmlFor="so-look">{t('openings.looks')}</label><TextureSelect id="so-look" label="openings.looks" art="openings" noLook value={o.look} onChange={(look) => updateSelectedOpening({ look })} /></div>
      {o.wall !== undefined && (
        <div className="row">
          <label htmlFor="so-width">{t('openings.width')}</label>
          <span className="range-value">
            <input id="so-width" type="range" min={OPENING_WIDTH.min} max={OPENING_WIDTH.max} step={0.25} value={width} onChange={(e) => updateSelectedOpening({ width: Number(e.target.value) * state.scene.map.grid.cellWidth })} />
            <output htmlFor="so-width">{t('ground.cells', { n: Math.round(width * 100) / 100 })}</output>
          </span>
        </div>
      )}
      {o.wall === undefined && <p className="hint">{t('openings.turnHint')}</p>}
      <label className="cmd-check"><input type="checkbox" checked={!!o.flipped} onChange={(e) => updateSelectedOpening({ flipped: e.target.checked })} />{t('openings.flip')}</label>
      {door && <label className="cmd-check"><input type="checkbox" checked={!!o.open} onChange={(e) => updateSelectedOpening({ open: e.target.checked })} />{t('openings.startOpen')}</label>}
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('openings.delete')}</button>
    </div>
  );
}

const PATH_ENDS: { id: 'hard' | 'fade' | 'grow'; label: MessageKey }[] = [
  { id: 'hard', label: 'paths.hard' },
  { id: 'fade', label: 'paths.fade' },
  { id: 'grow', label: 'paths.grow' },
];

/** A path chosen (DC-156): everything stays changeable, unlike Dungeondraft (DM 2026-11-30). */
function PathProperties() {
  const { t } = useI18n();
  const p = useStore(() => selectedPathLine());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!p) return null;
  const width = pathWidth(p, cell) / cell;
  const cliff = p.kind === 'cliff';
  const order = p.order ?? 'over';
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t(cliff ? 'paths.cliff' : 'paths.path')}</span></div>
      <div className="row">
        <span className="label">{t('paths.kind')}</span>
        <div className="seg" role="radiogroup" aria-label={t('paths.kind')}>
          <button type="button" role="radio" aria-checked={!cliff} className={!cliff ? 'on' : ''} onClick={() => updateSelectedPath({ kind: 'path' })}>{t('paths.path')}</button>
          <button type="button" role="radio" aria-checked={cliff} className={cliff ? 'on' : ''} onClick={() => updateSelectedPath({ kind: 'cliff' })}>{t('paths.cliff')}</button>
        </div>
      </div>
      <div className="row"><label htmlFor="sp-ptex">{t('paths.textures')}</label><TextureSelect id="sp-ptex" label="paths.textures" art="paths" value={p.texture} onChange={(ref) => ref && updateSelectedPath({ texture: ref })} /></div>
      <div className="row">
        <label htmlFor="sp-pwidth">{t('paths.width')}</label>
        <span className="range-value">
          <input id="sp-pwidth" type="range" min={0.25} max={8} step={0.25} value={width} onChange={(e) => updateSelectedPath({ width: Number(e.target.value) * state.scene.map.grid.cellWidth })} />
          <output htmlFor="sp-pwidth">{t('ground.cells', { n: Math.round(width * 100) / 100 })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="sp-psmooth">{t('paths.smooth')}</label>
        <span className="range-value">
          <input id="sp-psmooth" type="range" min={0} max={1} step={0.05} value={p.smooth ?? 0} onChange={(e) => updateSelectedPath({ smooth: Number(e.target.value) })} />
          <output htmlFor="sp-psmooth">{Math.round((p.smooth ?? 0) * 100)} %</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="sp-pstart">{t('paths.start')}</label>
        <select id="sp-pstart" value={p.start ?? 'hard'} onChange={(e) => updateSelectedPath({ start: e.target.value as 'hard' | 'fade' | 'grow' })}>
          {PATH_ENDS.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
        </select>
      </div>
      <div className="row">
        <label htmlFor="sp-pend">{t('paths.end')}</label>
        <select id="sp-pend" value={p.end ?? 'hard'} onChange={(e) => updateSelectedPath({ end: e.target.value as 'hard' | 'fade' | 'grow' })}>
          {PATH_ENDS.map((x) => <option key={x.id} value={x.id}>{t(x.label)}</option>)}
        </select>
      </div>
      <div className="row">
        <span className="label">{t('walls.order')}</span>
        <div className="seg" role="radiogroup" aria-label={t('walls.order')}>
          <button type="button" role="radio" aria-checked={order === 'over'} className={order === 'over' ? 'on' : ''} onClick={() => updateSelectedPath({ order: 'over' })}>{t('walls.over')}</button>
          <button type="button" role="radio" aria-checked={order === 'under'} className={order === 'under' ? 'on' : ''} onClick={() => updateSelectedPath({ order: 'under' })}>{t('walls.under')}</button>
        </div>
      </div>
      {!cliff && <label className="cmd-check"><input type="checkbox" checked={!!p.blockLight} onChange={(e) => updateSelectedPath({ blockLight: e.target.checked })} />{t('paths.blockLight')}</label>}
      <label className="cmd-check"><input type="checkbox" checked={!!p.closed} onChange={(e) => updateSelectedPath({ closed: e.target.checked })} />{t('props.closed')}</label>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('paths.delete')}</button>
    </div>
  );
}

const RIMS = ['cliff', 'wall', 'slope', 'none'] as const;

/** A rise chosen (E-113): its surface and its edge (DC-206) – what it is, its strip, whether it blocks sight from below. */
function LandProperties() {
  const { t } = useI18n();
  const land = useStore(() => selectedLand());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!land) return null;
  // A pit (a hole in the ground of this level) has its outline only: moved, reshaped, or filled again.
  if (isPit(land.id)) {
    return (
      <div className="shape-props">
        <div className="row"><label>{t('props.selection')}</label><span>{t('land.pitKind')}</span></div>
        <p className="hint">{t('land.pitHint')}</p>
        <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('land.pitFill')}</button>
      </div>
    );
  }
  const rim = land.rim ?? 'cliff';
  const width = Math.round(((land.rimWidth ?? cell / 2) / cell) * 100) / 100;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('land.kind')}</span></div>
      <div className="row"><label htmlFor="sl-fill">{t('land.surface')}</label><TextureSelect id="sl-fill" label="land.surface" art="patterns" none="land.noSurface" value={land.fill ?? null} onChange={(fill) => updateSelectedLand({ fill })} /></div>
      <div className="sec">{t('land.rim')}</div>
      <div className="seg" role="radiogroup" aria-label={t('land.rim')}>
        {RIMS.map((kind) => (
          <button key={kind} type="button" role="radio" aria-checked={rim === kind} className={rim === kind ? 'on' : ''} onClick={() => updateSelectedLand({ rim: kind === 'cliff' ? null : kind, rimTexture: rimStart(kind), rimSight: null })}>{t(`land.rim.${kind}` as MessageKey)}</button>
        ))}
      </div>
      {rim !== 'none' && (
        <>
          <div className="row"><label htmlFor="sl-rim">{t('patterns.texture')}</label><TextureSelect id="sl-rim" label="land.rim" art={rim === 'wall' || state.textures.entries.find((e) => e.ref === land.rimTexture)?.art === 'walls' ? 'walls' : 'paths'} none="land.noRim" value={land.rimTexture ?? null} onChange={(rimTexture) => updateSelectedLand({ rimTexture })} /></div>
          {land.rimTexture && (
            <div className="row">
              <label htmlFor="sl-rimw">{t('material.edgeWidth')}</label>
              <span className="range-value">
                <input id="sl-rimw" type="range" min={0.1} max={3} step={0.05} value={width} onChange={(e) => updateSelectedLand({ rimWidth: Number(e.target.value) * cell })} />
                <output htmlFor="sl-rimw">{t('ground.cells', { n: width })}</output>
              </span>
            </div>
          )}
        </>
      )}
      <label className="cmd-check"><input type="checkbox" checked={rimBlocks(land)} onChange={(e) => updateSelectedLand({ rimSight: e.target.checked === rimBlocks({ rim: land.rim }) ? null : e.target.checked })} />{t('land.rimSight')}</label>
      <p className="hint">{t('land.rimHint')}</p>
      <div className="sec">{t('land.rock')}</div>
      <RiseLook
        idPrefix="sl"
        edge={false}
        look={{ rockTexture: land.rockTexture ?? null, rockColor: land.rockColor ?? null, rimTexture: null, rimWidth: width, roughness: land.roughness ?? 0.3, shadow: land.shadow ?? 0, darken: land.darken ?? 0 }}
        onChange={({ rimTexture: _t, rimWidth: _w, ...patch }) => updateSelectedLand(patch)}
      />
      <p className="hint">{t('land.editHint')}</p>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('land.delete')}</button>
    </div>
  );
}

/** A material chosen (DC-161): its fill and edge as the tool sets them (in cells there, in px stored). */
function MaterialProperties() {
  const { t } = useI18n();
  const m = useStore(() => selectedMaterial());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!m) return null;
  const cells = (px: number) => Math.round((px / cell) * 100) / 100;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('tool.material')}</span></div>
      <div className="sec">{t('material.fill')}</div>
      <div className="row"><label htmlFor="sm-fill">{t('patterns.texture')}</label><TextureSelect id="sm-fill" label="material.fill" art="patterns" value={m.fill} onChange={(ref) => ref && updateSelectedMaterial({ fill: ref })} /></div>
      <MaterialLookRows idPrefix="sm" rotation={m.rotation} color={m.color ?? null} opacity={m.opacity} softEdge={cells(m.softEdge)}
        onChange={(p) => updateSelectedMaterial({ ...p, ...(p.softEdge !== undefined ? { softEdge: p.softEdge * cell } : {}) })} />
      <div className="sec">{t('material.edge')}</div>
      <div className="row"><label htmlFor="sm-edge">{t('patterns.texture')}</label><TextureSelect id="sm-edge" label="material.edge" art="materials" none="material.noEdge" value={m.edge} onChange={(edge) => updateSelectedMaterial({ edge, ...(edge && !m.edgeWidth ? { edgeWidth: cell / 2 } : {}) })} /></div>
      <EdgeRows idPrefix="sm" disabled={!m.edge} width={cells(m.edgeWidth)} side={m.edgeSide} onChange={(p) => updateSelectedMaterial({ ...p, ...(p.edgeWidth !== undefined ? { edgeWidth: p.edgeWidth * cell } : {}) })} />
      <p className="hint">{t('material.editHint')}</p>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('material.delete')}</button>
    </div>
  );
}

/** A transition chosen (DC-160, E-110): where it leads; its other end shown; the pair deleted. Dragged to move it. */
function TransitionProperties() {
  const { t } = useI18n();
  const tr = useStore(() => selectedTransition());
  const storeys = useStore((s) => s.scene.mapAside?.storeys);
  if (!tr) return null;
  const target = storeys?.find((s) => s.id === tr.to)?.name ?? tr.to;
  const other = async () => {
    await showStorey(tr.to);
    selectShape({ kind: 'transition', id: tr.toId });
    emit();
  };
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t('tool.transitions')}</span></div>
      <div className="row"><label>{t('transitions.target')}</label><span>{target}</span></div>
      <p className="hint">{t('transitions.moveHint')}</p>
      <button type="button" className="btn sm" onClick={() => void other()}><Icon name="up" />{t('transitions.otherEnd')}</button>
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('transitions.delete')}</button>
    </div>
  );
}

function RoofProperties() {
  const { t } = useI18n();
  const r = useStore(() => selectedRoof());
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  if (!r) return null;
  const overhang = Math.round((r.overhang / cell) * 100) / 100;
  return (
    <div className="shape-props">
      <div className="row"><label>{t('props.selection')}</label><span>{t(r.building ? 'roofs.onBuilding' : 'roofs.own')}</span></div>
      <RoofFormButtons value={r.form} onChange={(form) => updateSelectedRoof({ form })} />
      {r.form === 'gable' && (
        <div className="row">
          <label htmlFor="sr-ridge">{t('roofs.ridge')}</label>
          <span className="range-value">
            <input id="sr-ridge" type="range" min={0} max={165} step={15} value={((r.ridge % 180) + 180) % 180} onChange={(e) => updateSelectedRoof({ ridge: Number(e.target.value) })} />
            <output htmlFor="sr-ridge">{((r.ridge % 180) + 180) % 180}°</output>
          </span>
        </div>
      )}
      <div className="row">
        <label htmlFor="sr-over">{t('roofs.overhang')}</label>
        <span className="range-value">
          <input id="sr-over" type="range" min={0} max={1} step={0.05} value={overhang} onChange={(e) => updateSelectedRoof({ overhang: Number(e.target.value) * cell })} />
          <output htmlFor="sr-over">{t('ground.cells', { n: overhang })}</output>
        </span>
      </div>
      <ColorRow id="sr-color" value={r.color ?? null} onChange={(color) => updateSelectedRoof({ color })} />
      <div className="row"><label htmlFor="sr-tex">{t('patterns.texture')}</label><TextureSelect id="sr-tex" label="patterns.texture" art="patterns" value={r.texture} none="roofs.tiles" onChange={(texture) => updateSelectedRoof({ texture })} /></div>
      <SunRow />
      {!r.building && <p className="hint">{t('roofs.editHint')}</p>}
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('roofs.delete')}</button>
    </div>
  );
}

/** What a field is called, for the differing ones of several chosen (E-110); others by their stored name. */
const FIELD_LABELS: Record<string, MessageKey> = {
  texture: 'patterns.texture', rotation: 'patterns.rotation', color: 'patterns.color', opacity: 'patterns.opacity', outline: 'patterns.outline', softEdge: 'patterns.softEdge',
  style: 'walls.style', thickness: 'walls.thickness', shadow: 'walls.shadow', rounded: 'walls.rounded', align: 'walls.align', order: 'walls.order', sight: 'walls.sight', closed: 'props.closed',
  kind: 'openings.kind', width: 'openings.width', floor: 'buildings.floor', wall: 'buildings.walls',
  smooth: 'paths.smooth', start: 'paths.start', end: 'paths.end', blockLight: 'paths.blockLight',
  shallowColor: 'water.shallow', deepColor: 'water.deep', depth: 'water.depth', shore: 'water.shore', crust: 'lava.crust',
  form: 'roofs.form', overhang: 'roofs.overhang', ridge: 'roofs.ridge',
};

/** Several chosen (E-110): how many, that a change goes to all, and which values differ (the fields show the first one's). */
function ChosenSummary() {
  const { t } = useI18n();
  const sum = useStore(() => chosenSummary());
  if (sum.count < 2) return null;
  const differing = sum.differing.map((k) => (FIELD_LABELS[k] ? t(FIELD_LABELS[k]) : k));
  return (
    <div className="shape-props">
      <p className="hint">{t('props.several', { n: sum.count })}</p>
      {differing.length > 0 && <p className="hint">{t('props.differing', { fields: differing.join(', ') })}</p>}
    </div>
  );
}

/** The cave's wall chosen (DC-192): the cave's look, as in the cave tool, and the piece removed. */
function CaveProperties() {
  const { t } = useI18n();
  return (
    <div className="shape-props">
      <div className="sec">{t('tool.cave')}</div>
      <p className="hint">{t('cave.pieceHint')}</p>
      <CaveLook />
      <button type="button" className="btn sm danger" onClick={deleteSelectedShape}><Icon name="trash" />{t('cave.removePiece')}</button>
    </div>
  );
}

/** The pattern, building, wall, path or opening chosen, if any (Map Forge). */
export function ShapeProperties() {
  const kind = useStore((s) => (s.layer === 'map' ? s.shapeSelection?.kind ?? null : null));
  const view = kind === 'pattern' ? <PatternProperties /> : kind === 'building' ? <BuildingProperties /> : kind === 'water' ? <WaterProperties /> : kind === 'roof' ? <RoofProperties /> : kind === 'land' ? <LandProperties /> : kind === 'material' ? <MaterialProperties /> : kind === 'transition' ? <TransitionProperties /> : kind === 'wall' ? <WallLineProperties /> : kind === 'path' ? <PathProperties /> : kind === 'opening' ? <OpeningProperties /> : kind === 'cave' ? <CaveProperties /> : null;
  return view && (
    <>
      <ChosenSummary />
      {view}
    </>
  );
}
