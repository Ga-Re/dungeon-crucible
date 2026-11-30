/**
 * The painted ground (E-102, DC-146), as Dungeondraft's terrain: up to eight tiled textures, mixed
 * per pixel by their weights (two RGBA textures stretched over the map). "Organic" lets the
 * textures' own light and dark decide the edges between them (height blending), "smooth" fades
 * them. Where the weights add up to less than full, what lies below (the map's picture) shows.
 */
import { BufferImageSource, Container, ImageSource, Mesh, MeshGeometry, Shader, Texture, UniformGroup } from "pixi.js";
import type { TerrainWeights } from "../../core/terrain";

export type TerrainImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface TerrainLook {
  /** The map's size in map pixels: the weights are stretched over it. */
  readonly width: number;
  readonly height: number;
  readonly weights: TerrainWeights;
  /** Changes whenever the weights were painted in place (they are uploaded again). */
  readonly revision: number;
  /** Per slot its texture; null: none chosen or not loaded yet (the slot is not drawn). */
  readonly textures: readonly (TerrainImage | null)[];
  readonly blend: "organic" | "smooth";
  /** The size of one texture tile in map pixels. */
  readonly tilePx: number;
}

export interface TerrainLayer {
  readonly container: Container;
  /** Shows `look`, or nothing with null. */
  set(look: TerrainLook | null): void;
  destroy(): void;
}

const SLOTS = 8;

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

const slots = Array.from({ length: SLOTS }, (_, k) => k);

const each = (line: (k: string) => string, join = "\n") => slots.map((k) => line(String(k))).join(join);
const W = ["wa.r", "wa.g", "wa.b", "wa.a", "wb.r", "wb.g", "wb.b", "wb.a"];

// Spelled out per slot, without arrays: samplers index only by constants, and PixiJS may compile
// the shader as GLSL ES 1.0 (no array constructors).
const FRAGMENT = `in vec2 vPos;
out vec4 finalColor;
uniform sampler2D uW1;
uniform sampler2D uW2;
${each((k) => `uniform sampler2D uT${k};`)}
uniform vec2 uSize;
uniform float uTile;
uniform float uOrganic;
uniform vec4 uHas1;
uniform vec4 uHas2;
float score(float w, float total, vec3 c) {
  // Organic: a texture's bright parts (stones, tufts) win first where two meet; smooth: by weight.
  float h = dot(c, vec3(0.299, 0.587, 0.114));
  return w > 0.002 ? w / total + uOrganic * (h - 0.5) * 0.7 : -10.0;
}
void main() {
  vec2 wuv = vPos / uSize;
  vec4 wa = texture(uW1, wuv) * uHas1;
  vec4 wb = texture(uW2, wuv) * uHas2;
${each((k) => `  float w${k} = ${W[Number(k)]!};`)}
  float total = ${each((k) => `w${k}`, " + ")};
  if (total < 0.002) discard;
  vec2 tuv = vPos / uTile;
${each((k) => `  vec3 c${k} = texture(uT${k}, tuv).rgb;`)}
${each((k) => `  float s${k} = score(w${k}, total, c${k});`)}
  float best = ${slots.slice(1).reduce((acc, k) => `max(${acc}, s${String(k)})`, "s0")};
  float edge = best - 0.12;
${each((k) => `  float b${k} = uOrganic > 0.5 ? max(s${k} - edge, 0.0) : w${k};`)}
  vec3 colour = ${each((k) => `c${k} * b${k}`, " + ")};
  float sum = ${each((k) => `b${k}`, " + ")};
  float alpha = min(total, 1.0);
  finalColor = vec4(colour / max(sum, 0.0001) * alpha, alpha);
}`;

function weightSource(data: Uint8ClampedArray, width: number, height: number): BufferImageSource {
  return new BufferImageSource({
    // The same memory: painting in place and `update()` upload the new weights.
    resource: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    width,
    height,
    format: "rgba8unorm",
    // Each channel is a weight of its own: never premultiplied.
    alphaMode: "no-premultiply-alpha",
    scaleMode: "linear",
  });
}

export function createTerrainLayer(): TerrainLayer {
  const container = new Container();
  container.label = "terrain";
  let built: {
    mesh: Mesh<MeshGeometry, Shader>;
    shader: Shader;
    geometry: MeshGeometry;
    uniforms: UniformGroup;
    a: BufferImageSource;
    b: BufferImageSource;
    weights: TerrainWeights;
    revision: number;
    textures: readonly (TerrainImage | null)[];
    width: number;
    height: number;
  } | null = null;
  // A texture per picture, kept while a slot uses it.
  const tiles = new Map<TerrainImage, ImageSource>();

  const tileOf = (image: TerrainImage): ImageSource => {
    let src = tiles.get(image);
    if (!src) {
      src = new ImageSource({ resource: image, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: true });
      tiles.set(image, src);
    }
    return src;
  };

  const drop = () => {
    if (!built) return;
    container.removeChild(built.mesh);
    // The shader first: no texture is destroyed while still bound to it (DC-004).
    built.shader.destroy();
    built.mesh.destroy();
    built.geometry.destroy();
    built.a.destroy();
    built.b.destroy();
    built = null;
  };

  const forgetTiles = (keep: readonly (TerrainImage | null)[]) => {
    for (const [image, src] of tiles) {
      if (!keep.includes(image)) {
        src.destroy();
        tiles.delete(image);
      }
    }
  };

  const sameTextures = (x: readonly (TerrainImage | null)[], y: readonly (TerrainImage | null)[]) =>
    slots.every((k) => (x[k] ?? null) === (y[k] ?? null));

  return {
    container,
    set(look) {
      if (!look) {
        drop();
        forgetTiles([]);
        return;
      }
      const { weights } = look;
      if (built && built.weights === weights && built.width === look.width && built.height === look.height && sameTextures(built.textures, look.textures)) {
        if (built.revision !== look.revision) {
          built.a.update();
          built.b.update();
          built.revision = look.revision;
        }
        built.uniforms.uniforms.uTile = Math.max(1, look.tilePx);
        built.uniforms.uniforms.uOrganic = look.blend === "organic" ? 1 : 0;
        return;
      }
      drop();
      const a = weightSource(weights.a, weights.width, weights.height);
      const b = weightSource(weights.b, weights.width, weights.height);
      const has = slots.map((k) => (look.textures[k] ? 1 : 0));
      const uniforms = new UniformGroup({
        uSize: { value: new Float32Array([look.width, look.height]), type: "vec2<f32>" },
        uTile: { value: Math.max(1, look.tilePx), type: "f32" },
        uOrganic: { value: look.blend === "organic" ? 1 : 0, type: "f32" },
        uHas1: { value: new Float32Array(has.slice(0, 4)), type: "vec4<f32>" },
        uHas2: { value: new Float32Array(has.slice(4)), type: "vec4<f32>" },
      });
      const resources: Record<string, unknown> = { uW1: a, uW2: b, terrainUniforms: uniforms };
      for (const k of slots) {
        const image = look.textures[k] ?? null;
        resources[`uT${String(k)}`] = image ? tileOf(image) : Texture.WHITE.source;
      }
      forgetTiles(look.textures);
      const geometry = new MeshGeometry({
        positions: new Float32Array([0, 0, look.width, 0, look.width, look.height, 0, look.height]),
        uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
        indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
      });
      const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT, preferredFragmentPrecision: "highp" }, resources });
      // Its texture is the shared white one: destroying the mesh must not reach it (see `drop`).
      const mesh = new Mesh({ geometry, shader, texture: Texture.WHITE });
      container.addChild(mesh);
      built = { mesh, shader, geometry, uniforms, a, b, weights, revision: look.revision, textures: [...look.textures], width: look.width, height: look.height };
    },
    destroy() {
      drop();
      forgetTiles([]);
      container.destroy();
    },
  };
}
