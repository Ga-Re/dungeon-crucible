/**
 * Panel "Texturen" (E-102, DC-144): the texture library – packs with "Paket hinzufügen", search, a
 * filter by kind and by pack, the textures as tiles; right click changes a picture's kind. Choosing
 * textures for drawing is the tools' panels' (DC-145 ff.).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PACK_ARTS, TEXTURE_KINDS, type PackArt, type PackEntry, type TextureKind } from '../core/packs';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon } from '../ui/Icon';
import { useStore } from '../app/store';
import { addPack, removePack, setTextureArt, textureUrl } from '../app/textureLibrary';

/** More tiles than this are not drawn at once: narrowing the search shows the rest. */
const MAX_SHOWN = 240;

export const artLabel = (art: PackArt): MessageKey => `textureArt.${art}` as MessageKey;

export function TexturesPanel() {
  const { t } = useI18n();
  const lib = useStore((s) => s.textures);
  const hasRoot = useStore((s) => !!s.root?.root);
  const [query, setQuery] = useState('');
  const [art, setArt] = useState<TextureKind | null>(null);
  const [pack, setPack] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ entry: PackEntry; x: number; y: number } | null>(null);
  // A pack removed or gone: its filter goes too.
  useEffect(() => {
    if (pack && !lib.packs.some((p) => p.name === pack && p.present)) setPack(null);
  }, [pack, lib.packs]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lib.entries.filter((e) => (!art || e.art === art) && (!pack || e.pack === pack) && (!q || e.path.toLowerCase().includes(q)));
  }, [lib.entries, query, art, pack]);
  if (!hasRoot) return <div className="panel-body"><p className="hint">{t('textures.noRoot')}</p></div>;
  return (
    <div className="panel-body textures-panel">
      <div className="sec">{t('textures.packs')}</div>
      <div className="chips texture-packs">
        <button className={`chip ${pack === null ? 'on' : ''}`} aria-pressed={pack === null} onClick={() => setPack(null)}>{t('textures.allPacks')}</button>
        {lib.packs.map((p) => (
          <span key={p.dir} className={`chip ${pack === p.name ? 'on' : ''} ${p.present ? '' : 'missing'}`} title={p.present ? p.dir : t('textures.packMissing', { dir: p.dir })}>
            <button aria-pressed={pack === p.name} disabled={!p.present} onClick={() => setPack(pack === p.name ? null : p.name)}>{p.name}</button>
            {p.external && (
              <button className="chip-x" title={t('textures.removePack')} aria-label={t('textures.removePackOf', { pack: p.name })} onClick={() => void removePack(p.dir)}><Icon name="close" /></button>
            )}
          </span>
        ))}
        <button className="chip add" onClick={() => void addPack()}><Icon name="plus" />{t('textures.addPack')}</button>
      </div>
      <div className="library-tools">
        <input type="search" value={query} placeholder={t('textures.search')} aria-label={t('textures.search')} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="chips picker-kinds" role="group" aria-label={t('textures.kind')}>
        <button className={`chip ${art === null ? 'on' : ''}`} aria-pressed={art === null} onClick={() => setArt(null)}>{t('textures.allKinds')}</button>
        {TEXTURE_KINDS.map((k) => <button key={k} className={`chip ${art === k ? 'on' : ''}`} aria-pressed={art === k} onClick={() => setArt(art === k ? null : k)}>{t(artLabel(k))}</button>)}
      </div>
      <p className="hint">{lib.loading ? t('textures.loading') : t('textures.count', { n: shown.length })}</p>
      <ul className="picker-grid">
        {shown.slice(0, MAX_SHOWN).map((e) => {
          const url = textureUrl(e);
          return (
          // The DM's own textures (DC-173) take their kind from their folder: no menu to change it.
          <li key={e.ref} className="picker-tile texture-tile" title={`${e.pack || t('textures.own')} · ${e.path}`} tabIndex={0}
            onContextMenu={(ev) => { ev.preventDefault(); if (e.pack) setMenu({ entry: e, x: ev.clientX, y: ev.clientY }); }}
            onKeyDown={(ev) => { if (e.pack && (ev.key === 'ContextMenu' || (ev.shiftKey && ev.key === 'F10'))) { ev.preventDefault(); const r = ev.currentTarget.getBoundingClientRect(); setMenu({ entry: e, x: r.left, y: r.bottom }); } }}>
            <div className="vault-thumb">{url ? <img src={url} alt="" loading="lazy" draggable={false} /> : <Icon name="grid" />}</div>
            <span>{e.name}</span>
          </li>
          );
        })}
      </ul>
      {shown.length > MAX_SHOWN && <p className="hint">{t('textures.more', { n: shown.length - MAX_SHOWN })}</p>}
      {menu && <ArtMenu entry={menu.entry} at={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** "Art ändern": the kinds, and "Asset" (it leaves the texture library). */
function ArtMenu({ entry, at, onClose }: { entry: PackEntry; at: { x: number; y: number }; onClose: () => void }) {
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
      <div className="mh">{t('textures.changeKind')}</div>
      {PACK_ARTS.map((a) => (
        <button key={a} role="menuitemradio" aria-checked={entry.art === a} className={entry.art === a ? 'on' : ''} onClick={() => { void setTextureArt(entry, a); onClose(); }}>
          <span>{t(artLabel(a))}</span>
        </button>
      ))}
    </div>
  );
}
