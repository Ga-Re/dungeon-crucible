/**
 * How a handout is shown to the players (DC-212, DC-059): a frame round the picture, what it lies on,
 * a title above and a caption below it, filling the screen or in its middle, turned to players sitting
 * opposite. Kept apart from the file schemas: the table window reads it with its frames.
 */
import { z } from 'zod';

export const HANDOUT_FRAMES = ['none', 'plain', 'parchment', 'wood', 'gold'] as const;
export const HANDOUT_PAPERS = ['none', 'parchment', 'cloth'] as const;

export const handoutLookSchema = z.object({
  frame: z.enum(HANDOUT_FRAMES).default('none'),
  paper: z.enum(HANDOUT_PAPERS).default('none'),
  title: z.string().min(1).optional(),
  caption: z.string().min(1).optional(),
  size: z.enum(['full', 'centred']).default('centred'),
  rotated: z.boolean().default(false),
});
export type HandoutLook = z.infer<typeof handoutLookSchema>;

/** A handout nothing was set for: the bare picture in the middle of the screen. */
export const HANDOUT_DEFAULT: HandoutLook = { frame: 'none', paper: 'none', size: 'centred', rotated: false };
