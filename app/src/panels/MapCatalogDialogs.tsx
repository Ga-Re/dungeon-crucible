/**
 * Dialogs of the map catalog (E-32, E-100, E-102, E-106): a new empty map, loading pictures as maps,
 * duplicating a map – from its menu, its details or "Neue Karte → aus bestehender Karte", then with a
 * choice of map – each into a category, and moving one to the trash.
 */
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useI18n } from '../i18n/i18n';
import { log, useStore } from '../app/store';
import { categoryFolder, createBuiltMap, duplicateLibraryMap, importDroppedMaps, importLibraryMap, mapCategories, mapIsOpen, moveLibraryMap, openLibraryMap, mapUsage, trashBlocked, trashLibraryMap, type MapUsage } from '../app/library';
import { SUBKIND_DIRS } from '../platform/library-layout';
import { mapCategoryOf } from '../platform/map-data';
import { BUILT_MAP_CELLS } from '../core/mapCopy';
import { TERRAIN_BIOME_IDS, type TerrainBiome } from '../core/terrain';
import type { MessageKey } from '../i18n/en';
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

/** A category as the catalog shows it: the app's own translated (E-106, L-8), the DM's as typed. */
export function useCategoryLabel(): (category: string) => string {
  const { t } = useI18n();
  return (category) => ((SUBKIND_DIRS.maps as readonly string[]).includes(category) ? t(`mapCategory.${category}` as MessageKey) : category);
}

/**
 * Where a new map goes (E-106): a category of the catalog or a new one, typed – its folder below
 * `library/maps/` shown as it will be named.
 */
function CategoryField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  const label = useCategoryLabel();
  // The categories come from the maps listed: offered anew when the list changes.
  useStore((s) => s.libraryMaps);
  const folder = categoryFolder(value);
  return (
    <label className="start-field">
      <span>{t('mapCatalog.category')}</span>
      <input value={value} list={id} placeholder={t('mapCatalog.noCategory')} onChange={(e) => onChange(e.target.value)} />
      <datalist id={id}>
        {mapCategories(SUBKIND_DIRS.maps).map((c) => <option key={c} value={c}>{label(c)}</option>)}
      </datalist>
      <span className="hint mono">{`library/maps/${folder ? `${folder}/` : ''}…`}</span>
    </label>
  );
}

/**
 * "Kartendatei laden" and pictures dropped on the catalog (E-100, E-106): the category the new maps
 * go into first; then the system dialog picks the picture (`files` none) or the dropped files go in.
 * One map loaded opens.
 */
export function LoadMapDialog({ files, onClose }: { files: readonly File[] | null; onClose: () => void }) {
  const { t } = useI18n();
  const shownCategory = useStore((s) => s.mapFilter.category);
  const [category, setCategory] = useState(shownCategory ?? '');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(ref, onClose);
  return (
    <div ref={ref} className="start-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="start-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="load-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          const folder = categoryFolder(category);
          (files ? importDroppedMaps(files, folder) : importLibraryMap(folder)).then((file) => {
            onClose();
            if (file && (!files || files.length === 1)) void openLibraryMap(file);
          }, (err: unknown) => {
            // Not loaded: the dialog stays for another try.
            log('log.mapImportFailed', { file: String(err) });
            setBusy(false);
          });
        }}
      >
        <h2 id="load-title">{t('mapCatalog.loadTitle')}</h2>
        <p className="start-lead">{files ? t('mapCatalog.loadDropped', { n: files.length }) : t('mapCatalog.loadLead')}</p>
        <CategoryField value={category} onChange={setCategory} />
        <div className="start-buttons">
          <button type="button" className="btn" onClick={onClose}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri" autoFocus disabled={busy}>{t(files ? 'mapCatalog.loadDroppedOk' : 'mapCatalog.loadPick')}</button>
        </div>
      </form>
    </div>
  );
}

/** "Verschieben nach …" (E-107, DC-170 c): a map into another category – its folder moves; scenes find it by its id. */
export function MoveMapDialog({ mapFile, onClose }: { mapFile: string; onClose: () => void }) {
  const { t } = useI18n();
  const map = useStore((s) => s.libraryMaps.find((m) => m.mapFile === mapFile));
  const [category, setCategory] = useState(mapCategoryOf(mapFile));
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(ref, onClose);
  return (
    <div ref={ref} className="start-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="start-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          void moveLibraryMap(mapFile, categoryFolder(category)).finally(onClose);
        }}
      >
        <h2 id="move-title">{t('mapCatalog.moveTitle', { name: map?.name ?? '' })}</h2>
        <p className="start-lead">{t('mapCatalog.moveLead')}</p>
        <CategoryField value={category} onChange={setCategory} />
        <div className="start-buttons">
          <button type="button" className="btn" onClick={onClose}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri" disabled={busy || mapIsOpen(mapFile)}>{t('mapCatalog.move')}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * "Neue Karte" (DC-163), as Dungeondraft's new map: a name, the size in cells and the
 * biome whose first texture fills the ground; the map is built with the tools, no picture needed.
 * Made, it opens.
 */
export function NewBuiltMapDialog({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(t('mapCatalog.builtName'));
  const [cols, setCols] = useState<number>(BUILT_MAP_CELLS.width);
  const [rows, setRows] = useState<number>(BUILT_MAP_CELLS.height);
  const [biome, setBiome] = useState<TerrainBiome>('temperate');
  const shownCategory = useStore((s) => s.mapFilter.category);
  const [category, setCategory] = useState(shownCategory ?? '');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(ref, onClose);
  const fits = (n: number) => Number.isInteger(n) && n >= BUILT_MAP_CELLS.min && n <= BUILT_MAP_CELLS.max;
  const ok = !!name.trim() && fits(cols) && fits(rows) && !busy;
  return (
    <div ref={ref} className="start-modal" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        className="start-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="built-title"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          setBusy(true);
          // A new map opens at once (DM 2026-11-30).
          createBuiltMap(name, cols, rows, biome, categoryFolder(category)).then((file) => {
            onClose();
            if (file) void openLibraryMap(file);
          }, (err: unknown) => {
            // Not made (the file could not be written): the dialog stays for another try.
            log('log.mapBuildFailed', { name: name.trim(), error: String(err) });
            setBusy(false);
          });
        }}
      >
        <h2 id="built-title">{t('mapCatalog.builtTitle')}</h2>
        <p className="start-lead">{t('mapCatalog.builtLead')}</p>
        <label className="start-field">
          <span>{t('props.name')}</span>
          <input value={name} required autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="start-row">
          <label className="start-field">
            <span>{t('mapCatalog.builtWidth')}</span>
            <input type="number" min={BUILT_MAP_CELLS.min} max={BUILT_MAP_CELLS.max} step={1} value={cols} onChange={(e) => setCols(Number(e.target.value))} />
          </label>
          <label className="start-field">
            <span>{t('mapCatalog.builtHeight')}</span>
            <input type="number" min={BUILT_MAP_CELLS.min} max={BUILT_MAP_CELLS.max} step={1} value={rows} onChange={(e) => setRows(Number(e.target.value))} />
          </label>
        </div>
        <label className="start-field">
          <span>{t('mapCatalog.builtBiome')}</span>
          <select value={biome} onChange={(e) => setBiome(e.target.value as TerrainBiome)}>
            {TERRAIN_BIOME_IDS.map((b) => <option key={b} value={b}>{t(`terrainBiome.${b}` as MessageKey)}</option>)}
          </select>
        </label>
        <CategoryField value={category} onChange={setCategory} />
        <p className="hint">{t('mapCatalog.builtHint', { min: BUILT_MAP_CELLS.min, max: BUILT_MAP_CELLS.max })}</p>
        <div className="start-buttons">
          <button type="button" className="btn" onClick={onClose}>{t('start.cancel')}</button>
          <button type="submit" className="btn pri" disabled={!ok}>{t('mapCatalog.builtCreate')}</button>
        </div>
      </form>
    </div>
  );
}

/**
 * "Karte duplizieren": a new map file on the same picture, only the map or with everything on it.
 * `source` null: the DM picks the map to start from (a new map from an existing one).
 */
export function DuplicateMapDialog({ source, onClose }: { source: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const maps = useStore((s) => s.libraryMaps);
  const [from, setFrom] = useState(source ?? maps[0]?.mapFile ?? '');
  const map = maps.find((m) => m.mapFile === from);
  const [name, setName] = useState(map ? t('mapCatalog.copyName', { name: map.name }) : '');
  const [withAll, setWithAll] = useState(false);
  // The copy goes where its map lies, unless the DM chooses another category.
  const [category, setCategory] = useState(from ? mapCategoryOf(from) : '');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEscape(ref, onClose);
  // The library read after the dialog opened: the first map is the one to start from.
  useEffect(() => {
    if (!from && maps[0]) pick(maps[0].mapFile);
  });
  const pick = (file: string) => {
    setFrom(file);
    setCategory(mapCategoryOf(file));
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
          // "Neue Karte → aus bestehender Karte" opens the new map at once (DM 2026-11-30); a duplicate stays picked.
          duplicateLibraryMap(from, name, withAll, categoryFolder(category)).then((file) => {
            onClose();
            if (file && !source) void openLibraryMap(file);
          }, (err: unknown) => {
            // Not made (no folder could be made there, e.g. a map's folder as the category): another try.
            log('log.mapBuildFailed', { name: name.trim(), error: String(err) });
            setBusy(false);
          });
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
        <CategoryField value={category} onChange={setCategory} />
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
