/**
 * The mood's light over the map (E-71, E-97): one quad over the map area that multiplies the
 * light's colour and brightness onto everything under it (ground, water, assets) – under the
 * lights, figures and fog, so glows and figures keep their colour. Where lights shine (a dark map's
 * lit areas, given as a soft mask), the mood's darkness gives way: at night the lights carry the
 * scene. At noon in clear weather nothing is drawn. Shared by the DM window and the TV.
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
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
}`;

/** Multiplied onto what lies under it: the tint where unlit, white (nothing) where a light shines. */
const FRAGMENT = `#version 300 es
precision mediump float;
in vec2 vUV;
out vec4 finalColor;
uniform sampler2D uMask;
uniform vec3 uTint;
void main() {
  float unlit = texture(uMask, vUV).a;
  finalColor = vec4(mix(vec3(1.0), uTint, unlit), 1.0);
}`;

export interface MoodLayer {
  readonly view: Container;
  /** The mood's light (`tint`: colour × brightness, 0…1 each) over a map of `size`, giving way where `lit` shows; white or no size: nothing. */
  set(tint: readonly [number, number, number], size: Size | null, lit: LitMask | null): void;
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
  const mood = new UniformGroup({ uTint: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' } });
  let builtFor: { size: string; lit: LitMask | null } | null = null;
  const drop = () => {
    mesh?.destroy();
    mesh = null;
    texture?.destroy(true);
    texture = null;
    builtFor = null;
  };
  return {
    view,
    set(tint, size, lit) {
      const white = tint.every((c) => c >= 0.999);
      if (white || !size || size.width <= 0 || size.height <= 0) {
        drop();
        return;
      }
      const sizeKey = `${size.width}x${size.height}`;
      if (!mesh || !builtFor || builtFor.size !== sizeKey || builtFor.lit !== lit) {
        drop();
        texture = lit ? maskTextureOf(lit) : unlitTexture();
        // The mask covers its own texels: its far edge may lie a little beyond the map's.
        const u = lit ? size.width / (lit.width * lit.texel) : 1;
        const v = lit ? size.height / (lit.height * lit.texel) : 1;
        const geometry = new Geometry({
          attributes: {
            aPosition: new Float32Array([0, 0, size.width, 0, size.width, size.height, 0, size.height]),
            aUV: new Float32Array([0, 0, u, 0, u, v, 0, v]),
          },
          indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
        });
        const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT }, resources: { uMask: texture.source, mood } });
        mesh = new Mesh({ geometry, shader });
        mesh.blendMode = 'multiply';
        view.addChild(mesh);
        builtFor = { size: sizeKey, lit };
      }
      const u = mood.uniforms.uTint as Float32Array;
      u[0] = tint[0];
      u[1] = tint[1];
      u[2] = tint[2];
      mood.update();
    },
    destroy() {
      drop();
      view.destroy();
    },
  };
}
