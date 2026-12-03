/** How the browser (DC-177) and a mixed choice (DC-150) name and show each kind of element. */
import type { MessageKey } from '../i18n/en';
import type { IconName } from '../ui/Icon';
import type { BrowserKind } from '../app/mapBrowser';

export const GROUPS: Record<BrowserKind, { label: MessageKey; icon: IconName }> = {
  building: { label: 'select.kind.buildings', icon: 'home' },
  wall: { label: 'select.kind.walls', icon: 'wall' },
  opening: { label: 'select.kind.openings', icon: 'door' },
  roof: { label: 'select.kind.roofs', icon: 'roof' },
  pattern: { label: 'select.kind.patterns', icon: 'grid' },
  path: { label: 'select.kind.paths', icon: 'line' },
  water: { label: 'select.kind.water', icon: 'water' },
  material: { label: 'select.kind.materials', icon: 'eraser' },
  cutout: { label: 'select.kind.cutouts', icon: 'down' },
  asset: { label: 'select.kind.assets', icon: 'box' },
  light: { label: 'select.kind.lights', icon: 'light' },
  sound: { label: 'select.kind.sounds', icon: 'music' },
  zone: { label: 'select.kind.areas', icon: 'zone' },
  transition: { label: 'select.kind.transitions', icon: 'up' },
};
