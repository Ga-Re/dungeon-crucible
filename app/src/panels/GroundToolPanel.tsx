/**
 * Panel "Untergrund" (E-102, DC-146), as Dungeondraft's terrain brush: the slots (the chosen one is
 * painted with; the grid button picks its texture), "Fill", more slots, brush size and intensity,
 * smooth blending, the biome sets. Changing anything makes the brush active.
 */
import { useEffect, useMemo } from 'react';
import { TERRAIN_BIOME_IDS, TERRAIN_SLOTS, type TerrainBiome } from '../core/terrain';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon } from '../ui/Icon';
import { setTool, state, useStore } from '../app/store';
import {
  addGroundSlots, applyGroundBiome, fillGround, GROUND_SIZE, setGroundBlend, setGroundOption, setGroundSlot, shownGround, shownTerrainReady,
} from '../app/terrain';
import { shownTerrainUnreadable } from '../app/terrainFiles';
import { textureUrl } from '../app/textureLibrary';
import { showTextureWindow } from './TextureField';
import { askTexture, forgetTextureTarget } from '../app/textureChoice';

const biomeLabel = (b: TerrainBiome): MessageKey => `terrainBiome.${b}` as MessageKey;

/** Any change in the panel makes the brush the tool in use (E-102). */
function act(fn: () => void): void {
  if (state.tool !== 'ground') setTool('ground');
  fn();
}

export function GroundToolPanel() {
  const { t } = useI18n();
  const aside = useStore((s) => s.scene.mapAside);
  const o = useStore((s) => s.groundOptions);
  const onMap = useStore((s) => s.layer === 'map' && !!s.mapFile && !s.forgeCatalog);
  const entries = useStore((s) => s.textures.entries);
  const unreadable = useStore(() => shownTerrainUnreadable());
  // Read once the map shows; until then "Fill" has nothing to fill.
  const ready = useStore(() => shownTerrainReady());
  // The slot asking the texture window (DC-176).
  const asking = useStore((s) => (s.textureTarget?.key.startsWith('tool:ground:') ? Number(s.textureTarget.key.slice('tool:ground:'.length)) : null));
  // The slots as the map has them (or Dungeondraft's start); `aside` changes with every change of them.
  const ground = useMemo(() => shownGround(), [aside]);
  const byRef = useMemo(() => new Map(entries.map((e) => [e.ref, e])), [entries]);
  const hasTerrain = entries.some((e) => e.art === 'terrain');
  // The panel gone: the texture window no longer fills a slot.
  useEffect(() => () => {
    const key = state.textureTarget?.key;
    if (key?.startsWith('tool:ground:')) forgetTextureTarget(key);
  }, []);

  if (!onMap) return <div className="panel-body tool-panel"><p className="hint">{t('ground.noMap')}</p></div>;
  const slot = Math.min(o.slot, ground.slots.length - 1);
  const thumb = (ref: string) => {
    const e = byRef.get(ref);
    const url = e ? textureUrl(e) : null;
    return url ? <img src={url} alt="" draggable={false} /> : <Icon name="terrain" />;
  };
  const nameOf = (ref: string) => byRef.get(ref)?.name ?? ref.slice(ref.lastIndexOf('/') + 1);

  return (
    <div className="panel-body tool-panel ground-panel">
      {unreadable && <p className="hint warn" role="alert">{t('ground.unreadable')}</p>}
      <div className="sec">{t('ground.slots')}</div>
      <ul className="ground-slots" role="radiogroup" aria-label={t('ground.slots')}>
        {ground.slots.map((ref, k) => (
          <li key={k} className={k === slot ? 'on' : ''}>
            <button type="button" role="radio" aria-checked={k === slot} className="ground-slot" onClick={() => act(() => setGroundOption({ slot: k }))}>
              <span className="ground-thumb">{thumb(ref)}</span>
              <span className="ground-name">{t('ground.slot', { n: k + 1 })} · {nameOf(ref)}</span>
            </button>
            <button type="button" className={`btn sm icon ${asking === k ? 'on' : ''}`} aria-pressed={asking === k} title={t('ground.chooseTexture', { n: k + 1 })} aria-label={t('ground.chooseTexture', { n: k + 1 })} onClick={() => {
              // The texture window (DC-176): what is clicked there fills this slot.
              askTexture({ key: `tool:ground:${k}`, label: 'ground.slotTexture', art: 'terrain', value: ref, set: (r) => r && act(() => setGroundSlot(k, r)) });
              showTextureWindow();
            }}>
              <Icon name="grid" />
            </button>
          </li>
        ))}
      </ul>
      {!hasTerrain && <p className="hint">{t('ground.noTextures')}</p>}
      <div className="tool-start">
        <button type="button" className="btn" disabled={!ready} title={t('ground.fillHint')} onClick={() => act(() => fillGround(slot))}><Icon name="terrain" />{t('ground.fill')}</button>
        {ground.slots.length < TERRAIN_SLOTS.max && (
          <button type="button" className="btn" title={t('ground.moreSlotsHint')} onClick={() => act(addGroundSlots)}><Icon name="plus" />{t('ground.moreSlots')}</button>
        )}
      </div>
      <div className="sec">{t('ground.brush')}</div>
      <div className="row">
        <label htmlFor="g-size">{t('ground.size')}</label>
        <span className="range-value">
          <input id="g-size" type="range" min={GROUND_SIZE.min} max={GROUND_SIZE.max} step={0.5} value={o.size} onChange={(e) => act(() => setGroundOption({ size: Number(e.target.value) }))} />
          <output htmlFor="g-size">{t('ground.cells', { n: o.size })}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="g-intensity">{t('ground.intensity')}</label>
        <span className="range-value">
          <input id="g-intensity" type="range" min={0.05} max={1} step={0.05} value={o.intensity} onChange={(e) => act(() => setGroundOption({ intensity: Number(e.target.value) }))} />
          <output htmlFor="g-intensity">{Math.round(o.intensity * 100)} %</output>
        </span>
      </div>
      <label className="cmd-check">
        <input type="checkbox" checked={ground.blend === 'smooth'} onChange={(e) => act(() => setGroundBlend(e.target.checked ? 'smooth' : 'organic'))} />
        {t('ground.smooth')}
      </label>
      <div className="sec">{t('ground.biome')}</div>
      <div className="chips" role="group" aria-label={t('ground.biome')}>
        {TERRAIN_BIOME_IDS.map((b) => (
          <button key={b} type="button" className="chip" title={t('ground.biomeHint')} onClick={() => act(() => applyGroundBiome(b))}>{t(biomeLabel(b))}</button>
        ))}
      </div>
      <p className="hint">{t('toolHint.ground')}</p>
    </div>
  );
}
