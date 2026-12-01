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

/** The DM's settings of a pack (`library/packs/<name>.pack.json`); a pack's own `pack.json` gives the defaults. */
export const PackSettingsSchema = z.object({
  kind: z.literal('pack'),
  schemaVersion: z.literal(1),
  name: z.string().optional(),
  /** Where the pack came from, e.g. an unpacked Dungeondraft pack or the app's starter set. */
  origin: z.object({ source: z.string(), file: z.string().optional(), version: z.string().optional() }).optional(),
  /** Whole folders as one kind, in order: the first match counts. */
  rules: z.array(z.object({ folder: z.string().min(1), art: artSchema })).default([]),
  /** Single pictures, by path in the pack. */
  files: z.record(z.string(), z.object({ art: artSchema })).default({}),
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
}

/** The starter set's pack in `library/packs/` (E-102, DC-153). */
export const STARTER_PACK = 'Grundset';

export function textureRef(pack: string, path: string): string {
  return `pack:${pack}/${path}`;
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
  const own = settings.files[path];
  if (own) return own.art;
  const rule = settings.rules.find((r) => globMatches(r.folder, path));
  if (rule) return rule.art;
  const folders = path.split('/').slice(0, -1);
  const kind = TEXTURE_KINDS.find((k) => folders.includes(k));
  if (kind) return kind;
  return folders.some((f) => /_paths$/i.test(f)) ? 'paths' : 'asset';
}

/** A picture there as WebP and as PNG or JPG (same path and name): only the WebP. */
export function preferWebp(paths: readonly string[]): string[] {
  const stem = (p: string) => p.replace(/\.[^./]+$/, '').toLowerCase();
  const webp = new Set(paths.filter((p) => /\.webp$/i.test(p)).map(stem));
  return paths.filter((p) => /\.webp$/i.test(p) || !webp.has(stem(p)));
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
    const art = artOf(path, used);
    if (art === 'asset') continue;
    const name = path.split('/').pop()!.replace(/\.[^.]+$/, '');
    out.push({ ref: textureRef(pack, path), pack, path, name, art });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
