/**
 * Command panel of "Dichte" and "Neu würfeln" (E-94, E-6): over the map at its top right, not
 * modal. Density: the group, how much denser (0 none … ×4) and the brush's size; each stroke one
 * step of undo. Reroll: dragging an area mixes its details anew. OK or Escape ends the tool.
 */
import type { KeyboardEvent } from 'react';
import { DENSITY_GROUPS } from '../core/build/intent';
import type { MessageKey } from '../i18n/en';
import { useI18n } from '../i18n/i18n';
import { Icon } from '../ui/Icon';
import { dropOrphanedScatterOverrides, endDetailCommand, orphanedScatterOverrides, updateDetailCommand, useStore, type DensityGroup } from '../app/store';

export function DetailCommandPanel() {
  const { t } = useI18n();
  const c = useStore((s) => s.detailCommand);
  useStore((s) => s.scene.map.intent);
  if (!c) return null;
  const orphans = c.tool === 'object' ? orphanedScatterOverrides().length : 0;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      endDetailCommand();
    }
  };
  const density = c.tool === 'density';
  return (
    <form className="command-panel" aria-labelledby="detail-cmd-title" onKeyDown={onKey} onSubmit={(e) => { e.preventDefault(); endDetailCommand(); }}>
      <div className="cmd-head">
        <b id="detail-cmd-title">{t(density ? 'detail.cmd.density' : c.tool === 'object' ? 'detail.cmd.object' : 'detail.cmd.reroll')}</b>
        <button type="button" className="ab-btn" title={t('start.cancel')} aria-label={t('start.cancel')} onClick={endDetailCommand}><Icon name="close" /></button>
      </div>
      <div className="cmd-body">
        {density && (
          <>
            <label className="cmd-field">
              <span>{t('detail.group')}</span>
              <select value={c.group} onChange={(e) => updateDetailCommand({ group: e.target.value as DensityGroup })}>
                {DENSITY_GROUPS.map((g) => <option key={g} value={g}>{t(`detail.group.${g}` as MessageKey)}</option>)}
              </select>
            </label>
            <label className="cmd-field">
              <span>{t('detail.factor')}</span>
              <input type="range" min={0} max={4} step={0.25} value={c.factor} aria-valuetext={c.factor === 0 ? t('detail.factor.none') : `×${c.factor}`} onChange={(e) => updateDetailCommand({ factor: Number(e.target.value) })} />
              <span className="mono">{c.factor === 0 ? t('detail.factor.none') : `×${c.factor}`}</span>
            </label>
            <label className="cmd-field">
              <span>{t('detail.size')}</span>
              <input type="number" min={0.5} max={20} step={0.5} value={c.sizeCells} onChange={(e) => updateDetailCommand({ sizeCells: Number(e.target.value) || 1 })} />
            </label>
          </>
        )}
        <p className="hint">{t(density ? 'detail.cmd.hintDensity' : c.tool === 'object' ? 'detail.cmd.hintObject' : 'detail.cmd.hintReroll')}</p>
        {orphans > 0 && (
          <div className="row">
            <span className="hint">{t('scatter.orphans', { n: orphans })}</span>
            <button type="button" className="btn sm" onClick={dropOrphanedScatterOverrides}><Icon name="trash" />{t('scatter.dropOrphans')}</button>
          </div>
        )}
      </div>
      <div className="cmd-buttons">
        <button type="submit" className="btn pri">{t('area.cmd.ok')}</button>
      </div>
    </form>
  );
}
