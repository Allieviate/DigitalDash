/*
 * Per-quantity units.
 *
 * The expensive mistake this guards is a threshold written in display
 * units. "Warn above 215" read as Celsius is a warning that never
 * fires, on the one reading where never firing costs an engine.
 */

import {
  CANONICAL,
  distanceUnitForSpeed,
  QUANTITIES,
  UNIT_OPTIONS,
  convert,
  formatValue,
  resolveUnit,
  settingKey,
  unitLabel,
} from '../units';
import { GAUGE_MAX, THRESHOLDS } from '../thresholds';

describe('conversions', () => {
  it.each([
    ['temperature', 100, 'F', 212],
    ['temperature', 0, 'F', 32],
    ['temperature', -40, 'F', -40],   // the one place the scales meet
    ['temperature', 100, 'C', 100],   // canonical is identity
    ['speed', 60, 'mph', 60],
    ['pressure', 40, 'psi', 40],
  ])('%s %p -> %s', (q, v, unit, expected) => {
    expect(convert(q, v, unit)).toBeCloseTo(expected, 4);
  });

  it('psi to bar', () => {
    expect(convert('pressure', 40, 'bar')).toBeCloseTo(2.7579, 3);
  });

  it('mph to kph', () => {
    expect(convert('speed', 60, 'kph')).toBeCloseTo(96.56, 1);
  });

  it('every offered unit is convertible', () => {
    // Catches a unit added to the settings list but not the maths,
    // which would throw at render rather than here.
    for (const q of QUANTITIES) {
      for (const opt of UNIT_OPTIONS[q]) {
        expect(() => convert(q, 1, opt.id)).not.toThrow();
        expect(() => unitLabel(q, opt.id)).not.toThrow();
      }
    }
  });
});

describe('missing stays missing', () => {
  it.each([[null], [undefined], [NaN], [Infinity], ['40'], [{}]])(
    'never turns %p into a number', (bad) => {
      expect(convert('temperature', bad, 'F')).toBeNull();
      expect(formatValue('temperature', bad, 'F')).toBeNull();
    });

  it('zero is a real reading, not a missing one', () => {
    // 0C is a genuine temperature. Treating falsy as absent would
    // blank it, which is the inverse of the usual bug and just as wrong.
    expect(convert('temperature', 0, 'C')).toBe(0);
    expect(formatValue('temperature', 0, 'C')).toBe('0');
  });
});

describe('formatting', () => {
  it('bar keeps two decimals where psi needs none', () => {
    // psi spans 0-100 and bar spans 0-7, so rounding bar to whole
    // numbers would show everything from 3.5 to 4.5 as "4".
    expect(formatValue('pressure', 40, 'psi')).toBe('40');
    expect(formatValue('pressure', 40, 'bar')).toBe('2.76');
  });

  it('temperature is whole numbers in both scales', () => {
    expect(formatValue('temperature', 101.7, 'F')).toBe('215');
    expect(formatValue('temperature', 101.7, 'C')).toBe('102');
  });
});

describe('unknown inputs raise rather than pass through', () => {
  it('rejects an unknown quantity', () => {
    expect(() => convert('torque', 1, 'nm')).toThrow(/unknown quantity/);
  });

  it('rejects a unit that does not belong to the quantity', () => {
    expect(() => convert('temperature', 1, 'psi')).toThrow(/unknown unit/);
  });
});

describe('resolving the chosen unit', () => {
  it('uses the per-quantity setting', () => {
    expect(resolveUnit({ units_temperature: 'C' }, 'temperature')).toBe('C');
  });

  it('migrates the old single metric setting', () => {
    // The old key is already saved on the car. Ignoring it would look
    // to a metric user like the setting had been forgotten.
    const s = { units: 'metric' };
    expect(resolveUnit(s, 'temperature')).toBe('C');
    expect(resolveUnit(s, 'pressure')).toBe('bar');
    expect(resolveUnit(s, 'speed')).toBe('kph');
  });

  it('migrates the old imperial setting', () => {
    const s = { units: 'imperial' };
    expect(resolveUnit(s, 'temperature')).toBe('F');
    expect(resolveUnit(s, 'pressure')).toBe('psi');
  });

  it('a per-quantity choice overrides the legacy setting', () => {
    // The whole point: mph with Fahrenheit and bar is reasonable, and
    // the old toggle could not say it.
    const s = { units: 'metric', units_pressure: 'psi' };
    expect(resolveUnit(s, 'pressure')).toBe('psi');
    expect(resolveUnit(s, 'temperature')).toBe('C');
  });

  it('ignores a stored unit that is not valid for the quantity', () => {
    expect(resolveUnit({ units_temperature: 'bar' }, 'temperature')).toBe('F');
  });

  it('handles empty and missing settings', () => {
    expect(resolveUnit({}, 'speed')).toBe('mph');
    expect(resolveUnit(undefined, 'speed')).toBe('mph');
  });

  it('names the setting key predictably', () => {
    expect(settingKey('temperature')).toBe('units_temperature');
  });
});

describe('thresholds are canonical', () => {
  it('coolant limits are Celsius, not Fahrenheit', () => {
    // THE guard. If someone writes 215 back in, this fails. A coolant
    // warning at 215C would never fire.
    expect(THRESHOLDS.coolant.warnAbove).toBeLessThan(150);
    expect(THRESHOLDS.coolant.dangerAbove).toBeLessThan(150);
  });

  it('coolant warns above normal running temperature', () => {
    // 90C is where a warm K24 sits. Warning there fires during
    // ordinary driving, and a light that is always on is not read.
    expect(THRESHOLDS.coolant.warnAbove).toBeGreaterThan(95);
  });

  it('danger is above warn for every threshold', () => {
    for (const [key, t] of Object.entries(THRESHOLDS)) {
      if (t.warnAbove !== undefined) {
        expect(t.dangerAbove).toBeGreaterThan(t.warnAbove);
      }
      if (t.warnBelow !== undefined) {
        expect(t.dangerBelow).toBeLessThan(t.warnBelow);
      }
      expect(key).toBeTruthy();
    }
  });

  it('every converted threshold names a real quantity', () => {
    for (const t of Object.values(THRESHOLDS)) {
      if (t.quantity) expect(CANONICAL[t.quantity]).toBeDefined();
    }
  });

  it('gauge maxima sit above their danger points', () => {
    // A bar that pegs before the danger threshold cannot show it.
    expect(GAUGE_MAX.coolant).toBeGreaterThan(THRESHOLDS.coolant.dangerAbove);
    expect(GAUGE_MAX.oilPressure).toBeGreaterThan(THRESHOLDS.oilPressure.warnBelow);
  });
});


/*
 * Speed was the quantity the first pass missed.
 *
 * Temperature and pressure were wired into the cluster; speed was not.
 * The big readout printed raw mph and the label under it was the
 * literal string "mph", so the speed picker changed a stored value
 * that nothing read - the precise bug this module exists to remove,
 * left behind inside the fix for it.
 */
describe('speed and the distance that follows it', () => {
  it('converts mph to km/h', () => {
    expect(convert('speed', 60, 'kph')).toBeCloseTo(96.56, 1);
    expect(formatValue('speed', 60, 'kph')).toBe('97');
  });

  it('leaves mph alone', () => {
    expect(formatValue('speed', 60, 'mph')).toBe('60');
  });

  it('pairs distance with the speed unit', () => {
    // km/h with an odometer in miles is nobody's preference, so
    // distance has no picker and follows speed instead.
    expect(distanceUnitForSpeed('kph')).toBe('km');
    expect(distanceUnitForSpeed('mph')).toBe('mi');
  });

  it('falls back to miles for anything unexpected', () => {
    for (const bad of [undefined, null, '', 'knots']) {
      expect(distanceUnitForSpeed(bad)).toBe('mi');
    }
  });

  it('converts distance on the same factor as speed', () => {
    // If these ever drift, a car doing 60 km/h would be adding miles
    // to its odometer.
    const speedFactor = convert('speed', 100, 'kph') / 100;
    const distanceFactor = convert('distance', 100, 'km') / 100;
    expect(distanceFactor).toBeCloseTo(speedFactor, 9);
  });

  it('shows whole units for distance', () => {
    expect(formatValue('distance', 123456.7, 'mi')).toBe('123457');
    expect(formatValue('distance', 100, 'km')).toBe('161');
  });

  it('distance has no picker, so the settings UI cannot offer it', () => {
    // It is in UNIT_OPTIONS so unitLabel works, but the General tab
    // lists speed, temperature and pressure explicitly. This records
    // that distance being present is deliberate, not an omission.
    expect(UNIT_OPTIONS.distance).toBeDefined();
    expect(CANONICAL.distance).toBe('mi');
  });
});
