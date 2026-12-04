/**
 * Roofs (DC-160, E-109), drawn by a shader over each part's outline: a hip roof slopes down to its
 * nearest eave, a gable roof to both sides of its ridge, a cone from its apex, a flat roof not at all
 * (a raised rim round it). Rows of tiles run along the eaves – the roof's texture, tinted by its
 * colour, or tiles drawn in the colour –, faces lighter toward the sun, ridge and hip lines darker,
 * and the roof casts a shadow on the ground away from the sun. A part has at most `MAX_ROOF_EDGES`
 * edges (`roofEdges`); it is built again only when it changes.
 */
import { Color, Container, Graphics, ImageSource, Mesh, MeshGeometry, Shader, Sprite, Texture, UniformGroup } from "pixi.js";
import type { Polygon } from "../../core/poly/types";
import { MAX_ROOF_EDGES, roofEdges, roofFrame } from "../../core/roofs";

export type RoofImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface RoofShape {
  /** Changes whenever anything but `brightness` changes (the part is built again). */
  readonly key: string;
  /** What the roof covers: one part of its outline, overhang included. */
  readonly part: Polygon;
  readonly form: "gable" | "hip" | "flat" | "cone";
  /** The ridge's direction (gable), degrees. */
  readonly ridge: number;
  /** The tiles' colour, or the tint of the texture; null: the texture as it is (a red-brown without one). */
  readonly color: string | null;
  readonly image: RoofImage | null;
  /** A grid cell in map px: the size of a texture tile, five rows of drawn tiles. */
  readonly cellPx: number;
  /** Where the light comes from, degrees clockwise from north. */
  readonly sun: number;
  /** 1: as lit; less: darker (remembered, in the dark – the TV). */
  readonly brightness: number;
  /**
   * A ceiling (DC-200): `image` is the picture of the storey above, stretched over a map of this size
   * and shown within `part`; without a picture the part is plain rock grey.
   */
  readonly level?: { readonly width: number; readonly height: number } | undefined;
}

export interface RoofLayer {
  readonly container: Container;
  /** The roofs in drawing order; `alpha` below 1: see-through (the DM's view). */
  set(roofs: readonly RoofShape[], alpha: number): void;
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
uniform sampler2D uTex;
uniform vec4 uEdges[${MAX_ROOF_EDGES}];
uniform float uCount;
uniform float uForm;
uniform vec2 uAlong;
uniform vec2 uCenter;
uniform float uReach;
uniform vec2 uSun;
uniform vec3 uColor;
uniform float uHasTex;
uniform float uCell;
uniform float uShadow;
uniform float uBright;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// The nearest edge (its distance, the point on it, the edge), the second nearest's distance, and
// whether p is inside. (Pixi may compile this as GLSL ES 1.0: no index but the loop's, no fwidth.)
void nearest(vec2 p, out float d1, out float d2, out vec2 q1, out vec4 e1, out bool inside) {
  d1 = 1e9; d2 = 1e9; q1 = p; e1 = vec4(0.0); inside = false;
  for (int i = 0; i < ${MAX_ROOF_EDGES}; i++) {
    if (float(i) >= uCount) break;
    vec4 e = uEdges[i];
    vec2 a = e.xy;
    vec2 ab = e.zw - e.xy;
    float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    vec2 q = a + ab * t;
    float d = length(p - q);
    if (d < d1) { d2 = d1; d1 = d; q1 = q; e1 = e; } else if (d < d2) { d2 = d; }
    if ((a.y > p.y) != (e.w > p.y) && p.x < a.x + (p.y - a.y) * ab.x / ab.y) inside = !inside;
  }
}
void main() {
  float d1; float d2; vec2 q1; vec4 e1; bool inside;
  nearest(vPos, d1, d2, q1, e1, inside);
  // The edge smoothed over about a screen pixel at a usual zoom.
  float aa = uCell * 0.02;
  // The shadow on the ground: where the roof is, seen from here toward the sun.
  float sd1; float sd2; vec2 sq; vec4 se; bool sIn;
  nearest(vPos + uSun * uShadow, sd1, sd2, sq, se, sIn);
  float soft = uShadow * 0.6 + aa;
  float shadow = 0.42 * (1.0 - smoothstep(-soft, soft, sIn ? -sd1 : sd1));
  float cover = inside ? smoothstep(0.0, aa, d1) : 0.0;
  if (cover <= 0.0 && shadow < 0.004) discard;
  // Downhill, how far up from the eave, and along the rows.
  vec2 down = vec2(0.0);
  float up = d1;
  float run = 0.0;
  float line = 0.0;
  float lw = uCell * 0.035 + aa;
  if (uForm < 0.5) {
    vec2 across = vec2(-uAlong.y, uAlong.x);
    float s = dot(vPos - uCenter, across);
    down = s >= 0.0 ? across : -across;
    up = uReach - abs(s);
    run = dot(vPos, uAlong);
    line = 1.0 - smoothstep(lw, lw * 2.0, abs(s));
  } else if (uForm < 1.5) {
    vec2 dir = normalize(e1.zw - e1.xy + 1e-6);
    down = d1 > 1e-3 ? (q1 - vPos) / d1 : vec2(0.0);
    run = dot(vPos - e1.xy, dir);
    // Hips and the ridge: where two eaves are equally near.
    line = 1.0 - smoothstep(lw, lw * 2.0, d2 - d1);
  } else if (uForm > 2.5) {
    vec2 r = vPos - uCenter;
    float len = length(r);
    down = len > 1e-3 ? r / len : vec2(0.0);
    up = uReach - len;
    run = atan(r.y, r.x) * max(len, uCell * 0.25);
    line = 1.0 - smoothstep(lw, lw * 3.0, len);
  } else {
    run = vPos.x;
    up = vPos.y;
  }
  vec2 tuv = uForm > 1.5 && uForm < 2.5 ? vPos / uCell : vec2(run, up) / uCell;
  vec3 base;
  if (uHasTex > 0.5) {
    base = texture(uTex, tuv).rgb * uColor * 2.0;
  } else {
    // Tiles: rows along the eave, every other row half a tile on, each a little different.
    float rowH = uCell / 5.0;
    float tileW = uCell / 3.5;
    vec2 g = uForm > 1.5 && uForm < 2.5 ? vPos / vec2(uCell * 0.5) : vec2(run / tileW, up / rowH);
    float row = floor(g.y);
    float off = mod(row, 2.0) * 0.5;
    vec2 f = vec2(fract(g.x + off), fract(g.y));
    float col = floor(g.x + off);
    base = uColor * (0.86 + 0.28 * hash(vec2(row, col)));
    if (uForm < 1.5 || uForm > 2.5) {
      // The lower edge of a row lies over the next: a dark seam, and seams between tiles.
      base *= 0.72 + 0.28 * smoothstep(0.0, 0.3, f.y);
      base *= 0.86 + 0.14 * smoothstep(0.0, 0.07, min(f.x, 1.0 - f.x));
    } else {
      base *= 0.9 + 0.1 * smoothstep(0.0, 0.04, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    }
  }
  // Lit toward the sun; darker toward the eave.
  float light = uForm > 1.5 && uForm < 2.5 ? 0.92 : 0.8 + 0.3 * dot(down, uSun);
  light *= 0.88 + 0.12 * smoothstep(0.0, uCell * 0.6, up);
  vec3 c = base * light * (1.0 - 0.38 * line);
  if (uForm > 1.5 && uForm < 2.5) {
    // A flat roof's rim: raised, lit, and its shadow just inside.
    float rim = uCell * 0.12;
    c = d1 < rim ? c * 1.12 : c * (0.82 + 0.18 * smoothstep(rim, rim * 2.5, d1));
  }
  // The eave's edge.
  c *= 0.7 + 0.3 * smoothstep(aa, aa + uCell * 0.03, d1);
  c *= uBright;
  vec4 roof = vec4(c, 1.0) * cover;
  finalColor = roof + vec4(0.0, 0.0, 0.0, shadow) * (1.0 - cover);
}`;

const FORMS = { gable: 0, hip: 1, flat: 2, cone: 3 } as const;
/** Red-brown tiles when the roof has no colour and no texture. */
const DEFAULT_TILE = "#8a4b38";

interface Built {
  readonly shape: RoofShape;
  /** What is drawn: a roof's mesh, or a ceiling's picture within its outline. */
  readonly node: Container;
  /** Sets how bright it is drawn. */
  readonly brighten: (brightness: number) => void;
  readonly free: () => void;
}

/** A ceiling without a picture of the storey above: rock. */
const CEILING_PLAIN = 0x4a4a4e;
/** The shadow a ceiling casts on the ground around it: how far (cells), in how many bands. */
const CEILING_SHADOW_CELLS = 0.45;
const CEILING_SHADOW_STEPS = 4;
const flat = (ring: readonly (readonly [number, number])[]) => ring.flatMap(([x, y]) => [x, y]);

export function createRoofLayer(): RoofLayer {
  const container = new Container();
  container.label = "roofs";
  const built = new Map<string, Built>();
  const tiles = new Map<RoofImage, ImageSource>();
  const tileOf = (image: RoofImage): ImageSource => {
    let src = tiles.get(image);
    if (!src) {
      src = new ImageSource({ resource: image, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: true });
      tiles.set(image, src);
    }
    return src;
  };

  /** A ceiling (DC-200): the storey above's picture over the whole map, shown within the part – exact, however many corners. */
  const buildCeiling = (r: RoofShape, size: { width: number; height: number }): Built => {
    const node = new Container();
    const outline = () => {
      const g = new Graphics().poly(flat(r.part.outer)).fill(0xffffff);
      for (const h of r.part.holes) g.poly(flat(h)).cut();
      return g;
    };
    // It lies a step higher: its shadow falls on the ground around it (the inner half of each line is
    // under the ceiling), and a dark line with a lit one inside marks its edge.
    const rings = [r.part.outer, ...r.part.holes];
    const shadow = new Graphics();
    for (let i = CEILING_SHADOW_STEPS; i >= 1; i--) {
      for (const ring of rings) shadow.poly(flat(ring)).stroke({ width: (r.cellPx * CEILING_SHADOW_CELLS * 2 * i) / CEILING_SHADOW_STEPS, color: 0x000000, alpha: 0.11, join: "round" });
    }
    node.addChild(shadow);
    const plain = outline();
    plain.tint = CEILING_PLAIN;
    node.addChild(plain);
    const edge = new Graphics();
    for (const ring of rings) edge.poly(flat(ring)).stroke({ width: Math.max(2, r.cellPx * 0.06), color: 0x000000, alpha: 0.55, join: "round" });
    let sprite: Sprite | null = null;
    let texture: Texture | null = null;
    if (r.image) {
      texture = new Texture({ source: tileOf(r.image) });
      sprite = new Sprite(texture);
      sprite.width = size.width;
      sprite.height = size.height;
      const mask = outline();
      node.addChild(sprite, mask);
      sprite.mask = mask;
    }
    node.addChild(edge);
    const brighten = (b: number) => {
      const v = Math.round(255 * Math.max(0, Math.min(1, b)));
      const tint = (v << 16) | (v << 8) | v;
      if (sprite) sprite.tint = tint;
      plain.tint = new Color(CEILING_PLAIN).multiply(new Color(tint)).toNumber();
    };
    brighten(r.brightness);
    return {
      shape: r,
      node,
      brighten,
      free: () => {
        if (sprite) sprite.mask = null;
        node.destroy({ children: true });
        // The picture's source is shared (`tiles`): only this view of it goes.
        texture?.destroy(false);
      },
    };
  };

  const build = (r: RoofShape): Built | null => {
    if (r.level) return r.part.outer.length >= 3 ? buildCeiling(r, r.level) : null;
    const edges = roofEdges(r.part);
    if (edges.length < 12) return null;
    const frame = roofFrame(r.part, r.ridge, r.form);
    const sunA = (r.sun * Math.PI) / 180;
    const shadowPx = r.cellPx * 0.3;
    const xs = r.part.outer.map(([x]) => x);
    const ys = r.part.outer.map(([, y]) => y);
    const pad = shadowPx * 2 + 2;
    const [x0, x1, y0, y1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
    const packed = new Float32Array(MAX_ROOF_EDGES * 4);
    packed.set(edges);
    const tint = new Color(r.color ?? (r.image ? "#808080" : DEFAULT_TILE)).toArray();
    const uniforms = new UniformGroup({
      uEdges: { value: packed, type: "vec4<f32>", size: MAX_ROOF_EDGES },
      uCount: { value: edges.length / 4, type: "f32" },
      uForm: { value: FORMS[r.form], type: "f32" },
      uAlong: { value: new Float32Array(frame.along), type: "vec2<f32>" },
      uCenter: { value: new Float32Array(frame.center), type: "vec2<f32>" },
      uReach: { value: frame.reach, type: "f32" },
      // Toward the sun, y down: north is up.
      uSun: { value: new Float32Array([Math.sin(sunA), -Math.cos(sunA)]), type: "vec2<f32>" },
      uColor: { value: new Float32Array([tint[0]!, tint[1]!, tint[2]!]), type: "vec3<f32>" },
      uHasTex: { value: r.image ? 1 : 0, type: "f32" },
      uCell: { value: Math.max(1, r.cellPx), type: "f32" },
      uShadow: { value: shadowPx, type: "f32" },
      uBright: { value: r.brightness, type: "f32" },
    });
    const geometry = new MeshGeometry({
      positions: new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    const shader = Shader.from({
      gl: { vertex: VERTEX, fragment: FRAGMENT, preferredFragmentPrecision: "highp" },
      resources: { uTex: r.image ? tileOf(r.image) : Texture.WHITE.source, roofUniforms: uniforms },
    });
    // Its texture is the shared white one: destroying the mesh must not reach it (see `drop`).
    const mesh = new Mesh({ geometry, shader, texture: Texture.WHITE });
    return {
      shape: r,
      node: mesh,
      brighten: (b) => {
        uniforms.uniforms.uBright = b;
      },
      free: () => {
        // The shader first: no texture is destroyed while still bound to it (DC-004).
        shader.destroy();
        mesh.destroy();
        geometry.destroy();
      },
    };
  };

  const drop = (b: Built) => {
    container.removeChild(b.node);
    b.free();
  };

  const forgetTiles = (keep: ReadonlySet<RoofImage>) => {
    for (const [image, src] of tiles) {
      if (!keep.has(image)) {
        src.destroy();
        tiles.delete(image);
      }
    }
  };

  return {
    container,
    set(roofs, alpha) {
      container.alpha = alpha;
      const keep = new Set(roofs.map((r) => r.key));
      for (const [key, b] of built) {
        if (!keep.has(key)) {
          drop(b);
          built.delete(key);
        }
      }
      let index = 0;
      for (const r of roofs) {
        let b = built.get(r.key);
        if (!b) {
          const made = build(r);
          if (!made) continue;
          b = made;
          built.set(r.key, b);
        } else if (b.shape.brightness !== r.brightness) {
          b.brighten(r.brightness);
          b = { ...b, shape: r };
          built.set(r.key, b);
        }
        container.addChildAt(b.node, Math.min(index++, container.children.length));
      }
      forgetTiles(new Set(roofs.flatMap((r) => (r.image ? [r.image] : []))));
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      forgetTiles(new Set());
      container.destroy();
    },
  };
}
