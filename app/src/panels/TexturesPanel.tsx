/**
 * The texture window (DC-176, E-110; it replaces the panel "Texturen"): all textures of the library,
 * searched and filtered by kind, subkind and pack, as tiles of a size to choose; the favourites and those
 * chosen last on top. A texture field (a tool's, the Properties') opens it on its kind; a click puts the
 * texture into the field asked last, and the window stays open. Packs are added and removed here, and a
 * picture's kind is changed with the right mouse button.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PACK_ARTS, TEXTURE_KINDS, type PackArt, type PackEntry, type TextureKind } from '../core/packs';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon } from '../ui/Icon';
import { state, useStore } from '../app/store';
import { dock } from '../app/docking';
import { addPack, removePack, setTextureArt, textureUrl } from '../app/textureLibrary';
import { SubkindSelect } from './TextureSubkind';
import { forgetTextureTarget, libraryTextures, loadLibrarySettings, pickTexture, setFavouriteTexture } from '../app/textureChoice';

/** More tiles than this are not drawn at once: narrowing the search shows the rest. */
const MAX_SHOWN = 240;

export const artLabel = (art: PackArt): MessageKey => `textureArt.${art}` as MessageKey;

export function TexturesPanel() {
  const { t } = useI18n();
  const lib = useStore((s) => s.textures);
  const hasRoot = useStore((s) => !!s.root?.root);
  const target = useStore((s) => s.textureTarget);
  // The favourites and those chosen last, once read.
  useStore(() => libraryTextures());
  const { favourites, recent } = libraryTextures();
  const [query, setQuery] = useState('');
  const [art, setArt] = useState<TextureKind | null>(null);
  const [subkind, setSubkind] = useState('');
  const [pack, setPack] = useState('');
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const [tile, setTile] = useState(96);
  const [recentOpen, setRecentOpen] = useState(true);
  const [menu, setMenu] = useState<{ entry: PackEntry; x: number; y: number } | null>(null);
  useEffect(() => void loadLibrarySettings(), [hasRoot]);
  // A field asking: its kind (another field, another kind: the filters start afresh).
  useEffect(() => {
    if (!target) return;
    setArt(target.art);
    setSubkind(target.subkind && lib.entries.some((e) => e.art === target.art && e.subkind === target.subkind) ? target.subkind : '');
  }, [target?.key, target?.art]);
  // A pack removed or gone: its filter goes too.
  useEffect(() => {
    if (pack && !lib.packs.some((p) => p.name === pack && p.present)) setPack('');
  }, [pack, lib.packs]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const fav = new Set(favourites);
    return lib.entries.filter((e) => (!art || e.art === art) && (!subkind || e.subkind === subkind) && (!pack || (e.pack || '') === pack) && (!onlyFavourites || fav.has(e.ref)) && (!q || e.path.toLowerCase().includes(q)));
  }, [lib.entries, query, art, subkind, pack, onlyFavourites, favourites]);
  const lately = useMemo(() => recent.flatMap((ref) => lib.entries.find((e) => e.ref === ref && (!art || e.art === art)) ?? []).slice(0, 12), [recent, lib.entries, art]);
  if (!hasRoot) return <div className="panel-body"><p className="hint">{t('textures.noRoot')}</p></div>;
  const favourite = new Set(favourites);
  const tileProps = (e: PackEntry) => ({
    entry: e,
    chosen: target?.value === e.ref,
    favourite: favourite.has(e.ref),
    onMenu: (x: number, y: number) => setMenu({ entry: e, x, y }),
  });
  return (
    <div className="panel-body textures-panel" style={{ ['--tile' as string]: `${tile}px` }}>
      <div className="texture-top">
        <input type="search" value={query} placeholder={t('textures.search')} aria-label={t('textures.search')} onChange={(e) => setQuery(e.target.value)} />
        <span className="hint">{lib.loading ? t('textures.loading') : t('textures.countOf', { n: shown.length, all: lib.entries.length })}</span>
        <Icon name="grid" />
        <input type="range" min={56} max={200} step={8} value={tile} aria-label={t('textures.tileSize')} title={t('textures.tileSize')} onChange={(e) => setTile(Number(e.target.value))} />
      </div>
      {target && (
        <div className="texture-target" role="status">
          <span>{t('textures.for', { what: t(target.label) })}</span>
          {target.none && <button type="button" className={`btn sm ${target.value === null ? 'pri' : ''}`} onClick={() => pickTexture(null)}>{t(target.none)}</button>}
        </div>
      )}
      <div className="texture-filters" role="group" aria-label={t('textures.filters')}>
        <select aria-label={t('textures.kind')} value={art ?? ''} onChange={(e) => { setArt((e.target.value || null) as TextureKind | null); setSubkind(''); }}>
          <option value="">{t('textures.allKinds')}</option>
          {TEXTURE_KINDS.map((k) => <option key={k} value={k}>{t(artLabel(k))}</option>)}
        </select>
        {art && <SubkindSelect art={art} entries={lib.entries} value={subkind} onChange={setSubkind} />}
        <select aria-label={t('textures.packs')} value={pack} onChange={(e) => setPack(e.target.value)}>
          <option value="">{t('textures.allPacks')}</option>
          {lib.packs.filter((p) => p.present).map((p) => <option key={p.dir} value={p.name}>{p.name || t('textures.own')}</option>)}
        </select>
        <button type="button" className={`btn sm ${onlyFavourites ? 'pri' : ''}`} aria-pressed={onlyFavourites} onClick={() => setOnlyFavourites(!onlyFavourites)}><Icon name="star" />{t('textures.favourites')}</button>
      </div>
      <details className="texture-packs-box">
        <summary>{t('textures.packs')}</summary>
        <div className="chips texture-packs">
          {lib.packs.map((p) => (
            <span key={p.dir} className={`chip ${p.present ? '' : 'missing'}`} title={p.present ? p.dir : t('textures.packMissing', { dir: p.dir })}>
              <span>{p.name}</span>
              {p.external && (
                <button className="chip-x" title={t('textures.removePack')} aria-label={t('textures.removePackOf', { pack: p.name })} onClick={() => void removePack(p.dir)}><Icon name="close" /></button>
              )}
            </span>
          ))}
          <button className="chip add" onClick={() => void addPack()}><Icon name="plus" />{t('textures.addPack')}</button>
        </div>
      </details>
      {/* Chosen lately: on top, folded away at will, set off from the rest by a line (DM 2026-12-02). */}
      {lately.length > 0 && !query && !onlyFavourites && (
        <details className="texture-recent" open={recentOpen} onToggle={(e) => setRecentOpen(e.currentTarget.open)}>
          <summary>{t('textures.recent')} <span className="meta">{lately.length}</span></summary>
          <ul className="picker-grid texture-grid" aria-label={t('textures.recent')}>
            {lately.map((e) => <TextureTile key={`r:${e.ref}`} {...tileProps(e)} />)}
          </ul>
        </details>
      )}
      <ul className="picker-grid texture-grid" aria-label={t('textures.all')}>
        {shown.slice(0, MAX_SHOWN).map((e) => <TextureTile key={e.ref} {...tileProps(e)} />)}
      </ul>
      {shown.length > MAX_SHOWN && <p className="hint">{t('textures.more', { n: shown.length - MAX_SHOWN })}</p>}
      {!target && <p className="hint">{t('textures.noTarget')}</p>}
      {/* Confirm (DM 2026-12-02): what was clicked is in the field already; the window closes. */}
      <div className="texture-footer">
        <button type="button" className="btn pri" onClick={confirmTextures}><Icon name="check" />{t('textures.confirm')}</button>
      </div>
      {menu && <ArtMenu entry={menu.entry} at={menu} favourite={favourite.has(menu.entry.ref)} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** "Bestätigen": the field asking is done with, and the window closes. */
function confirmTextures(): void {
  const key = state.textureTarget?.key;
  if (key) forgetTextureTarget(key);
  dock.hide('textures');
}

/** A texture: a click puts it into the field asking; the star makes it a favourite. */
function TextureTile({ entry: e, chosen, favourite, onMenu }: { entry: PackEntry; chosen: boolean; favourite: boolean; onMenu: (x: number, y: number) => void }) {
  const { t } = useI18n();
  const url = textureUrl(e);
  return (
    <li className={`picker-tile texture-tile ${chosen ? 'on' : ''}`} title={`${e.pack || t('textures.own')} · ${e.path}`}>
      <button type="button" className="texture-pick" aria-pressed={chosen} aria-label={e.name} onClick={() => pickTexture(e.ref)}
        onContextMenu={(ev) => { ev.preventDefault(); onMenu(ev.clientX, ev.clientY); }}
        onKeyDown={(ev) => { if (ev.key === 'ContextMenu' || (ev.shiftKey && ev.key === 'F10')) { ev.preventDefault(); const r = ev.currentTarget.getBoundingClientRect(); onMenu(r.left, r.bottom); } }}>
        <div className="vault-thumb">{url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <Icon name="grid" />}</div>
        <span>{e.name}</span>
      </button>
      <button type="button" className={`texture-fav ${favourite ? 'on' : ''}`} aria-pressed={favourite} title={t(favourite ? 'textures.unfavourite' : 'textures.favourite')} aria-label={`${t(favourite ? 'textures.unfavourite' : 'textures.favourite')}: ${e.name}`} onClick={() => setFavouriteTexture(e.ref, !favourite)}><Icon name="star" /></button>
    </li>
  );
}

/** "Art ändern": the kinds, and "Asset" (it leaves the texture library); a favourite or not. */
function ArtMenu({ entry, at, favourite, onClose }: { entry: PackEntry; at: { x: number; y: number }; favourite: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [pos, setPos] = useState({ left: at.x, top: at.y });
  // Inside the window the panel is shown in (it may float in a small one of its own).
  useLayoutEffect(() => {
    const el = ref.current;
    const view = el?.ownerDocument.defaultView;
    if (!el || !view) return;
    setPos({ left: Math.max(8, Math.min(at.x, view.innerWidth - el.offsetWidth - 8)), top: Math.max(8, Math.min(at.y, view.innerHeight - el.offsetHeight - 8)) });
  }, [at.x, at.y]);
  useEffect(() => {
    // The panel may float in its own window: listen in the menu's document.
    const doc = ref.current?.ownerDocument ?? document;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) closeRef.current(); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    const id = setTimeout(() => doc.addEventListener('mousedown', close), 0);
    doc.addEventListener('keydown', esc);
    ref.current?.querySelector('button')?.focus();
    return () => { clearTimeout(id); doc.removeEventListener('mousedown', close); doc.removeEventListener('keydown', esc); };
  }, []);
  return (
    <div ref={ref} className="menu" role="menu" aria-label={t('textures.changeKind')} style={pos}>
      <button role="menuitem" onClick={() => { setFavouriteTexture(entry.ref, !favourite); onClose(); }}><Icon name="star" /><span>{t(favourite ? 'textures.unfavourite' : 'textures.favourite')}</span></button>
      {/* The DM's own textures (DC-173) take their kind from their folder: no kind to change. */}
      {entry.pack && (
        <>
          <div className="mh">{t('textures.changeKind')}</div>
          {PACK_ARTS.map((a) => (
            <button key={a} role="menuitemradio" aria-checked={entry.art === a} className={entry.art === a ? 'on' : ''} onClick={() => { void setTextureArt(entry, a); onClose(); }}>
              <span>{t(artLabel(a))}</span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
