// Fog masks on the graphics card (DC-182, DC-184): the revealed polygons are filled by the graphics
// card from their kept shapes (`areas.ts`), then shrunk, blurred, mixed and copied by shaders – a fog change costs the page a few draw calls
// instead of passes over a million texels. `soft-mask.ts` says what the result has to be.
import {
  Mesh,
  MeshGeometry,
  RenderTexture,
  Shader,
  Texture,
  UniformGroup,
  type Renderer as PixiRenderer,
  type TextureSource,
} from "pixi.js";
import type { Polygon } from "../../core/poly/types";
import type { Size } from "./camera";
import type { Grid, SpreadShares } from "./fog-spread";
import { drawAreas } from "./areas";

/** Longest side of a fog mask in texels: enough for a soft edge. */
export const MASK_SIDE = 1024;

/** A fog's alpha over the map as a texture (black, alpha = fog), one texel per `texel` map pixels. */
export interface GpuMask {
  readonly texture: Texture;
  readonly width: number;
  readonly height: number;
  readonly texel: number;
}

export interface MaskMaker {
  /**
   * The fog mask of `revealed` over `map`: softened inside the revealed area by `softEdge` map
   * pixels as `softFogAlpha` does, or hard without one. The caller owns it.
   */
  soft(revealed: readonly Polygon[], map: Size, softEdge: number): GpuMask;
  /** The revealed polygons as the graphics card fills them (255 revealed, 0 not), read back: for the check on the device. */
  painted(revealed: readonly Polygon[], map: Size): Grid;
  /** Another texture with the same content: every fog layer owns the textures it shows. */
  copy(mask: GpuMask): GpuMask;
  /** A running fade as it looks at `mix` (the fade shaders' formula), as a mask of its own. */
  mixed(fade: { readonly from: Texture; readonly to: Texture; readonly order: Texture; readonly shares: SpreadShares }, mix: number, like: GpuMask): GpuMask;
  /** The mask scaled down by `factor` (each texel the mean of its block) and read back: for the spread order. */
  coarse(mask: GpuMask, factor: number): Grid;
  destroy(): void;
}

// GLSL ES 3.00 throughout: loops over a radius that is a uniform, and single texels by index.
const VERTEX = `#version 300 es
in vec2 aPosition;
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

// One erosion pass along uStep: a texel stays revealed only if no hidden texel lies within
// uRadius. Revealed is red at or above uLevel – in the painted picture only fully covered texels
// (anti-aliased edges stay hidden).
const ERODE = `#version 300 es
in vec2 vUV;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform int uRadius;
uniform float uLevel;
out vec4 finalColor;
void main() {
  float open = 1.0;
  for (int i = -uRadius; i <= uRadius; i++) open = min(open, step(uLevel, texture(uSource, vUV + float(i) * uStep).r));
  finalColor = vec4(open, open, open, 1.0);
}`;

// One box blur pass over 2·uRadius+1 texels along uStep, rounded down. The last pass (uLast)
// turns the revealed share into fog alpha, thinning out gently at both ends (smoothstep).
const BLUR = `#version 300 es
in vec2 vUV;
uniform sampler2D uSource;
uniform vec2 uStep;
uniform int uRadius;
uniform float uLast;
out vec4 finalColor;
void main() {
  float sum = 0.0;
  for (int i = -uRadius; i <= uRadius; i++) sum += texture(uSource, vUV + float(i) * uStep).r;
  float open = floor(sum / float(2 * uRadius + 1) * 255.0 + 0.001) / 255.0;
  if (uLast < 0.5) { finalColor = vec4(open, open, open, 1.0); return; }
  finalColor = vec4(0.0, 0.0, 0.0, 1.0 - open * open * (3.0 - 2.0 * open));
}`;

// Without a soft edge: fog wherever the painted picture is not fully revealed.
const HARD = `#version 300 es
in vec2 vUV;
uniform sampler2D uSource;
out vec4 finalColor;
void main() {
  finalColor = vec4(0.0, 0.0, 0.0, 1.0 - step(0.999, texture(uSource, vUV).r));
}`;

const COPY = `#version 300 es
in vec2 vUV;
uniform sampler2D uSource;
out vec4 finalColor;
void main() {
  finalColor = vec4(0.0, 0.0, 0.0, texture(uSource, vUV).a);
}`;

// Two masks mixed while a front passes in the spread order, as the fade shaders do.
const MIX = `#version 300 es
in vec2 vUV;
uniform sampler2D uSource;
uniform sampler2D uTo;
uniform sampler2D uOrder;
uniform float uMix;
uniform float uSpread;
uniform float uFront;
out vec4 finalColor;
void main() {
  float local = clamp((uMix - texture(uOrder, vUV).a * uSpread) / uFront, 0.0, 1.0);
  finalColor = vec4(0.0, 0.0, 0.0, mix(texture(uSource, vUV).a, texture(uTo, vUV).a, local));
}`;

// Each texel the mean alpha of its block of uFactor × uFactor source texels (those there are).
const COARSE = `#version 300 es
in vec2 vUV;
uniform sampler2D uSource;
uniform int uFactor;
out vec4 finalColor;
void main() {
  ivec2 size = textureSize(uSource, 0);
  ivec2 first = ivec2(gl_FragCoord.xy) * uFactor;
  float sum = 0.0;
  float count = 0.0;
  for (int y = 0; y < uFactor; y++)
    for (int x = 0; x < uFactor; x++) {
      ivec2 at = first + ivec2(x, y);
      if (at.x >= size.x || at.y >= size.y) continue;
      sum += texelFetch(uSource, at, 0).a;
      count += 1.0;
    }
  float mean = sum / max(1.0, count);
  finalColor = vec4(mean, mean, mean, 1.0);
}`;

/**
 * The revealed polygons painted white on black on a 2D canvas, one texel per `texel` map pixels (as
 * `fogMask` always did). No longer how the masks are made (the graphics card fills them); the check
 * on the device compares with it.
 */
export function paintRevealed(revealed: readonly Polygon[], width: number, height: number, texel: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No 2D canvas for the fog mask.");
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fff";
  // Each polygon is its own path (even-odd cuts only its own holes); paths add up.
  for (const polygon of revealed) {
    context.beginPath();
    for (const ring of [polygon.outer, ...polygon.holes]) {
      ring.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x / texel, y / texel);
        else context.lineTo(x / texel, y / texel);
      });
      context.closePath();
    }
    context.fill("evenodd");
  }
  return canvas;
}

/** The size of the mask over `map`. */
export function maskSize(map: Size): { width: number; height: number; texel: number } {
  const texel = Math.max(1, Math.max(map.width, map.height) / MASK_SIDE);
  return { width: Math.ceil(map.width / texel), height: Math.ceil(map.height / texel), texel };
}

export function createMaskMaker(renderer: PixiRenderer): MaskMaker {
  const geometry = new MeshGeometry({
    positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const target = (width: number, height: number) =>
    RenderTexture.create({ width, height, resolution: 1, antialias: false, scaleMode: "linear", addressMode: "clamp-to-edge" });

  /** A shader drawn over a whole target; `values` are its uniforms, `sources` its textures. */
  const pass = (fragment: string, uniforms: ConstructorParameters<typeof UniformGroup>[0], extra: readonly string[] = []) => {
    const group = new UniformGroup(uniforms);
    const shader = Shader.from({
      gl: { vertex: VERTEX, fragment, preferredFragmentPrecision: "highp" },
      resources: { uSource: Texture.EMPTY.source, ...Object.fromEntries(extra.map((name) => [name, Texture.EMPTY.source])), maskUniforms: group },
    });
    const mesh = new Mesh({ geometry, shader });
    const unbound = { uSource: Texture.EMPTY.source, ...Object.fromEntries(extra.map((name) => [name, Texture.EMPTY.source])) };
    return {
      run(into: RenderTexture, sources: Record<string, TextureSource>, values: Record<string, unknown> = {}) {
        Object.assign(shader.resources, sources);
        Object.assign(group.uniforms, values);
        mesh.scale.set(into.width, into.height);
        try {
          renderer.render({ container: mesh, target: into, clear: true, clearColor: [0, 0, 0, 0] });
        } finally {
          // Unbound again: the sources belong to their masks and may go before the next pass.
          Object.assign(shader.resources, unbound);
        }
      },
      destroy() {
        mesh.destroy();
        shader.destroy();
      },
    };
  };
  const erode = pass(ERODE, {
    uStep: { value: new Float32Array(2), type: "vec2<f32>" },
    uRadius: { value: 1, type: "i32" },
    uLevel: { value: 0.5, type: "f32" },
  });
  const blur = pass(BLUR, {
    uStep: { value: new Float32Array(2), type: "vec2<f32>" },
    uRadius: { value: 1, type: "i32" },
    uLast: { value: 0, type: "f32" },
  });
  const hard = pass(HARD, {});
  const copy = pass(COPY, {});
  const mix = pass(
    MIX,
    { uMix: { value: 0, type: "f32" }, uSpread: { value: 1, type: "f32" }, uFront: { value: 1, type: "f32" } },
    ["uTo", "uOrder"],
  );
  const coarse = pass(COARSE, { uFactor: { value: 1, type: "i32" } });

  // Two textures the passes of one mask go back and forth between, kept for the next mask.
  let work: { a: RenderTexture; b: RenderTexture; painted: RenderTexture; width: number; height: number } | null = null;
  const workFor = (width: number, height: number) => {
    if (!work || work.width !== width || work.height !== height) {
      dropWork();
      work = { a: target(width, height), b: target(width, height), painted: target(width, height), width, height };
    }
    return work;
  };
  const dropWork = () => {
    work?.a.destroy(true);
    work?.b.destroy(true);
    work?.painted.destroy(true);
    work = null;
  };
  /**
   * The revealed polygons filled white on black into `into`, one texel per `texel` map pixels – by
   * the graphics card, from the shapes kept for them (`areas.ts`): a polygon that was drawn before
   * (the explored map) costs a draw call, not a new outline and a new texture.
   */
  const paint = (into: RenderTexture, revealed: readonly Polygon[], texel: number) => {
    const holder = drawAreas(revealed);
    holder.scale.set(1 / texel);
    try {
      renderer.render({ container: holder, target: into, clear: true, clearColor: [0, 0, 0, 1] });
    } finally {
      holder.destroy({ children: true });
    }
  };

  return {
    soft(revealed, map, softEdge) {
      const { width, height, texel } = maskSize(map);
      const { a, b, painted } = workFor(width, height);
      paint(painted, revealed, texel);
      const out = target(width, height);
      try {
        const across = new Float32Array([1 / width, 0]);
        const down = new Float32Array([0, 1 / height]);
        // The graphics card fills a texel whose middle lies in the area – also one only partly
        // covered. So the area is shrunk by one texel more than `softFogAlpha` asks: no texel that
        // is partly hidden stays revealed, and the softening lies inside the revealed area.
        const radius = softEdge <= 0 ? 0 : Math.floor(Math.max(2, Math.round(softEdge / texel)) / 2);
        const shrink = softEdge <= 0 ? 1 : radius + 2;
        erode.run(a, { uSource: painted.source }, { uStep: across, uRadius: shrink, uLevel: 0.5 });
        erode.run(b, { uSource: a.source }, { uStep: down, uRadius: shrink, uLevel: 0.5 });
        if (softEdge <= 0) hard.run(out, { uSource: b.source });
        else {
          blur.run(a, { uSource: b.source }, { uStep: across, uRadius: radius, uLast: 0 });
          blur.run(out, { uSource: a.source }, { uStep: down, uRadius: radius, uLast: 1 });
        }
      } catch (error) {
        out.destroy(true);
        throw error;
      }
      return { texture: out, width, height, texel };
    },
    painted(revealed, map) {
      const { width, height, texel } = maskSize(map);
      const { painted } = workFor(width, height);
      paint(painted, revealed, texel);
      const { pixels } = renderer.extract.pixels({ target: painted });
      const data = new Uint8Array(width * height);
      for (let index = 0; index < data.length; index++) data[index] = (pixels[index * 4] ?? 0) >= 128 ? 255 : 0;
      return { width, height, data };
    },
    copy(mask) {
      const out = target(mask.width, mask.height);
      copy.run(out, { uSource: mask.texture.source });
      return { ...mask, texture: out };
    },
    mixed(fade, at, like) {
      const out = target(like.width, like.height);
      mix.run(out, { uSource: fade.from.source, uTo: fade.to.source, uOrder: fade.order.source }, { uMix: at, uSpread: fade.shares.spread, uFront: fade.shares.front });
      return { ...like, texture: out };
    },
    coarse(mask, factor) {
      const width = Math.ceil(mask.width / factor);
      const height = Math.ceil(mask.height / factor);
      const out = target(width, height);
      try {
        coarse.run(out, { uSource: mask.texture.source }, { uFactor: factor });
        const { pixels } = renderer.extract.pixels({ target: out });
        const data = new Uint8Array(width * height);
        for (let index = 0; index < data.length; index++) data[index] = pixels[index * 4] ?? 255;
        return { width, height, data };
      } finally {
        out.destroy(true);
      }
    },
    destroy() {
      for (const p of [erode, blur, hard, copy, mix, coarse]) p.destroy();
      dropWork();
      geometry.destroy();
    },
  };
}
