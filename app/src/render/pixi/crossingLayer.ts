/**
 * Crossings (E-63, E-95, Teil B §15): each a straight band from one end to the other with its
 * kind's picture running along it – stairs (stone or earth), a ramp in its path's picture, a
 * ladder, a bridge (wood or stone) or a jetty with a soft shadow on what lies below, a ford half
 * see-through over the water. Over water and cliffs, under what is scattered. Built again only
 * when the crossings change. Shared by the DM window and the TV.
 */
import { Container, Geometry, Mesh, Shader, Texture } from 'pixi.js';
import type { CrossingKind, PathKind } from '../../core/build/intent';
import type { PathPoint } from '../../core/build/paths';
import { band, BAND, VERTEX, type PathTextures } from './pathLayer';

/** A crossing as drawn, or the piece of one the TV may know: its kind and look, its width, its line (no ids). */
export interface CrossingShape {
  readonly kind: CrossingKind;
  readonly style?: string;
  readonly width: number;
  readonly points: readonly PathPoint[];
}

/** The crossings' pictures by name (`stairs-stone`, `bridge-wood`, `ladder` …). */
export type CrossingTextures = ReadonlyMap<string, Texture>;

/** A soft shadow under a bridge or jetty, cast a little down and to the right. */
const SHADOW = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
out vec4 finalColor;
void main() {
  float edge = min(vUV.y, 1.0 - vUV.y);
  float a = smoothstep(0.0, 0.3, edge) * 0.4;
  finalColor = vec4(0.0, 0.0, 0.0, a);
}`;

/** The picture a crossing shows: by its kind and style (a ramp its path's). */
function pictureOf(c: CrossingShape, own: CrossingTextures, paths: PathTextures): Texture | undefined {
  switch (c.kind) {
    case 'stairs':
      return own.get(`stairs-${c.style ?? 'stone'}`) ?? own.get('stairs-stone');
    case 'bridge':
      return own.get(`bridge-${c.style ?? 'wood'}`) ?? own.get('bridge-wood');
    case 'ramp':
      return paths.strips.get((c.style ?? 'track') as PathKind) ?? paths.strips.get('track');
    default:
      return own.get(c.kind);
  }
}

export interface CrossingLayer {
  readonly view: Container;
  /** Shows `crossings` (map px); true if that changed what is drawn. */
  set(crossings: readonly CrossingShape[], cell: number, textures: { own: CrossingTextures; paths: PathTextures } | null): boolean;
  destroy(): void;
}

export function createCrossingLayer(): CrossingLayer {
  const view = new Container();
  const shadows = new Container();
  const decks = new Container();
  view.addChild(shadows, decks);
  let shownKey = '';
  const clear = () => {
    for (const layer of [shadows, decks]) {
      for (const child of layer.removeChildren()) {
        if (child instanceof Mesh) {
          (child.geometry as Geometry).destroy(true);
          child.shader?.destroy();
        }
        child.destroy();
      }
    }
  };
  const mesh = (g: Geometry, fragment: string, texture: Texture, uniforms: Record<string, { value: number; type: string }>) =>
    new Mesh({ geometry: g, shader: Shader.from({ gl: { vertex: VERTEX, fragment }, resources: { uTexture: texture.source, pathUniforms: uniforms } }) });

  return {
    view,
    set(crossings, cell, textures) {
      const key = textures ? JSON.stringify([crossings, cell]) : '';
      if (key === shownKey) return false;
      shownKey = key;
      clear();
      if (!textures) return true;
      for (const c of crossings) {
        const picture = pictureOf(c, textures.own, textures.paths);
        if (!picture) continue;
        if (c.kind === 'bridge' || c.kind === 'jetty' || c.kind === 'ladder') {
          const off = c.width * 0.12;
          const g = band(c.points.map((p) => ({ ...p, x: p.x + off * 0.6, y: p.y + off })), 1.05, c.width * 4);
          if (g) shadows.addChild(mesh(g, SHADOW, Texture.WHITE, { uCell: { value: cell, type: 'f32' } }));
        }
        // A ladder's rungs a little further apart than in its picture.
        const g = band(c.points, 1, c.width * (c.kind === 'ladder' ? 6 : 4));
        const ford = c.kind === 'ford';
        if (g) decks.addChild(mesh(g, BAND, picture, { uFray: { value: ford ? 0.5 : 0, type: 'f32' }, uCell: { value: cell, type: 'f32' }, uAlpha: { value: ford ? 0.9 : 1, type: 'f32' } }));
      }
      return true;
    },
    destroy() {
      clear();
      view.destroy({ children: true });
    },
  };
}
