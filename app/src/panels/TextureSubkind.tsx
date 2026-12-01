/**
 * The subkind filter of a tool's textures (E-106 §4.4, DC-173): the subkinds its textures have – the
 * suggested ones translated, own ones as they are named – or all of them.
 */
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { TEXTURE_SUBKINDS, type PackEntry, type TextureKind } from '../core/packs';

export function SubkindSelect({ art, entries, value, onChange }: { art: TextureKind; entries: readonly PackEntry[]; value: string; onChange: (subkind: string) => void }) {
  const { t } = useI18n();
  const known: readonly string[] = TEXTURE_SUBKINDS[art];
  const present = [...new Set(entries.filter((e) => e.art === art && e.subkind).map((e) => e.subkind!))];
  // The suggested ones in their order, then own ones by name.
  const subkinds = [...known.filter((k) => present.includes(k)), ...present.filter((k) => !known.includes(k)).sort()];
  if (!subkinds.length) return null;
  const label = (k: string) => (known.includes(k) ? t(`texSub.${k}` as MessageKey) : k);
  return (
    <select aria-label={t('texSub.label')} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('texSub.all')}</option>
      {subkinds.map((k) => <option key={k} value={k}>{label(k)}</option>)}
    </select>
  );
}
