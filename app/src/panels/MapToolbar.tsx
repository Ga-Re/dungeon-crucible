/**
 * The map's own small toolbar (DM 2026-11-30, DC-164), as Fusion 360's navigation bar and
 * Dungeondraft's bar under the canvas: grid, snapping and animations on or off, select, pan, fit – always at
 * hand at the bottom of the map, in the Map Forge and at the table.
 */
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { setTool, toggle, useStore, type ToolId } from '../app/store';

function Switch({ on, icon, label, onClick }: { on: boolean; icon: IconName; label: MessageKey; onClick: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" className={`map-toolbar-switch ${on ? 'on' : ''}`} aria-pressed={on} title={t(label)} onClick={onClick}>
      <span className="dot" aria-hidden="true" />
      <Icon name={icon} />
      <span>{t(label)}</span>
    </button>
  );
}

function ToolButton({ tool, icon, label }: { tool: ToolId; icon: IconName; label: MessageKey }) {
  const { t } = useI18n();
  const on = useStore((s) => s.tool === tool);
  return (
    <button type="button" className={`map-toolbar-icon ${on ? 'on' : ''}`} aria-pressed={on} title={t(label)} aria-label={t(label)} onClick={() => setTool(tool)}>
      <Icon name={icon} />
    </button>
  );
}

export function MapToolbar({ onFit }: { onFit: () => void }) {
  const { t } = useI18n();
  const grid = useStore((s) => s.showGrid);
  const snap = useStore((s) => s.snap);
  const animations = useStore((s) => s.animations);
  return (
    <div className="map-toolbar" role="toolbar" aria-label={t('mapbar.label')}>
      <Switch on={grid} icon="grid" label="mapbar.grid" onClick={() => toggle('showGrid')} />
      <Switch on={snap} icon="magnet" label="tool.snap" onClick={() => toggle('snap')} />
      <Switch on={animations} icon="play" label="mapbar.animations" onClick={() => toggle('animations')} />
      <span className="map-toolbar-sep" aria-hidden="true" />
      <ToolButton tool="select" icon="select" label="tool.select" />
      <ToolButton tool="pan" icon="pan" label="tool.pan" />
      <button type="button" className="map-toolbar-icon" title={t('tool.fit')} aria-label={t('tool.fit')} onClick={onFit}>
        <Icon name="fit" />
      </button>
    </div>
  );
}
