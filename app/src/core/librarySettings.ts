/**
 * The library's settings in the root folder (`library/library.json`, DC-176, E-110): the textures the DM
 * marked as favourites and those chosen last – the same on every device with this folder. Pure.
 */
import { z } from 'zod';
import { MAX_SOFT_EDGE } from './materials';

/** Where the library's settings lie, from the root folder. */
export const LIBRARY_SETTINGS = 'library/library.json';
/** How many textures chosen last are kept. */
export const RECENT_TEXTURES = 24;

/** A material's look as the tool takes it (in cells, so it fits any map), kept as a preset (E-111). */
export const materialPresetSchema = z.object({
  name: z.string().min(1).max(80),
  fill: z.string().min(1),
  rotation: z.number().default(0),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().default(null),
  opacity: z.number().min(0).max(1).default(1),
  softEdge: z.number().min(0).max(MAX_SOFT_EDGE).default(0),
  edge: z.string().min(1).nullable().default(null),
  edgeWidth: z.number().min(0).default(0),
  edgeSide: z.enum(['outside', 'center', 'inside']).default('center'),
});
export type MaterialPreset = z.infer<typeof materialPresetSchema>;

/** Version 2: material presets (DC-161, E-111). */
export const LibrarySettingsSchema = z.object({
  kind: z.literal('library'),
  schemaVersion: z.literal(2),
  textures: z.object({
    favourites: z.array(z.string().min(1)).default([]),
    recent: z.array(z.string().min(1)).default([]),
  }).default({ favourites: [], recent: [] }),
  materials: z.array(materialPresetSchema).default([]),
});
export type LibrarySettings = z.infer<typeof LibrarySettingsSchema>;

export const emptyLibrarySettings = (): LibrarySettings => ({ kind: 'library', schemaVersion: 2, textures: { favourites: [], recent: [] }, materials: [] });

/** `preset` kept under its name (one of that name before: replaced), the list by name. */
export function withMaterialPreset(presets: readonly MaterialPreset[], preset: MaterialPreset): MaterialPreset[] {
  return [...presets.filter((p) => p.name !== preset.name), preset].sort((a, b) => a.name.localeCompare(b.name));
}

/** `ref` chosen now: first among those chosen last, each once, at most `RECENT_TEXTURES`. */
export function withRecent(recent: readonly string[], ref: string): string[] {
  return [ref, ...recent.filter((x) => x !== ref)].slice(0, RECENT_TEXTURES);
}

/** `ref` a favourite, or no longer one. */
export function withFavourite(favourites: readonly string[], ref: string, on: boolean): string[] {
  const without = favourites.filter((x) => x !== ref);
  return on ? [...without, ref] : without;
}
