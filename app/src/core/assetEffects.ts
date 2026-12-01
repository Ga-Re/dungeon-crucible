/**
 * What placed assets bring with Asset-Sidecar v4 (E-96): their sound and their own tint. Like the
 * cover mask and light, the sound's place follows the placement. Pure.
 */
import type { MapAssetPlacement, SoundSource } from './scene';
import type { AssetSidecar } from './sidecar';

type Effects = Pick<AssetSidecar, 'sound' | 'tint'>;
/** What this needs of each asset, by path. */
export type EffectInfo = Readonly<Record<string, Readonly<Partial<Effects>>>>;
type Placement = Pick<MapAssetPlacement, 'id' | 'assetPath' | 'x' | 'y' | 'overrides'>;

/** The sound sources placed assets bring, by placement id (`<id>:sound`), at the footprint's middle. */
export function placementSounds(placements: readonly Placement[], info: EffectInfo): SoundSource[] {
  const out: SoundSource[] = [];
  for (const p of placements) {
    // Its sound here (DC-172): the asset's with what differs at this place; none here, none.
    const own = p.overrides?.sound;
    const base = info[p.assetPath]?.sound;
    if (!base || own === null) continue;
    const s = { ...base, ...own };
    out.push({ id: `${p.id}:sound`, sound: s.sound, x: p.x, y: p.y, radiusFt: s.radiusFt, volume: s.volume, fade: s.fade });
  }
  return out;
}

/** FNV-1a of a text: the same on every machine. */
function textHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** How many steps a tint range has: each step is a picture of its own on the GPU, shared by every placement on it. */
const HUE_STEPS = 5;
const VALUE_STEPS = 3;

/**
 * A placement's own tint within the asset's range, picked by its id (the same on every machine):
 * one of a few steps, so a forest of stamped trees shares a handful of tinted pictures.
 */
export function placementTint(id: string, tint: AssetSidecar['tint']): { hue: number; value: number } | null {
  if (!tint) return null;
  const pick = ([lo, hi]: readonly [number, number], steps: number, seed: string) => lo + ((textHash(`${id}${seed}`) % steps) / (steps - 1)) * (hi - lo);
  return { hue: Math.round(pick(tint.hue, HUE_STEPS, ':hue') * 10) / 10, value: Math.round(pick(tint.value, VALUE_STEPS, ':value') * 1000) / 1000 };
}
