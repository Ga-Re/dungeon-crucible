/**
 * Choosing a texture (DC-176, E-110): a texture field in a tool's panel or the Properties asks the
 * texture window for one – the window opens on the field's kind, stays open and puts what is clicked
 * into the field asked last. The textures chosen last and the favourites are kept in the root folder
 * (`library/library.json`).
 */
import type { MessageKey } from '../i18n/en';
import type { TextureKind } from '../core/packs';
import { emptyLibrarySettings, LIBRARY_SETTINGS, LibrarySettingsSchema, withFavourite, withMaterialPreset, withRecent, type LibrarySettings, type MaterialPreset } from '../core/librarySettings';
import { readAsOlder, readDoc, writeDoc } from './campaign';
import { isDesktop, readText } from '../platform/bridge';
import { emit, log, state } from './store';

/** A field asking for a texture. */
export interface TextureTarget {
  /** Which field (the same one asking again keeps the window as it is). */
  readonly key: string;
  /** What it is for, shown over the window's textures. */
  readonly label: MessageKey;
  /** The kind it takes: the window opens filtered to it. */
  readonly art: TextureKind;
  /** The subkind it starts with, if the library has it. */
  readonly subkind?: string;
  /** The texture in it now (null: none). */
  readonly value: string | null;
  /** It may be empty: what "none" is called there. */
  readonly none?: MessageKey;
  /** Puts a texture into it (null: none). */
  readonly set: (ref: string | null) => void;
}

/** Field `target` asks for a texture: the window shows its kind and puts the next one clicked there. */
export function askTexture(target: TextureTarget): void {
  state.textureTarget = target;
  void loadLibrarySettings();
  emit();
}

/** The field asking is gone (its panel closed, another chosen): the window only shows textures then. */
export function forgetTextureTarget(key: string): void {
  if (state.textureTarget?.key !== key) return;
  state.textureTarget = null;
  emit();
}

/** A texture clicked in the window: into the field asking (none: nothing happens), and chosen last. */
export function pickTexture(ref: string | null): void {
  const target = state.textureTarget;
  if (!target) return;
  target.set(ref);
  state.textureTarget = { ...target, value: ref };
  if (ref) void changeSettings((s) => ({ ...s, textures: { ...s.textures, recent: withRecent(s.textures.recent, ref) } }));
  emit();
}

/** The material presets kept in the root folder (E-111), by name. */
export function materialPresets(): readonly MaterialPreset[] {
  return loaded && loaded.root === state.root?.root ? loaded.settings.materials : NO_PRESETS;
}
const NO_PRESETS: readonly MaterialPreset[] = [];

/** A material's look kept as preset `preset.name` (one of that name: replaced). */
export function saveMaterialPreset(preset: MaterialPreset): void {
  void changeSettings((s) => ({ ...s, materials: withMaterialPreset(s.materials, preset) }));
}

/** Preset `name` taken away. */
export function removeMaterialPreset(name: string): void {
  void changeSettings((s) => ({ ...s, materials: s.materials.filter((p) => p.name !== name) }));
}

/** `ref` a favourite, or no longer one. */
export function setFavouriteTexture(ref: string, on: boolean): void {
  void changeSettings((s) => ({ ...s, textures: { ...s.textures, favourites: withFavourite(s.textures.favourites, ref, on) } }));
}

/* ---------- the library's settings ---------- */

/** The settings read, for the root folder they belong to; not `writable`: a file there could not be read (a newer app's, broken) – it is left alone. */
let loaded: { root: string; settings: LibrarySettings; writable: boolean } | null = null;
/** Writes one after another: the last change is the one in the file. */
let saving: Promise<void> = Promise.resolve();
let loading: Promise<void> | null = null;

/** The favourites and the textures chosen last (empty until read). */
export function libraryTextures(): LibrarySettings['textures'] {
  return loaded && loaded.root === state.root?.root ? loaded.settings.textures : EMPTY;
}
const EMPTY: LibrarySettings['textures'] = { favourites: [], recent: [] };

/** Reads the library's settings of the root folder once (a file that is not there: none yet). */
export function loadLibrarySettings(): Promise<void> {
  const root = state.root?.root;
  if (!root || !isDesktop() || loaded?.root === root) return Promise.resolve();
  // Read aloud: a file that cannot be read is said in the log (and then left as it is).
  loading ??= readDoc(LIBRARY_SETTINGS, 'library', LibrarySettingsSchema)
    .then(async (s) => {
      // One of an earlier version (E-103) is replaced on the next save; another one that cannot be read is left alone.
      const unreadable = !s && !readAsOlder(LIBRARY_SETTINGS) && (await exists(LIBRARY_SETTINGS));
      loaded = { root, settings: s ?? emptyLibrarySettings(), writable: !unreadable };
      if (unreadable) log('log.librarySettingsUnreadable');
      emit();
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** Whether a file is there (read or not). */
async function exists(rel: string): Promise<boolean> {
  try {
    await readText(rel);
    return true;
  } catch {
    return false;
  }
}

async function changeSettings(change: (s: LibrarySettings) => LibrarySettings): Promise<void> {
  await loadLibrarySettings();
  const root = state.root?.root;
  if (!root || loaded?.root !== root) return;
  const next = change(loaded.settings);
  loaded = { ...loaded, settings: next };
  emit();
  if (!loaded.writable) return;
  saving = saving.then(async () => {
    try {
      await writeDoc(LIBRARY_SETTINGS, LibrarySettingsSchema, next);
    } catch (e) {
      log('log.librarySettingsFailed', { error: String(e) });
      emit();
    }
  });
  await saving;
}
