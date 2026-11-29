/**
 * Textures of crossings (E-95): a seamless strip per picture (1024 × 256, along its width) –
 * stone and earth stairs, the ladder, wood and stone bridges, the jetty and the ford – shipped in
 * `./textures`. Loaded once; shared by the DM window and the TV.
 */
import { Texture } from 'pixi.js';
import type { CrossingTextures } from '../pixi/crossingLayer';

const files = import.meta.glob('./textures/crossing-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let loading: Promise<CrossingTextures> | null = null;

export function crossingTextures(): Promise<CrossingTextures> {
  if (!loading) {
    loading = (async () => {
      const found = new Map<string, Texture>();
      await Promise.all(
        Object.entries(files).map(async ([file, url]) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          const t = Texture.from(img);
          t.source.style.addressMode = 'repeat';
          t.source.style.mipmapFilter = 'linear';
          t.source.autoGenerateMipmaps = true;
          t.source.updateMipmaps();
          found.set(file.replace('./textures/crossing-', '').replace('.webp', ''), t);
        }),
      );
      return found;
    })();
    loading.catch(() => (loading = null));
  }
  return loading;
}
