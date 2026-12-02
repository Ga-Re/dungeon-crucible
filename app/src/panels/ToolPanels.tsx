/**
 * The tools' panels of the Map Forge (E-102, DC-145): one panel per tool, docked on the right. The
 * tool's running command (OK / Cancel) shows in its panel instead of over the map; without one, the
 * panel says how the tool works and starts it.
 */
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { canCopy, copyNow, cutNow } from '../app/chosen';
import { canPaste, SELECT_KINDS, setTool, startCalibration, startPasteCommand, startSelectionCommand, toggleSelectKind, useStore } from '../app/store';
import { AreaCommandPanel } from './AreaCommandPanel';
import { CalibrationPanel } from './CalibrationPanel';
import { PasteCommandPanel } from './PasteCommandPanel';
import { WallCommandPanel } from './WallCommandPanel';

/** A tool's panel: its command while one runs, else its help and how to start it. */
function ToolPanel({ running, command, hint, children }: { running: boolean; command: ReactNode; hint: MessageKey; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="panel-body tool-panel">
      {running ? command : (
        <>
          <p className="hint">{t(hint)}</p>
          {children && <div className="tool-start">{children}</div>}
        </>
      )}
    </div>
  );
}

function StartButton({ icon, label, onClick }: { icon: IconName; label: MessageKey; onClick: () => void }) {
  const { t } = useI18n();
  return <button className="btn" onClick={onClick}><Icon name={icon} />{t(label)}</button>;
}

/** Selecting (E-96): rectangle or lasso, and copy, cut, paste – always at hand (E-102). */
export function SelectToolPanel() {
  const { t } = useI18n();
  const paste = useStore((s) => !!s.pasteCommand);
  const shape = useStore((s) => (s.tool === 'selection' ? s.selectionCommand?.shape ?? null : null));
  // An area selected, or what "Auswählen" chose (DC-150).
  const hasSelection = useStore(() => canCopy());
  // The clipboard lives outside the state: asked on every change.
  const pasteable = useStore(() => canPaste());
  return (
    <div className="panel-body tool-panel">
      {paste && <PasteCommandPanel />}
      <div className="seg" role="radiogroup" aria-label={t('panel.toolSelect')}>
        <button type="button" role="radio" aria-checked={shape === 'rect'} className={shape === 'rect' ? 'on' : ''} onClick={() => startSelectionCommand('rect')}>{t('tool.selectRect')}</button>
        <button type="button" role="radio" aria-checked={shape === 'lasso'} className={shape === 'lasso' ? 'on' : ''} onClick={() => startSelectionCommand('lasso')}>{t('tool.selectLasso')}</button>
      </div>
      <div className="tool-start">
        <button className="btn" disabled={!hasSelection} onClick={() => copyNow()}><Icon name="copy" />{t('tool.copy')}</button>
        <button className="btn" disabled={!hasSelection} onClick={() => cutNow()}><Icon name="cut" />{t('tool.cut')}</button>
        <button className="btn" disabled={!pasteable} onClick={() => startPasteCommand()}><Icon name="paste" />{t('tool.paste')}</button>
      </div>
      <p className="hint">{t('toolHint.select')}</p>
      <SelectFilter />
    </div>
  );
}

/** What a click of "Auswählen" may choose in the Map Forge (DC-150), as Dungeondraft's selection filter. */
function SelectFilter() {
  const { t } = useI18n();
  const kinds = useStore((s) => s.selectKinds);
  const ws = useStore((s) => s.ws);
  if (ws !== 'forge') return null;
  return (
    <>
      <div className="sec">{t('select.filter')}</div>
      <div className="chips select-kinds" role="group" aria-label={t('select.filter')}>
        {SELECT_KINDS.map((k) => (
          <button key={k} type="button" className={`chip ${kinds[k] ? 'on' : ''}`} aria-pressed={kinds[k]} onClick={() => toggleSelectKind(k)}>{t(`select.kind.${k}` as MessageKey)}</button>
        ))}
      </div>
    </>
  );
}

/** The wall tool's options are always there (E-102); a change makes the tool active. */
export function WallsToolPanel() {
  return (
    <div className="panel-body tool-panel">
      <WallCommandPanel />
    </div>
  );
}

/** The area tool's shape is always there (E-102); choosing one makes the tool active. */
export function AreasToolPanel() {
  return (
    <div className="panel-body tool-panel">
      <AreaCommandPanel />
    </div>
  );
}

export function LightToolPanel() {
  return (
    <ToolPanel running={false} command={null} hint="toolHint.light">
      <StartButton icon="light" label="tool.light" onClick={() => setTool('light')} />
    </ToolPanel>
  );
}

export function CalibrateToolPanel() {
  const running = useStore((s) => !!s.calibration);
  return (
    <ToolPanel running={running} command={<CalibrationPanel />} hint="toolHint.calibrate">
      <StartButton icon="calib" label="tool.calibrate" onClick={startCalibration} />
    </ToolPanel>
  );
}
