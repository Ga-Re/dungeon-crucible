/**
 * The mood (E-71, E-97) as a dock panel: in the Map Forge the map's, in a scene its own over the
 * map's ("wie Karte" goes back to it) – time of day, the sun's height, season, weather, haze and
 * clouds; in the Map Forge also where the light falls from. Only the look: a night on a map lit
 * by day says that sight still goes by daylight. Haze and clouds change while their slider moves,
 * on the TV too; the sun's height and the light's direction when it is let go (they bake the
 * terrain's light and shadow anew). A slider moved is one step of undo.
 */
import { useEffect, useRef, useState } from 'react';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { checkpoint, resetSceneMood, setLightAngle, setMood, useStore } from '../app/store';
import { effectiveMood, moodLook } from '../core/mood';
import type { Mood } from '../core/build/intent';

const TIMES = ['morning', 'noon', 'evening', 'twilight', 'night'] as const;
const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
const WEATHERS = ['clear', 'rain', 'snow'] as const;

/** One choice of several as a row of buttons. */
function Choice<T extends string>({ label, all, value, name, onPick }: { label: MessageKey; all: readonly T[]; value: T; name: (x: T) => MessageKey; onPick: (x: T) => void }) {
  const { t } = useI18n();
  return (
    <div className="cmd-field">
      <span>{t(label)}</span>
      <div className="seg cmd-seg" role="radiogroup" aria-label={t(label)}>
        {all.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={value === x} className={value === x ? 'on' : ''} onClick={() => onPick(x)}>{t(name(x))}</button>
        ))}
      </div>
    </div>
  );
}

/**
 * A slider of the mood: one step of undo per grab or key press that changes it (taken at its first
 * change, so a click that moves nothing makes none). `live`: every change goes out while it moves;
 * else it is held here and goes out when let go.
 */
function Slider({ label, value, min, max, step, shown, live, onChange }: { label: string; value: number; min: number; max: number; step: number; shown: (v: number) => string; live: boolean; onChange: (v: number, final: boolean) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  // From grab to let go: 'armed' until the first change takes the step of undo, then 'taken' (a held key repeats its keydown).
  const grab = useRef<'idle' | 'armed' | 'taken'>('idle');
  useEffect(() => setHeld(null), [value]);
  const arm = () => {
    if (grab.current === 'idle') grab.current = 'armed';
  };
  const change = (v: number) => {
    if (grab.current === 'armed') {
      grab.current = 'taken';
      checkpoint('history.mood');
    }
    if (live) onChange(v, false);
    else setHeld(v);
  };
  const release = () => {
    grab.current = 'idle';
    if (!live && held !== null && held !== value) onChange(held, false);
  };
  const v = held ?? value;
  return (
    <label className="cmd-field">
      <span>{label} <span className="mono hint">{shown(v)}</span></span>
      <input type="range" min={min} max={max} step={step} value={v} onPointerDown={arm} onKeyDown={arm} onChange={(e) => change(Number(e.target.value))} onPointerUp={release} onKeyUp={release} onBlur={release} />
    </label>
  );
}

export function MoodPanel() {
  const { t } = useI18n();
  const forge = useStore((s) => s.layer === 'map');
  const own = useStore((s) => s.scene.moodOverride);
  const mapMood = useStore((s) => s.scene.map.intent?.mood);
  const lightAngle = useStore((s) => s.scene.map.lightAngle);
  const lit = useStore((s) => s.scene.ambient === 'lit');
  const m: Mood = effectiveMood(mapMood, forge ? undefined : own);
  const look = moodLook(m);
  const set = (patch: Partial<Mood>, final = true) => setMood(patch, final);
  return (
    <div className="panel-body mood-panel">
      <p className="hint">{t(forge ? 'mood.ofMap' : 'mood.ofScene')}</p>
      {!forge && (
        <button type="button" className="btn sm" disabled={!own} onClick={resetSceneMood}><Icon name="reset" />{t('mood.asMap')}</button>
      )}
      <Choice label="mood.time" all={TIMES} value={m.timeOfDay ?? 'noon'} name={(x) => `mood.time.${x}` as MessageKey} onPick={(timeOfDay) => set({ timeOfDay })} />
      {(look.night || m.timeOfDay === 'twilight') && lit && <p className="hint warn-text">{t('mood.nightOnLitMap')}</p>}
      <Slider label={t('mood.sun')} value={look.sunElevation} min={5} max={90} step={1} shown={(v) => `${v}°`} live={false} onChange={(v, final) => set({ sunElevation: v }, final)} />
      {m.sunElevation !== undefined && (
        <button type="button" className="btn sm" onClick={() => set({ sunElevation: undefined })}>{t('mood.sunByTime')}</button>
      )}
      {forge && <Slider label={t('mood.lightFrom')} value={lightAngle} min={0} max={359} step={1} shown={(v) => `${v}°`} live={false} onChange={(v, final) => setLightAngle(v, final)} />}
      <Choice label="mood.season" all={SEASONS} value={m.season ?? 'summer'} name={(x) => `mood.season.${x}` as MessageKey} onPick={(season) => set({ season })} />
      <Choice label="mood.weather" all={WEATHERS} value={m.weather ?? 'clear'} name={(x) => `mood.weather.${x}` as MessageKey} onPick={(weather) => set({ weather })} />
      <Slider label={t('mood.haze')} value={m.haze ?? 0} min={0} max={1} step={0.05} shown={(v) => `${Math.round(v * 100)} %`} live onChange={(v, final) => set({ haze: v }, final)} />
      <Slider label={t('mood.clouds')} value={m.clouds ?? 0} min={0} max={1} step={0.05} shown={(v) => `${Math.round(v * 100)} %`} live onChange={(v, final) => set({ clouds: v }, final)} />
      <p className="hint">{t('mood.hint')}</p>
    </div>
  );
}
