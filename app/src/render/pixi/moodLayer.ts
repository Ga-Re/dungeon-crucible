/**
 * The mood's light over the map (E-71, E-97): one quad over the map area that multiplies the
 * light's colour and brightness onto everything under it (ground, water, assets) – under the
 * lights, figures and fog, so glows and figures keep their colour. Where lights shine (a dark map's
 * lit areas, given as a soft mask), the mood's darkness gives way: at night the lights carry the
 * scene. Cloud shadows drift over it with the wind (E-97), darkening lit areas too. At noon in
 * clear weather without clouds nothing is drawn. Shared by the DM window and the TV.
 */
import { BufferImageSource, Container, Geometry, Mesh, Shader, Texture, UniformGroup } from 'pixi.js';
import type { Size } from './camera';

/** The lit areas as a soft mask over the map: alpha 255 where unlit, 0 where lit; `texel` map px per mask texel. */
export interface LitMask {
  readonly width: number;
  readonly height: number;
  readonly texel: number;
  readonly alpha: Uint8Array;
}

const VERTEX = `in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
out vec2 vWorld;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uMaskScale;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV * uMaskScale;
  vWorld = aPosition;
}`;

/**
 * Multiplied onto what lies under it: the tint where unlit, white (nothing) where a light shines;
 * cloud shadows over all, large soft patches drifting with the wind.
 */
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
out vec4 finalColor;
uniform sampler2D uMask;
uniform vec3 uTint;
uniform float uClouds;
uniform float uCell;
uniform float uTime;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float unlit = texture(uMask, vUV).a;
  vec3 c = mix(vec3(1.0), uTint, unlit);
  if (uClouds > 0.0) {
    vec2 p = vWorld / (uCell * 16.0) + vec2(uTime * 0.02, uTime * 0.008);
    float n = 0.65 * vnoise(p) + 0.35 * vnoise(p * 2.3 + 7.3);
    c *= 1.0 - uClouds * 0.32 * smoothstep(0.45, 0.75, n);
  }
  finalColor = vec4(c, 1.0);
}`;

export interface MoodLayer {
  readonly view: Container;
  /**
   * The mood's light (`tint`: colour × brightness, 0…1 each) over a map of `size`, giving way where
   * `lit` shows, and cloud shadows (`clouds` 0…1, patches of about 16 × `cell`); white without
   * clouds, or no size: nothing.
   */
  set(tint: readonly [number, number, number], size: Size | null, lit: LitMask | null, clouds?: { amount: number; cell: number; animated: boolean }): void;
  /** The time (s): clouds drift; true while they move. */
  setTime(seconds: number): boolean;
  destroy(): void;
}

/** A texture of one texel, fully unlit: the whole map takes the mood. */
function unlitTexture(): Texture {
  const source = new BufferImageSource({ resource: new Uint8Array([0, 0, 0, 255]), width: 1, height: 1, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' });
  return new Texture({ source });
}

function maskTextureOf(m: LitMask): Texture {
  const data = new Uint8Array(m.width * m.height * 4);
  for (let i = 0; i < m.alpha.length; i++) data[i * 4 + 3] = m.alpha[i]!;
  const source = new BufferImageSource({ resource: data, width: m.width, height: m.height, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' });
  source.style.scaleMode = 'linear';
  source.style.addressMode = 'clamp-to-edge';
  return new Texture({ source });
}

export function createMoodLayer(): MoodLayer {
  const view = new Container();
  let mesh: Mesh<Geometry, Shader> | null = null;
  let texture: Texture | null = null;
  const mood = new UniformGroup({
    uTint: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
    uClouds: { value: 0, type: 'f32' },
    uCell: { value: 100, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
    uMaskScale: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
  });
  let drifting = false;
  /** The size the mesh was built for, and the mask it shows: a new lighting swaps the mask only. */
  let builtSize = '';
  let shownLit: LitMask | null | undefined;
  const dropTexture = () => {
    texture?.destroy(true);
    texture = null;
    shownLit = undefined;
  };
  const drop = () => {
    // Pixi 8 leaves a mesh's geometry and shader behind: freed with it.
    if (mesh) {
      mesh.geometry.destroy(true);
      mesh.shader?.destroy();
      mesh.destroy();
    }
    mesh = null;
    builtSize = '';
    dropTexture();
  };
  return {
    view,
    set(tint, size, lit, clouds) {
      const white = tint.every((c) => c >= 0.999);
      const cloudy = !!clouds && clouds.amount > 0;
      if ((white && !cloudy) || !size || size.width <= 0 || size.height <= 0) {
        drop();
        drifting = false;
        return;
      }
      if (shownLit !== lit) {
        const old = texture;
        texture = lit ? maskTextureOf(lit) : unlitTexture();
        shownLit = lit;
        // The mask covers its own texels: its far edge may lie a little beyond the map's.
        const scale = mood.uniforms.uMaskScale as Float32Array;
        scale[0] = lit ? size.width / (lit.width * lit.texel) : 1;
        scale[1] = lit ? size.height / (lit.height * lit.texel) : 1;
        // Swapped in before the old one goes: a texture destroyed while bound leaves the shader a hole.
        if (mesh) mesh.shader!.resources['uMask'] = texture.source;
        old?.destroy(true);
      }
      const sizeKey = `${size.width}x${size.height}`;
      if (!mesh || builtSize !== sizeKey) {
        if (mesh) {
          mesh.geometry.destroy(true);
          mesh.shader?.destroy();
          mesh.destroy();
        }
        const geometry = new Geometry({
          attributes: {
            aPosition: new Float32Array([0, 0, size.width, 0, size.width, size.height, 0, size.height]),
            aUV: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
          },
          indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
        });
        const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT }, resources: { uMask: texture!.source, mood } });
        mesh = new Mesh({ geometry, shader });
        mesh.blendMode = 'multiply';
        view.addChild(mesh);
        builtSize = sizeKey;
      }
      const u = mood.uniforms.uTint as Float32Array;
      u[0] = tint[0];
      u[1] = tint[1];
      u[2] = tint[2];
      mood.uniforms.uClouds = cloudy ? clouds!.amount : 0;
      mood.uniforms.uCell = clouds?.cell ?? 100;
      drifting = cloudy && !!clouds!.animated;
      if (!drifting) mood.uniforms.uTime = 0;
      mood.update();
    },
    setTime(seconds) {
      if (!mesh || !drifting) return false;
      mood.uniforms.uTime = seconds % 3600;
      mood.update();
      return true;
    },
    destroy() {
      drop();
      view.destroy();
    },
  };
}
