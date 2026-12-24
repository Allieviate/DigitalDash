/*
 * Migrating the old single imperial/metric key.
 *
 * The ordering bug this pins: once units_temperature is in
 * DEFAULT_SETTINGS, sanitizeSettings fills it with 'F' whenever it is
 * absent. So any "fall back to the legacy key" test downstream can
 * never fire, and a Pi that had saved 'metric' reads as Fahrenheit -
 * looking exactly like the setting had been forgotten. The migration
 * therefore has to run BEFORE sanitize, and this is the guard on that.
 */

import { migrateLegacyUnits } from '../../contexts/SettingsContext';

describe('migrateLegacyUnits', () => {
  it('maps metric across all three quantities', () => {
    expect(migrateLegacyUnits({ units: 'metric' })).toMatchObject({
      units_temperature: 'C',
      units_pressure: 'bar',
      units_speed: 'kph',
    });
  });

  it('maps imperial across all three quantities', () => {
    expect(migrateLegacyUnits({ units: 'imperial' })).toMatchObject({
      units_temperature: 'F',
      units_pressure: 'psi',
      units_speed: 'mph',
    });
  });

  it('never overwrites a choice already made', () => {
    // Someone who has since picked per-quantity units keeps them.
    const out = migrateLegacyUnits({ units: 'metric', units_temperature: 'F' });
    expect(out.units_temperature).toBe('F');
    expect(out.units_pressure).toBe('bar');
  });

  it('leaves settings with no legacy key alone', () => {
    const input = { version: 2, brightness: 80 };
    expect(migrateLegacyUnits(input)).toEqual(input);
  });

  it('ignores a legacy value that means nothing', () => {
    const out = migrateLegacyUnits({ units: 'furlongs' });
    expect(out.units_temperature).toBeUndefined();
  });

  it('survives junk', () => {
    // localStorage can hold anything; this runs on whatever parsed.
    expect(migrateLegacyUnits(null)).toBeNull();
    expect(migrateLegacyUnits(undefined)).toBeUndefined();
    expect(migrateLegacyUnits('nonsense')).toBe('nonsense');
  });

  it('does not mutate what it was given', () => {
    const input = { units: 'metric' };
    migrateLegacyUnits(input);
    expect(input.units_temperature).toBeUndefined();
  });
});
