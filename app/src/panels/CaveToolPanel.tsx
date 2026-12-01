/**
 * Panel "Höhle" (DC-155, E-108), as Dungeondraft's cave tool: dig with a brush or a shape (rectangle,
 * ellipse, polygon), Alt fills back; the cave's look – rock over the whole storey or a band round the
 * cave, its colour – and removing it. Changing how it digs makes the tool active.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { useStore } from '../app/store';
import { CAVE_SIZE, removeCave, setCaveLook, setCaveOption, shownCave } from '../app/cave';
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
  // The look lives in the storey: it changes with the map's aside.
  useStore((s) => s.scene.mapAside);
  const cave = shownCave();
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const unreadable = useStore(() => shownCaveUnreadable());
  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('ground.noMap')}</p></div>;
  return (
    <div className="panel-body tool-panel cave-panel">
      {unreadable && <p className="hint warn" role="alert">{t('cave.unreadable')}</p>}
      <p className="hint">{t('toolHint.cave')}</p>
      <div className="sec">{t('cave.dig')}</div>
      <div className="cmd-row" role="radiogroup" aria-label={t('cave.dig')}>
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
      {!cave ? (
        <p className="hint">{t('cave.none')}</p>
      ) : (
        <>
          <div className="row">
            <span className="label">{t('cave.rock')}</span>
            <div className="seg" role="radiogroup" aria-label={t('cave.rock')}>
              <button type="button" role="radio" aria-checked={cave.rock === 'all'} className={cave.rock === 'all' ? 'on' : ''} onClick={() => setCaveLook({ rock: 'all' })}>{t('cave.rockAll')}</button>
              <button type="button" role="radio" aria-checked={cave.rock === 'band'} className={cave.rock === 'band' ? 'on' : ''} onClick={() => setCaveLook({ rock: 'band' })}>{t('cave.rockBand')}</button>
            </div>
          </div>
          {cave.rock === 'band' && (
            <div className="row">
              <label htmlFor="cv-band">{t('cave.bandWidth')}</label>
              <span className="range-value">
                <input id="cv-band" type="range" min={0.5} max={10} step={0.5} value={cave.bandCells} onChange={(e) => setCaveLook({ bandCells: Number(e.target.value) })} />
                <output htmlFor="cv-band">{t('ground.cells', { n: cave.bandCells })}</output>
              </span>
            </div>
          )}
          <div className="row">
            <label htmlFor="cv-color">{t('cave.rockColor')}</label>
            <input id="cv-color" type="color" value={cave.rockColor} onChange={(e) => setCaveLook({ rockColor: e.target.value })} />
          </div>
          <button type="button" className="btn sm danger" onClick={removeCave}><Icon name="trash" />{t('cave.remove')}</button>
        </>
      )}
    </div>
  );
}
