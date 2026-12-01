/**
 * The built-in texture pack "Grundset" (E-102, DC-153): the project's own textures, by kind and
 * subkind (`<kind>/<subkind>/<name>.webp`, E-106, DC-173), as `builtin:textures/<kind>/<name>` with
 * their URL. Variants (`<name>.1.webp` …) belong to their base.
 */
import { TEXTURE_KINDS, type TextureKind } from '../core/packs';

export { TEXTURE_KINDS, type TextureKind };

export interface BuiltinTexture {
  readonly ref: string;
  readonly kind: TextureKind;
  readonly name: string;
  readonly url: string;
  /** URLs of its variants, in order. */
  readonly variants: readonly string[];
}

const files = import.meta.glob('./*/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Builds the list from file paths `./<kind>/<subkind>/<name>[.<n>].webp` → URL. */
export function listTextures(paths: Readonly<Record<string, string>>): BuiltinTexture[] {
  const byRef = new Map<string, { kind: TextureKind; name: string; url?: string; variants: [number, string][] }>();
  for (const [path, url] of Object.entries(paths)) {
    const m = /^\.\/([a-z]+)\/[a-z0-9-]+\/([a-z0-9-]+?)(?:\.(\d+))?\.webp$/.exec(path);
    const kind = TEXTURE_KINDS.find((k) => k === m?.[1]);
    if (!m || !kind) continue;
    const ref = `builtin:textures/${kind}/${m[2]}`;
    const entry = byRef.get(ref) ?? { kind, name: m[2]!, variants: [] };
    if (m[3] === undefined) entry.url = url;
    else entry.variants.push([Number(m[3]), url]);
    byRef.set(ref, entry);
  }
  return [...byRef.entries()]
    .filter(([, e]) => e.url)
    .map(([ref, e]) => ({ ref, kind: e.kind, name: e.name, url: e.url!, variants: e.variants.sort((a, b) => a[0] - b[0]).map(([, u]) => u) }))
    .sort((a, b) => a.ref.localeCompare(b.ref));
}

export const BUILTIN_TEXTURES: readonly BuiltinTexture[] = listTextures(files);

/**
 * Every file of the starter set as `textures/<kind>/<subkind>/<name>[.<n>].webp` with its URL – what the
 * app puts into the pack "Grundset" (laid out as a library, E-106).
 */
export const STARTER_FILES: readonly { path: string; url: string }[] = Object.entries(files)
  .map(([p, url]) => ({ path: `textures/${p.replace(/^\.\//, '')}`, url }))
  .sort((a, b) => a.path.localeCompare(b.path));

/**
 * Where each file of the first starter set (`<kind>/<file>`, version 1) lies now: maps made with it
 * still find their textures (DM 2026-12-01, DC-173).
 */
export const STARTER_MOVED: ReadonlyMap<string, string> = new Map(
  STARTER_FILES.map((f) => {
    const [, kind, , file] = f.path.split('/');
    return [`${kind}/${file}`, f.path];
  }),
);

/** Raised when the starter set changes: a newer app adds the files the pack never had. */
export const STARTER_VERSION = '2';
