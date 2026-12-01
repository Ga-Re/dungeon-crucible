/**
 * A storey's picture made on saving (E-102, DC-152): ground, patterns and walls drawn off screen, with
 * layers of their own (the map view is not touched), at `scale` pixels per map pixel, transparent
 * where nothing is built. Drawn in tiles, so it may be larger than the GPU's largest texture, and the
 * page breathes between them (a large picture would hold the map view up for a second or more).
 */
import { Container, Rectangle, type Renderer } from "pixi.js";
import { createPatternLayer, type PatternShape } from "./pattern-layer";
import { createTerrainLayer, type TerrainLook } from "./terrain-layer";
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
  readonly patterns: readonly PatternShape[];
  readonly paths: readonly PathShape[];
  readonly walls: readonly WallGroup[];
  /** Still: the TV puts the waves over the picture (DC-157). */
  readonly waters: readonly WaterShape[];
  /** A cell's width in map px. */
  readonly cellPx: number;
}

/** Drawn this many pixels at a time: a size every GPU takes, and short enough not to be felt. */
const TILE = 1024;

const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

export async function paintMapPicture(renderer: Renderer, input: PictureInput): Promise<HTMLCanvasElement> {
  const terrain = createTerrainLayer();
  const patterns = createPatternLayer(renderer);
  const waters = createWaterLayer(renderer);
  const paths = createPathLayer();
  const walls = createWallLayer(renderer);
  const built = new Container();
  built.addChild(terrain.container, patterns.container, waters.container, paths.container, walls.container);
  built.scale.set(input.scale);
  // The frame is taken in this holder's space: picture pixels.
  const holder = new Container();
  holder.addChild(built);
  try {
    terrain.set(input.terrain);
    patterns.set(input.patterns);
    waters.set(input.waters, input.cellPx, false);
    paths.set(input.paths);
    walls.set(input.walls, []);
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
    patterns.destroy();
    waters.destroy();
    paths.destroy();
    walls.destroy();
    holder.destroy({ children: true });
  }
}
