/**
 * Paths (E-102, DC-156): each path's strip – a path texture in Dungeondraft's format repeated along
 * it, stretched across its width – drawn as a mesh, faded where its ends fade. "Under" paths come
 * first. A path whose picture is not loaded yet is not drawn meanwhile.
 */
import { Container, Geometry, ImageSource, Mesh, Shader, Texture } from "pixi.js";
import type { PathStrip } from "../../core/pathLines";

export type PathImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface PathShape {
  /** What the path looks like and where (a shape with the same key is not built again). */
  readonly key: string;
  readonly strip: PathStrip;
  readonly image: PathImage | null;
}

export interface PathLayer {
  readonly container: Container;
  /** The paths in drawing order. */
  set(paths: readonly PathShape[]): void;
  destroy(): void;
}

const VERTEX = `in vec2 aPosition;
in vec2 aUV;
in float aAlpha;
out vec2 vUV;
out float vAlpha;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vAlpha = aAlpha;
}`;

// The texture repeats along the path (its source repeats); premultiplied, so the fade scales it all.
// No tint or container alpha: paths are drawn as they are (the storey picture takes them so too).
const FRAGMENT = `in vec2 vUV;
in float vAlpha;
out vec4 finalColor;
uniform sampler2D uTexture;
void main() {
  finalColor = texture(uTexture, vUV) * vAlpha;
}`;

interface Built {
  readonly mesh: Mesh<Geometry, Shader>;
  readonly shader: Shader;
  readonly geometry: Geometry;
}

export function createPathLayer(): PathLayer {
  const container = new Container();
  container.label = "paths";
  const built = new Map<string, Built>();
  const sources = new Map<PathImage, ImageSource>();

  const sourceOf = (image: PathImage): ImageSource => {
    let src = sources.get(image);
    if (!src) {
      // Repeated along the path only: across it the picture's edges must not bleed into each other.
      src = new ImageSource({ resource: image, addressModeU: "repeat", addressModeV: "clamp-to-edge", scaleMode: "linear", autoGenerateMipmaps: true });
      sources.set(image, src);
    }
    return src;
  };

  const build = (p: PathShape, image: PathImage): Built => {
    const geometry = new Geometry({
      attributes: {
        aPosition: new Float32Array(p.strip.positions),
        aUV: new Float32Array(p.strip.uvs),
        aAlpha: new Float32Array(p.strip.alphas),
      },
      indexBuffer: new Uint32Array(p.strip.indices),
    });
    const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT }, resources: { uTexture: sourceOf(image) } });
    // Its texture is the shared white one: destroying the mesh must not reach the path's picture.
    const mesh = new Mesh({ geometry, shader, texture: Texture.WHITE });
    return { mesh, shader, geometry };
  };

  const drop = (b: Built) => {
    container.removeChild(b.mesh);
    // The shader first: no texture is destroyed while still bound to it (DC-004).
    b.shader.destroy();
    b.mesh.destroy();
    b.geometry.destroy();
  };

  return {
    container,
    set(paths) {
      const drawn = paths.filter((p): p is PathShape & { image: PathImage } => p.image !== null && p.strip.indices.length > 0);
      const keep = new Set(drawn.map((p) => p.key));
      for (const [key, b] of built) {
        if (!keep.has(key)) {
          drop(b);
          built.delete(key);
        }
      }
      drawn.forEach((p, index) => {
        let b = built.get(p.key);
        if (!b) {
          b = build(p, p.image);
          built.set(p.key, b);
        }
        container.addChildAt(b.mesh, Math.min(index, container.children.length));
      });
      const used = new Set(drawn.map((p) => p.image));
      for (const [image, src] of sources) {
        if (!used.has(image)) {
          src.destroy();
          sources.delete(image);
        }
      }
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      for (const src of sources.values()) src.destroy();
      sources.clear();
      container.destroy();
    },
  };
}
