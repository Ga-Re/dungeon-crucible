/**
 * The atmosphere over the map (E-97, Teil B §20.5): haze drifting in soft banks, sparse rain
 * streaks, sparse snowflakes – one quad over the map area with one shader, over the figures and
 * under the fog of war (memory and fog lie above it, so nothing shows where the players see
 * nothing). Procedural, no textures; it moves with the time unless the map is still. Shared by the
 * DM window and the TV.
 */
import { Container, Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';

export interface AtmosphereInput {
  /** The map's area (map px). */
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly cell: number;
  /** 0…1 each. */
  readonly haze: number;
  readonly rain: number;
  readonly snow: number;
  /** Night: haze darker and bluish. */
  readonly night: boolean;
  /** Whether it moves (the map's "bewegt sich"); still: drawn at one moment. */
  readonly animated: boolean;
}

export interface AtmosphereLayer {
  readonly view: Container;
  set(input: AtmosphereInput | null): void;
  /** The time (s); true while something moves (the next frame should follow). */
  setTime(seconds: number): boolean;
  destroy(): void;
}

const VERTEX = `in vec2 aPosition;
out vec2 vWorld;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vWorld = aPosition;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vWorld;
out vec4 finalColor;
uniform float uCell;
uniform float uTime;
uniform float uHaze;
uniform float uRain;
uniform float uSnow;
uniform float uNight;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Rain: thin streaks falling slant across the map, sparse, two depths.
float rain(vec2 w, float scale, float speed, float seed) {
  vec2 q = vec2(w.x + w.y * 0.25, w.y) / (uCell * scale) * vec2(6.0, 1.0);
  q.y -= uTime * speed;
  vec2 id = floor(q);
  if (hash(id + seed) > 0.08 * uRain) return 0.0;
  vec2 f = fract(q);
  float x = abs(f.x - (0.3 + 0.4 * hash(id + seed + 1.0)));
  return smoothstep(0.08, 0.0, x) * smoothstep(0.0, 0.25, f.y) * smoothstep(0.9, 0.55, f.y);
}
// Snow: flakes drifting down and swaying, sparse, two depths.
float snow(vec2 w, float scale, float speed, float seed) {
  vec2 q = w / (uCell * scale);
  q.y -= uTime * speed;
  q.x += sin(uTime * 0.6 + q.y * 0.7 + seed) * 0.35;
  vec2 id = floor(q);
  if (hash(id + seed) > 0.18 * uSnow) return 0.0;
  vec2 c = vec2(hash(id + seed + 2.0), hash(id + seed + 3.0)) * 0.6 + 0.2;
  return smoothstep(0.09, 0.03, length(fract(q) - c));
}
void main() {
  vec3 col = vec3(0.0);
  float a = 0.0;
  if (uHaze > 0.0) {
    // Soft banks drifting with the wind: a little everywhere, thicker in the banks.
    vec2 p = vWorld / (uCell * 9.0) + vec2(uTime * 0.012, uTime * 0.005);
    float n = 0.6 * vnoise(p) + 0.4 * vnoise(p * 2.7 + 3.1);
    float d = uHaze * (0.25 + 0.55 * smoothstep(0.3, 0.8, n));
    col = mix(vec3(0.83, 0.86, 0.9), vec3(0.22, 0.27, 0.38), uNight) * d;
    a = d;
  }
  if (uRain > 0.0) {
    float r = max(rain(vWorld, 1.0, 2.6, 0.0), rain(vWorld, 0.6, 3.4, 7.0) * 0.6) * 0.32;
    col = col * (1.0 - r) + vec3(0.78, 0.84, 0.92) * r;
    a = a + r * (1.0 - a);
  }
  if (uSnow > 0.0) {
    float s = max(snow(vWorld, 0.9, 0.35, 0.0), snow(vWorld, 0.55, 0.5, 11.0) * 0.7) * 0.85;
    col = col * (1.0 - s) + vec3(0.97) * s;
    a = a + s * (1.0 - a);
  }
  if (a <= 0.003) discard;
  finalColor = vec4(col, a);
}`;

export function createAtmosphere(): AtmosphereLayer {
  const view = new Container();
  const uniforms = new UniformGroup({
    uCell: { value: 100, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
    uHaze: { value: 0, type: 'f32' },
    uRain: { value: 0, type: 'f32' },
    uSnow: { value: 0, type: 'f32' },
    uNight: { value: 0, type: 'f32' },
  });
  let mesh: Mesh<Geometry, Shader> | null = null;
  let area = '';
  let animated = false;
  const drop = () => {
    // Pixi 8 leaves a mesh's geometry and shader behind: freed with it.
    if (mesh) {
      mesh.geometry.destroy(true);
      mesh.shader?.destroy();
      mesh.destroy();
    }
    mesh = null;
    area = '';
  };
  return {
    view,
    set(input) {
      if (!input || (input.haze <= 0 && input.rain <= 0 && input.snow <= 0) || input.area.width <= 0 || input.area.height <= 0) {
        drop();
        animated = false;
        return;
      }
      const key = JSON.stringify(input.area);
      if (!mesh || key !== area) {
        drop();
        const { x, y, width, height } = input.area;
        const geometry = new Geometry({ attributes: { aPosition: new Float32Array([x, y, x + width, y, x + width, y + height, x, y + height]) }, indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]) });
        mesh = new Mesh({ geometry, shader: Shader.from({ gl: { vertex: VERTEX, fragment: FRAGMENT }, resources: { atmosphere: uniforms } }) });
        view.addChild(mesh);
        area = key;
      }
      const u = uniforms.uniforms;
      u.uCell = input.cell;
      u.uHaze = input.haze;
      u.uRain = input.rain;
      u.uSnow = input.snow;
      u.uNight = input.night ? 1 : 0;
      animated = input.animated;
      if (!animated) u.uTime = 0;
      uniforms.update();
    },
    setTime(seconds) {
      if (!mesh || !animated) return false;
      uniforms.uniforms.uTime = seconds % 3600;
      uniforms.update();
      return true;
    },
    destroy() {
      drop();
      view.destroy();
    },
  };
}
