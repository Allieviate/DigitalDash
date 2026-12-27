/*
 * Settings survive being saved and loaded again.
 *
 * sanitizeSettings branches on the TYPE of each default: number,
 * boolean, string, plain object. An array matched none of them - the
 * object branch excludes arrays on purpose - so an array setting fell
 * through every branch and kept its default.
 *
 * Nothing failed. The value could be written, no error was raised,
 * and it came back as the default every single time. The readout grid
 * would have reverted on every load with nothing anywhere to say why,
 * and the whole suite would have stayed green: every test before this
 * one used a number, a boolean, a string or a flat map.
 *
 * So this walks every key in DEFAULT_SETTINGS and proves a changed
 * value survives the trip, whatever its type - which is the property
 * that was actually missing, rather than one more test for the types
 * that already worked.
 */

import { DEFAULT_SETTINGS, sanitizeSettings } from '../SettingsContext';

/* A value of the right shape but different from the default, so a
 * setting that quietly reverts is visible rather than coincidentally
 * equal to what was stored. */
const changed = (fallback) => {
  if (Array.isArray(fallback)) return [...fallback].reverse();
  if (typeof fallback === 'number') return fallback + 1;
  if (typeof fallback === 'boolean') return !fallback;
  if (typeof fallback === 'string') return `${fallback}_x`;
  if (fallback && typeof fallback === 'object') {
    return Object.fromEntries(
      Object.entries(fallback).map(([k, v]) => [k, typeof v === 'boolean' ? !v : v])
    );
  }
  return fallback;
};

describe('every setting survives a round trip', () => {
  it.each(Object.keys(DEFAULT_SETTINGS))('%s', (key) => {
    const want = changed(DEFAULT_SETTINGS[key]);
    const got = sanitizeSettings({ [key]: want })[key];
    expect(got).toEqual(want);
  });

  /* The specific case that was broken, named so a regression says
   * what it broke rather than just which key. */
  it('keeps a reordered readout list instead of reverting it', () => {
    const want = ['map', 'boost', 'volts', 'rpm'];
    expect(sanitizeSettings({ readout_slots: want }).readout_slots).toEqual(want);
  });

  it('does not let an array setting silently become its default', () => {
    const arrays = Object.keys(DEFAULT_SETTINGS)
      .filter((k) => Array.isArray(DEFAULT_SETTINGS[k]));
    expect(arrays.length).toBeGreaterThan(0);
    for (const key of arrays) {
      const want = [...DEFAULT_SETTINGS[key]].reverse();
      expect(sanitizeSettings({ [key]: want })[key]).not.toEqual(DEFAULT_SETTINGS[key]);
    }
  });
});

describe('rubbish still falls back', () => {
  it('rejects a non-array for an array setting', () => {
    expect(sanitizeSettings({ readout_slots: 'ect,iat' }).readout_slots)
      .toEqual(DEFAULT_SETTINGS.readout_slots);
    expect(sanitizeSettings({ readout_slots: 7 }).readout_slots)
      .toEqual(DEFAULT_SETTINGS.readout_slots);
    expect(sanitizeSettings({ readout_slots: null }).readout_slots)
      .toEqual(DEFAULT_SETTINGS.readout_slots);
  });

  /* One bad entry costs that entry, not the whole arrangement. */
  it('drops non-string entries without discarding the list', () => {
    expect(sanitizeSettings({ readout_slots: ['ect', 3, null, 'map'] }).readout_slots)
      .toEqual(['ect', 'map']);
  });

  it('still drops keys it has never heard of', () => {
    expect(sanitizeSettings({ not_a_setting: 1 })).not.toHaveProperty('not_a_setting');
  });

  it('fills in everything absent', () => {
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('does not hand back the default array itself', () => {
    const out = sanitizeSettings({});
    out.readout_slots.push('tampered');
    expect(DEFAULT_SETTINGS.readout_slots).not.toContain('tampered');
  });
});
