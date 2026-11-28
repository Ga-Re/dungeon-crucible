/**
 * Solid rock (E-92, Teil B §16.2, §16.7): its surface per block from the rock field
 * (`core/build/terrain/rock.ts`) in the map's look – rock seen from above, hatching fading out
 * from the walls, or black – clipped to the map's area; and its walls along the same lines as the
 * DM's walls of sight. Built walls: the crown of cut stone on the rock side, a dark face edge and
 * AO into the room. Caves: a narrow face of cave rock into the room with AO beyond it, and a rim
 * of the rock surface on the rock side that covers where the wandering face leaves the grid.
 * Rebuilt only when what it shows changed; a block's field is kept until it or a neighbour it
 * reads changes. Shared by the DM window and the TV.
 */
import { BufferImageSource, Container, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import { cliffBand, type BandMesh } from '../../core/build/geom/band';
import type { Pt } from '../../core/build/geom/contours';
import { noise2 } from '../../core/build/handDrawn';
import { BLOCK_CELLS, BLOCK_POINTS, type RasterBlock } from '../../core/build/terrain/block';
import type { CliffSource } from '../../core/build/terrain/cliffs';
import { FIELD_BORDER, FIELD_SIDE, rockField, rockLines, type RockLine } from '../../core/build/terrain/rock';
import type { RockLook } from '../../core/build/terrainKeys';
import { hashNoise } from '../../core/build/variance';
import { fromCellSpace, toCellSpace, type GridConfig } from '../../core/grid';
import type { BandAtlas } from '../build/cliffTextures';
import type { RockTextures } from '../build/rockTextures';
import { AO, faceMesh, mesh, MODULE_CELLS } from './bandMeshes';

export interface RockInput {
  readonly source: CliffSource;
  readonly grid: GridConfig;
  readonly area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly rockGround: boolean;
  readonly look: RockLook;
  readonly lightAngle: number;
}

/** The look of solid rock as GLSL: its colour at world `w` (map px), `d` cells from the nearest room. */
const rockColour = (look: RockLook) => `uniform sampler2D uRock;
uniform float uCell;
float rockHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 rockColour(vec2 w, float d) {
${
  look === 'rock'
    ? `  // Large tiles: the picture's ridges must not line up into a pattern.
  return texture(uRock, w / (uCell * 6.0)).rgb * 0.7;`
    : look === 'hatch'
      ? `  // Classic hatching: clusters of strokes, each its own direction, in irregular patches (the
  // nearest of jittered points), some strokes missing, ending raggedly a cell or two from the wall.
  vec2 p = w / uCell * 1.6;
  vec2 i = floor(p);
  vec2 f = fract(p);
  float best = 9.0;
  vec2 id = i;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(rockHash(i + g), rockHash(i + g + 3.7));
      float dd = length(g + o - f);
      if (dd < best) {
        best = dd;
        id = i + g;
      }
    }
  float ang = rockHash(id) * 3.14159;
  float s = dot(p, vec2(cos(ang), sin(ang))) * 4.0;
  float line = abs(fract(s) - 0.5);
  float stroke = (1.0 - smoothstep(0.12, 0.12 + fwidth(s) * 1.2, line)) * step(0.15, rockHash(vec2(floor(s), rockHash(id) * 10.0)));
  float fade = 1.0 - smoothstep(0.5 + rockHash(id + 1.3) * 0.7, 1.8, d);
  return mix(vec3(0.1, 0.095, 0.09), vec3(0.42, 0.4, 0.37), stroke * fade);`
      : `  return vec3(0.0);`
}
}`;

const WORLD_VERTEX = `in vec2 aPosition;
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

/** The rock surface of a block: where its field says rock (between quarter cells' centres, smoothly), inside the map's area. */
const FILL = (look: RockLook) => `#version 300 es
in vec2 vWorld;
in vec2 vLocal;
uniform sampler2D uField;
uniform vec4 uArea;
out vec4 finalColor;
${rockColour(look)}
void main() {
  if (vWorld.x < uArea.x || vWorld.y < uArea.y || vWorld.x > uArea.z || vWorld.y > uArea.w) discard;
  vec4 f = texture(uField, (vLocal + ${FIELD_BORDER}.0) / ${FIELD_SIDE}.0);
  float a = smoothstep(0.4, 0.6, f.r);
  if (a <= 0.0) discard;
  finalColor = vec4(rockColour(vWorld, f.g * 2.0) * a, a);
}`;

/** The rim of a cave wall on the rock side: the rock surface again, `aLocal.y` across it (0 at the face). */
const RIM = (look: RockLook) => `#version 300 es
in vec2 vWorld;
in vec2 vLocal;
out vec4 finalColor;
${rockColour(look)}
void main() {
  float a = 1.0 - smoothstep(0.75, 1.0, vLocal.y);
  finalColor = vec4(rockColour(vWorld, vLocal.y * 0.3) * a, a);
}`;

/** The crown of a built wall seen from above: one course of the cut-stone picture, darker at the face. */
const CROWN = `in vec2 vUV;
uniform sampler2D uTexture;
out vec4 finalColor;
void main() {
  vec3 c = texture(uTexture, vec2(vUV.x, vUV.y * 0.125)).rgb;
  finalColor = vec4(c * mix(0.7, 1.0, smoothstep(0.0, 0.35, vUV.y)), 1.0);
}`;

/** The face edge of a built wall: a narrow dark band where the wall drops into the room. */
const EDGE = `in vec2 vUV;
out vec4 finalColor;
void main() {
  finalColor = vec4(vec3(0.08, 0.075, 0.07) * (1.0 - 0.4 * vUV.y), 1.0);
}`;

/** A band's mesh with its world position (`aPosition` as is) and `aLocal` = its uv. */
function worldMesh(band: BandMesh, fragment: string, resources: Record<string, unknown>): Mesh<Geometry, Shader> {
  const geometry = new Geometry({ attributes: { aPosition: band.positions, aLocal: band.uvs }, indexBuffer: band.indices });
  const shader = Shader.from({ gl: { vertex: WORLD_VERTEX, fragment }, resources });
  return new Mesh({ geometry, shader });
}

const reversed = (pts: readonly Pt[]) => [...pts].reverse();

interface KeptField {
  readonly refs: readonly (RasterBlock | undefined)[];
  readonly ground: boolean;
  readonly texture: Texture;
  readonly any: boolean;
}

export interface RockLayer {
  readonly view: Container;
  /** The lines its walls would follow (to compare and to know which pictures are needed). */
  lines(input: RockInput | null): RockLine[];
  /** Draws `input` with `lines` (from `lines`); none: no rock. */
  set(input: RockInput | null, lines: readonly RockLine[], textures: RockTextures | null, cave: BandAtlas | null, patches: Texture | null): void;
  destroy(): void;
}

export function createRockLayer(): RockLayer {
  const view = new Container();
  const fills = new Container();
  const walls = new Container();
  view.addChild(fills, walls);
  const fields = new Map<string, KeptField>();

  const free = (node: Container) => {
    for (const child of node.removeChildren()) {
      if (child instanceof Mesh) {
        child.geometry.destroy(true);
        child.shader?.destroy();
      }
      child.destroy({ children: true });
    }
  };

  /** The block keys whose field must be drawn: every block with any rock, and on rock ground all over the area. */
  const blockKeys = (input: RockInput): string[] => {
    const keys = new Set(input.source.blocks.keys());
    if (input.rockGround) {
      const a = toCellSpace(input.grid, { x: input.area.x, y: input.area.y });
      const b = toCellSpace(input.grid, { x: input.area.x + input.area.width, y: input.area.y + input.area.height });
      for (let by = Math.floor(Math.min(a.y, b.y) / BLOCK_CELLS); by <= Math.floor(Math.max(a.y, b.y) / BLOCK_CELLS); by++)
        for (let bx = Math.floor(Math.min(a.x, b.x) / BLOCK_CELLS); bx <= Math.floor(Math.max(a.x, b.x) / BLOCK_CELLS); bx++) keys.add(`${bx}_${by}`);
    }
    return [...keys].sort();
  };

  /** A block's field, kept while the blocks it reads (it and its eight neighbours) stay. */
  const fieldOf = (input: RockInput, key: string): KeptField => {
    const [bx, by] = key.split('_').map(Number) as [number, number];
    const refs: (RasterBlock | undefined)[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) refs.push(input.source.blocks.get(`${bx + dx}_${by + dy}`));
    const kept = fields.get(key);
    if (kept && kept.ground === input.rockGround && kept.refs.every((r, i) => r === refs[i])) return kept;
    kept?.texture.destroy(true);
    const data = rockField(input.source, input.rockGround, bx, by);
    let any = false;
    for (let i = 0; i < data.length; i += 4) if (data[i]) {
      any = true;
      break;
    }
    const texture = new Texture({ source: new BufferImageSource({ resource: data, width: FIELD_SIDE, height: FIELD_SIDE, format: 'rgba8unorm', alphaMode: 'no-premultiply-alpha' }) });
    const next = { refs, ground: input.rockGround, texture, any };
    fields.set(key, next);
    return next;
  };

  return {
    view,
    lines(input) {
      return input ? rockLines(input.source, { grid: input.grid, area: input.area, rockGround: input.rockGround }) : [];
    },
    set(input, lines, textures, cave, patches) {
      free(fills);
      free(walls);
      if (!input || !textures) {
        for (const f of fields.values()) f.texture.destroy(true);
        fields.clear();
        return;
      }
      const cell = input.grid.cellWidth;
      const keys = blockKeys(input);
      for (const key of [...fields.keys()]) if (!keys.includes(key)) {
        fields.get(key)!.texture.destroy(true);
        fields.delete(key);
      }
      const area = [input.area.x, input.area.y, input.area.x + input.area.width, input.area.y + input.area.height];
      for (const key of keys) {
        const f = fieldOf(input, key);
        if (!f.any) continue;
        const [bx, by] = key.split('_').map(Number) as [number, number];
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
          gl: { vertex: WORLD_VERTEX, fragment: FILL(input.look) },
          resources: { uField: f.texture.source, uRock: textures.rock.source, rockUniforms: { uArea: { value: area, type: 'vec4<f32>' }, uCell: { value: cell, type: 'f32' } } },
        });
        fills.addChild(new Mesh({ geometry, shader }));
      }
      const look = { textureLength: cell, lightAngle: input.lightAngle };
      for (const line of lines) {
        if (line.points.length < 2) continue;
        if (line.style === 'built') {
          walls.addChild(mesh(cliffBand(line.points, line.closed, cell * 0.35, look), AO, textures.rock));
          walls.addChild(mesh(cliffBand(line.points, line.closed, cell * 0.05, look), EDGE, textures.rock));
          walls.addChild(mesh(cliffBand(reversed(line.points), line.closed, cell * 0.25, { ...look, textureLength: cell * 2 }), CROWN, textures.crown));
          continue;
        }
        const widthFactor = (p: Pt) => 1 + 0.3 * noise2(p.x / (cell * 0.9), p.y / (cell * 0.9), 19);
        walls.addChild(mesh(cliffBand(line.points, line.closed, cell * 0.45, look), AO, textures.rock));
        if (cave && patches) {
          const seed = hashNoise(line.points[0]!.x, line.points[0]!.y, 93) * 100;
          walls.addChild(faceMesh(cliffBand(line.points, line.closed, cell * 0.16, { ...look, textureLength: cell * MODULE_CELLS, widthFactor }), 'caveRock', cave, 'low', patches, seed));
        }
        walls.addChild(worldMesh(cliffBand(reversed(line.points), line.closed, cell * 0.3, look), RIM(input.look), { uRock: textures.rock.source, rimUniforms: { uCell: { value: cell, type: 'f32' } } }));
      }
    },
    destroy() {
      free(fills);
      free(walls);
      for (const f of fields.values()) f.texture.destroy(true);
      fields.clear();
      view.destroy({ children: true });
    },
  };
}
