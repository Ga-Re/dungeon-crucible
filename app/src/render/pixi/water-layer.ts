/**
 * Water (E-104, DC-157), as Dungeondraft draws it: each water see-through in its shallow colour, the
 * deep colour coming in from `depth` px off the shore (a blurred mask of the shape with its edge
 * erased half the depth wide – drawn, not clipped, so a ragged shape costs nothing) and less
 * see-through, and a shore line along its edge. What lies under the water – ground,
 * patterns, or on the TV the storey picture – is refracted by moving waves (`createRefraction`), as
 * strong as the water's `motion`. The storey picture takes the still water. A water is built again
 * only when it changes.
 */
import { BlurFilter, Container, FillGradient, Filter, GlProgram, Graphics, Matrix, Rectangle, Sprite, Texture, UniformGroup, type FilterSystem, type Renderer, type RenderSurface } from "pixi.js";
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
    /** Lava (E-105): opaque. */
    readonly kind?: "lava" | undefined;
    /** Lava: its crust is a path texture, drawn with the paths. */
    readonly crust?: string | undefined;
  };
  /**
   * Where its shore line is left out (a river's mouth, E-105): over `shapes`, and `edge` px wide
   * along their edges. None: all round.
   */
  readonly shoreCut?: { readonly shapes: readonly Polygon[]; readonly edge: number } | undefined;
  /** A river's colour running on into a lake (E-105): its shallow colour, fading from `from` to `to`. */
  readonly blend?: { readonly from: { x: number; y: number }; readonly to: { x: number; y: number } };
}

export interface WaterLayer {
  readonly container: Container;
  /** The water in drawing order. */
  set(waters: readonly WaterShape[]): void;
  destroy(): void;
}

/** The depth mask is made coarse: it is blurred over half the depth anyway. */
const MASK_RESOLUTION = 0.25;
/** How see-through water is: the ground shows through the shallows, less through the deep (Dungeondraft). */
const SHALLOW_ALPHA = 0.55;
const DEEP_ALPHA = 0.8;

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

interface Built {
  readonly input: WaterShape;
  readonly node: Container;
  readonly mask: Texture | null;
}

export function createWaterLayer(renderer: Renderer): WaterLayer {
  const container = new Container();
  container.label = "water";
  const built = new Map<string, Built>();

  const build = (input: WaterShape): Built => {
    const w = input.water;
    const node = new Container();
    if (input.blend) {
      // A river's mouth: its colour as see-through as its shallows at the shore, nothing two cells on.
      const { from, to } = input.blend;
      const gradient = new FillGradient({ type: "linear", start: from, end: to, textureSpace: "global", colorStops: [{ offset: 0, color: w.shallowColor }, { offset: 1, color: `${w.shallowColor}00` }] });
      const g = new Graphics();
      drawShape(g, w.shape, () => g.fill({ fill: gradient, alpha: SHALLOW_ALPHA }));
      node.addChild(g);
      return { input, node, mask: null };
    }
    const shallow = new Graphics();
    // Lava is opaque; water lets the ground show through.
    const lava = w.kind === "lava";
    drawShape(shallow, w.shape, () => shallow.fill({ color: w.shallowColor, alpha: lava ? 1 : SHALLOW_ALPHA }));
    node.addChild(shallow);
    let mask: Texture | null = null;
    if (w.depth <= 0) {
      // No shallows: deep from the shore.
      const deep = new Graphics();
      drawShape(deep, w.shape, () => deep.fill({ color: w.deepColor, alpha: lava ? 1 : DEEP_ALPHA }));
      node.addChild(deep);
    } else {
      // The deep colour over a blurred core – the shape with its edge erased half the depth in: half
      // deep at half the depth, fully at the depth.
      const deep = new Graphics();
      drawShape(deep, w.shape, () => deep.fill({ color: w.deepColor, alpha: lava ? 1 : DEEP_ALPHA }));
      const core = new Graphics();
      drawShape(core, w.shape, () => core.fill({ color: 0xffffff }));
      const edge = new Graphics();
      for (const polygon of w.shape) for (const ring of [polygon.outer, ...polygon.holes]) edge.poly(flat(ring)).stroke({ color: 0xffffff, width: w.depth, join: "round" });
      edge.blendMode = "erase";
      const eroded = new Container();
      eroded.addChild(core, edge);
      const pad = Math.ceil(w.depth);
      const cb = core.getLocalBounds();
      eroded.filters = [new BlurFilter({ strength: (w.depth / 2) * MASK_RESOLUTION, quality: 4, resolution: MASK_RESOLUTION })];
      const holder = new Container();
      holder.addChild(eroded);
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
    // Lava's crust drawn with a path texture comes with the paths instead (DM 2026-12-01).
    if (w.shore && !w.crust) {
      const line = new Graphics();
      for (const polygon of w.shape) for (const ring of [polygon.outer, ...polygon.holes]) line.poly(flat(ring)).stroke({ color: w.shore.color, width: w.shore.width, alpha: 0.85, join: "round" });
      node.addChild(line);
      const cut = input.shoreCut;
      if (cut && cut.shapes.length) {
        // Left out where a river and a lake meet.
        const hide = new Graphics();
        drawShape(hide, cut.shapes, () => hide.fill({ color: 0xffffff }));
        if (cut.edge > 0) for (const polygon of cut.shapes) for (const ring of [polygon.outer, ...polygon.holes]) hide.poly(flat(ring)).stroke({ color: 0xffffff, width: cut.edge });
        node.addChild(hide);
        line.setMask({ mask: hide, inverse: true });
      }
    }
    return { input, node, mask };
  };

  const drop = (b: Built) => {
    container.removeChild(b.node);
    b.node.destroy({ children: true });
    b.mask?.destroy(true);
  };

  return {
    container,
    set(waters) {
      const keep = new Set(waters.map((w) => w.water.id));
      for (const [id, b] of built) {
        if (!keep.has(id)) {
          drop(b);
          built.delete(id);
        }
      }
      waters.forEach((input, index) => {
        let b = built.get(input.water.id);
        if (b && (b.input.water !== input.water || b.input.shoreCut !== input.shoreCut)) {
          drop(b);
          b = undefined;
        }
        if (!b) {
          b = build(input);
          built.set(input.water.id, b);
        }
        container.addChildAt(b.node, Math.min(index, container.children.length));
      });
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      container.destroy();
    },
  };
}

const REFRACT_VERTEX = `in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vMaskUv;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
uniform mat3 uMaskMatrix;
void main(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
  vMaskUv = (uMaskMatrix * vec3(vTextureCoord, 1.0)).xy;
}`;

// Where the mask says water moves (its alpha: how strongly), what lies under it is read a little off
// its place by waves, in map space (scaled by the cell: the same size at any zoom, lined up on DM view
// and TV). Out on the water they are irregular – two drifting layers of smooth noise; towards the
// shore they turn into fronts rolling in to it (DM 2026-12-01). Where the shore is and how far:
// a heavily blurred mask of the water (`uInland`: 0.5 at the shore, 1 well inside), its slope
// pointing inland. The waves' slopes catch a little light and shade; their crests break into small
// white foam – rarely out on the water, more where the fronts roll in.
const REFRACT_FRAGMENT = `in vec2 vTextureCoord;
in vec2 vMaskUv;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform sampler2D uMaskTexture;
uniform sampler2D uInlandTexture;
uniform sampler2D uEffectTexture;
uniform sampler2D uFlowTexture;
uniform vec4 uInputClamp;
uniform highp vec4 uInputSize;
uniform vec4 uMaskFrame;
uniform float uTexelsPerMapPx;
uniform float uTime;
uniform float uCell;
// A hash without sin() of large numbers: steady on every GPU (no blocks far from the origin).
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// Out on the water: irregular, about 0 … 1.5.
float open(vec2 p, float t) {
  return noise(p * 0.7 + vec2(t * 0.25, t * 0.15)) + 0.5 * noise(p * 1.6 - vec2(t * 0.3, -t * 0.2));
}
float inlandAt(vec2 uv) { return texture(uInlandTexture, uv).a; }
// A river's waves (E-105): noise carried downstream. Two copies, half a cycle apart, each drifting
// along the current and starting over, are blended so neither start shows (a flow map); the drift
// depends only on the current where it is, so bends stay steady.
float riverAt(vec2 q) { return noise(q * 1.6) + 0.5 * noise(q * 3.4); }
vec3 river(vec2 p, float t, vec2 dir, float speed) {
  float ph0 = fract(t * 0.25);
  float ph1 = fract(t * 0.25 + 0.5);
  float w0 = 1.0 - abs(2.0 * ph0 - 1.0);
  vec2 a0 = p - dir * ph0 * 4.0 * speed;
  vec2 a1 = p - dir * ph1 * 4.0 * speed;
  float e = 0.06;
  float h0 = riverAt(a0);
  float h1 = riverAt(a1);
  vec2 s0 = vec2(riverAt(a0 + vec2(e, 0.0)) - h0, riverAt(a0 + vec2(0.0, e)) - h0) / e;
  vec2 s1 = vec2(riverAt(a1 + vec2(e, 0.0)) - h1, riverAt(a1 + vec2(0.0, e)) - h1) / e;
  return vec3(mix(s1, s0, w0), mix(h1, h0, w0));
}
// Bubbles in a grid of \`size\` cells, one in a cell at most: \`density\` of the cells have one, coming
// up every \`rise\` seconds or so. x: its dome while it grows (1 at the middle); y: the ring it leaves
// when it bursts; z: the light on its top left.
vec3 bubbles(vec2 p, float t, float size, float density, float rise, float seed) {
  vec2 c = floor(p / size);
  if (hash(c + seed) > density) return vec3(0.0);
  vec2 centre = c + 0.3 + 0.4 * vec2(hash(c + seed + 1.7), hash(c + seed + 4.1));
  float life = fract(t / (rise * mix(0.7, 1.6, hash(c + seed + 8.3))) + hash(c + seed + 2.2));
  vec2 q = p / size - centre;
  float d = length(q);
  const float GROW = 0.6;
  if (life < GROW) {
    float r = 0.27 * smoothstep(0.0, GROW, life);
    float dome = 1.0 - smoothstep(r * 0.7, r, d);
    float shine = 1.0 - smoothstep(0.0, r * 0.4, length(q + vec2(r * 0.35)));
    return vec3(dome, 0.0, shine * step(0.05, r));
  }
  float burst = (life - GROW) / (1.0 - GROW);
  float ring = (1.0 - smoothstep(0.0, 0.035, abs(d - (0.27 + 0.2 * burst)))) * (1.0 - burst);
  return vec3(0.0, ring, 0.0);
}
void main(void) {
  float m = texture(uMaskTexture, vMaskUv).a;
  // Where water bubbles (g, a swamp) or boils (r, lava).
  vec4 fx = texture(uEffectTexture, vMaskUv);
  // Where a river flows: its direction (rg), how strongly (b, fading at its banks and in a lake).
  vec4 flow = texture(uFlowTexture, vMaskUv);
  if (m <= 0.002 && fx.r + fx.g <= 0.01 && flow.b <= 0.01) {
    finalColor = texture(uTexture, vTextureCoord);
    return;
  }
  vec2 p = (uMaskFrame.xy + vMaskUv * uMaskFrame.zw) / uCell;
  float t = uTime;
  // Near the shore: fronts along the lines of equal distance from it, rolling in as time goes on.
  float inland = inlandAt(vMaskUv);
  vec2 du = vec2(0.3 * uCell / uMaskFrame.z, 0.0);
  vec2 dv = vec2(0.0, 0.3 * uCell / uMaskFrame.w);
  vec2 gradInland = vec2(inlandAt(vMaskUv + du) - inlandAt(vMaskUv - du), inlandAt(vMaskUv + dv) - inlandAt(vMaskUv - dv)) / 0.6;
  // A river has no fronts rolling in to its banks: it flows.
  float fs = clamp(flow.b, 0.0, 1.0);
  float shore = (1.0 - smoothstep(0.55, 0.97, inland)) * (1.0 - fs);
  // How densely the fronts follow each other (DM 2026-12-01: not too close).
  const float FRONTS = 40.0;
  const float TAU = 6.2831853;
  float k = (inland * FRONTS + t * 1.0 + noise(p * 0.6 + t * 0.04) * 2.0) / TAU;
  // Each wave keeps its number while it rolls in, and with it its own look (DM 2026-12-01: each
  // wave on its own): whether it comes at all, how strong, and where along the shore it runs – in
  // pieces that differ from wave to wave.
  float wave = floor(k);
  float f = fract(k);
  float strength = smoothstep(0.2, 0.45, hash(vec2(wave, 3.7))) * (0.55 + 0.45 * hash(vec2(wave, 9.1)));
  vec2 along = mat2(0.8, -0.6, 0.6, 0.8) * p * (0.8 + 0.6 * hash(vec2(wave, 5.3))) + vec2(hash(vec2(wave, 1.3)), hash(vec2(wave, 2.9))) * 50.0;
  float amp = strength * smoothstep(0.4, 0.7, noise(along));
  // A sharper crest than a sine: a long trough, a short top.
  float s1 = sin(3.14159265 * f);
  float profile = s1 * s1 * s1;
  float swell = 0.15 + 0.85 * profile * amp;
  vec2 swellSlope = 0.85 * amp * 3.0 * s1 * s1 * cos(3.14159265 * f) * 3.14159265 * (FRONTS / TAU) * gradInland * 0.5;
  // Out on the water: the slope of the noise, by small steps.
  // Stronger and calmer stretches drift slowly over the open water.
  float h0 = open(p, t) * mix(0.7, 1.15, noise(p * 0.22 - t * 0.02));
  float e = 0.06;
  vec2 openSlope = vec2(open(p + vec2(e, 0.0), t) - h0, open(p + vec2(0.0, e), t) - h0) / e;
  vec2 slope = mix(openSlope, swellSlope, shore);
  vec3 rv = vec3(0.0);
  if (fs > 0.01) {
    vec2 dir = flow.rg / max(flow.a, 0.001) * 2.0 - 1.0;
    dir = length(dir) > 0.01 ? normalize(dir) : vec2(1.0, 0.0);
    rv = river(p, t, dir, 0.5 + 1.2 * m);
    slope = mix(slope, rv.xy, fs);
  }
  // Lava has no waves: it creeps slowly and thickly in large shapes (DM 2026-12-01).
  float creep = noise(p * 0.35 + vec2(t * 0.05, -t * 0.03)) + 0.5 * noise(p * 0.8 - vec2(t * 0.03, t * 0.04));
  vec2 lavaSlope = vec2(noise((p + vec2(0.1, 0.0)) * 0.35 + vec2(t * 0.05, -t * 0.03)), noise((p + vec2(0.0, 0.1)) * 0.35 + vec2(t * 0.05, -t * 0.03))) - noise(p * 0.35 + vec2(t * 0.05, -t * 0.03));
  slope = mix(slope, lavaSlope * 30.0 + vec2(creep - 0.75) * 0.3, fx.r);
  // What lies under the water, shifted by the slope; the slope catches light from the top left.
  vec2 offset = slope * (0.05 * uCell * m) * uTexelsPerMapPx * uInputSize.zw;
  vec4 colour = texture(uTexture, clamp(vTextureCoord + offset, uInputClamp.xy, uInputClamp.zw));
  float light = clamp(-(slope.x + slope.y) * 0.05, -0.08, 0.1) * m * (1.0 - fx.r);
  // Foam on the crests: out on the water rarely, in drifting patches; where the fronts roll in, along their tops.
  // Broken up finely; turned, so the noise's grid does not show as squares.
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p;
  float bits = smoothstep(0.5, 0.8, 0.6 * noise(q * 11.0 + vec2(t * 0.6, -t * 0.4)) + 0.4 * noise(mat2(0.6, 0.8, -0.8, 0.6) * p * 23.0 - t * 0.5));
  float openFoam = smoothstep(1.14, 1.26, h0) * smoothstep(0.45, 0.75, noise(p * 0.5 - vec2(t * 0.05, t * 0.03)));
  float shoreFoam = smoothstep(0.8, 0.95, swell) * smoothstep(0.4, 0.7, noise(p * 1.1 + t * 0.08));
  // Lava has no white foam: it boils (below).
  // A river's foam: small streaks carried along on its crests.
  float riverFoam = smoothstep(1.1, 1.3, rv.z) * fs;
  float foam = (mix(openFoam, shoreFoam, shore) * (1.0 - fs) + riverFoam) * bits * m * 0.6 * (1.0 - fx.r);
  vec3 rgb = colour.rgb + light * colour.a;
  rgb = mix(rgb, vec3(colour.a), foam);
  if (fx.g > 0.01) {
    // A swamp: now and then a bubble swells up dark and glossy, bursts and leaves a ring.
    vec3 b = bubbles(p, t, 0.7, 0.14, 5.0, 11.0) * fx.g;
    rgb = mix(rgb, rgb * 0.8, b.x * 0.6) + vec3(colour.a) * (b.z * 0.5 + b.y * 0.3);
  }
  if (fx.r > 0.01) {
    // Lava: its glow churns slowly; bubbles here and there swell up bright, burst and leave a glowing ring.
    rgb *= mix(1.0, 0.8 + 0.4 * noise(p * 0.9 + vec2(t * 0.15, -t * 0.1)), fx.r);
    // Fewer than at first (DM 2026-12-01): a quarter of the cells.
    vec3 b = bubbles(p, t, 0.45, 0.22, 1.8, 23.0) * fx.r;
    rgb += vec3(1.0, 0.72, 0.3) * colour.a * (b.x * 0.35 + b.y * 0.45) + vec3(colour.a) * b.z * 0.4;
  }
  finalColor = vec4(min(rgb, vec3(colour.a)), colour.a);
}`;

/** The water a refraction acts in: its outline and how strongly it moves (0 … 1). */
export interface MovingWater {
  readonly shape: readonly Polygon[];
  readonly motion: number;
  readonly effect?: "bubbles" | "boil" | undefined;
}

/**
 * Refraction by waves (E-104), as in Dungeondraft: a filter on `host` that shifts what it draws, in
 * the water given only, back and forth with the time. A mask of the water in map space (alpha: how
 * strongly) is drawn once per change, coarse and softened at the shore. No water moving: no filter.
 */
/** A river's current (E-105): its middle downstream, its width, and how far the last section runs on into a lake. */
export interface Current {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly width: number;
  readonly mouth?: boolean | undefined;
}

export interface Refraction {
  set(waters: readonly MovingWater[], cellPx: number, currents?: readonly Current[]): void;
  setTime(seconds: number): void;
  /** Whether water moves (the view then draws every frame). */
  active(): boolean;
  destroy(): void;
}

/** The refraction's mask is coarse: at most this many texels along its longer side. */
const REFRACT_MASK_TEXELS = 1536;

class RefractionFilter extends Filter {
  readonly uniforms: UniformGroup;
  constructor(readonly maskSprite: Sprite, readonly inland: Texture, readonly effects: Texture, readonly flows: Texture) {
    const uniforms = new UniformGroup({
      uMaskMatrix: { value: new Matrix(), type: "mat3x3<f32>" },
      uMaskFrame: { value: new Float32Array(4), type: "vec4<f32>" },
      uTexelsPerMapPx: { value: 1, type: "f32" },
      uTime: { value: 0, type: "f32" },
      uCell: { value: 70, type: "f32" },
    });
    super({
      // High precision: the waves are worked out in map cells, far from the origin on large maps.
      glProgram: GlProgram.from({ vertex: REFRACT_VERTEX, fragment: REFRACT_FRAGMENT, name: "water-refraction", preferredFragmentPrecision: "highp" }),
      resources: { refractUniforms: uniforms, uMaskTexture: maskSprite.texture.source, uInlandTexture: inland.source, uEffectTexture: effects.source, uFlowTexture: flows.source },
      padding: 4,
    });
    this.uniforms = uniforms;
  }
  override apply(filterManager: FilterSystem, input: Texture, output: RenderSurface, clearMode: boolean): void {
    const u = this.uniforms.uniforms as { uMaskMatrix: Matrix; uTexelsPerMapPx: number };
    filterManager.calculateSpriteMatrix(u.uMaskMatrix, this.maskSprite);
    // Map px to the input's texels: the mask sprite's scale on screen (its texture is in map px) times the resolution.
    const wt = this.maskSprite.worldTransform;
    u.uTexelsPerMapPx = (Math.hypot(wt.a, wt.b) / this.maskSprite.scale.x) * input.source.resolution;
    this.resources.uMaskTexture = this.maskSprite.texture.source;
    filterManager.applyFilter(this, input, output, clearMode);
  }
}

export function createRefraction(renderer: Renderer, host: Container, maskParent: Container): Refraction {
  let filter: RefractionFilter | null = null;
  let key = "";

  const drop = () => {
    if (!filter) return;
    host.filters = (host.filters ?? []).filter((f) => f !== filter);
    maskParent.removeChild(filter.maskSprite);
    filter.maskSprite.texture.destroy(true);
    filter.maskSprite.destroy();
    filter.inland.destroy(true);
    filter.effects.destroy(true);
    filter.flows.destroy(true);
    filter.destroy();
    filter = null;
  };

  return {
    set(waters, cellPx, currents = []) {
      const moving = waters.filter((w) => w.motion > 0 || !!w.effect);
      const next = JSON.stringify([moving, cellPx, currents]);
      if (next === key) return;
      key = next;
      drop();
      if (moving.length === 0) return;
      const outline = new Graphics();
      for (const w of moving) drawShape(outline, w.shape, () => outline.fill({ color: 0xffffff, alpha: w.motion }));
      const b = outline.getLocalBounds();
      outline.destroy();
      const pad = cellPx * 2;
      const frame = new Rectangle(b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad);
      const resolution = Math.min(0.5, REFRACT_MASK_TEXELS / Math.max(frame.width, frame.height));
      /** The water drawn (`alpha`: its strength or opaque), blurred by `blur` px, as a texture over `frame`. */
      const paint = (alpha: (w: MovingWater) => number, blur: number, color: (w: MovingWater) => number = () => 0xffffff): Texture => {
        const g = new Graphics();
        for (const w of moving) drawShape(g, w.shape, () => g.fill({ color: color(w), alpha: alpha(w) }));
        g.filters = [new BlurFilter({ strength: blur * resolution, quality: 3, resolution })];
        const holder = new Container();
        holder.addChild(g);
        const texture = renderer.generateTexture({ target: holder, frame, resolution, clearColor: [0, 0, 0, 0] });
        holder.destroy({ children: true });
        return texture;
      };
      // Softened at the shore: the ground there wavers less.
      const sprite = new Sprite(paint((w) => w.motion, cellPx * 0.15));
      sprite.position.set(frame.x, frame.y);
      sprite.renderable = false;
      maskParent.addChild(sprite);
      // How far inland: blurred over about two cells – where the waves begin to roll in (DM 2026-12-01).
      // Where it bubbles: green for a swamp's bubbles, red for boiling lava.
      const effects = paint((w) => (w.effect ? 1 : 0), cellPx * 0.15, (w) => (w.effect === "boil" ? 0xff0000 : 0x00ff00));
      // The currents: each section of a river's middle as a band coloured by its direction (rg) and
      // strength (b); the run-on into a lake weaker; softened, so bends and banks blend.
      const flowG = new Graphics();
      for (const c of currents) {
        const pts = c.points;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]!;
          const b = pts[i]!;
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len === 0) continue;
          const dx = (b.x - a.x) / len;
          const dy = (b.y - a.y) / len;
          const half = c.width / 2;
          const strength = c.mouth && i === pts.length - 1 ? 0.45 : 1;
          const colour = (Math.round((dx * 0.5 + 0.5) * 255) << 16) | (Math.round((dy * 0.5 + 0.5) * 255) << 8) | Math.round(strength * 255);
          // A little longer than the section, so sections overlap at a bend.
          const ex = dx * half * 0.5;
          const ey = dy * half * 0.5;
          flowG.poly([a.x - ex - dy * half, a.y - ey + dx * half, b.x + ex - dy * half, b.y + ey + dx * half, b.x + ex + dy * half, b.y + ey - dx * half, a.x - ex + dy * half, a.y - ey - dx * half]).fill({ color: colour });
        }
      }
      flowG.filters = [new BlurFilter({ strength: cellPx * 0.3 * resolution, quality: 2, resolution })];
      const flowHolder = new Container();
      flowHolder.addChild(flowG);
      const flowTexture = renderer.generateTexture({ target: flowHolder, frame, resolution, clearColor: [0, 0, 0, 0] });
      flowHolder.destroy({ children: true });
      filter = new RefractionFilter(sprite, paint(() => 1, cellPx * 1.6), effects, flowTexture);
      const u = filter.uniforms.uniforms as { uMaskFrame: Float32Array; uCell: number };
      u.uMaskFrame.set([frame.x, frame.y, frame.width, frame.height]);
      u.uCell = cellPx;
      host.filters = [...(host.filters ?? []), filter];
    },
    setTime(seconds) {
      if (filter) (filter.uniforms.uniforms as { uTime: number }).uTime = seconds;
    },
    active() {
      return filter !== null;
    },
    destroy() {
      drop();
    },
  };
}
