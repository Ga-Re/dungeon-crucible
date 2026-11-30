/**
 * Panel "Klänge" (E-102, DC-151, DM 2026-11-30): the sounds a source can play – built in and from
 * the library, searchable, to listen to – and how the next source is set: radius, volume, fading to
 * its edge. A click on the map sets it. Choosing or changing anything makes the tool active.
 */
import { useEffect, useMemo, useState } from 'react';
import { AUDIO_FILE, BUILTIN_SOUND, BUILTIN_SOUNDS } from '../core/sound';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { previewSound } from '../app/mapSound';
import { setTool, state, useStore, emit } from '../app/store';
import { refreshVault } from '../app/vault';
import { useSoundName } from './SoundPanels';

/** Changes how the next source is set; changing anything makes the sounds tool the one in use. */
function setSoundOption(patch: Partial<typeof state.soundOptions>): void {
  state.soundOptions = { ...state.soundOptions, ...patch };
  if (state.tool !== 'sounds') setTool('sounds');
  else emit();
}

export function SoundToolPanel() {
  const { t } = useI18n();
  const o = useStore((s) => s.soundOptions);
  const items = useStore((s) => s.vault.items);
  const root = useStore((s) => s.root?.root);
  const name = useSoundName();
  const [query, setQuery] = useState('');
  useEffect(() => {
    void refreshVault();
  }, [root]);
  // Sources loop: one-shot effects belong to the soundboard.
  const sounds = useMemo(() => [
    ...BUILTIN_SOUNDS.map((k) => `${BUILTIN_SOUND}${k}`),
    ...items.filter((i) => AUDIO_FILE.test(i.relPath) && i.asset.subkind !== 'sfx').map((i) => i.relPath),
  ], [items]);
  const q = query.trim().toLowerCase();
  const shown = sounds.filter((s) => !q || name(s).toLowerCase().includes(q));

  return (
    <div className="panel-body tool-panel">
      <p className="hint">{t('toolHint.sounds')}</p>
      <div className="row">
        <label htmlFor="snd-radius">{t('sound.radius')}</label>
        <span className="range-value">
          <input id="snd-radius" type="range" min={5} max={120} step={5} value={o.radiusFt} onChange={(e) => setSoundOption({ radiusFt: Number(e.target.value) })} />
          <output htmlFor="snd-radius">{o.radiusFt}</output>
        </span>
      </div>
      <div className="row">
        <label htmlFor="snd-volume">{t('sound.volume')}</label>
        <span className="range-value">
          <input id="snd-volume" type="range" min={0.05} max={1} step={0.05} value={o.volume} onChange={(e) => setSoundOption({ volume: Number(e.target.value) })} />
          <output htmlFor="snd-volume">{Math.round(o.volume * 100)} %</output>
        </span>
      </div>
      <label className="cmd-check"><input type="checkbox" checked={o.fade} onChange={(e) => setSoundOption({ fade: e.target.checked })} />{t('sound.fade')}</label>

      <div className="sec">{t('sounds.list')}</div>
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('sounds.search')} aria-label={t('sounds.search')} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ul className="sound-list" role="listbox" aria-label={t('sounds.list')}>
        {shown.map((s) => (
          <li key={s} role="option" aria-selected={o.sound === s} className={o.sound === s ? 'on' : ''}>
            <button type="button" className="sound-pick" onClick={() => setSoundOption({ sound: s })}>{name(s)}</button>
            <button type="button" className="btn sm icon" title={t('sound.preview')} aria-label={`${t('sound.preview')}: ${name(s)}`} onClick={() => previewSound(s, o.volume)}><Icon name="play" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
