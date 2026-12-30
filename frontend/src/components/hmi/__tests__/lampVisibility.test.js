/*
 * Hiding a tell-tale must never silence it.
 *
 * The whole customisation story rests on one rule: hiding governs the
 * NORMAL state, not the alarm state. If that rule ever breaks, a
 * driver who tidied their cluster months ago stops being told when
 * something is wrong, and nothing on screen would reveal it. No
 * warning dialog makes that an acceptable trade, so it is pinned here
 * instead.
 */

import {
  PERMANENT_LAMPS,
  LAMP_CONSEQUENCE,
  isLampShown,
} from '../WarningPanel';

const ALL_LAMPS = [
  'check_engine',
  'oil_pressure_warning',
  'high_coolant',
  'low_fuel',
  'maintenance',
  'brake_warning',
  'abs_warning',
];

describe('a hidden lamp still fires', () => {
  it.each(ALL_LAMPS)('%s appears when active even if hidden', (type) => {
    expect(isLampShown(type, true, true)).toBe(true);
  });

  it.each(ALL_LAMPS)('%s appears when active and not hidden', (type) => {
    expect(isLampShown(type, true, false)).toBe(true);
  });
});

describe('permanent lamps', () => {
  it('covers the four that cost seconds to minutes, and the one that says where the numbers come from', () => {
    // Deliberately asserted as a set rather than a count. Adding a
    // lamp here is a safety decision and should fail this test until
    // someone states it on purpose. So, stated on purpose:
    //
    // ecu_link is permanent for a different reason from the other
    // three. Those three are permanent because ignoring them costs
    // an engine or a stop. This one is permanent because it reports
    // what is feeding the dash - and a hideable provenance lamp
    // means simulated or stale numbers can sit on screen looking
    // exactly like measurements. Hiding it would not risk the car;
    // it would risk every other reading on the panel.
    //
    // Track has always marked it permanent. The Default Layout took
    // it in place of the green LIVE tag that used to sit in the top
    // corner, so the two tables have to agree.
    //
    // airbag_warning joined when the gauge-gap slots gave it
    // somewhere to render. Track has marked it permanent since its
    // catalogue was written; this table had not, because the lamp
    // was not carried here at all. Stated on purpose: a lamp that
    // reports whether the restraint system will fire in a crash is
    // not one to offer a hide switch for, and the two tables have to
    // agree about a lamp they now share.
    expect([...PERMANENT_LAMPS].sort()).toEqual([
      'airbag_warning',
      'brake_warning',
      'ecu_link',
      'high_coolant',
      'oil_pressure_warning',
    ]);
  });

  it.each([...PERMANENT_LAMPS])('%s is drawn even when hidden and inactive', (type) => {
    expect(isLampShown(type, false, true)).toBe(true);
  });
});

describe('removable lamps', () => {
  const removable = ALL_LAMPS.filter((t) => !PERMANENT_LAMPS.has(t));

  it('is the other four', () => {
    expect(removable.sort()).toEqual([
      'abs_warning',
      'check_engine',
      'low_fuel',
      'maintenance',
    ]);
  });

  it.each(removable)('%s is hidden when inactive and hidden', (type) => {
    expect(isLampShown(type, false, true)).toBe(false);
  });

  it.each(removable)('%s is shown when inactive and not hidden', (type) => {
    expect(isLampShown(type, false, false)).toBe(true);
  });

  it('every removable lamp explains its own consequence', () => {
    // A generic warning teaches drivers to discount warnings. Each one
    // has to say what hiding THAT lamp actually costs, so the choice
    // is informed rather than merely obstructed.
    for (const type of removable) {
      expect(typeof LAMP_CONSEQUENCE[type]).toBe('string');
      expect(LAMP_CONSEQUENCE[type].length).toBeGreaterThan(40);
    }
  });

  it('no permanent lamp has consequence text', () => {
    // There is no decision to inform: they cannot be hidden.
    for (const type of PERMANENT_LAMPS) {
      expect(LAMP_CONSEQUENCE[type]).toBeUndefined();
    }
  });
});

describe('undefined visibility', () => {
  it.each(ALL_LAMPS)('%s defaults to shown', (type) => {
    // A lamp added later, before anyone has a stored preference for
    // it, must default to visible. Defaulting to hidden would make a
    // new tell-tale invisible on every existing dash.
    expect(isLampShown(type, false, undefined)).toBe(true);
  });
});
