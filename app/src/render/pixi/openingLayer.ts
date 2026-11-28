/**
 * Openings (E-92, DC-129c, Teil B §16.5): drawn where they sit, from pictures seen from above (cut
 * out, shipped in `../build/textures`): a door's leaf across its gap – open, swung 90° about its
 * hinge to the side it opens to; a double door two leaves hinged at both ends; a portcullis across
 * its gap (raised: faint); a window in its stone frame; an arrow slit a dark slit; stone jambs at
 * the ends of doors, slits and archways; a breach a heap of rubble. The DM sees all of the storey
 * shown (a secret door not found as wall), the TV those it may know. Shared by the DM window and
 * the TV.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { Point } from '../../core/geometry';
import type { TvOpening } from '../../core/build/openings';

export interface OpeningTextures {
  readonly wood: Texture;
  readonly iron: Texture;
  readonly portcullis: Texture;
  readonly window: Texture;
  readonly pillar: Texture;
  readonly rubble: Texture;
}

const files = import.meta.glob('../build/textures/{door-*,part-pillar-top,part-rubble}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

let loading: Promise<OpeningTextures> | null = null;

export function openingTextures(): Promise<OpeningTextures> {
  loading ??= (async () => {
    const [wood, iron, portcullis, window, pillar, rubble] = await Promise.all(['door-wood', 'door-iron', 'door-portcullis', 'door-window', 'part-pillar-top', 'part-rubble'].map(picture));
    return { wood: wood!, iron: iron!, portcullis: portcullis!, window: window!, pillar: pillar!, rubble: rubble! };
  })();
  return loading;
}

async function picture(slot: string): Promise<Texture> {
  const url = files[`../build/textures/${slot}.webp`];
  try {
    if (!url) throw new Error('no picture');
    const img = new Image();
    img.src = url;
    await img.decode();
    const t = Texture.from(img);
    t.source.style.mipmapFilter = 'linear';
    t.source.autoGenerateMipmaps = true;
    t.source.updateMipmaps();
    return t;
  } catch {
    return Texture.WHITE;
  }
}

/** A door leaf's thickness, a jamb's side, a window's and a portcullis's depth – in cells. */
const LEAF = 0.18;
const JAMB = 0.3;
const FRAME = 0.36;

export interface OpeningLayer {
  readonly view: Container;
  /** Shows `openings`; true if that changed what is drawn. */
  set(openings: readonly TvOpening[] | null, cell: number, textures: OpeningTextures | null): boolean;
  destroy(): void;
}

export function createOpeningLayer(): OpeningLayer {
  const view = new Container();
  let shownKey = '';

  /** A picture laid along `a`–`b` (its width along, `depth` across, centred on the line). */
  const along = (tex: Texture, a: Point, b: Point, depth: number, alpha = 1) => {
    const s = new Sprite(tex);
    s.anchor.set(0, 0.5);
    s.position.set(a.x, a.y);
    s.rotation = Math.atan2(b.y - a.y, b.x - a.x);
    s.width = Math.hypot(b.x - a.x, b.y - a.y);
    s.height = depth;
    s.alpha = alpha;
    view.addChild(s);
  };
  const square = (tex: Texture, p: Point, side: number, turn: number) => {
    const s = new Sprite(tex);
    s.anchor.set(0.5);
    s.position.set(p.x, p.y);
    s.rotation = turn;
    s.width = s.height = side;
    view.addChild(s);
  };
  /** A leaf from its hinge `h` towards `to`, closed; open, turned 90° to `side` (+1: left of a→b in map coordinates, −1 right). */
  const leaf = (tex: Texture, h: Point, to: Point, depth: number, open: boolean, side: number) => {
    if (!open) return along(tex, h, to, depth);
    const len = Math.hypot(to.x - h.x, to.y - h.y);
    const ux = (to.x - h.x) / len;
    const uy = (to.y - h.y) / len;
    // The leaf's other end once swung: the hinge stays, the leaf stands across the gap.
    const end = { x: h.x + uy * side * len, y: h.y - ux * side * len };
    along(tex, h, end, depth);
  };

  return {
    view,
    set(openings, cell, textures) {
      const key = openings && textures ? JSON.stringify([openings, cell]) : '';
      if (key === shownKey) return false;
      shownKey = key;
      for (const child of view.removeChildren()) child.destroy();
      if (!openings || !textures) return true;
      for (const o of openings) {
        const turn = Math.atan2(o.b.y - o.a.y, o.b.x - o.a.x);
        const jambs = () => [o.a, o.b].forEach((p) => square(textures.pillar, p, JAMB * cell, turn));
        // Seen along a → b, "left" is the side the left normal points to (y grows downwards).
        const side = o.opensTo === 'left' ? 1 : -1;
        const door = o.material === 'iron' ? textures.iron : textures.wood;
        switch (o.kind) {
          case 'door': {
            const [h, to] = o.hinge === 'start' ? [o.a, o.b] : [o.b, o.a];
            leaf(door, h, to, LEAF * cell, o.open, o.hinge === 'start' ? side : -side);
            jambs();
            break;
          }
          case 'double-door': {
            const mid = { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 };
            leaf(door, o.a, mid, LEAF * cell, o.open, side);
            leaf(door, o.b, mid, LEAF * cell, o.open, -side);
            jambs();
            break;
          }
          case 'portcullis':
            along(textures.portcullis, o.a, o.b, FRAME * cell, o.open ? 0.35 : 1);
            break;
          case 'window':
            along(textures.window, o.a, o.b, FRAME * cell);
            break;
          case 'arrow-slit': {
            const g = new Graphics();
            const n = { x: -Math.sin(turn) * cell * 0.06, y: Math.cos(turn) * cell * 0.06 };
            g.poly([o.a.x + n.x, o.a.y + n.y, o.b.x + n.x, o.b.y + n.y, o.b.x - n.x, o.b.y - n.y, o.a.x - n.x, o.a.y - n.y]).fill({ color: 0x14110e });
            view.addChild(g);
            jambs();
            break;
          }
          case 'archway':
            jambs();
            break;
          case 'breach':
            square(textures.rubble, { x: (o.a.x + o.b.x) / 2, y: (o.a.y + o.b.y) / 2 }, Math.hypot(o.b.x - o.a.x, o.b.y - o.a.y) * 1.2, turn);
            break;
        }
      }
      return true;
    },
    destroy() {
      view.destroy({ children: true });
    },
  };
}
