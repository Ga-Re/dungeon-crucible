/**
 * The pictures the rules scatter (E-94): one per asset of `core/build/rules/assets.ts`, shipped
 * in `./textures` as `scatter-<id>.webp`, mipmapped; plus a soft round contact shadow (S1).
 * Loaded once; shared by the DM window and the TV.
 */
import { Texture } from 'pixi.js';
import { SCATTER_ASSETS } from '../../core/build/rules/assets';

export interface ScatterTextures {
  readonly byAsset: ReadonlyMap<string, Texture>;
  readonly shadow: Texture;
}

const files = import.meta.glob('./textures/scatter-*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let loading: Promise<ScatterTextures> | null = null;

export function scatterTextures(): Promise<ScatterTextures> {
  if (!loading) {
    loading = (async () => {
      const pictures = await Promise.all(SCATTER_ASSETS.map(async (a) => [a.id, await picture(files[`./textures/scatter-${a.id}.webp`])] as const));
      return { byAsset: new Map(pictures.filter((p): p is readonly [string, Texture] => !!p[1])), shadow: shadow() };
    })();
    loading.catch(() => (loading = null));
  }
  return loading;
}

async function picture(url: string | undefined): Promise<Texture | null> {
  if (!url) return null;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const t = Texture.from(img);
    t.source.style.mipmapFilter = 'linear';
    t.source.autoGenerateMipmaps = true;
    t.source.updateMipmaps();
    return t;
  } catch {
    return null;
  }
}

/** A soft dark disc, darkest in its middle. */
function shadow(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,0.55)');
  r.addColorStop(0.6, 'rgba(0,0,0,0.3)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return Texture.from(c);
}
