/**
 * A storey's picture made on saving (E-102, DC-152): ground, patterns and walls drawn off screen, with
 * layers of their own (the map view is not touched), at `scale` pixels per map pixel, transparent
 * where nothing is built. Drawn in tiles, so it may be larger than the GPU's largest texture, and the
 * page breathes between them (a large picture would hold the map view up for a second or more).
 */
import { Container, Rectangle, type Renderer } from "pixi.js";
import { createPatternLayer, type PatternShape } from "./pattern-layer";
import { createTerrainLayer, type TerrainLook } from "./terrain-layer";
import { createCaveLayer, type CaveLook } from "./cave-layer";
import { createWallLayer, type WallGroup } from "./wall-layer";
import { createPathLayer, type PathShape } from "./path-layer";
import { createWaterLayer, type WaterShape } from "./water-layer";

export interface PictureInput {
  /** The picture's size in pixels. */
  readonly width: number;
  readonly height: number;
  /** Picture pixels per map pixel. */
  readonly scale: number;
  readonly terrain: TerrainLook | null;
  /** The cave (DC-155): over the ground, under the patterns. */
  readonly cave: CaveLook | null;
  /** Materials (DC-161): over the cave, under the patterns – fills, then edge strips. */
  readonly materials: { readonly fills: readonly PatternShape[]; readonly edges: readonly PathShape[] };
  readonly patterns: readonly PatternShape[];
  readonly paths: readonly PathShape[];
  readonly walls: readonly WallGroup[];
  /** Water and lava (DC-157), between the patterns and the paths. */
  readonly waters: readonly WaterShape[];
}

/** Drawn this many pixels at a time: a size every GPU takes, and short enough not to be felt. */
const TILE = 1024;

const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

export async function paintMapPicture(renderer: Renderer, input: PictureInput): Promise<HTMLCanvasElement> {
  const terrain = createTerrainLayer();
  const cave = createCaveLayer();
  const materialFills = createPatternLayer(renderer);
  const materialEdges = createPathLayer();
  const patterns = createPatternLayer(renderer);
  const waters = createWaterLayer(renderer);
  const paths = createPathLayer();
  const walls = createWallLayer(renderer);
  const built = new Container();
  built.addChild(terrain.container, cave.container, materialFills.container, materialEdges.container, patterns.container, waters.container, paths.container, walls.container);
  built.scale.set(input.scale);
  // The frame is taken in this holder's space: picture pixels.
  const holder = new Container();
  holder.addChild(built);
  try {
    terrain.set(input.terrain);
    cave.set(input.cave);
    materialFills.set(input.materials.fills);
    materialEdges.set(input.materials.edges);
    patterns.set(input.patterns);
    waters.set(input.waters);
    paths.set(input.paths);
    walls.set(input.walls, []);
    walls.setShadowMask(cave.mask());
    const out = document.createElement("canvas");
    out.width = input.width;
    out.height = input.height;
    const context = out.getContext("2d");
    if (!context) throw new Error("no 2d context for the storey picture");
    for (let y = 0; y < input.height; y += TILE) {
      for (let x = 0; x < input.width; x += TILE) {
        const frame = new Rectangle(x, y, Math.min(TILE, input.width - x), Math.min(TILE, input.height - y));
        const tile = renderer.extract.canvas({ target: holder, frame, resolution: 1, clearColor: [0, 0, 0, 0] }) as HTMLCanvasElement;
        context.drawImage(tile, x, y);
        await breathe();
      }
    }
    return out;
  } finally {
    terrain.destroy();
    cave.destroy();
    materialFills.destroy();
    materialEdges.destroy();
    patterns.destroy();
    waters.destroy();
    paths.destroy();
    walls.destroy();
    holder.destroy({ children: true });
  }
}
