/**
 * The rule format (E-50, E-94, Teil B §13.3–13.5): a biome's rules as data, checked by this
 * schema. A rule scatters objects – `point` (one per grid cell at most) or `cluster` (a kernel and
 * satellites) – where its conditions hold: soft ranges on the environment fields (`fields.ts`),
 * the ground class, never on water or in rock. It picks its pictures by tags (E-69), not by path.
 * A rule whose objects block sight may only ask for what the TV knows the same at the place
 * itself (slope, ground class), so the DM and the TV agree where they stand. Pure.
 */
import { z } from 'zod';
import { GROUND_CLASSES } from '../terrain/groundTool';
import { TERRAIN_BIOMES } from '../terrainKeys';

/** The fields a condition can ask for. */
export const FIELDS = ['slope', 'curvature', 'sun', 'moisture', 'distCliffTop', 'distCliffFoot', 'distWater', 'distRock'] as const;
export type Field = (typeof FIELDS)[number];
/** What a rule blocking sight may ask for: known the same at the place on the DM's side and the TV's. */
export const LOCAL_FIELDS: readonly Field[] = ['slope'];

/** The groups the density brush steers (E-94). */
export const SCATTER_GROUPS = ['trees', 'bushes', 'deadwood', 'stones', 'flowers', 'ground'] as const;
export type ScatterGroup = (typeof SCATTER_GROUPS)[number];

/** Drawn and placed in this order: later ones keep clear of earlier ones (Teil B §13.4). */
export const SCATTER_LAYERS = ['large', 'medium', 'small'] as const;

/** A soft range: full weight inside, falling to 0 over `soft` outside. */
const rangeSchema = z.object({ min: z.number().optional(), max: z.number().optional(), soft: z.number().min(0).default(0) });
export type Range = z.infer<typeof rangeSchema>;

const ruleId = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,99}$/);

export const ruleSchema = z
  .object({
    id: ruleId,
    type: z.enum(['point', 'cluster']),
    layer: z.enum(SCATTER_LAYERS),
    group: z.enum(SCATTER_GROUPS),
    when: z
      .object({
        fields: z.partialRecord(z.enum(FIELDS), rangeSchema).default({}),
        /** Ground classes it grows on (`auto`: unpainted); none: any. */
        ground: z.array(z.enum(['auto', ...GROUND_CLASSES])).optional(),
      })
      .default({ fields: {} }),
    /** Chance per grid cell (0 … 1) where the conditions hold fully. */
    density: z.number().min(0).max(1),
    /** Grid cell (cells): at most one object (or kernel) per cell. */
    spacing: z.number().min(0.25).max(20),
    /** Radius (cells) later layers keep clear of. */
    footprint: z.number().min(0).max(5).default(0),
    cluster: z.object({ count: z.tuple([z.number().int().min(0), z.number().int().min(0)]), radius: z.number().positive() }).optional(),
    assets: z.object({ tags: z.array(z.string().min(1)).min(1) }),
    scale: z.tuple([z.number().positive(), z.number().positive()]).default([1, 1]),
    rotate: z.boolean().default(true),
    /** Blocks sight with a circle of this radius (cells) at its foot: a trunk, a boulder (E-94). */
    sight: z.number().positive().max(2).optional(),
  })
  .refine((r) => r.type !== 'cluster' || !!r.cluster, { message: 'a cluster rule needs its cluster', path: ['cluster'] })
  .refine((r) => !r.sight || Object.keys(r.when.fields).every((f) => LOCAL_FIELDS.includes(f as Field)), { message: 'a rule blocking sight may only ask for local fields', path: ['sight'] });
export type Rule = z.infer<typeof ruleSchema>;

/**
 * How Auto ground turns into a class where the fields say so (E-94, Teil B §13.1): steep → earth,
 * moist and shady → moss. Painted classes go first; this takes its share of the Auto that is left.
 */
export const autoGroundSchema = z.object({
  class: z.enum(GROUND_CLASSES),
  when: z.object({ fields: z.partialRecord(z.enum(FIELDS), rangeSchema).default({}) }),
  /** The most of the Auto it takes (0 … 1). */
  strength: z.number().min(0).max(1).default(1),
});
export type AutoGround = z.infer<typeof autoGroundSchema>;

export const ruleSetSchema = z.object({
  version: z.literal(1),
  biome: z.enum(TERRAIN_BIOMES),
  /** The biome's own moisture (0 … 1). */
  moisture: z.number().min(0).max(1).default(0.3),
  auto: z.array(autoGroundSchema).default([]),
  rules: z.array(ruleSchema).refine((rs) => new Set(rs.map((r) => r.id)).size === rs.length, { message: 'rule ids must be unique' }),
});
export type RuleSet = z.infer<typeof ruleSetSchema>;
