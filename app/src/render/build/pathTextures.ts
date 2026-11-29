/**
 * Textures of paths (E-95): a seamless strip per kind (1024 × 256, along its width) and the
 * stepping stone, shipped in `./textures`. Loaded once; shared by the DM window and the TV.
 */
import { Texture } from 'pixi.js';
import { PATH_KINDS } from '../../core/build/intent';
import type { PathKind } from '../../core/build/intent';
import type { PathTextures } from '../pixi/pathLayer';

const files = import.meta.glob('./textures/path-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let loading: Promise<PathTextures> | null = null;

export function pathTextures(): Promise<PathTextures> {
  if (!loading) {
    loading = (async () => {
      const load = async (slot: string, repeat: boolean) => {
        const url = files[`./textures/${slot}.webp`];
        if (!url) return null;
        const img = new Image();
        img.src = url;
        await img.decode();
        const t = Texture.from(img);
        if (repeat) t.source.style.addressMode = 'repeat';
        t.source.style.mipmapFilter = 'linear';
        t.source.autoGenerateMipmaps = true;
        t.source.updateMipmaps();
        return t;
      };
      const strips = await Promise.all(PATH_KINDS.filter((k) => k !== 'flagstone').map(async (k) => [k, await load(`path-${k}`, true)] as const));
      const found = new Map<PathKind, Texture>();
      for (const [k, t] of strips) if (t) found.set(k, t);
      return { strips: found, stone: (await load('path-flagstone', false)) ?? Texture.WHITE };
    })();
    loading.catch(() => (loading = null));
  }
  return loading;
}
