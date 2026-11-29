/**
 * Wall lines (E-92, DC-129b): each drawn as its style's picture along it, centred on the line and
 * as wide as the line is thick – two halves, one on each side, reading the picture from its middle
 * outwards and running along the line the same way – over a soft shadow, with a cast shadow away
 * from the sun as high as its style stands (not underground: no sun there); a castle wall's towers
 * on top. The DM sees every line of the storey shown, the TV the pieces it may know and the towers
 * among them. Rebuilt only when the lines change. Shared by the DM window and the TV.
 */
import { Container, Graphics, Mesh, RenderTexture, Sprite, type Renderer } from 'pixi.js';
import { cliffBand, type BandMesh } from '../../core/build/geom/band';
import type { Point } from '../../core/geometry';
import { FORTIFIED_THICKNESS, wallLineShadows, type TvWallLine } from '../../core/build/wallLines';
import { SUN_ELEVATION_DEG } from './shading';
import type { WallLineTextures } from '../build/wallLineTextures';
import { AO, mesh } from './bandMeshes';

export interface WallLineInput {
  readonly lines: readonly TvWallLine[];
  readonly towers: readonly Point[];
  readonly cell: number;
  /** Map px per ft (cast shadows). */
  readonly pxPerFt: number;
  readonly lightAngle: number;
  /** Cast shadows from the sun (none underground). */
  readonly sun: boolean;
  /** The sun's height (degrees, E-97); none: `SUN_ELEVATION_DEG`. */
  readonly sunElevation?: number;
}

/** Cast shadows: texture px per cell (coarse: stretched, their edges are soft), the largest texture side, how dark they lie. */
const SHADOW_PX_PER_CELL = 6;
const MAX_SHADOW_TEXTURE = 4096;
const SHADOW_ALPHA = 0.38;

/** A castle wall's tower across, in cells. */
const TOWER_CELLS = 2.2;

/**
 * One half of a line: the picture's rows from its middle (`vUV.y` 0) to one edge; `uFlip` reads u
 * backwards (the left half runs along the reversed line), so both halves meet without a seam.
 */
const HALF = `in vec2 vUV;
uniform sampler2D uTexture;
uniform float uFlip;
uniform float uLength;
uniform float uV0;
uniform float uV1;
uniform float uSide;
out vec4 finalColor;
void main() {
  float u = mix(vUV.x, uLength - vUV.x, uFlip);
  float across = 0.5 + uSide * 0.5 * vUV.y;
  finalColor = texture(uTexture, vec2(u, mix(uV0, uV1, across)));
}`;

/** The largest u of a band: how far along the line its picture ran. */
function bandLength(band: BandMesh): number {
  let most = 0;
  for (let i = 0; i < band.uvs.length; i += 2) most = Math.max(most, band.uvs[i]!);
  return most;
}

export interface WallLineLayer {
  readonly view: Container;
  /** Shows `input`; true if that changed what is drawn. */
  set(input: WallLineInput | null, textures: WallLineTextures | null): boolean;
  destroy(): void;
}

export function createWallLineLayer(renderer: Renderer): WallLineLayer {
  const view = new Container();
  const shadows = new Container();
  const lines = new Container();
  const towers = new Container();
  // Cast shadows: drawn opaque into a coarse texture of their own, shown stretched (soft edges) and
  // see-through as one picture – overlaps do not darken twice (a blur filter turned it upside down).
  const cast = new Container();
  let castTexture: RenderTexture | null = null;
  view.addChild(cast, shadows, lines, towers);
  let shownKey = '';

  const clear = () => {
    castTexture?.destroy(true);
    castTexture = null;
    for (const layer of [cast, shadows, lines, towers])
      for (const child of layer.removeChildren()) {
        // A mesh leaves its geometry and shader behind when destroyed (Pixi 8).
        if (child instanceof Mesh) {
          child.geometry.destroy(true);
          child.shader?.destroy();
        }
        child.destroy({ children: true });
      }
  };

  return {
    view,
    set(input, textures) {
      const key = input && textures ? JSON.stringify(input) : '';
      if (key === shownKey) return false;
      shownKey = key;
      clear();
      if (!input || !textures) return true;
      const { cell, lightAngle } = input;
      const polys = input.sun ? wallLineShadows(input, cell, input.pxPerFt, lightAngle, ((input.sunElevation ?? SUN_ELEVATION_DEG) * Math.PI) / 180, ((TOWER_CELLS * cell) / 2) * 0.9) : [];
      if (polys.length) {
        const pts = polys.flat();
        const pad = cell * 0.5;
        const x0 = Math.min(...pts.map((p) => p.x)) - pad;
        const y0 = Math.min(...pts.map((p) => p.y)) - pad;
        const x1 = Math.max(...pts.map((p) => p.x)) + pad;
        const y1 = Math.max(...pts.map((p) => p.y)) + pad;
        // A few texture px per cell, and no wider than a GPU takes.
        const scale = Math.min(SHADOW_PX_PER_CELL / cell, MAX_SHADOW_TEXTURE / Math.max(x1 - x0, y1 - y0));
        const g = new Graphics();
        for (const poly of polys) g.poly(poly.flatMap((p) => [(p.x - x0) * scale, (p.y - y0) * scale])).fill({ color: 0x000000 });
        castTexture = RenderTexture.create({ width: Math.max(1, Math.ceil((x1 - x0) * scale)), height: Math.max(1, Math.ceil((y1 - y0) * scale)) });
        renderer.render({ container: g, target: castTexture, clear: true, clearColor: [0, 0, 0, 0] });
        g.destroy();
        const picture = new Sprite(castTexture);
        picture.position.set(x0, y0);
        picture.scale.set(1 / scale);
        picture.alpha = SHADOW_ALPHA;
        cast.addChild(picture);
      }
      for (const line of input.lines) {
        if (line.points.length < 2) continue;
        const pic = line.fortified ? textures.lines.castle : textures.lines[line.style];
        const width = (line.fortified ? FORTIFIED_THICKNESS : line.thickness) * cell;
        const pts = line.points;
        const back = [...pts].reverse();
        // No arcs round corners: u is the same along both halves (the left one runs the reversed line).
        const look = { textureLength: width * pic.aspect, lightAngle, arcWidth: () => 0 };
        const right = cliffBand(pts, false, width / 2, look);
        const left = cliffBand(back, false, width / 2, look);
        // A soft shadow on the ground on both sides, a little wider than the line.
        const shade = { textureLength: cell, lightAngle, arcWidth: () => 0 };
        shadows.addChild(mesh(cliffBand(pts, false, width / 2 + cell * 0.12, shade), AO, pic.texture), mesh(cliffBand(back, false, width / 2 + cell * 0.12, shade), AO, pic.texture));
        const length = bandLength(right);
        const half = (band: BandMesh, flip: number, side: number) =>
          mesh(band, HALF, pic.texture, undefined, undefined, { uFlip: { value: flip, type: 'f32' }, uLength: { value: length, type: 'f32' }, uV0: { value: pic.v0, type: 'f32' }, uV1: { value: pic.v1, type: 'f32' }, uSide: { value: side, type: 'f32' } });
        lines.addChild(half(right, 0, 1), half(left, 1, -1));
      }
      const size = TOWER_CELLS * cell;
      for (const p of input.towers) {
        const s = new Sprite(textures.tower);
        s.anchor.set(0.5);
        s.position.set(p.x, p.y);
        s.width = s.height = size;
        towers.addChild(s);
      }
      return true;
    },
    destroy() {
      clear();
      view.destroy({ children: true });
    },
  };
}
