/**
 * Water (E-47, E-93, Teil B §12.4): per block a quad whose shader reads the block's water field
 * (`core/build/terrain/water.ts`). Its colour runs from light and turquoise at the shore to dark
 * in the deep; shallow water lets the ground show through; waves of noise move slowly on standing
 * water and faster on flowing water, with a faint glint towards the light; foam frays along the
 * shore. All in the shader – no picture. Drawn over the ground and floors, under cliffs. A
 * block's field is kept until it, a neighbour or the bodies' levels change. `setTime` moves the
 * waves; shared by the DM window and the TV.
 */
import { BufferImageSource, Container, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import { BLOCK_CELLS, BLOCK_POINTS, type RasterBlock } from '../../core/build/terrain/block';
import type { CliffSource } from '../../core/build/terrain/cliffs';
import { FIELD_BORDER, FIELD_SIDE } from '../../core/build/terrain/rock';
import { findWater, waterField, type WaterAt } from '../../core/build/terrain/water';
import { fromCellSpace, type GridConfig } from '../../core/grid';
import { supportPointAt } from '../../core/build/terrain/groundTool';

/** A body's level as the DM worked it out, told by a point in it (map px; the TV's, E-93). */
export interface WaterLevel {
  readonly x: number;
  readonly y: number;
  readonly levelFt: number | null;
  readonly flowing: boolean;
}

export interface WaterInput {
  readonly source: CliffSource;
  readonly stepFt: number;
  readonly grid: GridConfig;
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Where the light falls towards (degrees, map coordinates). */
  readonly lightAngle: number;
  /** Levels from the DM (the TV's): a body found here takes the level of the one whose point lies in it. None: as found here. */
  readonly levels?: readonly WaterLevel[];
}

/** The bodies of `input`'s blocks with the DM's levels where given (`levels`): what both the water and the shading go by. */
export function waterBodiesOf(input: Pick<WaterInput, 'source' | 'stepFt' | 'levels' | 'grid'>): { at: WaterAt; key: string } {
  const found = findWater(input.source, input.stepFt);
  const levels = new Map<number, { levelFt: number | null; flowing: boolean }>();
  for (const l of input.levels ?? []) {
    const [px, py] = supportPointAt(input.grid, l);
    const body = found.at(px, py);
    if (body) levels.set(body.index, { levelFt: l.levelFt, flowing: l.flowing });
  }
  const at: WaterAt = (px, py) => {
    const b = found.at(px, py);
    return b ? (levels.get(b.index) ?? b) : null;
  };
  // Only the levels: water painted on keeps the rest, block by block.
  return { at, key: JSON.stringify(found.bodies.map((b) => { const l = levels.get(b.index) ?? b; return l.flowing ? null : Math.round((l.levelFt ?? 0) * 16); })) };
}

const VERTEX = `in vec2 aPosition;
in vec2 aLocal;
out vec2 vWorld;
out vec2 vLocal;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vWorld = aPosition;
  vLocal = aLocal;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vWorld;
in vec2 vLocal;
uniform sampler2D uField;
uniform float uCell;
uniform float uTime;
uniform vec2 uLight;
uniform vec4 uArea;
out vec4 finalColor;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0)), f.x), f.y);
}
// The four support points around this pixel (point x lies at local x), blended: a soft edge between them.
vec4 field(vec2 l) {
  ivec2 i = min(ivec2(floor(l)) + ivec2(${FIELD_BORDER}), ivec2(${FIELD_SIDE - 2}));
  vec2 f = fract(l);
  vec4 a = texelFetch(uField, i, 0);
  vec4 b = texelFetch(uField, i + ivec2(1, 0), 0);
  vec4 c = texelFetch(uField, i + ivec2(0, 1), 0);
  vec4 d = texelFetch(uField, i + ivec2(1, 1), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  if (vWorld.x < uArea.x || vWorld.y < uArea.y || vWorld.x > uArea.z || vWorld.y > uArea.w) discard;
  vec4 f = field(vLocal);
  float water = smoothstep(0.42, 0.58, f.r);
  if (water <= 0.0) discard;
  float depth = f.g * 255.0 / 16.0;
  float shore = f.b * 255.0 / 31.0 / 4.0;
  float flowing = step(0.5, f.a * 255.0);
  vec2 w = vWorld / uCell;
  float t = uTime * mix(0.08, 0.35, flowing);
  // Waves: two layers of fine noise drifting apart; their slope catches a little light.
  float e = 0.05;
  vec2 q1 = w * 3.1 + vec2(t, t * 0.6);
  vec2 q2 = w * 5.3 - vec2(t * 0.7, -t * 0.9);
  float wave = n(q1) * 0.55 + n(q2) * 0.45;
  vec2 grad = vec2(n(q1 + vec2(e, 0.0)) - n(q1 - vec2(e, 0.0)), n(q1 + vec2(0.0, e)) - n(q1 - vec2(0.0, e))) * 0.55
            + vec2(n(q2 + vec2(e, 0.0)) - n(q2 - vec2(e, 0.0)), n(q2 + vec2(0.0, e)) - n(q2 - vec2(0.0, e))) * 0.45;
  float deep = smoothstep(0.0, 9.0, depth);
  vec3 shallowC = vec3(0.33, 0.58, 0.55);
  vec3 deepC = vec3(0.06, 0.18, 0.24);
  vec3 c = mix(shallowC, deepC, deep);
  c *= 0.95 + 0.1 * wave;
  float glint = smoothstep(0.55, 0.95, dot(normalize(grad + 1e-4), -uLight)) * smoothstep(0.02, 0.12, length(grad));
  c += vec3(0.85, 0.92, 1.0) * glint * 0.08;
  // Foam along the shore: a narrow, frayed hem that moves; on flowing water flecks here and there.
  float edge = 1.0 - smoothstep(0.0, 0.3, shore);
  float froth = n(w * 7.0 + vec2(t * 1.5, -t)) * 0.6 + n(w * 15.0 - vec2(t, t * 1.2)) * 0.4;
  float foam = edge * smoothstep(0.62 - edge * 0.45, 0.72 - edge * 0.45, froth) + flowing * smoothstep(0.78, 0.9, froth) * 0.4;
  c = mix(c, vec3(0.86, 0.9, 0.88), clamp(foam, 0.0, 1.0) * 0.7);
  // Shallow water lets the ground show through.
  float alpha = water * mix(0.4, 0.93, smoothstep(0.0, 3.0, depth));
  alpha = max(alpha, clamp(foam, 0.0, 1.0) * 0.8 * water);
  finalColor = vec4(c * alpha, alpha);
}`;

interface Kept {
  readonly refs: readonly (RasterBlock | undefined)[];
  readonly look: string;
  readonly texture: Texture;
  readonly any: boolean;
}

export interface WaterLayer {
  readonly view: Container;
  /** Shows the water of `input`; true if that changed what is drawn. */
  set(input: WaterInput | null, bodies?: { at: WaterAt; key: string }): boolean;
  /** Moves the waves to `seconds`; true while there is water to move. */
  setTime(seconds: number): boolean;
  destroy(): void;
}

export function createWaterLayer(): WaterLayer {
  const view = new Container();
  const kept = new Map<string, Kept>();
  const shaders: Shader[] = [];
  let shownKey = '';
  let shownBlocks: ReadonlyMap<string, RasterBlock> | null = null;

  const clear = () => {
    shaders.length = 0;
    for (const child of view.removeChildren()) {
      if (child instanceof Mesh) {
        child.geometry.destroy(true);
        child.shader?.destroy();
      }
      child.destroy();
    }
  };
  const dropKept = () => {
    for (const k of kept.values()) k.texture.destroy(true);
    kept.clear();
  };

  return {
    view,
    set(input, given) {
      const key = input ? JSON.stringify([input.stepFt, input.grid, input.area, input.lightAngle, input.levels ?? null, input.source.missingIsUnknown]) : '';
      if (key === shownKey && input?.source.blocks === shownBlocks) return false;
      shownKey = key;
      shownBlocks = input?.source.blocks ?? null;
      clear();
      if (!input) {
        dropKept();
        return true;
      }
      // The TV takes the DM's levels: a body found here keeps the level of the one whose point lies in it.
      const bodies = given ?? waterBodiesOf(input);
      const bodyAt = bodies.at;
      // Levels change with any water anywhere: every block's field is due then.
      const look = JSON.stringify([key, bodies.key]);
      const cell = input.grid.cellWidth;
      const area = [input.area.x, input.area.y, input.area.x + input.area.width, input.area.y + input.area.height];
      const a = (input.lightAngle * Math.PI) / 180;
      const keys = [...input.source.blocks.keys()].sort();
      for (const k of [...kept.keys()]) if (!keys.includes(k)) {
        kept.get(k)!.texture.destroy(true);
        kept.delete(k);
      }
      for (const blockKey of keys) {
        const [bx, by] = blockKey.split('_').map(Number) as [number, number];
        const refs: (RasterBlock | undefined)[] = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) refs.push(input.source.blocks.get(`${bx + dx}_${by + dy}`));
        let k = kept.get(blockKey);
        if (!k || k.look !== look || k.refs.some((r, i) => r !== refs[i])) {
          k?.texture.destroy(true);
          const data = waterField(input.source, input.stepFt, bx, by, bodyAt);
          let any = false;
          for (let i = 0; i < data.length; i += 4)
            if (data[i]) {
              any = true;
              break;
            }
          const texture = new Texture({ source: new BufferImageSource({ resource: data, width: FIELD_SIDE, height: FIELD_SIDE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' }) });
          texture.source.style.scaleMode = 'nearest';
          k = { refs, look, texture, any };
          kept.set(blockKey, k);
        }
        if (!k.any) continue;
        const corners = [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ].map(([u, v]) => fromCellSpace(input.grid, { x: (bx + u!) * BLOCK_CELLS, y: (by + v!) * BLOCK_CELLS }));
        const geometry = new Geometry({
          attributes: { aPosition: new Float32Array(corners.flatMap((p) => [p.x, p.y])), aLocal: new Float32Array([0, 0, BLOCK_POINTS, 0, BLOCK_POINTS, BLOCK_POINTS, 0, BLOCK_POINTS]) },
          indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
        });
        const shader = Shader.from({
          gl: { vertex: VERTEX, fragment: FRAGMENT },
          resources: {
            uField: k.texture.source,
            waterUniforms: { uCell: { value: cell, type: 'f32' }, uTime: { value: 0, type: 'f32' }, uLight: { value: [Math.cos(a), Math.sin(a)], type: 'vec2<f32>' }, uArea: { value: area, type: 'vec4<f32>' } },
          },
        });
        shaders.push(shader);
        view.addChild(new Mesh({ geometry, shader }));
      }
      return true;
    },
    setTime(seconds) {
      for (const s of shaders) (s.resources['waterUniforms'] as { uniforms: { uTime: number } }).uniforms.uTime = seconds;
      return shaders.length > 0;
    },
    destroy() {
      clear();
      dropKept();
      view.destroy({ children: true });
    },
  };
}
