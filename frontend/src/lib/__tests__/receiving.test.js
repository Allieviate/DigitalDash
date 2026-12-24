/*
 * One shared definition of "is this signal arriving", because the same
 * judgement now gates two unrelated things: whether the ECU panel may
 * print an all-clear, and whether a hardware-dependent setting is
 * usable. Two copies of a rule drift apart - the coolant thresholds
 * already proved that, warning at 90C on one screen and 102C on another.
 */

import { AVAILABILITY } from '../../contexts/VehicleDataContext';
import { controlIsLit, isReceiving } from '../receiving';

describe('isReceiving', () => {
  it('LIVE is receiving', () => {
    expect(isReceiving(AVAILABILITY.LIVE)).toBe(true);
  });

  it('SIMULATED counts, so the bench is testable', () => {
    // A bench full of greyed-out controls proves nothing.
    expect(isReceiving(AVAILABILITY.SIMULATED)).toBe(true);
  });

  it('UNAVAILABLE is not receiving', () => {
    expect(isReceiving(AVAILABILITY.UNAVAILABLE)).toBe(false);
  });

  it('UNKNOWN is not receiving', () => {
    // THE guard. useSignalIsAvailable folds UNKNOWN in with LIVE,
    // which is right for a telltale and wrong for a claim. If this
    // ever flips, a dash whose source-status never answers shows a
    // usable setting that does nothing, and an all-clear it has no
    // grounds for.
    expect(isReceiving(AVAILABILITY.UNKNOWN)).toBe(false);
  });

  it('garbage is not receiving', () => {
    // 'live' is deliberately absent: AVAILABILITY is string-valued, so
    // that IS the live value, not garbage. Writing it here as a junk
    // input was my mistake and the test caught it.
    for (const bad of [undefined, null, '', 'LIVE', 'online', 0, {}]) {
      expect(isReceiving(bad)).toBe(false);
    }
  });

  it('is case sensitive, matching the enum exactly', () => {
    // Guards against a caller passing a hand-written string that looks
    // right. Only the enum's own values count.
    expect(isReceiving('LIVE')).toBe(false);
    expect(isReceiving(AVAILABILITY.LIVE)).toBe(true);
  });
});

describe('controlIsLit', () => {
  it('on and available reads as on', () => {
    expect(controlIsLit(true, false)).toBe(true);
  });

  it('an unavailable control never reads as on', () => {
    // Even with the setting saved true from a session when the
    // hardware was present. Showing it on would be the control
    // claiming to do something it cannot.
    expect(controlIsLit(true, true)).toBe(false);
  });

  it('off stays off either way', () => {
    expect(controlIsLit(false, false)).toBe(false);
    expect(controlIsLit(false, true)).toBe(false);
  });

  it('returns a real boolean for undefined settings', () => {
    // A fresh install has no saved value; this feeds a style prop.
    expect(controlIsLit(undefined, false)).toBe(false);
  });
});
