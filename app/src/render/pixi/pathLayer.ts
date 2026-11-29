/**
 * Paths (E-63, E-95, Teil B §14.2): each sampled path as a band along its line – its kind's
 * picture running along it, its edges frayed by noise (a trail strongly, cobbles and boards
 * hardly) – over a wider hem of trampled earth; stepping stones as single pictures along the line;
 * a plaza where three or more arms meet. Built again only when the paths change. Shared by the
 * DM window and the TV.
 */
import { Container, Geometry, Mesh, Shader, Sprite, Texture } from 'pixi.js';
import { nearestOnPath, PATH_HEM, type PathPoint } from '../../core/build/paths';
import type { PathKind } from '../../core/build/intent';
import { hashNoise } from '../../core/build/variance';

/** A sampled path or a piece of one (the TV's are cut): its kind, its own width (the picture's scale) and its points. */
export interface PathShape {
  readonly kind: PathKind;
  readonly width: number;
  readonly points: readonly PathPoint[];
}

export interface PathTextures {
  readonly strips: ReadonlyMap<PathKind, Texture>;
  readonly stone: Texture;
}

/** How ragged a kind's edges are (0 straight … 1 very). */
const FRAY: Record<PathKind, number> = { trail: 1, track: 0.6, cobblestone: 0.12, flagstone: 0.5, boardwalk: 0 };

export const VERTEX = `in vec2 aPosition;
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

const NOISE = `float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0)), f.x), f.y);
}`;

/** The path: its picture along it (u along, v across), its edges frayed by noise at the world place. */
export const BAND = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform float uFray;
uniform float uCell;
uniform float uAlpha;
${NOISE}
void main() {
  vec4 c = texture(uTexture, vUV);
  vec2 w = vWorld / uCell;
  float edge = min(vUV.y, 1.0 - vUV.y);
  float rag = (n(w * 2.5) * 0.65 + n(w * 7.0) * 0.35 - 0.5) * 0.35 * uFray;
  float a = smoothstep(0.0, 0.04 + 0.12 * uFray, edge + rag) * c.a * uAlpha;
  finalColor = vec4(c.rgb * a, a);
}`;

/** The trampled hem: a soft patchy darkening of the ground, earth showing through. */
const HEM_SHADER = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
out vec4 finalColor;
uniform float uCell;
${NOISE}
void main() {
  vec2 w = vWorld / uCell;
  float edge = min(vUV.y, 1.0 - vUV.y) * 2.0;
  float spots = n(w * 3.0) * 0.6 + n(w * 9.0) * 0.4;
  float a = smoothstep(0.0, 0.7, edge) * smoothstep(0.3, 0.75, spots) * 0.45;
  finalColor = vec4(vec3(0.33, 0.25, 0.16) * a, a);
}`;

/** A plaza: the picture lying flat (planar uv), its edge round and frayed like a trail's. */
const PLAZA = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec3 uDisc;
uniform float uCell;
${NOISE}
void main() {
  vec2 w = vWorld / uCell;
  // The strip is 4:1: the same scale both ways. Across, only its middle half (no edges or curbs
  // in a plaza), mirrored so it repeats without a seam.
  float across = 0.25 + 0.5 * abs(fract(vWorld.y / uDisc.z) * 2.0 - 1.0);
  vec4 c = texture(uTexture, vec2(vWorld.x / (uDisc.z * 4.0), across));
  float d = 1.0 - length(vWorld - uDisc.xy) / uDisc.z;
  float rag = (n(w * 2.5) * 0.65 + n(w * 7.0) * 0.35 - 0.5) * 0.35;
  float a = smoothstep(0.0, 0.25, d + rag) * c.a;
  finalColor = vec4(c.rgb * a, a);
}`;

/**
 * A band along `pts`: `scale` of their widths, u along (per `uLength` px of the distance along the
 * whole path, so a piece shows the picture where the whole path would), v across.
 */
export function band(pts: readonly PathPoint[], scale: number, uLength: number): Geometry | null {
  if (pts.length < 2) return null;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const half = (p.w * scale) / 2;
    pos.push(p.x - nx * half, p.y - ny * half, p.x + nx * half, p.y + ny * half);
    uv.push(p.d / uLength, 0, p.d / uLength, 1);
    if (i > 0) {
      const k = i * 2;
      idx.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  });
  return new Geometry({ attributes: { aPosition: new Float32Array(pos), aUV: new Float32Array(uv) }, indexBuffer: new Uint32Array(idx) });
}

/** A disc of `r` round (x, y) for a plaza, its uv planar (so the picture lies flat). */
function disc(x: number, y: number, r: number, uLength: number): Geometry {
  const pos: number[] = [x, y];
  const uv: number[] = [x / uLength, 0.5];
  const idx: number[] = [];
  const k = 24;
  for (let i = 0; i <= k; i++) {
    const a = (i / k) * Math.PI * 2;
    pos.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
    uv.push((x + Math.cos(a) * r) / uLength, 0.5 + Math.sin(a) * 0.5);
    if (i > 0) idx.push(0, i, i + 1);
  }
  return new Geometry({ attributes: { aPosition: new Float32Array(pos), aUV: new Float32Array(uv) }, indexBuffer: new Uint32Array(idx) });
}

export interface PathLayer {
  readonly view: Container;
  /** Shows `paths` and `plazas` (map px); true if that changed what is drawn. */
  set(paths: readonly PathShape[], plazas: readonly { x: number; y: number; r: number }[], cell: number, textures: PathTextures | null): boolean;
  destroy(): void;
}

export function createPathLayer(): PathLayer {
  const view = new Container();
  // Hems under the bands under the stepping stones; the meshes and sprites in them are made anew on each change.
  const hems = new Container();
  const bands = new Container();
  const stones = new Container();
  view.addChild(hems, bands, stones);
  let shownKey = '';
  const clear = () => {
    for (const layer of [hems, bands, stones]) {
      for (const child of layer.removeChildren()) {
        if (child instanceof Mesh) {
          (child.geometry as Geometry).destroy(true);
          child.shader?.destroy();
        }
        child.destroy();
      }
    }
  };
  const mesh = (g: Geometry, fragment: string, texture: Texture, uniforms: Record<string, { value: number | number[]; type: string }>) =>
    new Mesh({ geometry: g, shader: Shader.from({ gl: { vertex: VERTEX, fragment }, resources: { uTexture: texture.source, pathUniforms: uniforms } }) });

  return {
    view,
    set(paths, plazas, cell, textures) {
      const key = textures ? JSON.stringify([paths, plazas, cell]) : '';
      if (key === shownKey) return false;
      shownKey = key;
      clear();
      if (!textures) return true;
      for (const p of paths) {
        const strip = textures.strips.get(p.kind);
        // The picture's 4:1 at the path's own width.
        const uLength = p.width * 4;
        if (PATH_HEM[p.kind] > 0) {
          const g = band(p.points, 1 + PATH_HEM[p.kind] * 2, uLength);
          if (g) hems.addChild(mesh(g, HEM_SHADER, Texture.WHITE, { uCell: { value: cell, type: 'f32' } }));
        }
        if (p.kind === 'flagstone') {
          // Stepping stones along the line at even steps of the distance along the whole path (a piece
          // on the TV has them where the DM does), a little turned and shifted each.
          const gap = p.width * 0.95;
          for (let i = 1; i < p.points.length; i++) {
            const a = p.points[i - 1]!;
            const b = p.points[i]!;
            for (let k = Math.ceil(a.d / gap); k * gap < b.d || (i === p.points.length - 1 && k * gap <= b.d); k++) {
              const t = (k * gap - a.d) / (b.d - a.d || 1);
              const x = a.x + (b.x - a.x) * t;
              const y = a.y + (b.y - a.y) * t;
              const w = a.w + (b.w - a.w) * t;
              const s = new Sprite(textures.stone);
              s.anchor.set(0.5);
              const jx = (hashNoise(Math.round(x), Math.round(y), 3) - 0.5) * w * 0.2;
              const jy = (hashNoise(Math.round(y), Math.round(x), 5) - 0.5) * w * 0.2;
              s.position.set(x + jx, y + jy);
              s.width = s.height = w * (0.75 + hashNoise(Math.round(x), Math.round(y), 7) * 0.2);
              s.angle = hashNoise(Math.round(x), Math.round(y), 9) * 360;
              stones.addChild(s);
            }
          }
          continue;
        }
        if (!strip) continue;
        const g = band(p.points, 1, uLength);
        if (g) bands.addChild(mesh(g, BAND, strip, { uFray: { value: FRAY[p.kind], type: 'f32' }, uCell: { value: cell, type: 'f32' }, uAlpha: { value: 1, type: 'f32' } }));
      }
      // Plazas: cobbled where a cobbled road meets, else trodden earth (a track's ruts do not lie in a plaza).
      for (const pl of plazas) {
        const meeting = paths.filter((p) => nearestOnPath(p.points, pl).dist <= pl.r * 1.5);
        const kind: PathKind = meeting.some((p) => p.kind === 'cobblestone') ? 'cobblestone' : 'trail';
        const strip = textures.strips.get(kind);
        if (!strip) continue;
        // Over the paths meeting there, under the stones.
        bands.addChild(mesh(disc(pl.x, pl.y, pl.r, pl.r * 4), PLAZA, strip, { uDisc: { value: [pl.x, pl.y, pl.r], type: 'vec3<f32>' }, uCell: { value: cell, type: 'f32' } }));
      }
      return true;
    },
    destroy() {
      clear();
      view.destroy({ children: true });
    },
  };
}
