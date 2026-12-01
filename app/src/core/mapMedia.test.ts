import { describe, expect, it } from 'vitest';
import { mediaOfResource, mediaPath, mediaRef, resourceFrom, resourceOfMedia } from './mapMedia';

describe('a map\'s picture (E-104)', () => {
  it('goes between the file and the flat form unchanged', () => {
    for (const media of [{ file: 'eg.ground.png', isVideo: false }, { map: 'map-k3', file: 'eg.ground.webm', isVideo: true }, { builtin: 'crypt', isVideo: false }]) {
      expect(mediaOfResource(resourceOfMedia(media), media.isVideo)).toEqual(media);
    }
    expect(resourceOfMedia(undefined)).toBe('');
    expect(mediaOfResource('', false)).toBeUndefined();
  });

  it('text of no known form is refused: a path, another file of the folder, a way out', () => {
    for (const bad of ['library/hall.png', 'file:map.json', 'file:../x.ground.png', 'map:id/../eg.ground.png', 'map:/eg.ground.png', 'map:id/eg.ground.png/x', 'builtin:']) expect(() => mediaRef(bad)).toThrow();
  });

  it('lies in the map\'s own folder, or in the folder of the map it names', () => {
    const others = (id: string) => (id === 'map-day' ? 'library/maps/dungeons/Hall/map.json' : null);
    const night = 'library/maps/dungeons/Hall at night/map.json';
    expect(mediaPath('file:eg.ground.png', night, others)).toBe('library/maps/dungeons/Hall at night/eg.ground.png');
    expect(mediaPath('map:map-day/eg.ground.png', night, others)).toBe('library/maps/dungeons/Hall/eg.ground.png');
    expect(mediaPath('map:map-gone/eg.ground.png', night, others)).toBeNull();
    expect(mediaPath('builtin:crypt', night, others)).toBeNull();
    expect(mediaPath('', night, others)).toBeNull();
  });

  it('a copy takes the picture from the map it was copied from', () => {
    expect(resourceFrom('file:eg.ground.png', 'map-day')).toBe('map:map-day/eg.ground.png');
    expect(resourceFrom('map:map-first/eg.ground.png', 'map-day')).toBe('map:map-first/eg.ground.png');
    expect(resourceFrom('builtin:crypt', 'map-day')).toBe('builtin:crypt');
    expect(resourceFrom('', 'map-day')).toBe('');
  });
});
