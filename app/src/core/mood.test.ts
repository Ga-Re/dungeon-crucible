import { describe, expect, it } from 'vitest';
import { effectiveMood, moodLook, moodTerrain, NOON } from './mood';

/** A map's mood and a scene's own (E-71, E-97): what is shown, and how it looks. */
describe('the mood shown', () => {
  it('the scene\'s own fields win, the map\'s fill in, none: noon in clear weather', () => {
    expect(effectiveMood(undefined, undefined)).toEqual({});
    expect(effectiveMood({ timeOfDay: 'evening', season: 'autumn' }, { timeOfDay: 'night' })).toEqual({ timeOfDay: 'night', season: 'autumn' });
    expect(effectiveMood({ haze: 0.4 }, undefined)).toEqual({ haze: 0.4 });
  });
});

describe('how a mood looks', () => {
  it('noon: the sun at 50°, white light, the picture as it is', () => {
    const l = moodLook({});
    expect(l).toEqual(NOON);
    expect(l.sunElevation).toBe(50);
    expect(l.brightness).toBe(1);
  });

  it('the time of day sets the sun low and colours the light; a height set by hand wins', () => {
    const evening = moodLook({ timeOfDay: 'evening' });
    expect(evening.sunElevation).toBeLessThan(25);
    // Warm: more red than blue.
    expect(evening.light[0]).toBeGreaterThan(evening.light[2]);
    expect(moodLook({ timeOfDay: 'evening', sunElevation: 60 }).sunElevation).toBe(60);
  });

  it('night is dark and bluish; lights carry it (only the look, E-71)', () => {
    const night = moodLook({ timeOfDay: 'night' });
    expect(night.brightness).toBeLessThan(0.5);
    expect(night.light[2]).toBeGreaterThan(night.light[0]);
    expect(night.night).toBe(true);
    expect(moodLook({ timeOfDay: 'twilight' }).night).toBe(false);
  });

  it('rain darkens and dulls a little (wet ground), snow brightens; haze and clouds pass through', () => {
    const rain = moodLook({ weather: 'rain' });
    expect(rain.brightness).toBeLessThan(1);
    expect(rain.wet).toBe(1);
    expect(moodLook({ weather: 'snow' }).snow).toBe(1);
    expect(moodLook({ haze: 0.3, clouds: 0.6 })).toMatchObject({ haze: 0.3, clouds: 0.6 });
    // Winter brings snow cover without snowfall (E-97).
    expect(moodLook({ season: 'winter' }).snowCover).toBe(true);
    expect(moodLook({ season: 'summer' }).snowCover).toBe(false);
  });

  it('the season colours what grows: summer as drawn, autumn yellow-brown, winter pale, spring fresh', () => {
    expect(moodLook({}).foliage).toEqual([1, 1, 1]);
    const autumn = moodLook({ season: 'autumn' }).foliage;
    // Less blue than red: yellow-brown.
    expect(autumn[2]).toBeLessThan(autumn[0]);
    const winter = moodLook({ season: 'winter' }).foliage;
    expect(Math.max(...winter)).toBeLessThan(1);
    const spring = moodLook({ season: 'spring' }).foliage;
    expect(spring[1]).toBe(1);
    expect(spring[0]).toBeLessThan(1);
  });
});

describe('what the terrain draws of a mood', () => {
  it('noon in summer: only the sun; autumn its colour; winter its colour and snow', () => {
    expect(moodTerrain(moodLook({}))).toEqual({ sunElevation: 50 });
    expect(moodTerrain(moodLook({ season: 'autumn' }))).toEqual({ sunElevation: 50, foliage: [1, 0.8, 0.5], season: 'autumn' });
    expect(moodTerrain(moodLook({ season: 'winter' }))).toMatchObject({ snowCover: true });
    expect(moodTerrain(moodLook({ weather: 'snow' }))).toMatchObject({ snowCover: true });
  });
});
