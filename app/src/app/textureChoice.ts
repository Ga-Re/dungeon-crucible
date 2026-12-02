/**
 * Choosing a texture (DC-176, E-110): a texture field in a tool's panel or the Properties asks the
 * texture window for one – the window opens on the field's kind, stays open and puts what is clicked
 * into the field asked last. The textures chosen last and the favourites are kept in the root folder
 * (`library/library.json`).
 */
import type { MessageKey } from '../i18n/en';
import type { TextureKind } from '../core/packs';
import { emptyLibrarySettings, LIBRARY_SETTINGS, LibrarySettingsSchema, withFavourite, withRecent, type LibrarySettings } from '../core/librarySettings';
import { isDesktop } from '../platform/bridge';
import { readDoc, writeDoc } from './campaign';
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

/** `ref` a favourite, or no longer one. */
export function setFavouriteTexture(ref: string, on: boolean): void {
  void changeSettings((s) => ({ ...s, textures: { ...s.textures, favourites: withFavourite(s.textures.favourites, ref, on) } }));
}

/* ---------- the library's settings ---------- */

/** The settings read, for the root folder they belong to. */
let loaded: { root: string; settings: LibrarySettings } | null = null;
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
  loading ??= readDoc(LIBRARY_SETTINGS, 'library', LibrarySettingsSchema, { quiet: true })
    .then((s) => {
      loaded = { root, settings: s ?? emptyLibrarySettings() };
      emit();
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

async function changeSettings(change: (s: LibrarySettings) => LibrarySettings): Promise<void> {
  await loadLibrarySettings();
  const root = state.root?.root;
  if (!root || loaded?.root !== root) return;
  const next = change(loaded.settings);
  loaded = { root, settings: next };
  emit();
  try {
    await writeDoc(LIBRARY_SETTINGS, LibrarySettingsSchema, next);
  } catch (e) {
    log('log.librarySettingsFailed', { error: String(e) });
    emit();
  }
}
