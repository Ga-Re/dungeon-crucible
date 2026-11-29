/**
 * Dialogs of the map catalog (E-32, E-100): duplicating a map – from its menu, its details or
 * "Neue Karte → aus bestehender Karte", then with a choice of map – and moving one to the trash.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useI18n } from '../i18n/i18n';
import { useStore } from '../app/store';
import { duplicateLibraryMap, mapIsOpen, mapUsage, trashBlocked, trashLibraryMap, type MapUsage } from '../app/library';
import '../app/start.css';

/** Escape closes a dialog – in the window it is shown in (a panel may float in its own). */
function useEscape(ref: RefObject<HTMLElement | null>, onClose: () => void): void {
  useEffect(() => {
    const win = ref.current?.ownerDocument.defaultView ?? window;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    win.addEventListener('keydown', esc);
    return () => win.removeEventListener('keydown', esc);
  }, [ref, onClose]);
}

/**
 * "Karte duplizieren": a new map file on the same picture, only the map or with everything on it.
 * `source` null: the DM picks the map to start from (a new map from an existing one).
 */
export function DuplicateMapDialog({ source, onClose }: { source: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const maps = useStore((s) => s.libraryMaps.filter((m) => m.hasSidecar));
  const [from, setFrom] = useState(source ?? maps[0]?.mapFile ?? '');
  const map = maps.find((m) => m.mapFile === from);
  const [name, setName] = useState(map ? t('mapCatalog.copyName', { name: map.name }) : '');
  const [withAll, setWithAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(ref, onClose);
  // The library read after the dialog opened: the first map is the one to start from.
  useEffect(() => {
    if (!from && maps[0]) pick(maps[0].mapFile);
  });
  const pick = (file: string) => {
    setFrom(file);
    const m = maps.find((x) => x.mapFile === file);
    if (m) setName(t('mapCatalog.copyName', { name: m.name }));
  };
  return (
    <div ref={ref} className="start-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="start-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dup-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (!from || busy) return;
          setBusy(true);
          void duplicateLibraryMap(from, name, withAll).then(onClose);
        }}
      >
        <h2 id="dup-title">{t(source ? 'mapCatalog.duplicateTitle' : 'mapCatalog.fromExistingTitle')}</h2>
        {!source && (
          maps.length === 0 ? <p className="start-lead">{t('mapCatalog.noMapToCopy')}</p> : (
            <label className="start-field">
              <span>{t('mapCatalog.copyFrom')}</span>
              <select value={from} onChange={(e) => pick(e.target.value)}>
                {maps.map((m) => <option key={m.mapFile} value={m.mapFile}>{m.name}</option>)}
              </select>
            </label>
          )
        )}
        <label className="start-field">
          <span>{t('props.name')}</span>
          <input value={name} required autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="cmd-check"><input type="radio" name="dup-what" checked={!withAll} onChange={() => setWithAll(false)} />{t('mapCatalog.onlyMap')}</label>
        <label className="cmd-check"><input type="radio" name="dup-what" checked={withAll} onChange={() => setWithAll(true)} />{t('mapCatalog.withAll')}</label>
        <p className="hint">{t('mapCatalog.copyHint')}</p>
        <div className="start-buttons">
          <button type="button" className="btn" onClick={onClose}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri" disabled={!map || !name.trim() || busy}>{t('mapCatalog.duplicate')}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * "Karte löschen": into the trash, after saying which scenes use it. A map open in a tab, a copy
 * scenes use or a picture copies use cannot go (the dialog says why).
 */
export function TrashMapDialog({ mapFile, onClose }: { mapFile: string; onClose: () => void }) {
  const { t } = useI18n();
  const map = useStore((s) => s.libraryMaps.find((m) => m.mapFile === mapFile));
  useStore((s) => s.tabs);
  const [usage, setUsage] = useState<MapUsage[] | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(ref, onClose);
  useEffect(() => {
    void mapUsage(mapFile).then(setUsage);
  }, [mapFile]);
  if (!map) return null;
  const open = mapIsOpen(mapFile);
  const blocked = usage ? trashBlocked(map, usage) : null;
  return (
    <div ref={ref} className="start-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="start-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="trash-title"
        onSubmit={(e) => {
          e.preventDefault();
          void trashLibraryMap(mapFile).then(onClose);
        }}
      >
        <h2 id="trash-title">{t('mapCatalog.trashTitle', { name: map.name })}</h2>
        {usage === null ? <p className="hint">{t('mapCatalog.checkingUse')}</p> : usage.length > 0 ? (
          <>
            <p className="start-lead">{t('library.usedBy', { n: usage.length })}</p>
            <ul>{usage.slice(0, 6).map((u, i) => <li key={i}>{u.campaign} · {u.scene}</li>)}</ul>
            <p className="hint">{t('library.usedHint')}</p>
          </>
        ) : <p className="start-lead">{t('library.unused')}</p>}
        {open && <p className="hint">{t('mapCatalog.openHint')}</p>}
        {blocked && <p className="hint">{t(blocked === 'copyUsed' ? 'mapCatalog.copyUsed' : 'mapCatalog.pictureShared')}</p>}
        <div className="start-buttons">
          <button type="button" className="btn" onClick={onClose}>{t('start.cancel')}</button>
          <button type="submit" className="btn danger" disabled={usage === null || open || !!blocked}>{t('library.trashConfirm')}</button>
        </div>
      </form>
    </div>
  );
}
