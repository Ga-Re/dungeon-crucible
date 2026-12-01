/**
 * A storey's cave (DC-155, E-108), as Dungeondraft's: rock where nothing is dug – over the whole storey,
 * or only its band round the cave – drawn from the cave's mask (stretched over the map, R dug, G the
 * band) above the painted ground and below everything else; the dug part shows what lies below.
 */
import { BufferImageSource, Container, Mesh, MeshGeometry, Shader, Texture, UniformGroup } from "pixi.js";
import type { CaveMask } from "../../core/cave";

export interface CaveLook {
  /** The map's size in map pixels: the mask is stretched over it. */
  readonly width: number;
  readonly height: number;
  readonly mask: CaveMask;
  /** Changes whenever the mask changed in place – dug, or its band worked out (it is uploaded again). */
  readonly revision: string;
  /** Rock over the whole storey; false: only the band (G of the mask). */
  readonly rockAll: boolean;
  /** The rock's colour, 0–1 each. */
  readonly rock: readonly [number, number, number];
}

export interface CaveLayer {
  readonly container: Container;
  /** Shows `look`, or nothing with null. */
  set(look: CaveLook | null): void;
  destroy(): void;
}

const VERTEX = `in vec2 aPosition;
out vec2 vPos;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vPos = aPosition;
}`;

const FRAGMENT = `in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uMask;
uniform vec2 uSize;
uniform vec3 uRock;
uniform float uAll;
void main() {
  vec4 m = texture(uMask, vPos / uSize);
  // The mask is soft by a texel: its middle is the edge, sharpened a little.
  float dug = smoothstep(0.35, 0.65, m.r);
  float cover = uAll > 0.5 ? 1.0 : m.g;
  float alpha = (1.0 - dug) * cover;
  if (alpha < 0.002) discard;
  finalColor = vec4(uRock * alpha, alpha);
}`;

function maskSource(mask: CaveMask): BufferImageSource {
  return new BufferImageSource({
    // The same memory: digging in place and `update()` upload the new mask.
    resource: new Uint8Array(mask.data.buffer, mask.data.byteOffset, mask.data.byteLength),
    width: mask.width,
    height: mask.height,
    format: "rgba8unorm",
    alphaMode: "no-premultiply-alpha",
    scaleMode: "linear",
  });
}

export function createCaveLayer(): CaveLayer {
  const container = new Container();
  container.label = "cave";
  let built: {
    mesh: Mesh<MeshGeometry, Shader>;
    shader: Shader;
    geometry: MeshGeometry;
    uniforms: UniformGroup;
    source: BufferImageSource;
    mask: CaveMask;
    revision: string;
    width: number;
    height: number;
  } | null = null;

  const drop = () => {
    if (!built) return;
    container.removeChild(built.mesh);
    // The shader first: no texture is destroyed while still bound to it (DC-004).
    built.shader.destroy();
    built.mesh.destroy();
    built.geometry.destroy();
    built.source.destroy();
    built = null;
  };

  return {
    container,
    set(look) {
      if (!look) {
        drop();
        return;
      }
      if (!built || built.mask !== look.mask || built.width !== look.width || built.height !== look.height) {
        drop();
        const source = maskSource(look.mask);
        const uniforms = new UniformGroup({
          uSize: { value: new Float32Array([look.width, look.height]), type: "vec2<f32>" },
          uRock: { value: new Float32Array(look.rock), type: "vec3<f32>" },
          uAll: { value: look.rockAll ? 1 : 0, type: "f32" },
        });
        const geometry = new MeshGeometry({
          positions: new Float32Array([0, 0, look.width, 0, look.width, look.height, 0, look.height]),
          uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
          indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
        });
        const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT, preferredFragmentPrecision: "highp" }, resources: { uMask: source, caveUniforms: uniforms } });
        // Its texture is the shared white one: destroying the mesh must not reach it (see `drop`).
        const mesh = new Mesh({ geometry, shader, texture: Texture.WHITE });
        container.addChild(mesh);
        built = { mesh, shader, geometry, uniforms, source, mask: look.mask, revision: look.revision, width: look.width, height: look.height };
        return;
      }
      if (built.revision !== look.revision) {
        built.source.update();
        built.revision = look.revision;
      }
      built.uniforms.uniforms.uRock = new Float32Array(look.rock);
      built.uniforms.uniforms.uAll = look.rockAll ? 1 : 0;
    },
    destroy() {
      drop();
      container.destroy();
    },
  };
}
