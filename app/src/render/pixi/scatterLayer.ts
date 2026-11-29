/**
 * What the rules scatter (E-94, Teil B §13): per block its objects as sprites, each with a soft
 * contact shadow under it (S1). Crowns of trees go into their own view, drawn over the figures,
 * and turn see-through over one standing under them; everything else lies with the terrain under
 * the figures. A block is built again only when its objects change. Shared by the DM window and
 * the TV.
 */
import { Container, Sprite } from 'pixi.js';
import type { Placed } from '../../core/build/rules/scatter';
import type { ScatterTextures } from '../build/scatterTextures';

/** How see-through a crown is over a figure. */
const OVER_FIGURE = 0.3;
/** From this width (cells) an object casts a contact shadow. */
const SHADOW_FROM = 0.7;

interface Crown {
  readonly sprite: Sprite;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

interface Built {
  readonly objects: readonly Placed[];
  readonly ground: Container;
  readonly crowns: Container;
  readonly crownList: readonly Crown[];
}

export interface ScatterLayer {
  /** Objects on the ground, with the terrain. */
  readonly view: Container;
  /** Crowns, over the figures. */
  readonly canopy: Container;
  /** Shows the objects by block (the same arrays again build nothing); true if that changed what is drawn. */
  set(byBlock: ReadonlyMap<string, readonly Placed[]> | null, textures: ScatterTextures | null, cell: number): boolean;
  /** Where figures stand (map px, radius): crowns over them turn see-through; true if that changed anything. */
  setFigures(figures: readonly { x: number; y: number; r: number }[]): boolean;
  destroy(): void;
}

export function createScatterLayer(): ScatterLayer {
  const view = new Container();
  const canopy = new Container();
  const built = new Map<string, Built>();
  /** Every crown with where it is, for the figures. */
  let crowns: Crown[] = [];
  let figures: readonly { x: number; y: number; r: number }[] = [];
  let shownTextures: ScatterTextures | null = null;

  const drop = (b: Built) => {
    b.ground.destroy({ children: true });
    b.crowns.destroy({ children: true });
  };
  const fade = () => {
    let changed = false;
    for (const c of crowns) {
      const over = figures.some((f) => Math.hypot(f.x - c.x, f.y - c.y) < c.r * 0.75 + f.r);
      const alpha = over ? OVER_FIGURE : 1;
      if (c.sprite.alpha !== alpha) {
        c.sprite.alpha = alpha;
        changed = true;
      }
    }
    return changed;
  };

  return {
    view,
    canopy,
    set(byBlock, textures, cell) {
      if (!byBlock || !textures) {
        const had = built.size > 0;
        for (const b of built.values()) drop(b);
        built.clear();
        crowns = [];
        return had;
      }
      if (textures !== shownTextures) {
        for (const b of built.values()) drop(b);
        built.clear();
        shownTextures = textures;
      }
      let changed = false;
      for (const [k, b] of built)
        if (!byBlock.has(k)) {
          drop(b);
          built.delete(k);
          changed = true;
        }
      for (const [k, objects] of byBlock) {
        if (built.get(k)?.objects === objects) continue;
        const had = built.get(k);
        if (had) drop(had);
        const ground = new Container();
        const crownView = new Container();
        const crownList: Crown[] = [];
        // A forest's shadow first (S8): under its closed canopy the ground lies darker.
        for (const o of objects) {
          if (!o.forest) continue;
          const shade = new Sprite(textures.shadow);
          shade.anchor.set(0.5);
          shade.position.set(o.x, o.y);
          shade.width = shade.height = o.size * 1.15;
          shade.alpha = 0.9;
          ground.addChild(shade);
        }
        // Decals first, flat on the ground; then larger ones first: small ones lie over their feet.
        const order = (o: Placed) => (o.layer === 'decal' ? 0 : o.hang ? 2 : 1);
        for (const o of [...objects].sort((a, b) => order(a) - order(b) || b.size - a.size)) {
          const tex = textures.byAsset.get(o.asset);
          if (!tex) continue;
          if (o.layer === 'decal' || o.hang) {
            // Flat on the ground, or hanging from a cliff's edge down its face: no shadow.
            const s = new Sprite(tex);
            if (o.hang) {
              // As long as it hangs, as wide as its picture is for that (no squashing), at most its size.
              s.anchor.set(0.5, 0);
              s.height = o.hang.length;
              s.width = Math.min(o.size * 1.6, o.hang.length * (tex.width / tex.height));
            } else {
              s.anchor.set(0.5);
              s.width = s.height = o.size;
              s.alpha = 0.8;
            }
            s.position.set(o.x, o.y);
            s.angle = o.rotation;
            ground.addChild(s);
            continue;
          }
          // A contact shadow under what stands up from the ground; small things lie flat.
          if (o.size >= cell * SHADOW_FROM) {
            const shade = new Sprite(textures.shadow);
            shade.anchor.set(0.5);
            shade.position.set(o.x, o.y);
            shade.width = shade.height = o.size * (o.canopy ? 0.85 : 0.95);
            ground.addChild(shade);
          }
          const s = new Sprite(tex);
          s.anchor.set(0.5);
          s.position.set(o.x, o.y);
          s.width = s.height = o.size;
          s.angle = o.rotation;
          (o.canopy ? crownView : ground).addChild(s);
          if (o.canopy) crownList.push({ sprite: s, x: o.x, y: o.y, r: o.size / 2 });
        }
        view.addChild(ground);
        canopy.addChild(crownView);
        built.set(k, { objects, ground, crowns: crownView, crownList });
        changed = true;
      }
      if (changed) {
        crowns = [...built.values()].flatMap((b) => b.crownList);
        fade();
      }
      return changed;
    },
    setFigures(next) {
      figures = next;
      return fade();
    },
    destroy() {
      for (const b of built.values()) drop(b);
      built.clear();
      view.destroy({ children: true });
      canopy.destroy({ children: true });
    },
  };
}
