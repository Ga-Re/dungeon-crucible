/**
 * The mood (E-71, E-97): a map's (`mood` in its intent) and a scene's own over it, and how it looks
 * – the sun's height, the light's colour, how bright and saturated the picture is, wet or snowy
 * ground, haze and cloud shadows, the season. Only the look: `ambient` stays the switch for the
 * rules of sight, `lightAngle` the light's direction. Pure.
 */
import type { Mood } from './build/intent';

/** What is shown: the scene's own fields over the map's. */
export function effectiveMood(map: Mood | undefined, scene: Mood | undefined): Mood {
  return { ...(map ?? {}), ...(scene ?? {}) };
}

/** How a mood looks, for the renderer (DM and TV alike). */
export interface MoodLook {
  /** Degrees above the horizon: how long shadows fall and how strong shading is. */
  readonly sunElevation: number;
  /** The light's colour (0…1 each), multiplied onto the picture under lights, figures and fog. */
  readonly light: readonly [number, number, number];
  /** How bright the picture is (1: as drawn). */
  readonly brightness: number;
  /** How saturated (1: as drawn). */
  readonly saturation: number;
  /** Night: lights glow stronger against the dark. */
  readonly night: boolean;
  /** Wet ground (0…1): darker, a little glossy; rings on water. */
  readonly wet: number;
  /** Snowfall (0…1). */
  readonly snow: number;
  /** Snow lies on flat open ground (winter, or snowing). */
  readonly snowCover: boolean;
  readonly haze: number;
  readonly clouds: number;
  readonly season: NonNullable<Mood['season']>;
}

export const NOON: MoodLook = { sunElevation: 50, light: [1, 1, 1], brightness: 1, saturation: 1, night: false, wet: 0, snow: 0, snowCover: false, haze: 0, clouds: 0, season: 'summer' };

/** Each time of day as a preset (Teil B §20.1): the sun's height, the light, brightness, saturation. */
const TIMES: Record<NonNullable<Mood['timeOfDay']>, Pick<MoodLook, 'sunElevation' | 'light' | 'brightness' | 'saturation' | 'night'>> = {
  morning: { sunElevation: 22, light: [1, 0.93, 0.84], brightness: 0.96, saturation: 0.95, night: false },
  noon: { sunElevation: 50, light: [1, 1, 1], brightness: 1, saturation: 1, night: false },
  evening: { sunElevation: 14, light: [1, 0.8, 0.6], brightness: 0.88, saturation: 1.05, night: false },
  twilight: { sunElevation: 6, light: [0.78, 0.74, 0.95], brightness: 0.62, saturation: 0.8, night: false },
  night: { sunElevation: 35, light: [0.55, 0.66, 1], brightness: 0.34, saturation: 0.55, night: true },
};

/** How `m` looks. */
export function moodLook(m: Mood): MoodLook {
  const time = TIMES[m.timeOfDay ?? 'noon'];
  const rain = m.weather === 'rain';
  const snow = m.weather === 'snow';
  const season = m.season ?? 'summer';
  return {
    ...time,
    sunElevation: m.sunElevation ?? time.sunElevation,
    // Rain under a grey sky: a little darker and duller; snow throws light back.
    brightness: Math.round(time.brightness * (rain ? 0.86 : snow ? 1.04 : 1) * 1000) / 1000,
    saturation: Math.round(time.saturation * (rain ? 0.85 : snow ? 0.9 : 1) * 1000) / 1000,
    wet: rain ? 1 : 0,
    snow: snow ? 1 : 0,
    snowCover: snow || season === 'winter',
    haze: m.haze ?? 0,
    clouds: m.clouds ?? 0,
    season,
  };
}
