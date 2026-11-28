/**
 * The pictures solid rock is drawn with (E-92): the dungeon's rock seen from above for its surface
 * (`terrain-dungeon-rock`, DC-128c) and the top of a wall of cut stone for the crown of built walls
 * (`wall-dungeon-stone`, DC-107) – both seamless already, shipped in `./textures`. Loaded once,
 * repeating and mipmapped; a missing picture draws as plain grey. Shared by the DM window and the TV.
 */
import { Texture } from 'pixi.js';

export interface RockTextures {
  readonly rock: Texture;
  readonly crown: Texture;
}

const files = import.meta.glob('./textures/{terrain-dungeon-rock,wall-dungeon-stone}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let loading: Promise<RockTextures> | null = null;

/** The rock pictures, loaded once. */
export function rockTextures(): Promise<RockTextures> {
  loading ??= Promise.all([picture('terrain-dungeon-rock', '#3a3632'), picture('wall-dungeon-stone', '#6e6c68')]).then(([rock, crown]) => ({ rock, crown }));
  return loading;
}

async function picture(slot: string, stand: string): Promise<Texture> {
  const url = files[`./textures/${slot}.webp`];
  const img = new Image();
  let texture: Texture;
  try {
    if (!url) throw new Error('no picture');
    img.src = url;
    await img.decode();
    texture = Texture.from(img);
  } catch {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    if (!g) throw new Error('No 2D canvas for a rock texture.');
    g.fillStyle = stand;
    g.fillRect(0, 0, 8, 8);
    texture = Texture.from(c);
  }
  texture.source.style.addressMode = 'repeat';
  texture.source.style.mipmapFilter = 'linear';
  texture.source.autoGenerateMipmaps = true;
  texture.source.updateMipmaps();
  return texture;
}
