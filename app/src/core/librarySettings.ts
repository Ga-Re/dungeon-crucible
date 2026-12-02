/**
 * The library's settings in the root folder (`library/library.json`, DC-176, E-110): the textures the DM
 * marked as favourites and those chosen last – the same on every device with this folder. Pure.
 */
import { z } from 'zod';

/** Where the library's settings lie, from the root folder. */
export const LIBRARY_SETTINGS = 'library/library.json';
/** How many textures chosen last are kept. */
export const RECENT_TEXTURES = 24;

export const LibrarySettingsSchema = z.object({
  kind: z.literal('library'),
  schemaVersion: z.literal(1),
  textures: z.object({
    favourites: z.array(z.string().min(1)).default([]),
    recent: z.array(z.string().min(1)).default([]),
  }).default({ favourites: [], recent: [] }),
});
export type LibrarySettings = z.infer<typeof LibrarySettingsSchema>;

export const emptyLibrarySettings = (): LibrarySettings => ({ kind: 'library', schemaVersion: 1, textures: { favourites: [], recent: [] } });

/** `ref` chosen now: first among those chosen last, each once, at most `RECENT_TEXTURES`. */
export function withRecent(recent: readonly string[], ref: string): string[] {
  return [ref, ...recent.filter((x) => x !== ref)].slice(0, RECENT_TEXTURES);
}

/** `ref` a favourite, or no longer one. */
export function withFavourite(favourites: readonly string[], ref: string, on: boolean): string[] {
  const without = favourites.filter((x) => x !== ref);
  return on ? [...without, ref] : without;
}
