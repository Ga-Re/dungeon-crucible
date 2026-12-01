/**
 * The map catalog of the Map Forge (E-32, DC-117, E-100): all maps of the library as pictures in
 * the middle (while no map is open, or the "Maps" tab is chosen) with a filter bar and "Neue Karte"
 * over them, the filters in the Browser too, and the picked map's details on the right – edit
 * (open), scenes on it, a new scene, duplicate, trash.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { countsOf, filterMaps, MAP_TYPES, subtypesOf, type MapFilter } from '../core/mapCatalog';
import type { MapType } from '../core/scene';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { useStore } from '../app/store';
import { newSceneOnMap, switchScene } from '../app/campaign';
import {
  mapCategories, mapIsOpen, moveLibraryMap, mapUsage, openLibraryMap, refreshLibraryMaps, selectCatalogMap, setMapFilter, trashBlocked, updateLibraryMap, type LibraryMap, type MapUsage,
} from '../app/library';
import { mapThumbnailUrl } from '../app/thumbs';
import { useMapLabels } from './mapLabels';
import { DuplicateMapDialog, LoadMapDialog, MoveMapDialog, NewBuiltMapDialog, TrashMapDialog, useCategoryLabel } from './MapCatalogDialogs';
import { emit, state } from '../app/store';
import { showPanel } from '../app/panelRequests';

/** Picks a map in the catalog and shows its details (the Properties panel, opened if it is not). */
function pickMap(mapFile: string): void {
  selectCatalogMap(mapFile);
  showPanel('properties');
}

/** The maps as the filter shows them. */
function useShownMaps(): LibraryMap[] {
  const maps = useStore((s) => s.libraryMaps);
  const filter = useStore((s) => s.mapFilter);
  const { typeLabel, biomeLabel } = useMapLabels();
  return useMemo(() => filterMaps(maps, filter, typeLabel, biomeLabel), [maps, filter]);
}

/** Whether any filter but the text is set. */
const filtered = (f: MapFilter) => !!(f.category || f.types?.length || f.subtype || f.biome || f.tags?.length || f.region || f.used);

/** A dialog of the catalog open: a new map, loading pictures (`files` null: picked in the system dialog), duplicating (`source` null: from a map yet to pick) or trashing. */
type CatalogDialog = { kind: 'built' } | { kind: 'load'; files: File[] | null } | { kind: 'duplicate'; source: string | null } | { kind: 'move'; mapFile: string } | { kind: 'trash'; mapFile: string } | null;

/** A map card dragged onto a category of the Browser moves there (E-107): its map file travels as this type. */
const MAP_DRAG = 'application/x-dc-map';

/** The catalog in the middle: a click picks a map, a double click (or the menu's "Open") opens it. */
export function MapCatalogView() {
  const { t } = useI18n();
  const maps = useStore((s) => s.libraryMaps);
  const filter = useStore((s) => s.mapFilter);
  const selected = useStore((s) => s.mapSelected);
  const thumbPx = useStore((s) => s.vault.thumbPx);
  const shown = useShownMaps();
  const [menu, setMenu] = useState<{ mapFile: string; x: number; y: number } | null>(null);
  const [newMenu, setNewMenu] = useState<{ x: number; y: number } | null>(null);
  const [dialog, setDialog] = useState<CatalogDialog>(null);
  const [dropping, setDropping] = useState(false);
  // "Karte importieren" elsewhere (E-106) asks here where the picture goes.
  const ask = useStore((s) => s.mapCatalogAsk);
  useEffect(() => {
    if (ask !== 'import') return;
    state.mapCatalogAsk = null;
    emit();
    setDialog({ kind: 'load', files: null });
  }, [ask]);
  useEffect(() => {
    void refreshLibraryMaps();
  }, []);
  return (
    <div
      className={`vault map-catalog ${dropping ? 'dropping' : ''}`}
      // Pictures and videos dragged in from the Finder or Explorer go into the library (E-100).
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        setDropping(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        // Where they go is asked first (E-106).
        setDialog({ kind: 'load', files: [...e.dataTransfer.files] });
      }}
    >
      {dropping && <div className="catalog-drop" aria-hidden="true">{t('mapCatalog.dropHint')}</div>}
      <div className="vault-bar">
        <input type="search" value={filter.query ?? ''} placeholder={t('library.search')} aria-label={t('library.search')} onChange={(e) => setMapFilter({ query: e.target.value })} />
        <span className="hint">{t('mapCatalog.count', { n: shown.length, total: maps.length })}</span>
        {/* A click makes a new map (DM 2026-11-30); the arrow holds the other ways to one. */}
        <span className="split-btn">
          <button type="button" className="btn sm pri" onClick={() => setDialog({ kind: 'built' })}><Icon name="plus" />{t('mapCatalog.new')}</button>
          <button type="button" className="btn sm pri" aria-haspopup="menu" aria-expanded={!!newMenu} title={t('mapCatalog.newMore')} aria-label={t('mapCatalog.newMore')} onClick={(e) => {
            const r = e.currentTarget.parentElement!.getBoundingClientRect();
            setNewMenu(newMenu ? null : { x: r.left, y: r.bottom + 4 });
          }}><Icon name="chev" /></button>
        </span>
      </div>
      <FilterBar />
      {maps.length === 0 ? (
        <p className="vault-empty hint">{t('library.empty')}</p>
      ) : shown.length === 0 ? (
        <p className="vault-empty hint">{t('library.noMatch')}</p>
      ) : (
        <ul className="vault-grid" role="listbox" aria-label={t('mapCatalog.title')} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${Math.max(thumbPx, 140)}px, 1fr))` }}>
          {shown.map((m) => (
            <MapCard key={m.mapFile} map={m} selected={m.mapFile === selected} onMenu={(x, y) => setMenu({ mapFile: m.mapFile, x, y })} />
          ))}
        </ul>
      )}
      {newMenu && (
        <CatalogMenu x={newMenu.x} y={newMenu.y} onClose={() => setNewMenu(null)}>
          <button role="menuitem" onClick={() => { setNewMenu(null); setDialog({ kind: 'load', files: null }); }}><Icon name="import" /><span>{t('mapCatalog.newFromFile')}</span></button>
          <button role="menuitem" onClick={() => { setNewMenu(null); setDialog({ kind: 'duplicate', source: null }); }}><Icon name="copy" /><span>{t('mapCatalog.newFromMap')}</span></button>
        </CatalogMenu>
      )}
      {menu && (
        <CatalogMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          <button role="menuitem" onClick={() => { setMenu(null); void openLibraryMap(menu.mapFile); }}><Icon name="map" /><span>{t('mapCatalog.open')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); void newSceneOnMap(menu.mapFile); }}><Icon name="plus" /><span>{t('tabs.newScene')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'duplicate', source: menu.mapFile }); }}><Icon name="copy" /><span>{t('mapCatalog.duplicateMenu')}</span></button>
          <button role="menuitem" onClick={() => { setMenu(null); setDialog({ kind: 'move', mapFile: menu.mapFile }); }}><Icon name="folder" /><span>{t('mapCatalog.moveMenu')}</span></button>
          <button role="menuitem" className="danger" onClick={() => { setMenu(null); setDialog({ kind: 'trash', mapFile: menu.mapFile }); }}><Icon name="trash" /><span>{t('mapCatalog.trashMenu')}</span></button>
        </CatalogMenu>
      )}
      {dialog?.kind === 'built' && <NewBuiltMapDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'load' && <LoadMapDialog files={dialog.files} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'duplicate' && <DuplicateMapDialog source={dialog.source} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'move' && <MoveMapDialog mapFile={dialog.mapFile} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'trash' && <TrashMapDialog mapFile={dialog.mapFile} onClose={() => setDialog(null)} />}
    </div>
  );
}

/** A map's thumbnail (DC-152): its picture with what is built on it; made again when either changes. */
function useMapThumbnail(map: LibraryMap): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const pic = map.picture;
  useEffect(() => {
    let live = true;
    void mapThumbnailUrl(map).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
    // The map's files are its identity here: name and other fields do not change the picture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.resource, map.isVideo, map.size, map.mtimeMs, pic?.rel, pic?.size, pic?.mtimeMs]);
  return url;
}

/** A map's picture as a thumbnail; a map built without one shows the ground icon until it has its storey picture (DC-152). */
function MapThumb({ map }: { map: LibraryMap }) {
  const thumb = useMapThumbnail(map);
  return thumb ? <img src={thumb} alt="" draggable={false} /> : <Icon name={map.isVideo ? 'play' : map.resource ? 'map' : 'terrain'} />;
}

function MapCard({ map, selected, onMenu }: { map: LibraryMap; selected: boolean; onMenu: (x: number, y: number) => void }) {
  const { typeLabel } = useMapLabels();
  const { t } = useI18n();
  return (
    <li
      role="option"
      aria-selected={selected}
      tabIndex={0}
      className={`vault-card ${selected ? 'sel' : ''}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(MAP_DRAG, map.mapFile);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => pickMap(map.mapFile)}
      onDoubleClick={() => void openLibraryMap(map.mapFile)}
      onContextMenu={(e) => {
        e.preventDefault();
        selectCatalogMap(map.mapFile);
        onMenu(e.clientX, e.clientY);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') void openLibraryMap(map.mapFile);
        else if (e.key === ' ') {
          e.preventDefault();
          pickMap(map.mapFile);
        }
      }}
      title={`${map.name} · ${typeLabel(map.mapType)}`}
    >
      <div className="vault-thumb"><MapThumb map={map} /></div>
      <div className="vault-name">
        <Icon name={map.isVideo ? 'play' : 'map'} />
        <span>{map.name}</span>
        {/* A map built without a picture (DC-163) is its own, no copy. */}
        {map.copy && map.resource && <span className="vault-variants" title={t('mapCatalog.copyHint')}>{t('mapCatalog.copy')}</span>}
        {map.used && <span className="vault-variants" title={t('mapCatalog.used')}>{t('mapCatalog.usedShort')}</span>}
      </div>
    </li>
  );
}

/** A small menu at the pointer; a click elsewhere or Esc closes it. */
function CatalogMenu({ x, y, onClose, children }: { x: number; y: number; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const doc = ref.current?.ownerDocument ?? document;
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const id = setTimeout(() => doc.addEventListener('click', click), 0);
    doc.addEventListener('keydown', key);
    return () => { clearTimeout(id); doc.removeEventListener('click', click); doc.removeEventListener('keydown', key); };
  }, [onClose]);
  // Its first entry takes the focus, so the keyboard can go on from there.
  useEffect(() => ref.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus(), []);
  return <div ref={ref} className="menu tab-menu" role="menu" style={{ left: x, top: y }}>{children}</div>;
}

/**
 * The filter bar over the catalog (E-100): type, its subtype, biome and tags as choices, and a way
 * to drop them all; the Browser shows the same filters as lists.
 */
function FilterBar() {
  const { t } = useI18n();
  const maps = useStore((s) => s.libraryMaps);
  const filter = useStore((s) => s.mapFilter);
  const { typeLabel, biomeLabel } = useMapLabels();
  const [tagMenu, setTagMenu] = useState<{ x: number; y: number } | null>(null);
  const types = filter.types ?? [];
  const subtypes = useMemo(() => subtypesOf(maps, types), [maps, types]);
  const biomes = useMemo(() => countsOf(maps.map((m) => m.mapBiome)), [maps]);
  const tags = useMemo(() => countsOf(maps.flatMap((m) => m.tags)), [maps]);
  const chosenTags = filter.tags ?? [];
  const hasTag = (tag: string) => chosenTags.some((x) => x.toLowerCase() === tag.toLowerCase());
  const toggleTag = (tag: string) => setMapFilter({ tags: chosenTags.includes(tag) ? chosenTags.filter((x) => x !== tag) : [...chosenTags, tag] });
  const categoryLabel = useCategoryLabel();
  const categories = useMemo(() => mapCategories([]), [maps]);
  return (
    <div className="map-filter-bar" role="group" aria-label={t('mapCatalog.filters')}>
      <select aria-label={t('mapCatalog.category')} value={filter.category ?? ''} disabled={!categories.length} onChange={(e) => setMapFilter({ category: e.target.value || undefined })}>
        <option value="">{t('mapCatalog.allCategories')}</option>
        {categories.map((c) => <option key={c} value={c}>{c.split('/').map(categoryLabel).join(' / ')}</option>)}
      </select>
      <select aria-label={t('mapSettings.type')} value={types.length === 1 ? types[0] : types.length ? 'several' : ''} onChange={(e) => setMapFilter({ types: e.target.value ? [e.target.value as MapType] : [], subtype: undefined })}>
        <option value="">{t('mapCatalog.allTypes')}</option>
        {types.length > 1 && <option value="several" disabled>{t('mapCatalog.severalTypes')}</option>}
        {MAP_TYPES.map((m) => <option key={m} value={m}>{typeLabel(m)}</option>)}
      </select>
      <select aria-label={t('mapSettings.subtype')} value={filter.subtype ?? ''} disabled={!subtypes.length} onChange={(e) => setMapFilter({ subtype: e.target.value || undefined })}>
        <option value="">{t('mapCatalog.allSubtypes')}</option>
        {subtypes.map((s) => <option key={s.value} value={s.value}>{s.value} ({s.n})</option>)}
      </select>
      <select aria-label={t('mapSettings.biome')} value={filter.biome ?? ''} disabled={!biomes.length} onChange={(e) => setMapFilter({ biome: e.target.value || undefined })}>
        <option value="">{t('mapCatalog.allBiomes')}</option>
        {biomes.map((b) => <option key={b.value} value={b.value}>{biomeLabel(b.value)} ({b.n})</option>)}
      </select>
      <button className={`btn sm ${chosenTags.length ? 'on' : ''}`} disabled={!tags.length} aria-haspopup="menu" aria-expanded={!!tagMenu} onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setTagMenu(tagMenu ? null : { x: r.left, y: r.bottom + 4 });
      }}><Icon name="tag" />{chosenTags.length ? t('mapCatalog.tagsChosen', { n: chosenTags.length }) : t('props.tags')}<Icon name="chev" /></button>
      {filtered(filter) && <button className="btn sm" onClick={() => setMapFilter({ category: undefined, types: [], subtype: undefined, biome: undefined, tags: [], region: undefined, used: undefined })}><Icon name="close" />{t('mapCatalog.clearFilters')}</button>}
      {tagMenu && (
        <CatalogMenu x={tagMenu.x} y={tagMenu.y} onClose={() => setTagMenu(null)}>
          {tags.map((g) => (
            <button key={g.value} role="menuitemcheckbox" aria-checked={hasTag(g.value)} className={hasTag(g.value) ? 'on' : ''} onClick={() => toggleTag(chosenTags.find((x) => x.toLowerCase() === g.value.toLowerCase()) ?? g.value)}><Icon name={hasTag(g.value) ? 'check' : 'tag'} />{g.value} <span className="meta">{g.n}</span></button>
          ))}
        </CatalogMenu>
      )}
    </div>
  );
}

/** Which of the Browser's filter sections the DM folded (this device; only a convenience). */
const FOLDED_KEY = 'dc.mapCatalog.folded';

function readFolded(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** A section of the Browser's filters that folds away with a click on its title (remembered on this device). */
function FoldSec({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(() => !readFolded().includes(id));
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const rest = readFolded().filter((x) => x !== id);
      localStorage.setItem(FOLDED_KEY, JSON.stringify(next ? rest : [...rest, id]));
    } catch {
      // Not remembered: it still folds for now.
    }
  };
  return (
    <>
      <button className="sec sec-fold" aria-expanded={open} title={t(open ? 'mapCatalog.collapse' : 'mapCatalog.expand', { name: title })} onClick={toggle}>
        <Icon name="chev" />{title}
      </button>
      {open && children}
    </>
  );
}

/** The catalog's filters in the Browser: type, subtype, biome, tags, landscape, use in the open campaign. */
export function MapCatalogBrowser() {
  const { t } = useI18n();
  const maps = useStore((s) => s.libraryMaps);
  const filter = useStore((s) => s.mapFilter);
  const campaign = useStore((s) => s.campaign);
  const { typeLabel, biomeLabel } = useMapLabels();
  const types = filter.types ?? [];
  const tags = useMemo(() => countsOf(maps.flatMap((m) => m.tags)), [maps]);
  const subtypes = useMemo(() => subtypesOf(maps, types), [maps, types]);
  const biomes = useMemo(() => countsOf(maps.map((m) => m.mapBiome)), [maps]);
  const chosenTags = filter.tags ?? [];
  const hasTag = (tag: string) => chosenTags.some((x) => x.toLowerCase() === tag.toLowerCase());
  const regions = useMemo(() => countsOf(maps.map((m) => m.region)), [maps]);
  const toggleType = (m: MapType) => setMapFilter({ types: types.includes(m) ? types.filter((x) => x !== m) : [...types, m], subtype: undefined });
  const categoryLabel = useCategoryLabel();
  const categories = useMemo(() => mapCategories([]), [maps]);
  const [dropOn, setDropOn] = useState<string | null>(null);
  // A category: a click filters by it, a map card dropped on it moves there (E-107).
  const categoryNode = (c: string, depth: number, label: string, n: number) => (
    <li key={c || '.'}>
      <button
        className={`tn ${(filter.category ?? '') === c && (c || filter.category) ? 'sel' : ''} ${dropOn === c ? 'drop' : ''}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        aria-pressed={(filter.category ?? '') === c}
        onClick={() => setMapFilter({ category: c || undefined })}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(MAP_DRAG)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          setDropOn(c);
        }}
        onDragLeave={() => setDropOn(null)}
        onDrop={(e) => {
          setDropOn(null);
          const file = e.dataTransfer.getData(MAP_DRAG);
          if (!file) return;
          e.preventDefault();
          void moveLibraryMap(file, c);
        }}
      >
        <Icon name="folder" /><span className="nm">{label}</span><span className="meta">{n}</span>
      </button>
    </li>
  );
  return (
    <div className="panel-body vault-browser">
      <FoldSec id="categories" title={t('mapCatalog.category')}>
      <ul className="tree">
        {categoryNode('', 0, t('mapCatalog.allCategories'), maps.length)}
        {categories.map((c) => categoryNode(c, c.split('/').length, categoryLabel(c.split('/').pop()!), maps.filter((m) => m.category === c || m.category.startsWith(`${c}/`)).length))}
      </ul>
      </FoldSec>
      <FoldSec id="types" title={t('mapCatalog.types')}>
      <ul className="tree">
        <li>
          <button className={`tn ${types.length === 0 && !filter.used ? 'sel' : ''}`} onClick={() => setMapFilter({ types: [], subtype: undefined, used: undefined })}>
            <Icon name="archive" /><span className="nm">{t('vault.all')}</span><span className="meta">{maps.length}</span>
          </button>
        </li>
        {MAP_TYPES.map((m) => (
          <li key={m}>
            <button className={`tn ${types.includes(m) ? 'sel' : ''}`} aria-pressed={types.includes(m)} onClick={() => toggleType(m)}>
              <Icon name="map" /><span className="nm">{typeLabel(m)}</span><span className="meta">{maps.filter((x) => x.mapType === m).length}</span>
            </button>
          </li>
        ))}
      </ul>
      </FoldSec>
      {campaign && (
        <FoldSec id="use" title={t('mapCatalog.use')}>
          <div className="chips">
            {(['used', 'unused'] as const).map((u) => (
              <button key={u} className={`chip ${filter.used === u ? 'on' : ''}`} aria-pressed={filter.used === u} onClick={() => setMapFilter({ used: filter.used === u ? undefined : u })}>
                {t(u === 'used' ? 'mapCatalog.used' : 'mapCatalog.unused')} <span className="meta">{maps.filter((x) => x.used === (u === 'used')).length}</span>
              </button>
            ))}
          </div>
        </FoldSec>
      )}
      {subtypes.length > 0 && (
        <FoldSec id="subtypes" title={t('mapCatalog.subtypes')}>
          <div className="chips">
            {subtypes.map((r) => (
              <button key={r.value} className={`chip ${filter.subtype === r.value ? 'on' : ''}`} aria-pressed={filter.subtype === r.value} onClick={() => setMapFilter({ subtype: filter.subtype === r.value ? undefined : r.value })}>{r.value} <span className="meta">{r.n}</span></button>
            ))}
          </div>
        </FoldSec>
      )}
      {biomes.length > 0 && (
        <FoldSec id="biomes" title={t('mapCatalog.biomes')}>
          <div className="chips">
            {biomes.map((b) => (
              <button key={b.value} className={`chip ${filter.biome === b.value ? 'on' : ''}`} aria-pressed={filter.biome === b.value} onClick={() => setMapFilter({ biome: filter.biome === b.value ? undefined : b.value })}>{biomeLabel(b.value)} <span className="meta">{b.n}</span></button>
            ))}
          </div>
        </FoldSec>
      )}
      {regions.length > 0 && (
        <FoldSec id="regions" title={t('mapCatalog.regions')}>
          <div className="chips">
            {regions.map((r) => (
              <button key={r.value} className={`chip ${filter.region === r.value ? 'on' : ''}`} aria-pressed={filter.region === r.value} onClick={() => setMapFilter({ region: filter.region === r.value ? undefined : r.value })}>{r.value} <span className="meta">{r.n}</span></button>
            ))}
          </div>
        </FoldSec>
      )}
      {tags.length > 0 && (
        <FoldSec id="tags" title={t('props.tags')}>
          <div className="chips">
            {tags.map((g) => (
              <button key={g.value} className={`chip ${hasTag(g.value) ? 'on' : ''}`} aria-pressed={hasTag(g.value)} onClick={() => setMapFilter({ tags: hasTag(g.value) ? chosenTags.filter((x) => x.toLowerCase() !== g.value.toLowerCase()) : [...chosenTags, g.value] })}>{g.value} <span className="meta">{g.n}</span></button>
            ))}
          </div>
        </FoldSec>
      )}
    </div>
  );
}

/** The picked map: its facts (name, type, tags changed here unless it is open), edit, its scenes, a new scene, trash. */
export function MapDetails() {
  const { t } = useI18n();
  const { typeLabel, biomeLabel, biomeOf, biomeChoices } = useMapLabels();
  const categoryLabel = useCategoryLabel();
  const mapFile = useStore((s) => s.mapSelected);
  const library = useStore((s) => s.libraryMaps);
  const map = useStore((s) => s.libraryMaps.find((m) => m.mapFile === s.mapSelected));
  const scenes = useStore((s) => (s.mapSelected ? s.mapScenes[s.mapSelected] ?? [] : []));
  const campaign = useStore((s) => s.campaign);
  useStore((s) => s.tabs);
  const [usage, setUsage] = useState<MapUsage[] | null>(null);
  const [dialog, setDialog] = useState<CatalogDialog>(null);
  useEffect(() => {
    setDialog(null);
    setUsage(null);
    if (mapFile) void mapUsage(mapFile).then(setUsage);
  }, [mapFile]);
  if (!map || !mapFile) return <div className="panel-body hint">{t('mapCatalog.noSelection')}</div>;
  const open = mapIsOpen(mapFile);
  const blocked = usage ? trashBlocked(map, usage) : null;
  const editable = !open;
  const others = usage ? usage.length - scenes.length : 0;
  return (
    <div className="panel-body vault-props">
      <div className="sec">{t('panel.map')}</div>
      <MapPreview map={map} />
      <DetailText label={t('props.name')} value={map.name} disabled={!editable} onCommit={(v) => v.trim() && void updateLibraryMap(mapFile, { name: v.trim() })} />
      <div className="row">
        <label htmlFor="mc-type">{t('mapSettings.type')}</label>
        <select id="mc-type" value={map.mapType} disabled={!editable} onChange={(e) => void updateLibraryMap(mapFile, { mapType: e.target.value as MapType })}>
          {MAP_TYPES.map((m) => <option key={m} value={m}>{typeLabel(m)}</option>)}
        </select>
      </div>
      <DetailText label={t('mapCatalog.subtype')} value={map.subtype} disabled={!editable} maxLength={80} list={[...new Set(library.filter((m) => m.mapType === map.mapType && m.subtype).map((m) => m.subtype))]} onCommit={(v) => void updateLibraryMap(mapFile, { subtype: v.trim() })} />
      <DetailText label={t('mapCatalog.biome')} value={biomeLabel(map.mapBiome)} disabled={!editable} maxLength={80} list={biomeChoices(library.map((m) => m.mapBiome)).map(biomeLabel)} onCommit={(v) => void updateLibraryMap(mapFile, { mapBiome: biomeOf(v) })} />
      <DetailText label={t('props.tags')} value={map.tags.join(', ')} disabled={!editable} onCommit={(v) => void updateLibraryMap(mapFile, { tags: [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))] })} />
      {map.region && <div className="row"><label>{t('mapCatalog.region')}</label><span>{map.region}</span></div>}
      <div className="row"><label>{t('mapCatalog.category')}</label><span>{map.category ? map.category.split('/').map(categoryLabel).join(' / ') : t('mapCatalog.noCategoryShort')}</span></div>
      <div className="row"><label>{t('props.file')}</label><span className="mono hint" title={map.resource || map.mapFile}>{(map.resource || map.mapFile).replace(/^library\//, '')}</span></div>
      {map.copy && map.resource && <div className="row"><label>{t('mapCatalog.copy')}</label><span className="mono hint" title={map.mapFile}>{map.mapFile.replace(/^library\//, '')}</span></div>}
      {map.widthPx !== null && <div className="row"><label>{t('mapCatalog.size')}</label><span>{map.widthPx} × {map.heightPx} px</span></div>}
      {map.cellPx !== null && <div className="row"><label>{t('mapCatalog.grid')}</label><span>{Number(map.cellPx.toFixed(1))} px · {map.feetPerCell} ft</span></div>}
      {open && <p className="hint">{t('mapCatalog.openHint')}</p>}
      <button className="btn sm pri" onClick={() => void openLibraryMap(mapFile)}><Icon name="map" />{t('mapCatalog.edit')}</button>
      {campaign && (
        <>
          <div className="sec">{t('mapCatalog.scenes')}</div>
          {scenes.length === 0 ? <p className="hint">{t('mapCatalog.noScenes')}</p> : (
            <ul className="tree">
              {scenes.map((s) => (
                <li key={s.path}><button className="tn" onClick={() => void switchScene(s.path)}><Icon name="flag" /><span className="nm">{s.name}</span></button></li>
              ))}
            </ul>
          )}
          {others > 0 && <p className="hint">{t('mapCatalog.otherCampaigns', { n: others })}</p>}
          <button className="btn sm" onClick={() => void newSceneOnMap(mapFile)}><Icon name="plus" />{t('tabs.newScene')}</button>
        </>
      )}
      <div className="sec">{t('mapCatalog.manage')}</div>
      <button className="btn sm" onClick={() => setDialog({ kind: 'duplicate', source: mapFile })}><Icon name="copy" />{t('mapCatalog.duplicateMenu')}</button>
      <button className="btn sm" disabled={open} title={open ? t('mapCatalog.openHint') : undefined} onClick={() => setDialog({ kind: 'move', mapFile })}><Icon name="folder" />{t('mapCatalog.moveMenu')}</button>
      {blocked && <p className="hint">{t(blocked === 'copyUsed' ? 'mapCatalog.copyUsed' : 'mapCatalog.pictureShared')}</p>}
      <button className="btn sm danger" disabled={open || !!blocked} title={open ? t('mapCatalog.openHint') : undefined} onClick={() => setDialog({ kind: 'trash', mapFile })}><Icon name="trash" />{t('mapCatalog.trashMenu')}</button>
      {dialog?.kind === 'duplicate' && <DuplicateMapDialog source={dialog.source} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'move' && <MoveMapDialog mapFile={dialog.mapFile} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'trash' && <TrashMapDialog mapFile={dialog.mapFile} onClose={() => setDialog(null)} />}
    </div>
  );
}

function MapPreview({ map }: { map: LibraryMap }) {
  const thumb = useMapThumbnail(map);
  return thumb ? <img className="map-catalog-preview" src={thumb} alt="" /> : null;
}

/** A text field saved on Enter or when leaving it; `list`: values to suggest. */
function DetailText({ label, value, disabled, list, maxLength, onCommit }: { label: string; value: string; disabled: boolean; list?: readonly string[]; maxLength?: number; onCommit: (v: string) => void }) {
  const listId = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft !== value && onCommit(draft);
  return (
    <div className="row"><label>{label}</label>
      <input value={draft} disabled={disabled} aria-label={label} maxLength={maxLength} list={list ? listId : undefined} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
      {list && <datalist id={listId}>{list.map((v) => <option key={v} value={v} />)}</datalist>}
    </div>
  );
}
