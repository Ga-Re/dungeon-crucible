/**
 * Packs of the texture library (E-102, docs/KARTENEDITOR-DATEIEN.md §4): which kind each picture of
 * a pack is, and how maps refer to it (`pack:<name>/<path>`). Pure.
 */
import { z } from 'zod';

/** The kinds of textures (E-102): one tool each, one folder each in a pack. */
export const TEXTURE_KINDS = ['terrain', 'patterns', 'walls', 'openings', 'paths', 'materials'] as const;
export type TextureKind = (typeof TEXTURE_KINDS)[number];

/** A picture's kind: one of the texture kinds, or an asset (a placeable thing, the vault's). */
export type PackArt = TextureKind | 'asset';
export const PACK_ARTS: readonly PackArt[] = [...TEXTURE_KINDS, 'asset'];

const artSchema = z.enum(['terrain', 'patterns', 'walls', 'openings', 'paths', 'materials', 'asset']);
/** A subkind: a folder name as the library has them (`cliffs`, `doors` …). */
const subkindSchema = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,79}$/);

/** The DM's settings of a pack (`library/packs/<name>.pack.json`); a pack's own `pack.json` gives the defaults. */
export const PackSettingsSchema = z.object({
  kind: z.literal('pack'),
  schemaVersion: z.literal(1),
  name: z.string().optional(),
  /** Where the pack came from, e.g. an unpacked Dungeondraft pack or the app's starter set. */
  origin: z.object({ source: z.string(), file: z.string().optional(), version: z.string().optional() }).optional(),
  /** Whole folders as one kind (and subkind, DC-173), in order: the first match counts. */
  rules: z.array(z.object({ folder: z.string().min(1), art: artSchema, subkind: subkindSchema.optional() })).default([]),
  /** Single pictures, by path in the pack. */
  files: z.record(z.string(), z.object({ art: artSchema, subkind: subkindSchema.optional() })).default({}),
  /** The starter set's files the app put there once (E-102): not put there again. */
  installed: z.array(z.string()).optional(),
});
export type PackSettingsFile = z.infer<typeof PackSettingsSchema>;
export type PackSettings = Pick<PackSettingsFile, 'rules' | 'files'>;

/** A texture of a pack. */
export interface PackEntry {
  readonly ref: string;
  readonly pack: string;
  readonly path: string;
  readonly name: string;
  readonly art: TextureKind;
  /** Its subkind (DC-173): the folder below its kind's, or what a rule says; none: none. */
  readonly subkind?: string;
}

/** The subkinds the app suggests per kind of texture (E-106 §4.4, shown translated); own ones are allowed. */
export const TEXTURE_SUBKINDS: Record<TextureKind, readonly string[]> = {
  terrain: ['temperate', 'desert', 'swamp', 'winter', 'dungeon'],
  patterns: ['floors', 'water', 'roofs', 'cliff-faces'],
  walls: ['stone', 'wood', 'brick', 'natural', 'fences'],
  openings: ['doors', 'windows', 'gates', 'rubble'],
  paths: ['roads', 'trails', 'cliffs', 'stairs', 'bridges', 'rivers'],
  materials: ['shores', 'decals'],
};

/** The starter set's pack in `library/packs/` (E-102, DC-153). */
export const STARTER_PACK = 'Grundset';

export function textureRef(pack: string, path: string): string {
  return `pack:${pack}/${path}`;
}

/**
 * A document with its references into pack `pack` that `moved` knows (old path in the pack → new one)
 * pointing to where those files lie now (the starter set's new layout, DC-173). The rest as it is.
 */
export function withMovedPackRefs(json: unknown, pack: string, moved: ReadonlyMap<string, string>): unknown {
  const prefix = `pack:${pack}/`;
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v.startsWith(prefix) && moved.has(v.slice(prefix.length)) ? `${prefix}${moved.get(v.slice(prefix.length))}` : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(json);
}

const globs = new Map<string, RegExp>();

/** Whether `path` matches a glob: `**` any number of folders, `*` any part of one name, `?` one character. */
export function globMatches(glob: string, path: string): boolean {
  let re = globs.get(glob);
  if (!re) {
    const segs = glob.split('/');
    const body = segs
      .map((seg, i) => {
        const last = i === segs.length - 1;
        if (seg === '**') return last ? '.*' : '(?:[^/]+/)*';
        const one = seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]');
        return one + (last ? '' : '/');
      })
      .join('');
    re = new RegExp(`^${body}$`);
    globs.set(glob, re);
  }
  return re.test(path);
}

/**
 * A picture's kind in a pack: its own setting, the first matching rule, a kind folder in its path, a
 * folder of path strips named as Dungeondraft packs do (`…_Paths`, DC-156), else an asset.
 */
export function artOf(path: string, settings: PackSettings): PackArt {
  return placeOf(path, settings).art;
}

/**
 * A picture's kind and subkind in a pack (DC-173): as `artOf`; the subkind is the setting's or rule's,
 * else the folder right below its kind's folder (`textures/paths/cliffs/…` → `cliffs`).
 */
export function placeOf(path: string, settings: PackSettings): { art: PackArt; subkind?: string } {
  const folders = path.split('/').slice(0, -1);
  const below = (art: PackArt) => {
    const at = folders.lastIndexOf(art);
    const sub = at >= 0 ? folders[at + 1] : undefined;
    return sub && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(sub) ? { subkind: sub } : {};
  };
  const own = settings.files[path];
  if (own) return { art: own.art, ...(own.subkind ? { subkind: own.subkind } : below(own.art)) };
  const rule = settings.rules.find((r) => globMatches(r.folder, path));
  if (rule) return { art: rule.art, ...(rule.subkind ? { subkind: rule.subkind } : below(rule.art)) };
  // Laid out as a library (E-106): the kind right below `textures/`; under `assets/`, `audio/` or
  // `handouts/` no texture. Else a kind folder anywhere (packs of their own order).
  const top = folders[0];
  if (top === 'textures') {
    const kind = TEXTURE_KINDS.find((k) => k === folders[1]);
    const sub = folders[2];
    return kind ? { art: kind, ...(sub && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(sub) ? { subkind: sub } : {}) } : { art: 'asset' };
  }
  if (top === 'assets' || top === 'audio' || top === 'handouts') return { art: 'asset' };
  const kind = TEXTURE_KINDS.find((k) => folders.includes(k));
  if (kind) return { art: kind, ...below(kind) };
  return { art: folders.some((f) => /_paths$/i.test(f)) ? 'paths' : 'asset' };
}

/** What a pack holds besides its textures (DC-173): an asset, sound or handout, shown live from the pack. */
export interface PackItem {
  readonly ref: string;
  readonly pack: string;
  readonly path: string;
  readonly name: string;
  readonly kind: 'prop' | 'effect' | 'sound' | 'handout';
  /** The folder below `assets/` or `audio/` in a pack laid out as a library (`objects`, `sfx` …). */
  readonly subkind?: string;
}

const AUDIO = /\.(mp3|ogg|oga|opus|wav|m4a|aac|flac)$/i;
const VIDEO = /\.(webm|mp4)$/i;

/**
 * A pack's assets, sounds and handouts (DC-173): every file that is no texture – sounds by their type,
 * handouts in a `handouts` folder, videos effects, other pictures props (WebP preferred); sorted by path.
 */
export function packContent(pack: string, paths: readonly string[], settings: PackSettings): PackItem[] {
  const media = preferWebp(paths);
  const used: PackSettings = settings.rules.length ? settings : { ...settings, rules: presetRules(media) };
  const out: PackItem[] = [];
  for (const path of media) {
    const audio = AUDIO.test(path);
    if (!audio && placeOf(path, used).art !== 'asset') continue;
    const folders = path.split('/').slice(0, -1);
    const kind = audio ? 'sound' : folders.includes('handouts') ? 'handout' : VIDEO.test(path) ? 'effect' : 'prop';
    const top = folders.indexOf(audio ? 'audio' : 'assets');
    const sub = top >= 0 ? folders[top + 1] : undefined;
    const name = path.split('/').pop()!.replace(/\.[^.]+$/, '');
    out.push({ ref: textureRef(pack, path), pack, path, name, kind, ...(sub && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(sub) ? { subkind: sub } : {}) });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** The pack a reference `pack:<Pack>/<path>` is of, and the path in it; null for anything else. */
export function packRefParts(ref: string): { pack: string; path: string } | null {
  if (!ref.startsWith('pack:')) return null;
  const at = ref.indexOf('/');
  return at > 5 ? { pack: ref.slice(5, at), path: ref.slice(at + 1) } : null;
}

/** A picture there as WebP and as PNG or JPG (same path and name): only the WebP. */
export function preferWebp(paths: readonly string[]): string[] {
  const stem = (p: string) => p.replace(/\.[^./]+$/, '').toLowerCase();
  const webp = new Set(paths.filter((p) => /\.webp$/i.test(p)).map(stem));
  // Only pictures give way: a sound or video of the same name stays.
  return paths.filter((p) => /\.webp$/i.test(p) || !/\.(png|jpe?g)$/i.test(p) || !webp.has(stem(p)));
}

/** Rules offered for a pack in a known order (Forgotten Adventures) that has none of its own. */
export function presetRules(paths: readonly string[]): PackSettings['rules'] {
  if (!paths.some((p) => /(^|\/)FA_Assets(_Webp)?\//.test(p))) return [];
  return [
    { folder: '**/Textures/**', art: 'patterns' },
    { folder: '**/Misc_Paths/**', art: 'paths' },
    { folder: '**/Shadow_Paths/**', art: 'paths' },
  ];
}

/** The textures of a pack (pictures only, WebP preferred, sorted by path); assets are the vault's. */
export function packEntries(pack: string, paths: readonly string[], settings: PackSettings): PackEntry[] {
  const pictures = preferWebp(paths.filter((p) => /\.(webp|png|jpe?g)$/i.test(p)));
  const used: PackSettings = settings.rules.length ? settings : { ...settings, rules: presetRules(pictures) };
  const out: PackEntry[] = [];
  for (const path of pictures) {
    const { art, subkind } = placeOf(path, used);
    if (art === 'asset') continue;
    const name = path.split('/').pop()!.replace(/\.[^.]+$/, '');
    out.push({ ref: textureRef(pack, path), pack, path, name, art, ...(subkind ? { subkind } : {}) });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
