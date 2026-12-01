/**
 * Water (E-104, DC-157): each water its shallow colour, the deep colour coming in from `depth` px off
 * the shore (a blurred mask of the shape shrunk by half the depth), a shore line along its edge and
 * waves – light ripples drawn by a shader, as strong as its `motion`, moving with the layer's time.
 * The storey picture takes the still water (no waves); the TV puts waves over it (`createWaves`).
 * A water is built again only when it changes.
 */
import { BlurFilter, Container, Geometry, Graphics, Mesh, Rectangle, Shader, Sprite, Texture, type Renderer } from "pixi.js";
import type { Polygon } from "../../core/poly/types";

export interface WaterShape {
  /** The water as stored (an unchanged object is not built again). */
  readonly water: {
    readonly id: string;
    readonly shape: readonly Polygon[];
    readonly shallowColor: string;
    readonly deepColor: string;
    readonly depth: number;
    readonly shore: { readonly width: number; readonly color: string } | null;
    readonly motion: number;
  };
  /** The shape less half the depth, where the deep colour starts (worked out in the core). */
  readonly deepCore: readonly Polygon[];
}

export interface WaterLayer {
  readonly container: Container;
  /** The water in drawing order; `waves` false: still (the storey picture). */
  set(waters: readonly WaterShape[], cellPx: number, waves?: boolean): void;
  /** Seconds the waves have moved on. */
  setTime(seconds: number): void;
  /** Whether any water shown has waves (the view then draws every frame). */
  moving(): boolean;
  destroy(): void;
}

/** The depth mask is made coarse: it is blurred over half the depth anyway. */
const MASK_RESOLUTION = 0.25;

const flat = (ring: readonly (readonly [number, number])[]) => ring.flatMap(([x, y]) => [x, y]);

/** `shape` drawn into `g`, each polygon filled by `fill`, its holes cut. */
function drawShape(g: Graphics, shape: readonly Polygon[], fill: () => void): void {
  for (const polygon of shape) {
    g.poly(flat(polygon.outer));
    fill();
    for (const hole of polygon.holes) {
      g.poly(flat(hole));
      g.cut();
    }
  }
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

// Caustics: a fine web of light where two drifting layers of value noise meet, shown only in slowly
// drifting patches so it stays sparse; in map space, scaled by the cell (it lines up across waters and
// keeps its size at any zoom). Premultiplied white.
const FRAGMENT = `in vec2 vPos;
out vec4 finalColor;
uniform float uTime;
uniform float uMotion;
uniform float uCell;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec2 p = vPos / uCell;
  float t = uTime * (0.15 + 0.5 * uMotion);
  float a1 = noise(p * 1.7 + vec2(t * 0.31, t * 0.19));
  float a2 = noise(p * 2.9 - vec2(t * 0.23, -t * 0.29));
  float web = smoothstep(0.07, 0.0, abs(a1 - a2));
  float patch = smoothstep(0.5, 0.78, noise(p * 0.45 + vec2(t * 0.05, -t * 0.04)));
  float a = web * patch * (0.06 + 0.22 * uMotion);
  finalColor = vec4(a, a, a, a);
}`;

/** Waves over `shape`: a mesh over its bounds, cut to it by a mask. */
export interface Waves {
  readonly node: Container;
  setTime(seconds: number): void;
  destroy(): void;
}

export function createWaves(shape: readonly Polygon[], motion: number, cellPx: number): Waves | null {
  const g = new Graphics();
  drawShape(g, shape, () => g.fill({ color: 0xffffff }));
  const b = g.getLocalBounds();
  if (b.width <= 0 || b.height <= 0) {
    g.destroy();
    return null;
  }
  const geometry = new Geometry({
    attributes: { aPosition: new Float32Array([b.x, b.y, b.x + b.width, b.y, b.x + b.width, b.y + b.height, b.x, b.y + b.height]) },
    indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const shader = Shader.from({
    gl: { vertex: VERTEX, fragment: FRAGMENT },
    resources: { waveUniforms: { uTime: { value: 0, type: "f32" }, uMotion: { value: motion, type: "f32" }, uCell: { value: cellPx, type: "f32" } } },
  });
  const mesh = new Mesh({ geometry, shader, texture: Texture.WHITE });
  const node = new Container();
  node.addChild(mesh, g);
  mesh.mask = g;
  return {
    node,
    setTime(seconds) {
      (shader.resources.waveUniforms as { uniforms: { uTime: number } }).uniforms.uTime = seconds;
    },
    destroy() {
      shader.destroy();
      node.destroy({ children: true });
      geometry.destroy();
    },
  };
}

interface Built {
  readonly input: WaterShape;
  readonly cellPx: number;
  readonly waves: Waves | null;
  readonly node: Container;
  readonly mask: Texture | null;
}

export function createWaterLayer(renderer: Renderer): WaterLayer {
  const container = new Container();
  container.label = "water";
  const built = new Map<string, Built>();
  let time = 0;

  const build = (input: WaterShape, cellPx: number, withWaves: boolean): Built => {
    const w = input.water;
    const node = new Container();
    const shallow = new Graphics();
    drawShape(shallow, w.shape, () => shallow.fill({ color: w.shallowColor }));
    node.addChild(shallow);
    let mask: Texture | null = null;
    if (w.depth <= 0) {
      // No shallows: deep from the shore.
      const deep = new Graphics();
      drawShape(deep, w.shape, () => deep.fill({ color: w.deepColor }));
      node.addChild(deep);
    } else if (input.deepCore.length) {
      // The deep colour over a blurred copy of the core: half deep at half the depth, fully at the depth.
      const deep = new Graphics();
      drawShape(deep, w.shape, () => deep.fill({ color: w.deepColor }));
      const core = new Graphics();
      drawShape(core, input.deepCore, () => core.fill({ color: 0xffffff }));
      const pad = Math.ceil(w.depth);
      const cb = core.getLocalBounds();
      core.filters = [new BlurFilter({ strength: (w.depth / 2) * MASK_RESOLUTION, quality: 4, resolution: MASK_RESOLUTION })];
      const holder = new Container();
      holder.addChild(core);
      const frame = new Rectangle(cb.x - pad, cb.y - pad, cb.width + 2 * pad, cb.height + 2 * pad);
      mask = renderer.generateTexture({ target: holder, frame, resolution: MASK_RESOLUTION, clearColor: [0, 0, 0, 0] });
      holder.destroy({ children: true });
      const sprite = new Sprite(mask);
      sprite.position.set(frame.x, frame.y);
      sprite.width = frame.width;
      sprite.height = frame.height;
      const deepHolder = new Container();
      deepHolder.addChild(deep, sprite);
      deepHolder.mask = sprite;
      node.addChild(deepHolder);
    }
    const waves = withWaves && w.motion > 0 ? createWaves(w.shape, w.motion, cellPx) : null;
    if (waves) {
      waves.setTime(time);
      node.addChild(waves.node);
    }
    if (w.shore) {
      const line = new Graphics();
      for (const polygon of w.shape) for (const ring of [polygon.outer, ...polygon.holes]) line.poly(flat(ring)).stroke({ color: w.shore.color, width: w.shore.width, alpha: 0.85, join: "round" });
      node.addChild(line);
    }
    return { input, cellPx, waves, node, mask };
  };

  const drop = (b: Built) => {
    container.removeChild(b.node);
    b.waves?.destroy();
    b.node.destroy({ children: true });
    b.mask?.destroy(true);
  };

  return {
    container,
    set(waters, cellPx, waves = true) {
      const keep = new Set(waters.map((w) => w.water.id));
      for (const [id, b] of built) {
        if (!keep.has(id)) {
          drop(b);
          built.delete(id);
        }
      }
      waters.forEach((input, index) => {
        let b = built.get(input.water.id);
        if (b && (b.input.water !== input.water || b.input.deepCore !== input.deepCore || b.cellPx !== cellPx || !!b.waves !== (waves && input.water.motion > 0))) {
          drop(b);
          b = undefined;
        }
        if (!b) {
          b = build(input, cellPx, waves);
          built.set(input.water.id, b);
        }
        container.addChildAt(b.node, Math.min(index, container.children.length));
      });
    },
    setTime(seconds) {
      time = seconds;
      for (const b of built.values()) b.waves?.setTime(seconds);
    },
    moving() {
      for (const b of built.values()) if (b.waves) return true;
      return false;
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      container.destroy();
    },
  };
}
