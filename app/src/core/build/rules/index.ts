/**
 * The rules that come with the app (E-94): one set per biome as JSON, checked by the schema when
 * loaded – a broken set fails at once, in the tests and in CI. Gemäßigt first (DC-131); the other
 * biomes follow with DC-137. Pure.
 */
import type { TerrainBiome } from '../terrainKeys';
import { ruleSetSchema, type RuleSet } from './schema';
import temperate from './temperate.json';

export const RULE_SETS: ReadonlyMap<TerrainBiome, RuleSet> = new Map([['temperate', ruleSetSchema.parse(temperate)]]);
