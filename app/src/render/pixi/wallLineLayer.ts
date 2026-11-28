/**
 * Wall lines (E-92, DC-129b): each drawn as its style's picture along it, centred on the line and
 * as wide as the line is thick – two halves, one on each side, reading the picture from its middle
 * outwards and running along the line the same way – over a soft shadow; a castle wall's towers on
 * top. The DM sees every line of the storey shown, the TV the pieces it may know and the towers
 * among them. Rebuilt only when the lines change. Shared by the DM window and the TV.
 */
import { Container, Mesh, Sprite } from 'pixi.js';
import { cliffBand, type BandMesh } from '../../core/build/geom/band';
import type { Point } from '../../core/geometry';
import { FORTIFIED_THICKNESS, type TvWallLine } from '../../core/build/wallLines';
import type { WallLineTextures } from '../build/wallLineTextures';
import { AO, mesh } from './bandMeshes';

export interface WallLineInput {
  readonly lines: readonly TvWallLine[];
  readonly towers: readonly Point[];
  readonly cell: number;
  readonly lightAngle: number;
}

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

export function createWallLineLayer(): WallLineLayer {
  const view = new Container();
  const shadows = new Container();
  const lines = new Container();
  const towers = new Container();
  view.addChild(shadows, lines, towers);
  let shownKey = '';

  const clear = () => {
    for (const layer of [shadows, lines, towers])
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
