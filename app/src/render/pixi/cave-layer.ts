/**
 * A storey's cave (DC-155, E-108), as Dungeondraft's: rock where nothing is dug – over the whole storey,
 * or only its band round the cave – drawn from the cave's mask (stretched over the map, R dug, G the
 * band) above the painted ground and below everything else: the rock in its colour or tinted texture,
 * darker toward the edge; the dug part its floor texture or the ground below, shadowed by the rock
 * near it; the edge made rough by noise.
 */
import { BufferImageSource, Container, ImageSource, Mesh, MeshGeometry, Shader, Texture, UniformGroup } from "pixi.js";
import type { CaveMask } from "../../core/cave";
import { CAVE_NOISE_SIZE, caveNoiseTable } from "../../core/caveNoise";

export interface CaveLook {
  /** The map's size in map pixels: the mask is stretched over it. */
  readonly width: number;
  readonly height: number;
  readonly mask: CaveMask;
  /** Changes whenever the mask changed in place – dug, or its band worked out (it is uploaded again). */
  readonly revision: string;
  /** Rock over the whole storey; false: only the band (G of the mask). */
  readonly rockAll: boolean;
  /** The rock's colour, 0–1 each (tints its texture). */
  readonly rock: readonly [number, number, number];
  /** The rock's and the floor's textures (null: the colour, the ground below); tiles of `tilePx` map px. */
  readonly rockImage: CaveImage | null;
  readonly floorImage: CaveImage | null;
  readonly tilePx: number;
  /** Map px per texel of the mask. */
  readonly texelPx: number;
  /** 0–1: the edge rough, the rock's shadow into the cave, the rock darker toward the edge. */
  readonly roughness: number;
  readonly shadow: number;
  readonly rim: number;
  /**
   * The rock's own outline (G of the mask – a rise seen from the storey it stands on), apart from the
   * dug edge: how rough it is (none: as the dug edge), how much shadow the rock casts outward onto the
   * ground round it, and how much darker the rock gets toward that outline (0–1 each; none: 0).
   */
  readonly outline?: { readonly roughness: number; readonly shadow: number; readonly rim: number };
  /**
   * Rock of other looks on the same storey (rises that look differently): each drawn by itself over
   * its own part of the rock (its mask's G), in this order.
   */
  readonly more?: readonly CaveLook[];
  /**
   * The ground painted on the storey (DC-195): where the DM painted it inside the cave, the cave's
   * floor texture gives way to it. `base`: slot 1 is the storey's ground everywhere (a map built with
   * the tools) and does not count as painted. None: the floor covers the ground wherever it is dug.
   */
  readonly over?: { readonly weights: { readonly width: number; readonly height: number; readonly a: Uint8ClampedArray; readonly b: Uint8ClampedArray }; readonly revision: number; readonly base: boolean } | null | undefined;
}

export type CaveImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface CaveLayer {
  readonly container: Container;
  /** Shows `look`, or nothing with null. */
  set(look: CaveLook | null): void;
  /** The mask shown as a texture (A: where no rock is) with the map's size it is stretched over; null: no cave. */
  mask(): { readonly source: BufferImageSource; readonly width: number; readonly height: number } | null;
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
uniform sampler2D uRockTex;
uniform sampler2D uFloorTex;
uniform vec2 uSize;
uniform vec3 uRock;
uniform float uAll;
uniform float uHasRock;
uniform float uHasFloor;
uniform float uTile;
uniform float uTexel;
uniform float uRough;
uniform float uRoughOut;
uniform float uShadowOut;
uniform float uRimOut;
uniform float uShadow;
uniform float uRim;
uniform sampler2D uW1;
uniform sampler2D uW2;
uniform float uOver;
uniform sampler2D uNoise;
// From a table, not worked out: the same numbers as core/caveNoise.ts, which traces the rough edge.
float hash(vec2 p) { return texture(uNoise, (mod(p, ${String(CAVE_NOISE_SIZE)}.0) + 0.5) / ${String(CAVE_NOISE_SIZE)}.0).r; }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float dugAt(vec2 pos) {
  // The mask is soft by a texel: its middle is the edge, sharpened a little.
  return smoothstep(0.35, 0.65, texture(uMask, pos / uSize).r);
}
void main() {
  // Rough: the edge is sampled a little off, by noise of two sizes (up to about a cell).
  vec2 q = vPos / (uTexel * 6.0);
  vec2 n = vec2(noise(q), noise(q + 17.3)) - 0.5 + (vec2(noise(q * 3.0 + 5.1), noise(q * 3.0 + 9.7)) - 0.5) * 0.5;
  // Calm toward the map's border (beyond it there is no mask to look up: the edge would streak) and
  // where the mask says so (B: round buildings and rooms, whose walls the rock meets straight).
  float border = min(min(vPos.x, vPos.y), min(uSize.x - vPos.x, uSize.y - vPos.y));
  float calm = clamp(border / (uTexel * 8.0), 0.0, 1.0) * (1.0 - texture(uMask, vPos / uSize).b);
  vec2 sp = vPos + n * uRough * calm * uTexel * 8.0;
  // The rock's own outline has its own roughness (a rise and the cave in it are set apart).
  vec2 so = vPos + n * uRoughOut * calm * uTexel * 8.0;
  float dug = dugAt(sp);
  float cover = uAll > 0.5 ? 1.0 : texture(uMask, so / uSize).g;
  // How much rock stands nearby (about two thirds of a cell round): its shadow outward and its darker outline.
  float rockNear = 1.0;
  if (uAll < 0.5 && (uShadowOut > 0.0 || uRimOut > 0.0)) {
    float ro = uTexel * 5.0;
    rockNear = 0.0;
    rockNear += texture(uMask, (so + vec2(ro, 0.0)) / uSize).g;
    rockNear += texture(uMask, (so - vec2(ro, 0.0)) / uSize).g;
    rockNear += texture(uMask, (so + vec2(0.0, ro)) / uSize).g;
    rockNear += texture(uMask, (so - vec2(0.0, ro)) / uSize).g;
    rockNear += texture(uMask, (so + vec2(ro, ro) * 0.7071) / uSize).g;
    rockNear += texture(uMask, (so - vec2(ro, ro) * 0.7071) / uSize).g;
    rockNear += texture(uMask, (so + vec2(ro, -ro) * 0.7071) / uSize).g;
    rockNear += texture(uMask, (so - vec2(ro, -ro) * 0.7071) / uSize).g;
    rockNear /= 8.0;
  }
  float outShade = uAll < 0.5 ? uShadowOut * 0.75 * rockNear * (1.0 - cover) : 0.0;
  // Beyond the band, nothing dug, no shadow of the rock: nothing to draw (most of a band cave's map).
  if (cover < 0.002 && dug < 0.002 && outShade < 0.002) discard;
  // How much of the nearby (about two thirds of a cell round) is dug: the rim and the shadow.
  float r = uTexel * 5.0;
  float near = 0.0;
  near += dugAt(sp + vec2(r, 0.0));
  near += dugAt(sp - vec2(r, 0.0));
  near += dugAt(sp + vec2(0.0, r));
  near += dugAt(sp - vec2(0.0, r));
  near += dugAt(sp + vec2(r, r) * 0.7071);
  near += dugAt(sp - vec2(r, r) * 0.7071);
  near += dugAt(sp + vec2(r, -r) * 0.7071);
  near += dugAt(sp - vec2(r, -r) * 0.7071);
  near /= 8.0;
  vec2 tuv = vPos / uTile;
  vec3 rock = uHasRock > 0.5 ? texture(uRockTex, tuv).rgb * uRock * 2.0 : uRock;
  rock *= 1.0 - uRim * 0.65 * near;
  rock *= 1.0 - uRimOut * 0.65 * (1.0 - rockNear);
  float rockA = (1.0 - dug) * cover;
  // The floor: its texture, or the ground below; the rock's shadow on it.
  float shade = uShadow * 0.75 * (1.0 - near);
  // Ground the DM painted here shows instead of the floor texture (the rock's shadow still falls on it).
  float painted = 0.0;
  if (uOver > 0.5) {
    vec4 w1 = texture(uW1, vPos / uSize);
    vec4 w2 = texture(uW2, vPos / uSize);
    painted = clamp((uOver > 1.5 ? w1.r : 0.0) + w1.g + w1.b + w1.a + w2.r + w2.g + w2.b + w2.a, 0.0, 1.0);
  }
  vec4 shadowOnly = vec4(0.0, 0.0, 0.0, shade) * dug;
  vec4 under = uHasFloor > 0.5 ? mix(vec4(texture(uFloorTex, tuv).rgb * (1.0 - shade), 1.0) * dug, shadowOnly, painted) : shadowOnly;
  vec4 colour = vec4(rock * rockA, rockA) + under * (1.0 - rockA);
  // The rock's shadow on the ground round it (not where it is dug: there the cave's own shadow falls).
  colour += vec4(0.0, 0.0, 0.0, outShade * (1.0 - dug)) * (1.0 - colour.a);
  if (colour.a < 0.002) discard;
  finalColor = colour;
}`;

function weightSource(data: Uint8ClampedArray, width: number, height: number): BufferImageSource {
  return new BufferImageSource({
    resource: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    width,
    height,
    format: "rgba8unorm",
    alphaMode: "no-premultiply-alpha",
    scaleMode: "linear",
  });
}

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

/** One look of rock drawn from one mask. */
function createPart(): CaveLayer {
  const container = new Container();
  // The noise table as a texture, made when a cave is first drawn.
  let noise: BufferImageSource | null = null;
  const noiseSource = (): BufferImageSource => {
    if (noise) return noise;
    const table = caveNoiseTable();
    const pixels = new Uint8Array(table.length * 4);
    for (let i = 0; i < table.length; i++) {
      pixels[i * 4] = pixels[i * 4 + 1] = pixels[i * 4 + 2] = table[i]!;
      pixels[i * 4 + 3] = 255;
    }
    noise = new BufferImageSource({ resource: pixels, width: CAVE_NOISE_SIZE, height: CAVE_NOISE_SIZE, format: "rgba8unorm", alphaMode: "no-premultiply-alpha", scaleMode: "nearest" });
    return noise;
  };
  container.label = "cave";
  // A texture per picture, kept while the cave uses it.
  const tiles = new Map<CaveImage, ImageSource>();
  const tileOf = (image: CaveImage): ImageSource => {
    let src = tiles.get(image);
    if (!src) {
      src = new ImageSource({ resource: image, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: true });
      tiles.set(image, src);
    }
    return src;
  };
  const forgetTiles = (keep: readonly (CaveImage | null)[]) => {
    for (const [image, src] of tiles) {
      if (!keep.includes(image)) {
        src.destroy();
        tiles.delete(image);
      }
    }
  };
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
    rockImage: CaveImage | null;
    floorImage: CaveImage | null;
    /** The painted ground's weights as textures of this layer's own, and what they were made from. */
    over: { a: BufferImageSource; b: BufferImageSource; weights: unknown; revision: number } | null;
  } | null = null;

  const drop = () => {
    if (!built) return;
    container.removeChild(built.mesh);
    // The shader first: no texture is destroyed while still bound to it (DC-004).
    built.shader.destroy();
    built.mesh.destroy();
    built.geometry.destroy();
    built.source.destroy();
    built.over?.a.destroy();
    built.over?.b.destroy();
    built = null;
  };

  return {
    container,
    set(look) {
      if (!look) {
        drop();
        forgetTiles([]);
        return;
      }
      const overWeights = look.over?.weights ?? null;
      if (!built || built.mask !== look.mask || built.width !== look.width || built.height !== look.height || built.rockImage !== look.rockImage || built.floorImage !== look.floorImage || (built.over?.weights ?? null) !== overWeights) {
        drop();
        const source = maskSource(look.mask);
        const uniforms = new UniformGroup({
          uSize: { value: new Float32Array([look.width, look.height]), type: "vec2<f32>" },
          uRock: { value: new Float32Array(look.rock), type: "vec3<f32>" },
          uAll: { value: look.rockAll ? 1 : 0, type: "f32" },
          uHasRock: { value: look.rockImage ? 1 : 0, type: "f32" },
          uHasFloor: { value: look.floorImage ? 1 : 0, type: "f32" },
          uTile: { value: Math.max(1, look.tilePx), type: "f32" },
          uTexel: { value: look.texelPx, type: "f32" },
          uRough: { value: look.roughness, type: "f32" },
          uRoughOut: { value: look.outline?.roughness ?? look.roughness, type: "f32" },
          uShadowOut: { value: look.outline?.shadow ?? 0, type: "f32" },
          uRimOut: { value: look.outline?.rim ?? 0, type: "f32" },
          uShadow: { value: look.shadow, type: "f32" },
          uRim: { value: look.rim, type: "f32" },
          uOver: { value: 0, type: "f32" },
        });
        const over = look.over ? { a: weightSource(look.over.weights.a, look.over.weights.width, look.over.weights.height), b: weightSource(look.over.weights.b, look.over.weights.width, look.over.weights.height), weights: look.over.weights, revision: look.over.revision } : null;
        uniforms.uniforms.uOver = look.over ? (look.over.base ? 1 : 2) : 0;
        forgetTiles([look.rockImage, look.floorImage]);
        const rockTex = look.rockImage ? tileOf(look.rockImage) : Texture.WHITE.source;
        const floorTex = look.floorImage ? tileOf(look.floorImage) : Texture.WHITE.source;
        const geometry = new MeshGeometry({
          positions: new Float32Array([0, 0, look.width, 0, look.width, look.height, 0, look.height]),
          uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
          indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
        });
        const shader = Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT, preferredFragmentPrecision: "highp" }, resources: { uMask: source, uNoise: noiseSource(), uW1: over?.a ?? Texture.WHITE.source, uW2: over?.b ?? Texture.WHITE.source, uRockTex: rockTex, uFloorTex: floorTex, caveUniforms: uniforms } });
        // Its texture is the shared white one: destroying the mesh must not reach it (see `drop`).
        const mesh = new Mesh({ geometry, shader, texture: Texture.WHITE });
        container.addChild(mesh);
        built = { mesh, shader, geometry, uniforms, source, mask: look.mask, revision: look.revision, width: look.width, height: look.height, rockImage: look.rockImage, floorImage: look.floorImage, over };
        return;
      }
      if (built.revision !== look.revision) {
        built.source.update();
        built.revision = look.revision;
      }
      if (built.over && look.over && built.over.revision !== look.over.revision) {
        built.over.a.update();
        built.over.b.update();
        built.over.revision = look.over.revision;
      }
      const u = built.uniforms.uniforms;
      u.uOver = look.over ? (look.over.base ? 1 : 2) : 0;
      u.uRock = new Float32Array(look.rock);
      u.uAll = look.rockAll ? 1 : 0;
      u.uTile = Math.max(1, look.tilePx);
      u.uTexel = look.texelPx;
      u.uRough = look.roughness;
      u.uRoughOut = look.outline?.roughness ?? look.roughness;
      u.uShadowOut = look.outline?.shadow ?? 0;
      u.uRimOut = look.outline?.rim ?? 0;
      u.uShadow = look.shadow;
      u.uRim = look.rim;
    },
    mask() {
      return built ? { source: built.source, width: built.width, height: built.height } : null;
    },
    destroy() {
      drop();
      noise?.destroy();
      noise = null;
      forgetTiles([]);
      container.destroy();
    },
  };
}

/** The cave of a storey: its rock in one look, and – rises that look differently – a part each for the others. */
export function createCaveLayer(): CaveLayer {
  const container = new Container();
  container.label = "cave";
  const first = createPart();
  container.addChild(first.container);
  const others: CaveLayer[] = [];
  return {
    container,
    set(look) {
      first.set(look);
      const more = look?.more ?? [];
      while (others.length > more.length) {
        const gone = others.pop()!;
        container.removeChild(gone.container);
        gone.destroy();
      }
      more.forEach((part, i) => {
        if (!others[i]) {
          others[i] = createPart();
          container.addChild(others[i].container);
        }
        others[i].set(part);
      });
    },
    // The first part's mask says where no rock is at all (A): the others only split the rock among them.
    mask: () => first.mask(),
    destroy() {
      first.destroy();
      for (const o of others) o.destroy();
      container.destroy();
    },
  };
}
