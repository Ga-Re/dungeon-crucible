/**
 * Snow lying on the map (E-97, Teil B §20.5): in winter or while it snows, the Winter biome's snow
 * over the open ground – drawn over the ground and under floors, paths, water, cliffs, shading,
 * rock and what is scattered, so roofed floors, trodden paths, water and cliff faces stay bare and
 * the light and shadow fall on the snow. Patchy: a soft mask worked out once on the CPU (the same
 * on the DM's side and the TV for the same map area), small holes where the ground shows through.
 * Shared by the DM window and the TV.
 */
import { BufferImageSource, Container, Geometry, Mesh, Shader, Texture, UniformGroup } from 'pixi.js';
import { hashNoise } from '../../core/build/variance';
import type { Surface } from '../build/terrainTextures';

export interface SnowInput {
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly cell: number;
  readonly surface: Surface;
}

export interface SnowCover {
  readonly view: Container;
  set(input: SnowInput | null): void;
  destroy(): void;
}

const VERTEX = `in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
out vec2 vWorld;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vWorld = aPosition;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
out vec4 finalColor;
uniform sampler2D uTex;
uniform sampler2D uMask;
uniform float uTile;
void main() {
  float a = texture(uMask, vUV).a;
  if (a <= 0.01) discard;
  vec3 c = texture(uTex, vWorld / uTile).rgb;
  finalColor = vec4(c * a, a);
}`;

/** Mask texels per cell: soft, coarse patches. */
const PER_CELL = 2;
/** No mask side larger than this. */
const MAX_SIDE = 1024;

/** Value noise at (x, y) in texels, `scale` texels per feature. */
function valueNoise(x: number, y: number, scale: number, seed: number): number {
  const fx = x / scale;
  const fy = y / scale;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hashNoise(ix, iy, seed);
  const b = hashNoise(ix + 1, iy, seed);
  const c = hashNoise(ix, iy + 1, seed);
  const d = hashNoise(ix + 1, iy + 1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

/** The snow's coverage over the area: mostly snow, soft gaps, a few holes (alpha 0…255). */
export function snowMask(widthCells: number, heightCells: number): { width: number; height: number; alpha: Uint8Array } {
  const width = Math.max(1, Math.min(MAX_SIDE, Math.ceil(widthCells * PER_CELL)));
  const height = Math.max(1, Math.min(MAX_SIDE, Math.ceil(heightCells * PER_CELL)));
  const alpha = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Patches of a few cells, frayed finer: no gap as large as a whole small map.
      const n = 0.6 * valueNoise(x, y, 4 * PER_CELL, 71) + 0.4 * valueNoise(x, y, 1.5 * PER_CELL, 73);
      // Most of it white; thinner where the noise is low, open in its deepest dips (about a tenth of the ground).
      const t = Math.min(1, Math.max(0, (n - 0.24) / 0.18));
      alpha[y * width + x] = Math.round(255 * 0.9 * t * t * (3 - 2 * t));
    }
  }
  return { width, height, alpha };
}

export function createSnowCover(): SnowCover {
  const view = new Container();
  let mesh: Mesh<Geometry, Shader> | null = null;
  let mask: Texture | null = null;
  let key = '';
  const drop = () => {
    // Pixi 8 leaves a mesh's geometry and shader behind: freed with it.
    if (mesh) {
      mesh.geometry.destroy(true);
      mesh.shader?.destroy();
      mesh.destroy();
    }
    mesh = null;
    mask?.destroy(true);
    mask = null;
    key = '';
  };
  return {
    view,
    set(input) {
      if (!input || input.area.width <= 0 || input.area.height <= 0) return drop();
      const next = JSON.stringify([input.area, input.cell, input.surface.tileCells]);
      if (mesh && next === key) return;
      drop();
      const { x, y, width, height } = input.area;
      const m = snowMask(width / input.cell, height / input.cell);
      const data = new Uint8Array(m.width * m.height * 4);
      for (let i = 0; i < m.alpha.length; i++) data[i * 4 + 3] = m.alpha[i]!;
      const source = new BufferImageSource({ resource: data, width: m.width, height: m.height, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' });
      source.style.scaleMode = 'linear';
      source.style.addressMode = 'clamp-to-edge';
      mask = new Texture({ source });
      const geometry = new Geometry({
        attributes: { aPosition: new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height]), aUV: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]) },
        indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
      });
      const uniforms = new UniformGroup({ uTile: { value: input.surface.tileCells * input.cell, type: 'f32' } });
      mesh = new Mesh({ geometry, shader: Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT }, resources: { uTex: input.surface.texture.source, uMask: mask.source, snow: uniforms } }) });
      view.addChild(mesh);
      key = next;
    },
    destroy() {
      drop();
      view.destroy();
    },
  };
}
