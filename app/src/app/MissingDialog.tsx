/**
 * What the open map or scene refers to and the library lacks (E-107, DC-170 b): listed once it
 * opened. Each entry is assigned anew from the library – a map, another map's picture, an asset, a
 * sound, a texture – and every reference to it follows; "Später" leaves the placeholders. A scene whose map is
 * gone opens once its map is assigned.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { reassignSceneMap } from './campaign';
import { refreshLibraryMaps } from './library';
import { assignMissing, closeMissing, type Missing } from './missing';
import { useStore } from './store';
import { refreshVault } from './vault';
import './start.css';

/** What may take a missing thing's place: things of the library of its kind, as value and label. */
function useCandidates(kind: Missing['kind']): { value: string; label: string }[] {
  const maps = useStore((s) => s.libraryMaps);
  const items = useStore((s) => s.vault.items);
  const textures = useStore((s) => s.textures.entries);
  if (kind === 'map') return maps.map((m) => ({ value: m.mapFile, label: m.name }));
  // A texture of the DM's own: another of theirs (DC-173).
  if (kind === 'texture') return textures.filter((e) => !e.pack).map((e) => ({ value: e.ref, label: `${e.name} · ${e.path.replace(/^library\//, '')}` }));
  if (kind === 'picture') return maps.filter((m) => m.resource && !m.copy).map((m) => ({ value: m.resource, label: m.name }));
  const sound = kind === 'sound';
  return items.filter((i) => (i.asset.assetKind === 'sound') === sound).map((i) => ({ value: i.relPath, label: `${i.asset.name} · ${i.relPath.replace(/^library\//, '')}` }));
}

function MissingRow({ m, scene }: { m: Missing; scene: string | null }) {
  const { t } = useI18n();
  const options = useCandidates(m.kind);
  const [to, setTo] = useState('');
  const name = m.kind === 'map' || m.kind === 'picture' ? m.path.split('/').slice(-2, -1)[0]! : m.path.split('/').pop()!;
  return (
    <li>
      <div className="rescue-row">
        <span className="rescue-file" title={m.path}>
          <b>{name}</b>
          <span>{t(`missing.kind.${m.kind}` as MessageKey)} · {m.path.replace(/^library\//, '')}</span>
        </span>
        <select aria-label={t('missing.assign')} value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">{t('missing.choose')}</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button type="button" className="btn pri" disabled={!to} onClick={() => (scene ? void reassignSceneMap(scene, to) : assignMissing(m.path, to))}>{t('missing.assign')}</button>
      </div>
    </li>
  );
}

export function MissingDialog() {
  const { t } = useI18n();
  const ask = useStore((s) => s.missing);
  const open = !!ask;
  // What can be assigned: the library's maps and assets, read when the dialog opens.
  useEffect(() => {
    if (!open) return;
    void refreshLibraryMaps();
    void refreshVault();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && closeMissing();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  if (!ask) return null;
  return (
    <div className="start-modal" role="presentation">
      <div className="start-dialog rescue-dialog" role="dialog" aria-modal="true" aria-labelledby="missing-title" aria-describedby="missing-text">
        <h2 id="missing-title">{t('missing.title')}</h2>
        <p id="missing-text" className="start-lead">{t(ask.scene ? 'missing.introMap' : 'missing.intro')}</p>
        <ul className="rescue-list">
          {ask.items.map((m) => <MissingRow key={m.path} m={m} scene={ask.scene} />)}
        </ul>
        <div className="start-buttons">
          <button type="button" className="btn" onClick={closeMissing}>{t('missing.later')}</button>
        </div>
      </div>
    </div>
  );
}
