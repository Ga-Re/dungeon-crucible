/**
 * Panel "Höhle" (DC-155, E-108), as Dungeondraft's cave tool: dig or fill back (the switch; Alt the other
 * way round) with a brush or a shape (rectangle, ellipse, polygon); the cave's look – a biome's, rock
 * over the whole storey, a band round the cave or under the ground of the storey above (DC-205), its colour and texture, the floor, the edge's strip, how rough the edge is, the
 * rock's shadow and rim – and removing it. Changing how it digs makes the tool active.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { applyCaveBiome, CAVE_BIOME_IDS, CAVE_SIZE, removeCave, setCaveLook, setCaveOption, shownCave } from '../app/cave';
import { TextureSelect } from './ShapeProperties';
import { shownCaveUnreadable } from '../app/caveFiles';

const SHAPES: { id: 'brush' | 'rect' | 'ellipse' | 'polygon'; icon: IconName; label: MessageKey }[] = [
  { id: 'brush', icon: 'brush', label: 'cave.brush' },
  { id: 'rect', icon: 'rect', label: 'cave.rect' },
  { id: 'ellipse', icon: 'circle', label: 'cave.ellipse' },
  { id: 'polygon', icon: 'polygon', label: 'cave.polygon' },
];

export function CaveToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.caveOptions);
  const tool = useStore((s) => s.tool);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const unreadable = useStore(() => shownCaveUnreadable());
  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('ground.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel cave-panel">
      {unreadable && <p className="hint warn" role="alert">{t('cave.unreadable')}</p>}
      <p className="hint">{t('toolHint.cave')}</p>
      <div className="sec">{t('cave.dig')}</div>
      <div className="row">
        <span className="label">{t('cave.mode')}</span>
        <div className="seg" role="radiogroup" aria-label={t('cave.mode')}>
          <button type="button" role="radio" aria-checked={!o.fill} className={o.fill ? '' : 'on'} onClick={() => setCaveOption({ fill: false })}>{t('cave.modeDig')}</button>
          <button type="button" role="radio" aria-checked={o.fill} className={o.fill ? 'on' : ''} onClick={() => setCaveOption({ fill: true })}>{t('cave.modeFill')}</button>
        </div>
      </div>
      <div className="cmd-row" role="radiogroup" aria-label={t('cave.shape')}>
        {SHAPES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={tool === 'cave' && o.shape === x.id} className={`cmd-icon ${tool === 'cave' && o.shape === x.id ? 'on' : ''}`} title={t(x.label)} aria-label={t(x.label)} onClick={() => setCaveOption({ shape: x.id })}>
            <Icon name={x.icon} />
          </button>
        ))}
      </div>
      {o.shape === 'brush' && (
        <div className="row">
          <label htmlFor="cv-size">{t('ground.size')}</label>
          <span className="range-value">
            <input id="cv-size" type="range" min={CAVE_SIZE.min} max={CAVE_SIZE.max} step={0.5} value={o.size} onChange={(e) => setCaveOption({ size: Number(e.target.value) })} />
            <output htmlFor="cv-size">{t('ground.cells', { n: o.size })}</output>
          </span>
        </div>
      )}
      <div className="sec">{t('cave.look')}</div>
      <CaveLook />
    </div>
  );
}

/**
 * The cave's look (rock, floor, edge, roughness, shadow, rim) and removing it: in the cave tool's
 * panel, and in the properties when the cave's wall is chosen (DM 2026-12-03).
 */
export function CaveLook() {
  const { t } = useI18n();
  // The look lives in the storey: it changes with the map's aside.
  useStore((s) => s.scene.mapAside);
  const cave = shownCave();
  const cell = useStore((s) => s.scene.map.grid.cellWidth);
  return (
    <>
      {!cave ? (
        <p className="hint">{t('cave.none')}</p>
      ) : (
        <>
          <div className="row">
            <span className="label">{t('cave.rock')}</span>
            <div className="seg" role="radiogroup" aria-label={t('cave.rock')}>
              <button type="button" role="radio" aria-checked={cave.rock === 'all'} className={cave.rock === 'all' ? 'on' : ''} onClick={() => setCaveLook({ rock: 'all' })}>{t('cave.rockAll')}</button>
              <button type="button" role="radio" aria-checked={cave.rock === 'band'} className={cave.rock === 'band' ? 'on' : ''} onClick={() => setCaveLook({ rock: 'band' })}>{t('cave.rockBand')}</button>
              <button type="button" role="radio" aria-checked={cave.rock === 'under'} className={cave.rock === 'under' ? 'on' : ''} title={t('cave.rockUnderHint')} onClick={() => setCaveLook({ rock: 'under' })}>{t('cave.rockUnder')}</button>
            </div>
          </div>
          {cave.rock === 'under' && <p className="hint">{t('cave.rockUnderHint')}</p>}
          {cave.rock === 'band' && (
            <div className="row">
              <label htmlFor="cv-band">{t('cave.bandWidth')}</label>
              <span className="range-value">
                <input id="cv-band" type="range" min={0.5} max={10} step={0.5} value={cave.bandCells} onChange={(e) => setCaveLook({ bandCells: Number(e.target.value) })} />
                <output htmlFor="cv-band">{t('ground.cells', { n: cave.bandCells })}</output>
              </span>
            </div>
          )}
          <div className="chips cave-biomes" role="group" aria-label={t('cave.biome')}>
            {CAVE_BIOME_IDS.map((b) => <button key={b} type="button" className="chip" onClick={() => applyCaveBiome(b)}>{t(`terrainBiome.${b}` as MessageKey)}</button>)}
          </div>
          <div className="row">
            <label htmlFor="cv-color">{t('cave.rockColor')}</label>
            <input id="cv-color" type="color" value={cave.rockColor} onChange={(e) => setCaveLook({ rockColor: e.target.value })} />
          </div>
          <div className="row"><label htmlFor="cv-rocktex">{t('cave.rockTexture')}</label><TextureSelect id="cv-rocktex" label="cave.rockTexture" art="patterns" none="cave.noTexture" value={cave.rockTexture ?? null} onChange={(v) => setCaveLook({ rockTexture: v ?? undefined })} /></div>
          <div className="row"><label htmlFor="cv-floor">{t('cave.floor')}</label><TextureSelect id="cv-floor" label="cave.floor" art="terrain" none="cave.groundBelow" value={cave.floorTexture ?? null} onChange={(v) => setCaveLook({ floorTexture: v ?? undefined })} /></div>
          <div className="row"><label htmlFor="cv-edge">{t('cave.edge')}</label><TextureSelect id="cv-edge" label="cave.edge" art="paths" none="cave.noEdge" value={cave.edgeTexture ?? null} onChange={(v) => setCaveLook({ edgeTexture: v ?? undefined, ...(v && !cave.edgeWidth ? { edgeWidth: cell / 2 } : {}) })} /></div>
          {cave.edgeTexture && <Slider id="cv-edgew" label={t('cave.edgeWidth')} min={0.1} max={2} step={0.05} value={cave.edgeWidth / cell} shown={t('ground.cells', { n: Math.round((cave.edgeWidth / cell) * 100) / 100 })} onChange={(v) => setCaveLook({ edgeWidth: v * cell })} />}
          <Slider id="cv-rough" label={t('cave.roughness')} min={0} max={1} step={0.05} value={cave.roughness} shown={`${Math.round(cave.roughness * 100)} %`} onChange={(v) => setCaveLook({ roughness: v })} />
          <Slider id="cv-shadow" label={t('cave.shadow')} min={0} max={1} step={0.05} value={cave.shadow} shown={`${Math.round(cave.shadow * 100)} %`} onChange={(v) => setCaveLook({ shadow: v })} />
          <Slider id="cv-rim" label={t('cave.rim')} min={0} max={1} step={0.05} value={cave.rim} shown={`${Math.round(cave.rim * 100)} %`} onChange={(v) => setCaveLook({ rim: v })} />
          <button type="button" className="btn sm danger" onClick={removeCave}><Icon name="trash" />{t('cave.remove')}</button>
        </>
      )}
    </>
  );
}

function Slider({ id, label, min, max, step, value, shown, onChange }: { id: string; label: string; min: number; max: number; step: number; value: number; shown: string; onChange: (v: number) => void }) {
  return (
    <div className="row">
      <label htmlFor={id}>{label}</label>
      <span className="range-value">
        <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
        <output htmlFor={id}>{shown}</output>
      </span>
    </div>
  );
}
