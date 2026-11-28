/**
 * Floors of rooms (E-92, Teil B §16.4): per block a quad whose shader reads the block's floor field
 * (`core/build/floors.ts`). Stone slabs: each cell of the grid is laid – by a hash of where it lies,
 * so the DM and the TV lay the same – as one slab of a cell, two of a cell by half a cell, or four
 * of half a cell, each with its own cut of the stone picture, a little lighter or darker,
 * now and then mossy, with dark joints; boards along the room's longer side. Drawn over the ground,
 * under cliffs, rock and walls. A block's field is kept until it or a neighbour changes. Shared by
 * the DM window and the TV.
 */
import { BufferImageSource, Container, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import { BLOCK_CELLS, BLOCK_POINTS, type RasterBlock } from '../../core/build/terrain/block';
import type { CliffSource } from '../../core/build/terrain/cliffs';
import { FIELD_BORDER, FIELD_SIDE } from '../../core/build/terrain/rock';
import { floorField, type FloorChoice } from '../../core/build/floors';
import { fromCellSpace, type GridConfig } from '../../core/grid';

export interface FloorInput {
  readonly source: CliffSource;
  readonly rockGround: boolean;
  readonly grid: GridConfig;
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly choices: readonly FloorChoice[];
}

export interface FloorTextures {
  readonly stone: Texture;
  readonly wood: Texture;
}

const files = import.meta.glob('../build/textures/{terrain-ground-dungeon,floor-wood}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
let loading: Promise<FloorTextures> | null = null;

export function floorTextures(): Promise<FloorTextures> {
  loading ??= Promise.all(['terrain-ground-dungeon', 'floor-wood'].map(picture)).then(([stone, wood]) => ({ stone: stone!, wood: wood! }));
  return loading;
}

async function picture(slot: string): Promise<Texture> {
  const url = files[`../build/textures/${slot}.webp`];
  try {
    if (!url) throw new Error('no picture');
    const img = new Image();
    img.src = url;
    await img.decode();
    const t = Texture.from(img);
    t.source.style.addressMode = 'repeat';
    t.source.style.mipmapFilter = 'linear';
    t.source.autoGenerateMipmaps = true;
    t.source.updateMipmaps();
    return t;
  } catch {
    return Texture.WHITE;
  }
}

const VERTEX = `in vec2 aPosition;
in vec2 aLocal;
out vec2 vWorld;
out vec2 vLocal;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vWorld = aPosition;
  vLocal = aLocal;
}`;

const FRAGMENT = `#version 300 es
in vec2 vWorld;
in vec2 vLocal;
uniform sampler2D uField;
uniform sampler2D uStone;
uniform sampler2D uWood;
uniform float uCell;
uniform vec2 uOrigin;
uniform vec4 uArea;
out vec4 finalColor;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  if (vWorld.x < uArea.x || vWorld.y < uArea.y || vWorld.x > uArea.z || vWorld.y > uArea.w) discard;
  vec4 f = texelFetch(uField, ivec2(floor(vLocal)) + ivec2(${FIELD_BORDER}), 0);
  int kind = int(f.r * 255.0 + 0.5);
  if (kind == 0) discard;
  // Gradients before any branch: the mip level must not jump at a slab's edge.
  vec2 dx = dFdx(vWorld);
  vec2 dy = dFdy(vWorld);
  vec2 q = vLocal + uOrigin;
  vec3 c;
  if (kind == 1) {
    // In half cells: the cell this one lies in, and how it is laid – one slab of a cell, two of
    // a cell by half a cell, or four of half a cell (2½ to 5 ft at 5 ft a cell).
    vec2 u = q / 2.0;
    vec2 hb = floor(u / 2.0);
    vec2 l = u - hb * 2.0;
    float r = h(hb);
    vec2 size = r < 0.35 ? vec2(2.0) : r < 0.6 ? vec2(2.0, 1.0) : r < 0.85 ? vec2(1.0, 2.0) : vec2(1.0);
    vec2 o = floor(l / size) * size;
    vec2 id = hb * 2.0 + o;
    vec2 s = l - o;
    float edge = min(min(s.x, size.x - s.x), min(s.y, size.y - s.y));
    float px = max(fwidth(u.x), 1e-4);
    float joint = 1.0 - smoothstep(0.02, 0.02 + px * 1.5, edge);
    vec2 uv = vWorld / (uCell * 3.0) + vec2(h(id), h(id + 3.1)) * 7.0;
    c = textureGrad(uStone, uv, dx / (uCell * 3.0), dy / (uCell * 3.0)).rgb * (0.86 + 0.2 * h(id + 1.7));
    // Now and then a slab with a little moss, in its corner more than in its middle.
    c = mix(c, c * vec3(0.82, 0.95, 0.76), step(0.96, h(id + 5.3)) * (1.0 - smoothstep(0.0, 0.6, edge)) * 0.5);
    c *= 1.0 - joint * 0.5;
  } else {
    // Boards along the room's longer side; each row of the picture shifted along the boards by
    // chance, so its repeat does not line up into stripes.
    bool alongY = f.g > 0.5;
    float tile = uCell * 3.0;
    vec2 w = (alongY ? vWorld.yx : vWorld) / tile;
    w.x += h(vec2(floor(w.y), 4.1)) * 9.0;
    vec2 gx = (alongY ? dx.yx : dx) / tile;
    vec2 gy = (alongY ? dy.yx : dy) / tile;
    c = textureGrad(uWood, w, gx, gy).rgb;
  }
  finalColor = vec4(c, 1.0);
}`;

interface Kept {
  readonly refs: readonly (RasterBlock | undefined)[];
  readonly look: string;
  readonly texture: Texture;
  readonly any: boolean;
}

export interface FloorLayer {
  readonly view: Container;
  /** Shows the floors of `input`; true if that changed what is drawn. */
  set(input: FloorInput | null, textures: FloorTextures | null): boolean;
  destroy(): void;
}

export function createFloorLayer(): FloorLayer {
  const view = new Container();
  const kept = new Map<string, Kept>();
  let shownKey = '';
  let shownBlocks: ReadonlyMap<string, RasterBlock> | null = null;

  const clear = () => {
    for (const child of view.removeChildren()) {
      if (child instanceof Mesh) {
        child.geometry.destroy(true);
        child.shader?.destroy();
      }
      child.destroy();
    }
  };

  return {
    view,
    set(input, textures) {
      const key = input && textures ? JSON.stringify([input.choices, input.rockGround, input.grid, input.area, input.source.missingIsUnknown]) : '';
      if (key === shownKey && input?.source.blocks === shownBlocks) return false;
      shownKey = key;
      shownBlocks = input?.source.blocks ?? null;
      clear();
      if (!input || !textures) {
        for (const k of kept.values()) k.texture.destroy(true);
        kept.clear();
        return true;
      }
      const cell = input.grid.cellWidth;
      const area = [input.area.x, input.area.y, input.area.x + input.area.width, input.area.y + input.area.height];
      const keys = [...input.source.blocks.keys()].sort();
      for (const k of [...kept.keys()]) if (!keys.includes(k)) {
        kept.get(k)!.texture.destroy(true);
        kept.delete(k);
      }
      for (const key of keys) {
        const [bx, by] = key.split('_').map(Number) as [number, number];
        const refs: (RasterBlock | undefined)[] = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) refs.push(input.source.blocks.get(`${bx + dx}_${by + dy}`));
        let k = kept.get(key);
        if (!k || k.look !== shownKey || k.refs.some((r, i) => r !== refs[i])) {
          k?.texture.destroy(true);
          const data = floorField(input.source, input.rockGround, input.grid, bx, by, input.choices);
          let any = false;
          for (let i = 0; i < data.length; i += 4)
            if (data[i]) {
              any = true;
              break;
            }
          const texture = new Texture({ source: new BufferImageSource({ resource: data, width: FIELD_SIDE, height: FIELD_SIDE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' }) });
          texture.source.style.scaleMode = 'nearest';
          k = { refs, look: shownKey, texture, any };
          kept.set(key, k);
        }
        if (!k.any) continue;
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].map(([u, v]) => fromCellSpace(input.grid, { x: (bx + u!) * BLOCK_CELLS, y: (by + v!) * BLOCK_CELLS }));
        const geometry = new Geometry({
          attributes: { aPosition: new Float32Array(corners.flatMap((p) => [p.x, p.y])), aLocal: new Float32Array([0, 0, BLOCK_POINTS, 0, BLOCK_POINTS, BLOCK_POINTS, 0, BLOCK_POINTS]) },
          indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
        });
        const shader = Shader.from({
          gl: { vertex: VERTEX, fragment: FRAGMENT },
          resources: {
            uField: k.texture.source,
            uStone: textures.stone.source,
            uWood: textures.wood.source,
            floorUniforms: { uCell: { value: cell, type: 'f32' }, uOrigin: { value: [bx * BLOCK_POINTS, by * BLOCK_POINTS], type: 'vec2<f32>' }, uArea: { value: area, type: 'vec4<f32>' } },
          },
        });
        view.addChild(new Mesh({ geometry, shader }));
      }
      return true;
    },
    destroy() {
      clear();
      for (const k of kept.values()) k.texture.destroy(true);
      kept.clear();
      view.destroy({ children: true });
    },
  };
}
