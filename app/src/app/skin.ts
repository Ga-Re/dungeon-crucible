/**
 * The app's theme on this device ("dark", "light", "parchment"), kept in the app's storage. Set on
 * the main document's root; floating panel windows mirror it.
 */
export const SKINS = ['dark', 'light', 'parchment'] as const;
export type Skin = (typeof SKINS)[number];

const SKIN_KEY = 'dc.skin';

export function readSkin(storage: Storage | undefined): Skin {
  try {
    const v = storage?.getItem(SKIN_KEY);
    return SKINS.find((s) => s === v) ?? 'dark';
  } catch {
    return 'dark';
  }
}

/** Shows the app in `skin` and keeps the choice. */
export function applySkin(skin: Skin, storage: Storage | undefined): void {
  document.documentElement.dataset.skin = skin;
  try {
    storage?.setItem(SKIN_KEY, skin);
  } catch {
    // Storage unavailable: the theme holds until the app closes.
  }
}
