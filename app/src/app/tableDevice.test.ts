import { describe, expect, it } from 'vitest';
import { memoryStorage } from './memory-storage.test-data';
import { DEFAULT_TABLE } from '../core/scene';
import { CALIBRATION_KEY, calibrationForCampaign, readCalibration, readMeasureUnit, saveCalibration, saveMeasureUnit } from './tableDevice';

const tv65 = { display: { diagonalInches: 65, widthPx: 3840, heightPx: 2160 }, inchesPerCell: 1, ppiCorrection: 1.02 };
const tv43 = { display: { diagonalInches: 43, widthPx: 1920, heightPx: 1080 }, inchesPerCell: 1.25, ppiCorrection: 1 };

/** The table's calibration is a device setting (E-101). */
describe('table calibration on this device', () => {
  it('is kept and read back; nothing stored is null', () => {
    const s = memoryStorage();
    expect(readCalibration(s)).toBeNull();
    saveCalibration(s, { ...tv65, rotation: 90, blackout: true } as typeof tv65);
    expect(readCalibration(s)).toEqual(tv65);
  });

  it('a broken or impossible value is not used', () => {
    expect(readCalibration(memoryStorage({ [CALIBRATION_KEY]: '{broken' }))).toBeNull();
    expect(readCalibration(memoryStorage({ [CALIBRATION_KEY]: JSON.stringify({ ...tv65, inchesPerCell: 0 }) }))).toBeNull();
    expect(readCalibration(memoryStorage({ [CALIBRATION_KEY]: JSON.stringify({ ...tv65, display: { ...tv65.display, widthPx: 1.5 } }) }))).toBeNull();
  });

  it('the first campaign opened brings its calibration to the device; later campaigns open with the device calibration', () => {
    const s = memoryStorage();
    expect(calibrationForCampaign(s, tv65)).toEqual(tv65);
    expect(readCalibration(s)).toEqual(tv65);
    expect(calibrationForCampaign(s, tv43)).toEqual(tv65);
  });

  it('a campaign never calibrated brings nothing: the next calibrated one still brings its values', () => {
    const s = memoryStorage();
    expect(calibrationForCampaign(s, DEFAULT_TABLE)).toEqual({ display: DEFAULT_TABLE.display, inchesPerCell: 1, ppiCorrection: 1 });
    expect(readCalibration(s)).toBeNull();
    expect(calibrationForCampaign(s, tv65)).toEqual(tv65);
    expect(readCalibration(s)).toEqual(tv65);
  });

  it('remembers the unit the check square is measured in, centimetres first', () => {
    const s = memoryStorage();
    expect(readMeasureUnit(s)).toBe('cm');
    saveMeasureUnit(s, 'in');
    expect(readMeasureUnit(s)).toBe('in');
    expect(readMeasureUnit(memoryStorage({ 'dc.table.measureUnit': 'mm' }))).toBe('cm');
  });
});
