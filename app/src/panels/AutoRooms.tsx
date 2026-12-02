/**
 * The switch of the wall and the building tool (DC-189): a place that walls or a building close all
 * round becomes an area – a room – right away. One switch for both tools, kept on this device.
 */
import { useI18n } from '../i18n/i18n';
import { setAutoRooms, useStore } from '../app/store';

export function AutoRooms() {
  const { t } = useI18n();
  const on = useStore((s) => s.autoRooms);
  return (
    <label className="settings-check" title={t('rooms.autoHint')}>
      <input type="checkbox" checked={on} onChange={(e) => setAutoRooms(e.target.checked)} />
      {t('rooms.auto')}
    </label>
  );
}
