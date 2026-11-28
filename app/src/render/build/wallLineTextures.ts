/**
 * The pictures wall lines are drawn with (E-92, DC-129b): line structures as strips seen from above,
 * cut out and seamless along their length (`line-<style>`: palisade, fence, dry stone wall, hedge,
 * castle wall), the round tower of a castle wall (`part-tower`), and for thin walls one course of
 * the wall-top pictures of DC-107 (`wall-dungeon-stone`, `wall-brick`, `wall-wood`). Loaded once,
 * shared by the DM window and the TV; a missing picture draws as plain grey.
 */
import { Texture } from 'pixi.js';
import type { WallLine } from '../../core/build/intent';

export interface LinePicture {
  readonly texture: Texture;
  /** The rows of the picture the line's width shows (0–1 of its height). */
  readonly v0: number;
  readonly v1: number;
  /** The picture's width over its shown height: the strip repeats every (width drawn × this). */
  readonly aspect: number;
}

export interface WallLineTextures {
  readonly lines: Readonly<Record<WallLine['style'] | 'castle', LinePicture>>;
  readonly tower: Texture;
}

const files = import.meta.glob('./textures/{line-*,part-tower,wall-dungeon-stone,wall-brick,wall-wood}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Thin walls show one course of a square wall-top picture (an eighth of it, as the rock's crown). */
const COURSE = 0.125;

let loading: Promise<WallLineTextures> | null = null;

export function wallLineTextures(): Promise<WallLineTextures> {
  loading ??= (async () => {
    const strip = async (slot: string): Promise<LinePicture> => {
      const t = await picture(slot);
      return { texture: t, v0: 0, v1: 1, aspect: t.width / Math.max(1, t.height) };
    };
    const course = async (slot: string): Promise<LinePicture> => ({ texture: await picture(slot), v0: 0, v1: COURSE, aspect: 1 / COURSE });
    const [stone, brick, wood, palisade, fence, drystone, hedge, castle, tower] = await Promise.all([
      course('wall-dungeon-stone'),
      course('wall-brick'),
      course('wall-wood'),
      strip('line-palisade'),
      strip('line-fence'),
      strip('line-drystone'),
      strip('line-hedge'),
      strip('line-castle'),
      picture('part-tower'),
    ]);
    return { lines: { stone, brick, wood, palisade, fence, drystone, hedge, castle }, tower };
  })();
  return loading;
}

async function picture(slot: string): Promise<Texture> {
  const url = files[`./textures/${slot}.webp`];
  let texture: Texture;
  try {
    if (!url) throw new Error('no picture');
    const img = new Image();
    img.src = url;
    await img.decode();
    texture = Texture.from(img);
  } catch {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    if (!g) throw new Error('No 2D canvas for a wall line texture.');
    g.fillStyle = '#6e6c68';
    g.fillRect(0, 0, 8, 8);
    texture = Texture.from(c);
  }
  texture.source.style.addressModeU = 'repeat';
  texture.source.style.addressModeV = 'clamp-to-edge';
  texture.source.style.mipmapFilter = 'linear';
  texture.source.autoGenerateMipmaps = true;
  texture.source.updateMipmaps();
  return texture;
}
