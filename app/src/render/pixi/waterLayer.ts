/**
 * Water (E-47, E-93, Teil B §12.4): per block a quad whose shader reads the block's water field
 * (`core/build/terrain/water.ts`) and its flow. Its colour runs from light and turquoise at the
 * shore to dark in the deep; shallow water lets the ground show through; waves of noise drift
 * slowly on standing water, with a faint glint towards the light; foam frays along the shore.
 * Flowing water carries its waves along the flow (the flow-map technique: two phases of the
 * pattern, each pulled along the flow and faded in turn), streaked along it and flecked with foam
 * the more the faster it runs. All in the shader – no picture. Drawn over the ground and floors, under cliffs. A
 * block's field is kept until it, a neighbour or the bodies' levels change. `setTime` moves the
 * waves; shared by the DM window and the TV.
 */
import { BufferImageSource, Container, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import { BLOCK_CELLS, BLOCK_POINTS, type RasterBlock } from '../../core/build/terrain/block';
import type { CliffSource } from '../../core/build/terrain/cliffs';
import { FIELD_BORDER, FIELD_SIDE } from '../../core/build/terrain/rock';
import { findWater, flowArrow, flowField, waterField, type FoundWater, type WaterAt } from '../../core/build/terrain/water';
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
  /** Arrows for the flow on flat ground (map px, degrees in map coordinates; E-93). */
  readonly flowHints?: readonly FlowHintAt[];
}

/** An arrow for the flow: where (map px) and which way (degrees in map coordinates). */
export interface FlowHintAt {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

/** What the water and the shading go by: the body at a support point (with the DM's level), the flow there, and a key that changes with the levels and the flow. */
export interface WaterBodies {
  readonly at: WaterAt;
  readonly flow: FoundWater['flow'];
  readonly key: string;
}

/** The bodies of `input`'s blocks with the DM's levels where given (`levels`): what both the water and the shading go by. */
export function waterBodiesOf(input: Pick<WaterInput, 'source' | 'stepFt' | 'levels' | 'grid' | 'flowHints'>): WaterBodies {
  const arrows = (input.flowHints ?? []).map((h) => flowArrow(input.grid, h));
  const found = findWater(input.source, input.stepFt, arrows);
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
  // Only the levels and the arrows: water painted on keeps the rest, block by block.
  const kinds = found.bodies.map((b) => {
    const l = levels.get(b.index) ?? b;
    return l.flowing ? null : Math.round((l.levelFt ?? 0) * 16);
  });
  // An arrow steers the whole body it lies in.
  const steering = arrows.map((a, i) => [found.at(a.px, a.py)?.index ?? -1, input.flowHints![i]!.angle]);
  return { at, flow: (px, py) => found.flow(px, py), key: JSON.stringify([kinds, steering]) };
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
uniform sampler2D uFlow;
uniform vec2 uOrigin;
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
vec4 blend(sampler2D t, vec2 l) {
  ivec2 i = min(ivec2(floor(l)) + ivec2(${FIELD_BORDER}), ivec2(${FIELD_SIDE - 2}));
  vec2 f = fract(l);
  vec4 a = texelFetch(t, i, 0);
  vec4 b = texelFetch(t, i + ivec2(1, 0), 0);
  vec4 c = texelFetch(t, i + ivec2(0, 1), 0);
  vec4 d = texelFetch(t, i + ivec2(1, 1), 0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Two layers of fine noise at p: their height and slope.
float waves(vec2 p, out vec2 grad) {
  float e = 0.05;
  vec2 q1 = p * 3.1;
  vec2 q2 = p * 5.3 + vec2(17.3, 4.1);
  grad = vec2(n(q1 + vec2(e, 0.0)) - n(q1 - vec2(e, 0.0)), n(q1 + vec2(0.0, e)) - n(q1 - vec2(0.0, e))) * 0.55
       + vec2(n(q2 + vec2(e, 0.0)) - n(q2 - vec2(e, 0.0)), n(q2 + vec2(0.0, e)) - n(q2 - vec2(0.0, e))) * 0.45;
  return n(q1) * 0.55 + n(q2) * 0.45;
}
// Flecks of foam at p, smeared a little along dir: streaks the way the water runs.
float streaks(vec2 p, vec2 dir) {
  float s = 0.0;
  for (int k = 0; k < 6; k++) {
    vec2 q = p - dir * float(k) * 0.1;
    s += n(q * 6.0) * 0.6 + n(q * 13.0) * 0.4;
  }
  return s / 6.0;
}
void main() {
  if (vWorld.x < uArea.x || vWorld.y < uArea.y || vWorld.x > uArea.z || vWorld.y > uArea.w) discard;
  vec4 f = blend(uField, vLocal);
  float water = smoothstep(0.42, 0.58, f.r);
  if (water <= 0.0) discard;
  float depth = f.g * 255.0 / 16.0;
  float shore = f.b * 255.0 / 31.0 / 4.0;
  float flowing = step(0.5, f.a * 255.0);
  vec2 w = vWorld / uCell;
  float wave;
  vec2 grad;
  float froth;
  float flowSpeed = 0.0;
  if (flowing < 0.5) {
    // Standing: two layers of fine noise drift slowly apart.
    float t = uTime * 0.08;
    float e = 0.05;
    vec2 q1 = w * 3.1 + vec2(t, t * 0.6);
    vec2 q2 = w * 5.3 - vec2(t * 0.7, -t * 0.9);
    wave = n(q1) * 0.55 + n(q2) * 0.45;
    grad = vec2(n(q1 + vec2(e, 0.0)) - n(q1 - vec2(e, 0.0)), n(q1 + vec2(0.0, e)) - n(q1 - vec2(0.0, e))) * 0.55
         + vec2(n(q2 + vec2(e, 0.0)) - n(q2 - vec2(e, 0.0)), n(q2 + vec2(0.0, e)) - n(q2 - vec2(0.0, e))) * 0.45;
    froth = n(w * 7.0 + vec2(t * 1.5, -t)) * 0.6 + n(w * 15.0 - vec2(t, t * 1.2)) * 0.4;
  } else {
    // Flowing: two phases of the pattern pulled along the flow (cells, the grid's way), each faded out before it jumps back.
    vec4 fl = blend(uFlow, vLocal);
    vec2 dir = (fl.rg * 255.0 - 128.0) / 127.0;
    float speed = fl.b;
    vec2 g = (uOrigin + vLocal) / 4.0;
    float cycle = uTime * 0.45;
    float p0 = fract(cycle);
    float p1 = fract(cycle + 0.5);
    float k = 1.0 - abs(1.0 - 2.0 * p0);
    vec2 pull = dir * (0.4 + 1.6 * speed);
    vec2 a = g - pull * p0;
    vec2 b = g - pull * p1 + vec2(0.37, 0.71);
    vec2 ga;
    vec2 gb;
    wave = mix(waves(b, gb), waves(a, ga), k);
    grad = mix(gb, ga, k);
    froth = mix(streaks(b, dir), streaks(a, dir), k);
    // Faster water breaks up more.
    froth += speed * 0.1;
    flowSpeed = speed;
  }
  float deep = smoothstep(0.0, 9.0, depth);
  vec3 shallowC = vec3(0.33, 0.58, 0.55);
  vec3 deepC = vec3(0.06, 0.18, 0.24);
  vec3 c = mix(shallowC, deepC, deep);
  c *= mix(0.95, 0.92, flowing) + mix(0.1, 0.16, flowing) * wave;
  float glint = smoothstep(0.55, 0.95, dot(normalize(grad + 1e-4), -uLight)) * smoothstep(0.02, 0.12, length(grad));
  c += vec3(0.85, 0.92, 1.0) * glint * 0.08;
  // Foam along the shore: a narrow, frayed hem that moves; on flowing water streaks of flecks.
  float edge = 1.0 - smoothstep(0.0, 0.3, shore);
  float foam = edge * smoothstep(0.62 - edge * 0.45, 0.72 - edge * 0.45, froth) + flowing * smoothstep(0.6, 0.72, froth) * (0.25 + 0.45 * flowSpeed);
  c = mix(c, vec3(0.86, 0.9, 0.88), clamp(foam, 0.0, 1.0) * 0.7);
  // Shallow water lets the ground show through; running water is stirred up and shows less of it.
  float alpha = water * mix(mix(0.4, 0.74, flowing), 0.93, smoothstep(0.0, 3.0, depth));
  alpha = max(alpha, clamp(foam, 0.0, 1.0) * 0.8 * water);
  finalColor = vec4(c * alpha, alpha);
}`;

interface Kept {
  readonly refs: readonly (RasterBlock | undefined)[];
  readonly look: string;
  readonly texture: Texture;
  readonly flow: Texture;
  readonly any: boolean;
}

export interface WaterLayer {
  readonly view: Container;
  /** Shows the water of `input`; true if that changed what is drawn. */
  set(input: WaterInput | null, bodies?: WaterBodies): boolean;
  /** Moves the waves to `seconds`; true while there is water to move. */
  setTime(seconds: number): boolean;
  destroy(): void;
}

/** A block's field as a texture read point by point. */
function fieldTexture(data: Uint8Array): Texture {
  const texture = new Texture({ source: new BufferImageSource({ resource: data, width: FIELD_SIDE, height: FIELD_SIDE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' }) });
  texture.source.style.scaleMode = 'nearest';
  return texture;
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
  const drop = (k: Kept) => {
    k.texture.destroy(true);
    k.flow.destroy(true);
  };
  const dropKept = () => {
    for (const k of kept.values()) drop(k);
    kept.clear();
  };

  return {
    view,
    set(input, given) {
      const key = input ? JSON.stringify([input.stepFt, input.grid, input.area, input.lightAngle, input.levels ?? null, input.flowHints ?? null, input.source.missingIsUnknown]) : '';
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
        drop(kept.get(k)!);
        kept.delete(k);
      }
      for (const blockKey of keys) {
        const [bx, by] = blockKey.split('_').map(Number) as [number, number];
        const refs: (RasterBlock | undefined)[] = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) refs.push(input.source.blocks.get(`${bx + dx}_${by + dy}`));
        let k = kept.get(blockKey);
        if (!k || k.look !== look || k.refs.some((r, i) => r !== refs[i])) {
          if (k) drop(k);
          const data = waterField(input.source, input.stepFt, bx, by, bodyAt);
          let any = false;
          for (let i = 0; i < data.length; i += 4)
            if (data[i]) {
              any = true;
              break;
            }
          const texture = fieldTexture(data);
          // Only where there is water is its flow due.
          const flow = fieldTexture(any ? flowField(bodies, bx, by) : new Uint8Array(4 * FIELD_SIDE * FIELD_SIDE));
          k = { refs, look, texture, flow, any };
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
            uFlow: k.flow.source,
            waterUniforms: { uOrigin: { value: [bx * BLOCK_POINTS, by * BLOCK_POINTS], type: 'vec2<f32>' }, uCell: { value: cell, type: 'f32' }, uTime: { value: 0, type: 'f32' }, uLight: { value: [Math.cos(a), Math.sin(a)], type: 'vec2<f32>' }, uArea: { value: area, type: 'vec4<f32>' } },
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
