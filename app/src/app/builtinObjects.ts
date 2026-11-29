/**
 * The built-in objects (E-94, DM 2026-11-29): the pictures the rules scatter, placeable by hand
 * like library assets, as `builtin:object/<id>`. What placements need of them (name, size, URL of
 * the shipped picture) – always known, without the library.
 */
import { BUILTIN_OBJECT, objectGroupOf, OBJECT_GROUPS, SCATTER_ASSETS } from '../core/build/rules/assets';
import type { MessageKey } from '../i18n/en';
import { resolveLocale, translate } from '../i18n/i18n';
import type { AssetInfo } from './store';

const files = import.meta.glob('../render/build/textures/scatter-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** The picture of built-in object `id`. */
export function builtinObjectUrl(id: string): string | null {
  return files[`../render/build/textures/scatter-${id}.webp`] ?? null;
}

/** The refs of all built-in objects. */
export const BUILTIN_OBJECTS: readonly string[] = SCATTER_ASSETS.map((a) => `${BUILTIN_OBJECT}${a.id}`);

/** The built-in objects as the picker offers them: one entry per group (its variants) or object. */
export const BUILTIN_OBJECT_ENTRIES: readonly { readonly key: string; readonly name: MessageKey; readonly variants: readonly string[] }[] = (() => {
  const seen = new Set<string>();
  const out: { key: string; name: MessageKey; variants: string[] }[] = [];
  for (const a of SCATTER_ASSETS) {
    const g = objectGroupOf(a.id);
    if (g) {
      if (seen.has(g)) continue;
      seen.add(g);
      out.push({ key: g, name: `objectGroup.${g}` as MessageKey, variants: OBJECT_GROUPS[g]!.map((id) => `${BUILTIN_OBJECT}${id}`) });
    } else out.push({ key: a.id, name: `object.${a.id}` as MessageKey, variants: [`${BUILTIN_OBJECT}${a.id}`] });
  }
  return out;
})();

/** The message key of a built-in object's name. */
export function builtinObjectName(ref: string): MessageKey {
  return `object.${ref.slice(BUILTIN_OBJECT.length)}` as MessageKey;
}

/** What placements need of every built-in object. */
export function builtinObjectInfo(): Record<string, AssetInfo> {
  const locale = resolveLocale('system');
  return Object.fromEntries(
    SCATTER_ASSETS.map((a) => {
      const ref = `${BUILTIN_OBJECT}${a.id}`;
      return [ref, { name: translate(locale, builtinObjectName(ref)), kind: 'prop', video: false, url: builtinObjectUrl(a.id), sizeCells: { w: a.cells, h: a.cells }, ...(a.canopy ? { canopy: true } : {}), ...(objectGroupOf(a.id) ? { group: `builtin:group/${objectGroupOf(a.id)}` } : {}) } satisfies AssetInfo];
    }),
  );
}
