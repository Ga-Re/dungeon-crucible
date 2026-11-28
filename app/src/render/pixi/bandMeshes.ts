/**
 * Bands drawn along terrain lines, shared by cliffs (`terrain.ts`) and rock walls (`rockLayer.ts`):
 * the vertex shader of a band, a material's face made of modules (E-90), the foot's AO, and a
 * band's mesh. Shared by the DM window and the TV.
 */
import { Geometry, Mesh, Shader, type Texture } from 'pixi.js';
import type { BandMesh } from '../../core/build/geom/band';
import { moduleChances, type CliffMaterial } from '../../core/build/terrain/cliffMaterial';
import type { BandAtlas } from '../build/cliffTextures';

export type Rgb = readonly [number, number, number];

/**
 * How a material's cliffs look besides its picture (E-90): bare stone caps on top (natural stone
 * only), from which patch value the overhang leaves the edge bare (higher: rarer; sandstone as
 * accepted in DC-127, others rarer – DM 2026-11-28: bare spots on clay and granite stood out), the
 * colour of its scree.
 */
export interface MaterialLook {
  readonly cap: Rgb | null;
  readonly bare: number;
  readonly stone: Rgb;
}

export const MATERIAL_LOOKS: Record<CliffMaterial, MaterialLook> = {
  earth: { cap: null, bare: 0.9, stone: [0.45, 0.36, 0.27] },
  granite: { cap: [0.62, 0.63, 0.64], bare: 0.9, stone: [0.45, 0.47, 0.5] },
  limestone: { cap: [0.9, 0.88, 0.82], bare: 0.8, stone: [0.7, 0.68, 0.62] },
  sandstone: { cap: [0.86, 0.8, 0.66], bare: 0.62, stone: [0.59, 0.47, 0.35] },
  desertSandstone: { cap: [0.95, 0.89, 0.76], bare: 0.72, stone: [0.8, 0.68, 0.5] },
  clay: { cap: null, bare: 0.9, stone: [0.62, 0.45, 0.32] },
  peat: { cap: null, bare: 0.92, stone: [0.33, 0.27, 0.2] },
  caveRock: { cap: [0.58, 0.6, 0.63], bare: 0.66, stone: [0.4, 0.41, 0.44] },
  ice: { cap: null, bare: 0.9, stone: [0.72, 0.8, 0.86] },
  ashlar: { cap: null, bare: 1, stone: [0.55, 0.53, 0.5] },
  rubble: { cap: null, bare: 1, stone: [0.5, 0.49, 0.47] },
  brick: { cap: null, bare: 1, stone: [0.62, 0.42, 0.3] },
  wood: { cap: null, bare: 1, stone: [0.4, 0.3, 0.2] },
};

/** Map px along a band per module picture (all 1024 px wide): 2.5 cells, the scale of the accepted look. */
export const MODULE_CELLS = 2.5;
/** The overhang's texture length in cells; its caps and the face's are read at the same place. */
export const LIP_CELLS = 4;
/** A tenth of a cell in the patches (read at 0.35 per overhang texture length): their samples for evening out. */
export const PATCH_STEP = ((0.35 / LIP_CELLS) * 0.1).toFixed(5);

export const glsl = (c: Rgb) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`;

export const VERTEX = `in vec2 aPosition;
in vec2 aUV;
in float aShade;
in float aAlpha;
out vec2 vUV;
out float vShade;
out float vAlpha;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vUV = aUV;
  vShade = aShade;
  vAlpha = aAlpha;
}`;

/**
 * The face (E-90): per module length one module of the material's picture – picked by a hash of
 * its place along the line, by the module chances (A, B, C, crack; ledge the rest); all share
 * their side edges, so any order fits – gently lit, darker to the foot; bare stone caps at the
 * top where the patches say so. GLSL 3 for the gradients (Pixi compiles GLSL 1 otherwise).
 */
export const face = (look: MaterialLook) => `#version 300 es
in vec2 vUV;
in float vShade;
in float vAlpha;
uniform sampler2D uTexture;
uniform sampler2D uPatch;
uniform vec4 uChances;
uniform float uSeed;
uniform float uRows;
uniform float uPad;
uniform float uInner;
uniform vec3 uTint;
out vec4 finalColor;
void main() {
  float r = fract(sin(floor(vUV.x) * 12.9898 + uSeed * 78.233) * 43758.5453);
  float row = r < uChances.x ? 0.0 : r < uChances.y ? 1.0 : r < uChances.z ? 2.0 : r < uChances.w ? 3.0 : 4.0;
  // Mipmapped by the band's own gradient: the jump of fract() at a module's end picks no blurrier level.
  // A level finer than exact keeps joints and layers crisp (the pictures are calm enough not to shimmer).
  vec2 scale = vec2(0.6, 0.6 * uInner / uRows);
  vec3 c = textureGrad(uTexture, vec2(fract(vUV.x), (row + uPad + vUV.y * uInner) / uRows), dFdx(vUV) * scale, dFdy(vUV) * scale).rgb;
${
  look.cap
    ? `  // The patches evened out over ±0.3 cell, as the overhang reads them: caps fade in and out at their sides.
  float pu = vUV.x * ${((0.35 * MODULE_CELLS) / LIP_CELLS).toFixed(4)};
  float p = 0.0;
  for (int i = -3; i <= 3; i++) p += texture(uPatch, vec2(pu + float(i) * ${PATCH_STEP}, 0.5)).r;
  p /= 7.0;
  float cap = smoothstep(${(look.bare + 0.02).toFixed(3)}, ${(look.bare + 0.08).toFixed(3)}, p) * (1.0 - smoothstep(0.12, 0.24, vUV.y));
  c = mix(c, ${glsl(look.cap)} + (c - 0.55) * 0.35, cap);`
    : ''
}
  c *= uTint;
  float foot = mix(1.0, 0.55, vUV.y * vUV.y);
  finalColor = vec4(c * mix(0.85, 1.2, (vShade - 0.55) / 0.45) * foot * vAlpha, vAlpha);
}`;

/** Foot AO: a soft dark hem on the lower ground. */
export const AO = `in vec2 vUV;
out vec4 finalColor;
void main() {
  float a = 0.45 * pow(1.0 - vUV.y, 1.8);
  finalColor = vec4(0.0, 0.0, 0.0, a);
}`;

/** A band's mesh; `alpha` per point of its line (both its vertices), none: opaque. */
export function mesh(m: BandMesh, fragment: string, texture: Texture, patch?: Texture, alpha?: readonly number[], uniforms?: Record<string, { value: number | number[]; type: string }>): Mesh<Geometry, Shader> {
  const a = new Float32Array(m.shade.length);
  // Alpha per point of the line: a corner's vertices take their point's.
  for (let i = 0; i < a.length; i++) a[i] = alpha ? alpha[Math.min(alpha.length - 1, m.at[i >> 1]!)]! : 1;
  const geometry = new Geometry({ attributes: { aPosition: m.positions, aUV: m.uvs, aShade: { buffer: m.shade, format: 'float32' }, aAlpha: { buffer: a, format: 'float32' } }, indexBuffer: m.indices });
  const shader = Shader.from({ gl: { vertex: VERTEX, fragment }, resources: { uTexture: texture.source, ...(patch ? { uPatch: patch.source } : {}), ...(uniforms ? { meshUniforms: uniforms } : {}) } });
  return new Mesh({ geometry, shader, texture });
}

/** The face of `material` on `band` from its modules `atlas`; `seed` picks the modules of this line; `tint` multiplies its colour (rock walls take the rock's tone). */
export function faceMesh(band: BandMesh, material: CliffMaterial, atlas: BandAtlas, height: Parameters<typeof moduleChances>[1], patch: Texture, seed: number, alpha?: readonly number[], tint: Rgb = [1, 1, 1]): Mesh<Geometry, Shader> {
  const c = moduleChances(material, height);
  const chances = [c.a, c.a + c.b, c.a + c.b + c.c, c.a + c.b + c.c + c.crack];
  return mesh(band, face(MATERIAL_LOOKS[material]), atlas.texture, patch, alpha, { uChances: { value: chances, type: 'vec4<f32>' }, uSeed: { value: seed, type: 'f32' }, uRows: { value: atlas.rows, type: 'f32' }, uPad: { value: atlas.pad, type: 'f32' }, uInner: { value: atlas.inner, type: 'f32' }, uTint: { value: [...tint], type: 'vec3<f32>' } });
}
