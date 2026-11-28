/**
 * Waterfalls (E-93, Teil B §12.3): where water lies at a cliff's top (`waterfalls` in
 * `core/build/terrain/water.ts`), a band over the cliff's face along that run – streaks of water
 * falling down it, faster the higher it is, whiter towards the foot, its sides ragged; beside it
 * the rock is wet and dark. At its foot spray churns out onto the lower ground, coloured by the
 * foam's picture. Moved by `setTime`. Drawn over the cliffs and the ground hanging over their edge. Shared by the
 * DM window and the TV.
 */
import { Container, Mesh, Texture, type Geometry, type Shader } from 'pixi.js';
import { bandFoot, cliffBand, type BandMesh } from '../../core/build/geom/band';
import type { Pt } from '../../core/build/geom/contours';
import { mesh } from './bandMeshes';

/** A waterfall to draw: its run of the cliff's top edge and the band the face shows there. */
export interface FallShape {
  readonly points: readonly Pt[];
  /** The face's width (map px) and how it wanders along the line, as the cliff's. */
  readonly width: number;
  readonly widthFactor: (p: Pt) => number;
  readonly footSmooth: number;
  /** A built face keeps its width (`widthFactor` is 1). */
  readonly built: boolean;
  readonly dropFt: number;
  /** How far the run reaches beyond the water at its start and end (map px): wet rock. */
  readonly margin: readonly [number, number];
}

/** How far (cells) beside a waterfall the rock is wet (Teil B §12.3). */
export const WET_CELLS = 0.3;
/** How far (cells) the spray churns out from the foot. */
const SPRAY_CELLS = 0.9;
/** How far (cells) the fall starts above the edge, the water rolling over it (DM 2026-11-28: no hard edge on top). */
const LIP_CELLS = 0.4;
/** How far (cells) the spray reaches up over the fall's foot, hiding where it ends (DM 2026-11-28). */
const OVER_CELLS = 0.45;

/** `band` with each top vertex moved `d` px further from its foot: up over the edge. */
function withTopRaised(band: BandMesh, d: number): BandMesh {
  const positions = Float32Array.from(band.positions);
  // Vertices come in pairs: top, then foot.
  for (let i = 0; i + 3 < positions.length; i += 4) {
    const dx = positions[i]! - positions[i + 2]!;
    const dy = positions[i + 1]! - positions[i + 3]!;
    const len = Math.hypot(dx, dy) || 1;
    positions[i] = positions[i]! + (dx / len) * d;
    positions[i + 1] = positions[i + 1]! + (dy / len) * d;
  }
  return { ...band, positions };
}

/** `points` moved `d` px to their upper side (the left, higher ground). */
function upward(points: readonly Pt[], d: number): Pt[] {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(points.length - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: p.x + ((b.y - a.y) / len) * d, y: p.y - ((b.x - a.x) / len) * d };
  });
}

/**
 * The falling water: u along the run (cells), v from above the edge (0) over it (`uLip`) to the
 * foot (1). The water fills the run between its margins, its sides frayed by noise; the margins
 * are wet rock – darkened, no water. Above the edge the brook's water rolls over it, fading in and
 * breaking into the streaks of noise that run down the face.
 */
const FALL = `#version 300 es
precision highp float;
in vec2 vUV;
in float vShade;
out vec4 finalColor;
uniform float uTime;
uniform float uLength;
uniform vec2 uMargin;
uniform float uSpeed;
uniform float uLip;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0)), f.x), f.y);
}
void main() {
  float u = vUV.x;
  float v = vUV.y;
  float t = uTime * uSpeed;
  // Distance into the water from either side (cells), frayed as it falls.
  float edge = min(u - uMargin.x, uLength - uMargin.y - u);
  float fray = (n(vec2(v * 4.0 - t * 0.8, 3.1)) - 0.5) * 0.12;
  float body = smoothstep(-0.04, 0.1, edge + fray);
  // Wet rock beside it: evenly darker, fading out over the margin.
  // The face below the edge (0 … 1), and how far over the edge the water has rolled.
  float face = clamp((v - uLip) / (1.0 - uLip), 0.0, 1.0);
  float over = smoothstep(0.0, uLip, v);
  float wet = (1.0 - body) * (1.0 - smoothstep(0.0, ${WET_CELLS.toFixed(2)}, -edge)) * 0.32 * step(uLip, v);
  // Streaks: fine noise stretched down the face, running down; they start as the water tips over.
  float s = n(vec2(u * 14.0, v * 0.9 - t)) * 0.5 + n(vec2(u * 31.0, v * 1.8 - t * 1.3)) * 0.3 + n(vec2(u * 63.0, v * 3.0 - t * 1.7)) * 0.2;
  float white = (smoothstep(0.45, 0.8, s) * 0.7) * smoothstep(0.3, 1.0, over) + smoothstep(0.5, 1.0, face) * 0.6;
  vec3 c = mix(vec3(0.36, 0.55, 0.6), vec3(0.9, 0.94, 0.95), clamp(white, 0.0, 1.0));
  c *= mix(0.8, 1.1, (vShade - 0.55) / 0.45);
  float a = body * mix(0.8, 0.97, smoothstep(0.35, 0.65, s)) * mix(0.0, 1.0, over * over * (3.0 - 2.0 * over));
  // At the foot it runs out into the spray lying over it, not to an edge.
  a *= 1.0 - smoothstep(0.75, 1.0, face) * 0.55;
  // Premultiplied: the water over the dark of the wet rock.
  finalColor = vec4(c * a, a + wet * (1.0 - a));
}`;

/** Spray at the foot: u along it (cells), v out from the foot (0) onto the lower ground (1); churning white, thinning outwards. */
const SPRAY = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 finalColor;
uniform float uTime;
uniform float uLength;
uniform vec2 uMargin;
uniform float uStrength;
uniform float uOver;
uniform sampler2D uTexture;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0)), f.x), f.y);
}
void main() {
  float u = vUV.x;
  // Out from the foot (0 … 1); above it (vUV.y < uOver) the spray lies over the fall's foot, rising from nothing.
  float v = max(0.0, (vUV.y - uOver) / (1.0 - uOver));
  float rise = smoothstep(0.0, uOver * 0.7, vUV.y);
  float t = uTime;
  float inside = min(u - uMargin.x, uLength - uMargin.y - u);
  // A little wider than the fall, round at its ends.
  float side = smoothstep(-0.35, 0.15, inside - v * 0.25);
  float churn = n(vec2(u * 6.0 + t * 0.7, v * 5.0 - t * 1.9)) * 0.55 + n(vec2(u * 13.0 - t * 0.9, v * 11.0 - t * 2.6)) * 0.45;
  float reach = (0.45 + 0.55 * uStrength) * (0.75 + 0.5 * n(vec2(u * 2.0 - t * 0.3, 7.0)));
  // Thick where the water lands, so it goes on from the white foot of the fall.
  float a = side * (1.0 - smoothstep(reach * 0.35, reach, v + (churn - 0.5) * 0.35)) * smoothstep(0.3, 0.6, churn + 0.6 * (1.0 - v) * (1.0 - v));
  // Beside the fall it rises from the foot, not from a line along it; a fine mist round it all.
  a *= mix(smoothstep(0.0, 0.25, v), 1.0, smoothstep(-0.05, 0.1, inside));
  a = clamp(a + side * (1.0 - smoothstep(0.0, reach, v)) * smoothstep(0.0, 0.2, v + max(inside, 0.0)) * 0.22, 0.0, 1.0) * 0.9;
  // Over the foot only where the fall is.
  a *= mix(rise * smoothstep(-0.05, 0.15, inside), 1.0, step(uOver, vUV.y));
  // The foam's picture, churned along with the spray (white without it).
  // Its see-through parts are white spray too (the picture is premultiplied).
  vec4 ft = texture(uTexture, vec2(u * 0.5 + t * 0.05, v * 0.4 - t * 0.3));
  vec3 c = mix(vec3(0.92, 0.95, 0.96), ft.rgb / max(ft.a, 0.01), ft.a) * 0.97;
  finalColor = vec4(c * a, a);
}`;

export interface WaterfallLayer {
  readonly view: Container;
  /** Shows `falls` (map px; `cell` the grid's cell, `lightAngle` the light's direction); true if that changed what is drawn. */
  set(falls: readonly FallShape[], cell: number, lightAngle: number, foam: Texture | null): boolean;
  /** Moves the water to `seconds`; true while there is a waterfall. */
  setTime(seconds: number): boolean;
  destroy(): void;
}

export function createWaterfallLayer(): WaterfallLayer {
  const view = new Container();
  const shaders: Shader[] = [];
  let shownKey = '';

  const clear = () => {
    shaders.length = 0;
    for (const child of view.removeChildren()) {
      if (child instanceof Mesh) {
        (child.geometry as Geometry).destroy(true);
        child.shader?.destroy();
      }
      child.destroy();
    }
  };
  const add = (band: BandMesh, fragment: string, uniforms: Record<string, { value: number | number[]; type: string }>, texture: Texture = Texture.WHITE) => {
    const m = mesh(band, fragment, texture, undefined, undefined, { uTime: { value: 0, type: 'f32' }, ...uniforms });
    shaders.push(m.shader!);
    view.addChild(m);
  };

  return {
    view,
    set(falls, cell, lightAngle, foam) {
      const key = JSON.stringify([falls.map((f) => [f.points, f.width, f.footSmooth, f.built, f.dropFt, f.margin]), cell, lightAngle, !!foam]);
      if (key === shownKey) return false;
      shownKey = key;
      clear();
      for (const f of falls) {
        // u in cells, as the shaders read it; it starts above the edge, the face's own width below it.
        // The face's own band (its foot where the cliff's is), its top drawn up over the edge.
        const lip = cell * LIP_CELLS;
        const width = f.width + lip;
        const face = cliffBand(f.points, false, f.width, { textureLength: cell, lightAngle, widthFactor: f.widthFactor, footSmooth: f.footSmooth });
        const band = withTopRaised(face, lip);
        const length = band.uvs[band.uvs.length - 2]!;
        const margin = [f.margin[0] / cell, f.margin[1] / cell];
        // Higher falls run faster and throw more spray.
        const strength = Math.min(1, f.dropFt / 40);
        add(band, FALL, { uLength: { value: length, type: 'f32' }, uMargin: { value: margin, type: 'vec2<f32>' }, uSpeed: { value: 1.2 + strength * 1.6, type: 'f32' }, uLip: { value: lip / width, type: 'f32' } });
        // The spray from a little up the face (over the fall's foot) out onto the lower ground.
        const over = Math.min(cell * OVER_CELLS, f.width * 0.8);
        const spray = cliffBand(upward(bandFoot(face, false), over), false, cell * SPRAY_CELLS + over, { textureLength: cell, lightAngle });
        // The foot is longer or shorter than the top where the line bends: its margins by the same share.
        const footLength = spray.uvs[spray.uvs.length - 2]!;
        const k = length > 0 ? footLength / length : 1;
        add(spray, SPRAY, { uLength: { value: footLength, type: 'f32' }, uMargin: { value: [margin[0]! * k, margin[1]! * k], type: 'vec2<f32>' }, uStrength: { value: strength, type: 'f32' }, uOver: { value: over / (cell * SPRAY_CELLS + over), type: 'f32' } }, foam ?? Texture.WHITE);
      }
      return true;
    },
    setTime(seconds) {
      for (const s of shaders) (s.resources['meshUniforms'] as { uniforms: { uTime: number } }).uniforms.uTime = seconds;
      return shaders.length > 0;
    },
    destroy() {
      clear();
      view.destroy({ children: true });
    },
  };
}
