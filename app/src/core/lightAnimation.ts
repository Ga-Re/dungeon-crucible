/**
 * How a light moves (E-106, L-10, DC-172): steady, flickering, pulsing, a candle's soft sway, a
 * strobe's short flashes, or shifting between two colours – each with its strength (0–1) and speed.
 * For lights of assets and of maps, in the DM's window and on the TV. Pure.
 */
import { z } from 'zod';

export const LIGHT_KINDS = ['steady', 'flicker', 'pulse', 'candle', 'strobe', 'shift'] as const;
export type LightKind = (typeof LIGHT_KINDS)[number];

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A light's animation; none: steady. */
export const lightAnimationSchema = z.object({
  kind: z.enum(LIGHT_KINDS),
  /** How strong the change is, 0 (none) to 1. */
  strength: z.number().min(0).max(1).default(0.5),
  /** How fast, 1 the usual pace. */
  speed: z.number().min(0.1).max(5).default(1),
  /** `shift` only: the second colour. */
  color2: color.optional(),
});
export type LightAnimation = z.infer<typeof lightAnimationSchema>;

/**
 * A light at time `t` (seconds): how bright (`level`, a factor up to 1) and how far its colour has gone
 * towards `color2` (`mix`, 0–1). `seed` keeps neighbouring lights apart.
 */
export function lightAt(a: LightAnimation | undefined, t: number, seed: number): { level: number; mix: number } {
  if (!a || a.kind === 'steady' || a.strength <= 0) return { level: 1, mix: 0 };
  const s = a.strength;
  const u = t * a.speed;
  switch (a.kind) {
    case 'flicker': {
      const wave = Math.sin(u * 9.1 + seed) * 0.5 + Math.sin(u * 23.7 + seed * 2.3) * 0.3 + Math.sin(u * 3.3 + seed * 5.1) * 0.2;
      return { level: 1 - s * 0.5 * (0.5 + 0.5 * wave), mix: 0 };
    }
    case 'pulse':
      return { level: 1 - s * 0.6 * (0.5 - 0.5 * Math.cos(Math.PI * u + seed)), mix: 0 };
    case 'candle': {
      const sway = Math.sin(u * 2.1 + seed) * 0.6 + Math.sin(u * 5.3 + seed * 1.7) * 0.4;
      return { level: 1 - s * 0.3 * (0.5 + 0.5 * sway), mix: 0 };
    }
    case 'strobe': {
      // Short flashes now and then; between them the light stays low.
      const phase = (u * 0.8 + seed) % 1;
      return { level: phase < 0.08 ? 1 : 1 - s * 0.9, mix: 0 };
    }
    case 'shift':
      return { level: 1, mix: s * (0.5 - 0.5 * Math.cos(Math.PI * 0.5 * u + seed)) };
  }
}

/** The colour between `a` and `b` (`#rrggbb`) at `mix` 0–1. */
export function mixColor(a: string, b: string, mix: number): string {
  const ch = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * mix).toString(16).padStart(2, '0'));
  return `#${out.join('')}`;
}
