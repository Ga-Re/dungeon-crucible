/**
 * How the catalog's map data read (E-32, E-100): a type and a built-in biome translated, the DM's
 * own biome as typed; typed text back to a built-in biome's key when it is one's name.
 */
import { MAP_BIOMES } from '../core/mapCatalog';
import type { MapType } from '../core/scene';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';

export function useMapLabels() {
  const { t } = useI18n();
  const typeLabel = (m: MapType) => t(`mapType.${m}` as MessageKey);
  const biomeLabel = (b: string) => ((MAP_BIOMES as readonly string[]).includes(b) ? t(`mapBiome.${b}` as MessageKey) : b);
  /** A built-in biome's key when `text` is its name or key (any case), else the text itself. */
  const biomeOf = (text: string) => {
    const v = text.trim();
    return MAP_BIOMES.find((b) => b === v.toLowerCase() || biomeLabel(b).toLowerCase() === v.toLowerCase()) ?? v;
  };
  /** The biomes to offer: the built-in ones, then the DM's own ones the maps use. */
  const biomeChoices = (used: readonly string[]) => [...MAP_BIOMES, ...[...new Set(used.filter((b) => b && !(MAP_BIOMES as readonly string[]).includes(b)))].sort((a, b) => a.localeCompare(b))];
  return { typeLabel, biomeLabel, biomeOf, biomeChoices };
}
