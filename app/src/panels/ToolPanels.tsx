/**
 * The tools' panels of the Map Forge (E-102, DC-145): one panel per tool, docked on the right. The
 * tool's running command (OK / Cancel) shows in its panel instead of over the map; without one, the
 * panel says how the tool works and starts it.
 */
import type { ReactNode } from 'react';
import { useI18n } from '../i18n/i18n';
import type { MessageKey } from '../i18n/en';
import { Icon, type IconName } from '../ui/Icon';
import { setTool, startAreaCommand, startCalibration, startSelectionCommand, startWallCommand, useStore } from '../app/store';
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

export function SelectToolPanel() {
  const paste = useStore((s) => !!s.pasteCommand);
  return (
    <ToolPanel running={paste} command={<PasteCommandPanel />} hint="toolHint.select">
      <StartButton icon="selection" label="tool.selectRect" onClick={() => startSelectionCommand('rect')} />
      <StartButton icon="lasso" label="tool.selectLasso" onClick={() => startSelectionCommand('lasso')} />
    </ToolPanel>
  );
}

export function WallsToolPanel() {
  const running = useStore((s) => !!s.wallCommand);
  return (
    <ToolPanel running={running} command={<WallCommandPanel />} hint="toolHint.walls">
      <StartButton icon="wall" label="tool.drawWalls" onClick={startWallCommand} />
    </ToolPanel>
  );
}

export function AreasToolPanel() {
  const running = useStore((s) => !!s.areaCommand);
  return (
    <ToolPanel running={running} command={<AreaCommandPanel />} hint="toolHint.areas">
      <StartButton icon="zone" label="tool.createArea" onClick={startAreaCommand} />
    </ToolPanel>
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
