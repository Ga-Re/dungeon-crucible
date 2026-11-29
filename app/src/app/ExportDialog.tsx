/**
 * The export dialog (E-98): the campaign as an archive, or the map open – its own state or one of
 * its scenes, one storey – as a picture, a Universal VTT file or pages to print. Each target brings
 * its own defaults for what the picture shows; an export runs with progress and can be cancelled.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Paper } from '../core/export/print';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { exportCampaign } from './campaign';
import { exportChoices, runExport, type ExportTarget } from './export/exportMap';
import type { PictureLook } from './export/picture';
import { emit, log } from './store';
import './start.css';

type Tab = 'campaign' | ExportTarget;
const TABS: readonly Tab[] = ['campaign', 'image', 'uvtt', 'print'];
const RESOLUTIONS = [70, 100, 140, 200, 256] as const;
const PAPERS: readonly Paper[] = ['a4', 'a3', 'letter'];
const LOOKS: readonly (keyof PictureLook)[] = ['grid', 'mood', 'light', 'roofs'];

/** What the picture shows by default, per target: a VTT draws its own grid, light and weather. */
const DEFAULT_LOOK: Record<ExportTarget, PictureLook> = {
  image: { grid: false, mood: true, light: true, roofs: true },
  uvtt: { grid: false, mood: false, light: false, roofs: true },
  print: { grid: true, mood: true, light: true, roofs: true },
};
const DEFAULT_PX: Record<ExportTarget, number> = { image: 140, uvtt: 140, print: 256 };

type Choices = Awaited<ReturnType<typeof exportChoices>>;

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('campaign');
  const [full, setFull] = useState(true);
  const [choices, setChoices] = useState<Choices | undefined>(undefined);
  const [source, setSource] = useState('map');
  const [storey, setStorey] = useState('');
  const [px, setPx] = useState(140);
  const [format, setFormat] = useState<'webp' | 'png'>('webp');
  const [paper, setPaper] = useState<Paper>('a4');
  const [look, setLook] = useState<PictureLook>(DEFAULT_LOOK.image);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<MessageKey | null>(null);
  const stop = useRef<AbortController | null>(null);
  const busy = progress !== null;

  useEffect(() => {
    void exportChoices().then(setChoices);
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (stop.current) stop.current.abort();
      else onClose();
    };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const pick = (next: Tab) => {
    setTab(next);
    setError(null);
    if (next !== 'campaign') {
      setLook(DEFAULT_LOOK[next]);
      setPx(DEFAULT_PX[next]);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (tab === 'campaign') {
      setProgress(0);
      try {
        await exportCampaign(full);
      } finally {
        setProgress(null);
        onClose();
      }
      return;
    }
    const ctrl = new AbortController();
    stop.current = ctrl;
    setProgress(0);
    try {
      const r = await runExport({ target: tab, source, storey, pxPerCell: px, format, look, paper }, t, setProgress, ctrl.signal);
      if (!r) return;
      if (!r.ok) {
        setError(r.error);
        return;
      }
      log('log.mapExported', { file: r.file });
      for (const w of r.warnings) log(w);
      emit();
      onClose();
    } catch (err) {
      if (!ctrl.signal.aborted) {
        console.error(err);
        setError('export.error.failed');
      }
    } finally {
      stop.current = null;
      setProgress(null);
    }
  };

  const mapTab = tab !== 'campaign';
  const noMap = mapTab && choices === null;
  return (
    <div className="start-modal" role="presentation" onMouseDown={(e) => !busy && e.target === e.currentTarget && onClose()}>
      <form className="start-dialog export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-title" onSubmit={(e) => void submit(e)}>
        <h2 id="export-title">{t('export.heading')}</h2>
        <div className="seg export-tabs" role="tablist" aria-label={t('export.heading')}>
          {TABS.map((x) => (
            <button key={x} type="button" role="tab" aria-selected={tab === x} className={tab === x ? 'on' : ''} disabled={busy} onClick={() => pick(x)}>{t(`export.tab.${x}` as MessageKey)}</button>
          ))}
        </div>
        {tab === 'campaign' && (
          <fieldset className="start-choice">
            <legend>{t('export.content')}</legend>
            <label className={full ? 'on' : ''}>
              <input type="radio" name="export" checked={full} onChange={() => setFull(true)} />
              <span><b>{t('export.full')}</b><small>{t('export.fullHint')}</small></span>
            </label>
            <label className={!full ? 'on' : ''}>
              <input type="radio" name="export" checked={!full} onChange={() => setFull(false)} />
              <span><b>{t('export.campaignOnly')}</b><small>{t('export.campaignOnlyHint')}</small></span>
            </label>
          </fieldset>
        )}
        {noMap && <p className="export-hint">{t('export.noMap')}</p>}
        {mapTab && choices && (
          <div className="export-fields">
            <p className="export-hint">{t(`export.hint.${tab}` as MessageKey)}</p>
            <label className="cmd-field">
              <span>{t('export.source')}</span>
              <select value={source} disabled={busy} onChange={(e) => setSource(e.target.value)}>
                <option value="map">{t('export.source.map', { map: choices.name })}</option>
                {choices.scenes.map((s) => <option key={s.path} value={s.path}>{s.name}</option>)}
              </select>
            </label>
            {choices.storeys.length > 0 && (
              <label className="cmd-field">
                <span>{t('export.storey')}</span>
                <select value={storey} disabled={busy} onChange={(e) => setStorey(e.target.value)}>
                  <option value="">{t('export.storey.map')}</option>
                  {choices.storeys.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
            )}
            {tab !== 'print' && (
              <div className="export-row">
                <label className="cmd-field">
                  <span>{t('export.resolution')}</span>
                  <select value={px} disabled={busy} onChange={(e) => setPx(Number(e.target.value))}>
                    {RESOLUTIONS.map((n) => <option key={n} value={n}>{t('export.pxPerCell', { n })}</option>)}
                  </select>
                </label>
                <label className="cmd-field">
                  <span>{t('export.format')}</span>
                  <select value={format} disabled={busy} onChange={(e) => setFormat(e.target.value as 'webp' | 'png')}>
                    <option value="webp">WebP</option>
                    <option value="png">PNG</option>
                  </select>
                </label>
              </div>
            )}
            {tab === 'print' && (
              <label className="cmd-field">
                <span>{t('export.paper')}</span>
                <select value={paper} disabled={busy} onChange={(e) => setPaper(e.target.value as Paper)}>
                  {PAPERS.map((p) => <option key={p} value={p}>{t(`export.paper.${p}` as MessageKey)}</option>)}
                </select>
              </label>
            )}
            <fieldset className="export-looks">
              <legend>{t('export.shows')}</legend>
              {LOOKS.map((k) => (
                <label key={k}>
                  <input type="checkbox" checked={look[k]} disabled={busy} onChange={(e) => setLook({ ...look, [k]: e.target.checked })} />
                  {t(`export.look.${k}` as MessageKey)}
                </label>
              ))}
            </fieldset>
          </div>
        )}
        {error && <p className="export-error" role="alert">{t(error)}</p>}
        {busy && mapTab && <progress className="export-progress" value={progress ?? 0} max={1} aria-label={t('export.running')} />}
        <div className="start-buttons">
          <button type="button" className="btn" onClick={() => (stop.current ? stop.current.abort() : onClose())}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri" disabled={busy || noMap || (mapTab && choices === undefined)}>{t('export.go')}</button>
        </div>
      </form>
    </div>
  );
}
