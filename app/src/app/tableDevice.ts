/**
 * The table's calibration as a device setting (E-101): the TV's diagonal, resolution, inches per
 * cell and fine-tuning hold in every campaign on this device. Kept in the app's storage, never in
 * the root folder. A campaign's `table` block stays the fallback older versions read; the rotation
 * stays the campaign's.
 */
import { z } from 'zod';
import { MEASURE_UNITS, type MeasureUnit } from '../core/grid';
import { DEFAULT_TABLE, type TableSettings } from '../core/scene';

export type TableCalibration = Pick<TableSettings, 'display' | 'inchesPerCell' | 'ppiCorrection'>;

export const CALIBRATION_KEY = 'dc.table.calibration';
const UNIT_KEY = 'dc.table.measureUnit';

const CalibrationSchema = z.object({
  display: z.object({
    diagonalInches: z.number().positive().finite(),
    widthPx: z.number().int().positive(),
    heightPx: z.number().int().positive(),
  }),
  inchesPerCell: z.number().positive().finite(),
  ppiCorrection: z.number().positive().finite(),
});

/** The calibration part of the table settings. */
export function calibrationOf(table: TableCalibration): TableCalibration {
  const { diagonalInches, widthPx, heightPx } = table.display;
  return { display: { diagonalInches, widthPx, heightPx }, inchesPerCell: table.inchesPerCell, ppiCorrection: table.ppiCorrection };
}

/** This device's calibration; null when none is stored or it is unreadable. */
export function readCalibration(storage: Storage | undefined): TableCalibration | null {
  try {
    const text = storage?.getItem(CALIBRATION_KEY);
    if (!text) return null;
    const parsed = CalibrationSchema.safeParse(JSON.parse(text));
    return parsed.success ? calibrationOf(parsed.data) : null;
  } catch {
    return null;
  }
}

export function saveCalibration(storage: Storage | undefined, calibration: TableCalibration): void {
  try {
    storage?.setItem(CALIBRATION_KEY, JSON.stringify(calibrationOf(calibration)));
  } catch {
    // Storage unavailable: the calibration holds until the app closes.
  }
}

/**
 * The calibration a campaign opens with: this device's; without one, the campaign's – kept for the
 * device from then on, so the first campaign opened brings the calibration it was set up with.
 */
export function calibrationForCampaign(storage: Storage | undefined, campaign: TableCalibration): TableCalibration {
  const device = readCalibration(storage);
  if (device) return device;
  // A campaign never calibrated brings nothing: the next one that was calibrated may still bring its values.
  if (!isDefault(campaign)) saveCalibration(storage, campaign);
  return calibrationOf(campaign);
}

function isDefault(c: TableCalibration): boolean {
  return JSON.stringify(calibrationOf(c)) === JSON.stringify(calibrationOf(DEFAULT_TABLE));
}

/** The unit the DM measures the check square in (DC-054); centimetres until chosen. */
export function readMeasureUnit(storage: Storage | undefined): MeasureUnit {
  try {
    const v = storage?.getItem(UNIT_KEY);
    return MEASURE_UNITS.find((u) => u === v) ?? 'cm';
  } catch {
    return 'cm';
  }
}

export function saveMeasureUnit(storage: Storage | undefined, unit: MeasureUnit): void {
  try {
    storage?.setItem(UNIT_KEY, unit);
  } catch {
    // Storage unavailable: the unit holds until the app closes.
  }
}
