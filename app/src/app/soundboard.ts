/**
 * Soundboard state and actions: ambience tracks (built-in and the library's `audio/` files), sound
 * effects (built-in and `library/audio/sfx/`, E-106), master volume. Which ambience plays is stored per
 * scene (scene file `ambience`), so switching scenes crossfades to that scene's sound.
 */
import {
  BUILTIN_AMBIENCE, BUILTIN_PREFIX, playAmbience, playSfx, playSfxFile, setAmbienceVolume, setMasterVolume, stopAmbience, type BuiltinSfx,
} from './audio';
import { importAudio as importAudioFile, isDesktop, listLibrary, readText, writeText } from '../platform/bridge';
import { ASSET_VERSION, AssetSidecarSchema, type AssetSidecar } from '../core/sidecar';
import { assetDefaults, parseAssetSidecar } from '../core/assets';
import { emit, log, markDirty, state } from './store';
import { noteListing, pathsText, withRefs } from './libraryIndex';
import { AUDIO_FILE } from '../core/sound';
import { mediaUrl } from './textureLibrary';

export interface AmbienceEntry {
  /** `builtin:<key>` or a path relative to the campaign folder. */
  id: string;
  volume: number;
  playing: boolean;
}

export interface SoundboardState {
  ambience: AmbienceEntry[];
  sfxFiles: string[];
  master: number;
}

export function initialSoundboard(): SoundboardState {
  return { ambience: BUILTIN_AMBIENCE.map((b) => ({ id: b.id, volume: 0.5, playing: false })), sfxFiles: [], master: 0.8 };
}


/** Name shown for a track: the file name without extension, or the built-in's translation key. */
export function trackFileName(id: string): string {
  return id.split('/').pop()!.replace(/\.[^.]+$/, '');
}

/** The URL a sound plays from: none for a built-in one, else its file's asset URL – in the library or a pack (DC-173). */
export async function soundUrl(id: string): Promise<string | undefined> {
  if (id.startsWith(BUILTIN_PREFIX)) return undefined;
  return mediaUrl(id);
}

/**
 * Audio files of the library (`library/audio/`, E-106), sorted into ambience and sound effects:
 * those in `sfx/` and those whose sidecar says so are sound effects.
 */
export async function refreshAudioFiles(): Promise<void> {
  if (!isDesktop() || !state.campaign) return;
  const ambience: string[] = [];
  const sfx: string[] = [];
  const listed = await listLibrary();
  await noteListing(listed);
  for (const e of listed) {
    if (!e.name.startsWith('audio/') || !AUDIO_FILE.test(e.name)) continue;
    const f = `library/${e.name}`;
    // Sound assets (E-27).
    const r = e.sidecar === null ? null : parseAssetSidecar(pathsText(e.sidecar));
    const isSfx = e.name.startsWith('audio/sfx/') || (r?.ok === true && r.value.subkind === 'sfx');
    (isSfx ? sfx : ambience).push(f);
  }
  const sb = state.soundboard;
  const known = new Set(sb.ambience.map((a) => a.id));
  for (const f of ambience) if (!known.has(f)) sb.ambience.push({ id: f, volume: 0.5, playing: false });
  sb.sfxFiles = sfx;
  emit();
}

/**
 * A sound file of the library moved or was assigned anew (E-107): the soundboard's track follows it –
 * playing, it plays on from there – so the scene keeps referring to it.
 */
export async function renameAmbience(from: string, to: string): Promise<void> {
  const sb = state.soundboard;
  const olds = sb.ambience.filter((x) => x.id === from);
  if (olds.length) {
    const playing = olds.find((x) => x.playing);
    const volume = (playing ?? olds[0]!).volume;
    const there = sb.ambience.find((x) => x.id === to);
    // One track for it, where the first stood; playing if one of them played.
    sb.ambience = sb.ambience.flatMap((x) => (x.id !== from ? [x] : x === olds[0] && !there ? [{ id: to, volume, playing: !!playing }] : []));
    if (there && playing) there.playing = true;
    if (playing) {
      stopAmbience(from);
      playAmbience(to, volume, await soundUrl(to));
    }
  }
  sb.sfxFiles = sb.sfxFiles.map((f) => (f === from ? to : f));
  emit();
}

export async function toggleAmbience(id: string): Promise<void> {
  const a = state.soundboard.ambience.find((x) => x.id === id);
  if (!a) return;
  if (a.playing) {
    stopAmbience(id);
    a.playing = false;
  } else {
    playAmbience(id, a.volume, await soundUrl(id));
    a.playing = true;
  }
  markDirty();
  emit();
}

export function setTrackVolume(id: string, v: number): void {
  const a = state.soundboard.ambience.find((x) => x.id === id);
  if (!a) return;
  a.volume = v;
  setAmbienceVolume(id, v);
  markDirty();
  emit();
}

export function setMaster(v: number): void {
  state.soundboard.master = v;
  setMasterVolume(v);
  emit();
}

/** Stops the soundboard's ambience and silences the map's sounds too (DC-104c). */
export function stopAll(): void {
  for (const a of state.soundboard.ambience) {
    if (a.playing) stopAmbience(a.id);
    a.playing = false;
  }
  state.mapSoundsMuted = true;
  markDirty();
  emit();
}

export async function triggerSfx(id: string): Promise<void> {
  if (id.startsWith(BUILTIN_PREFIX)) playSfx(id.slice(BUILTIN_PREFIX.length) as BuiltinSfx);
  else {
    const url = await soundUrl(id);
    if (url) playSfxFile(url);
  }
}

/** Puts an audio file into the library as ambience or sound effect (its folder, E-106). */
export async function importAudio(sfx: boolean): Promise<void> {
  if (!isDesktop() || !state.campaign) {
    log('log.audioNeedsCampaign');
    emit();
    return;
  }
  const f = await importAudioFile(sfx);
  if (!f) return;
  const subkind = sfx ? 'sfx' : 'ambience';
  let text: string | null = null;
  try {
    text = await readText(`${f.relPath}.dm.json`);
  } catch {
    /* none yet */
  }
  const r = text === null ? null : parseAssetSidecar(pathsText(text));
  const existing = r?.ok ? { asset: r.value, raw: r.raw } : null;
  // A sidecar that cannot be read (broken, or from a newer app version) is never written over.
  const writable = text === null || existing !== null;
  if (writable && (!existing || existing.asset.subkind !== subkind)) {
    const asset: AssetSidecar = existing?.asset ?? AssetSidecarSchema.parse({ kind: 'asset', schemaVersion: ASSET_VERSION, ...assetDefaults(f.relPath) });
    // Unknown fields of the file survive (file rules).
    await writeText(`${f.relPath}.dm.json`, JSON.stringify(withRefs({ ...(existing?.raw ?? {}), ...asset, assetKind: 'sound', subkind }), null, 2));
  }
  log('log.audioImported', { file: f.relPath });
  await refreshAudioFiles();
}

/** What the scene file stores: the ambience playing now. */
export function sceneAmbience(): { path: string; volume: number }[] {
  return state.soundboard.ambience.filter((a) => a.playing).map((a) => ({ path: a.id, volume: a.volume }));
}

/** On loading a scene: crossfade to the scene's ambience. */
export async function applySceneAmbience(list: readonly { path: string; volume: number }[]): Promise<void> {
  const wanted = new Map(list.map((x) => [x.path, x.volume]));
  const sb = state.soundboard;
  for (const path of wanted.keys()) if (!sb.ambience.some((a) => a.id === path)) sb.ambience.push({ id: path, volume: wanted.get(path)!, playing: false });
  for (const a of sb.ambience) {
    const v = wanted.get(a.id);
    if (v === undefined) {
      if (a.playing) stopAmbience(a.id);
      a.playing = false;
    } else {
      a.volume = v;
      try {
        playAmbience(a.id, v, await soundUrl(a.id));
        a.playing = true;
      } catch {
        a.playing = false;
      }
    }
  }
  emit();
}
