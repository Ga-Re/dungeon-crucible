/**
 * Scene fog on top of Dungeon-Manager's polygon fog (`poly/fog.ts`): `revealed` (the DM showed
 * it), `remembered` (seen before, dimmed) and – computed live, never stored – what player tokens
 * see right now. Token sight reveals automatically; what they leave turns into memory fog.
 */
import { difference } from 'polyclip-ts';
import type { VisibilityPoint } from './geometry';
import { EMPTY_LEVEL_FOG, hideArea, isInside, revealArea } from './poly/fog';
import { intersectAreas, subtractAreas, uniteAreas } from './poly/fast-clip';
import { asGeom, fromClip } from './poly/polygon-clip';
import { circleArea } from './poly/shapes';
import type { LevelFog, Polygon } from './poly/types';

export { EMPTY_LEVEL_FOG };

export function rectPolygon(x0: number, y0: number, x1: number, y1: number): Polygon {
  const l = Math.min(x0, x1);
  const r = Math.max(x0, x1);
  const t = Math.min(y0, y1);
  const b = Math.max(y0, y1);
  return { outer: [[l, t], [r, t], [r, b], [l, b]], holes: [] };
}

/** The map's area. */
export function mapPolygon(width: number, height: number): Polygon {
  return rectPolygon(0, 0, width, height);
}

/** Removes `locked` (undiscovered secret rooms) from `area`. */
export function withoutLocked(area: Polygon, locked: readonly Polygon[]): Polygon[] {
  if (locked.length === 0) return [area];
  return fromClip(difference(asGeom([area]), asGeom(locked)));
}

/**
 * Reveals `area`. Locked areas stay hidden unless `force` is set (a DM tool aimed at them on
 * purpose).
 */
export function revealIn(fog: LevelFog, area: Polygon, locked: readonly Polygon[], force = false): LevelFog {
  const parts = force ? [area] : withoutLocked(area, locked);
  return parts.reduce((f, p) => revealArea(f, p), fog);
}

/** Forgets what was remembered in `area` (it is unexplored again); what the DM revealed stays. */
export function forgetIn(fog: LevelFog, area: Polygon): LevelFog {
  if (!fog.remembered.length) return fog;
  return { ...fog, remembered: fromClip(difference(asGeom(fog.remembered), asGeom([area]))) };
}

/** Hides `area`; with `remember`, what was revealed there becomes memory fog. */
export function hideIn(fog: LevelFog, area: Polygon, remember = false): LevelFog {
  return hideArea(fog, area, remember);
}

export function revealAll(fog: LevelFog, width: number, height: number, locked: readonly Polygon[]): LevelFog {
  return revealIn(fog, mapPolygon(width, height), locked);
}

/** Everything back to unexplored (memory fog included). */
export function hideAll(): LevelFog {
  return { revealed: [], remembered: [] };
}

/** A viewer's sight: the visibility polygon clipped to the round sight radius. */
export function sightPolygon(origin: { x: number; y: number }, radius: number, visibility: readonly VisibilityPoint[]): Polygon[] {
  if (visibility.length < 3 || radius <= 0) return [];
  const vis: Polygon = { outer: visibility.map((p) => [p.x, p.y] as [number, number]), holes: [] };
  // With every step of a dragged figure: the fast cut (DC-182).
  return intersectAreas([vis], [circleArea([origin.x, origin.y], radius, 64)]);
}

/**
 * Memory: whatever players see now and is not DM-revealed is remembered from now on – as areas that
 * do not overlap, with what was remembered on the way (`rememberOnTheWay`) made one with the rest.
 */
export function rememberSeen(fog: LevelFog, visible: readonly Polygon[]): LevelFog {
  if (visible.length === 0) return fog;
  const all = uniteAreas(fog.remembered, visible);
  return { ...fog, remembered: fog.revealed.length ? subtractAreas(all, fog.revealed) : all };
}

/**
 * Memory while a figure is on its way (DC-184): what is seen now joins only the remembered areas
 * from index `from` on – the way so far. Those before it, the explored map, stay the very objects
 * they are: what was worked out for them (their shapes on the graphics card) is kept, so a step
 * costs the same however much is explored. The areas may overlap each other and what is revealed
 * until `rememberSeen` makes them one (the figure put down).
 */
export function rememberOnTheWay(fog: LevelFog, visible: readonly Polygon[], from: number): LevelFog {
  if (visible.length === 0) return fog;
  const way = fog.remembered.slice(from);
  return { ...fog, remembered: [...fog.remembered.slice(0, from), ...uniteAreas(way, visible)] };
}

/** Not covered by opaque fog: revealed, remembered or in sight now. */
export function openArea(fog: LevelFog, visible: readonly Polygon[]): Polygon[] {
  return [...fog.revealed, ...fog.remembered, ...visible];
}

/** Fully visible to players right now (no memory dimming): revealed or in sight. */
export function clearArea(fog: LevelFog, visible: readonly Polygon[]): Polygon[] {
  return [...fog.revealed, ...visible];
}

/** Whether players see point `p` right now (monsters there are shown). */
export function seenNow(fog: LevelFog, visible: readonly Polygon[], p: { x: number; y: number }): boolean {
  return isInside(visible, [p.x, p.y]) || isInside(fog.revealed, [p.x, p.y]);
}

/** Share of the map that is not unexplored, 0…1 (approximate, sampled on a coarse grid). */
export function exploredShare(fog: LevelFog, visible: readonly Polygon[], width: number, height: number, samples = 40): number {
  const open = openArea(fog, visible);
  if (open.length === 0) return 0;
  // Each area with its box: most points lie outside every box and need no closer look (this runs
  // with every step of a dragged figure, for the status bar).
  const boxed = open.map((polygon) => {
    const box = { area: [polygon], x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const [x, y] of polygon.outer) {
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
    }
    return box;
  });
  let hit = 0;
  for (let j = 0; j < samples; j++) {
    for (let i = 0; i < samples; i++) {
      const x = ((i + 0.5) / samples) * width;
      const y = ((j + 0.5) / samples) * height;
      if (boxed.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && isInside(b.area, [x, y]))) hit++;
    }
  }
  return hit / (samples * samples);
}
