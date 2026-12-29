/**
 * The overflow lamp slots on the Default Layout.
 *
 * The owner: "have them light up that empty space between the RPM,
 * the shift lights, and like in that little void. Because I think we
 * can add maybe about four more on both sides." And on what goes in
 * them: things that are not wired stay empty until something real
 * feeds them.
 *
 * Track already had this, catalogue and visibility rule both, so
 * this is the Default Layout reading the same two rather than
 * growing its own - the drift that put seven settings on one cluster
 * and not the other started exactly this way.
 */

import fs from 'fs';
import path from 'path';
import {
  LAMP_OVERFLOW_CATALOGUE, overflowVisible,
} from '../../../cluster/chrome';
import { WARNING_CONFIG } from '../WarningPanel';

const DASH = () => fs.readFileSync(
  path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8',
);

describe('the rule for drawing one at all', () => {
  test('an unavailable slot draws nothing', () => {
    /* Stricter than the fixed eight get, and the difference is the
       point. A dark slot among the eight says "I am watching this
       and it is fine". A dark slot here would say the same about a
       sender that is not connected. */
    expect(overflowVisible('unavailable')).toBe(false);
    expect(overflowVisible(undefined)).toBe(false);
    expect(overflowVisible(null)).toBe(false);
  });

  test('available and off still draws', () => {
    /* Knowing where the high beam lamp lives is useful before you
       switch it on. */
    expect(overflowVisible('off')).toBe(true);
    expect(overflowVisible('on')).toBe(true);
  });
});

describe('the Default Layout reads Track\'s catalogue', () => {
  test('it imports the list rather than writing one', () => {
    const src = DASH();
    expect(src).toMatch(/LAMP_OVERFLOW_CATALOGUE/);
    expect(src).not.toMatch(/const LAMP_OVERFLOW_CATALOGUE/);
    expect(src).not.toMatch(/\['low_beam', 'high_beam'\]/);
  });

  test('and the rule, rather than deciding for itself', () => {
    const src = DASH();
    expect(src).toMatch(/overflowVisible\(states\[l\.id\]\)/);
    expect(src).toMatch(/useLampStates\(\)/);
  });

  test('states come from the lamp\'s real source, not its id', () => {
    /* WarningLight checks availability by the lamp's id, so for
       these it would ask about "low_beam" when the sender is
       "headlights". Today both draw the same; on the Pi, where
       unwired fields report unavailable, the wrong key would keep
       the lamp at full strength after the right one went dark. */
    const src = DASH();
    expect(src).toMatch(/active=\{states\[l\.id\] === 'on'\}/);
    expect(src).not.toMatch(/active=\{signals\[l\.source\]\}/);
  });

  test('every catalogued lamp can actually be drawn here', () => {
    /* WarningLight returns null for a type with no config, so a
       lamp in the catalogue and not in WARNING_CONFIG is a slot
       that can never appear. */
    for (const lamp of LAMP_OVERFLOW_CATALOGUE) {
      expect(WARNING_CONFIG[lamp.id]).toBeTruthy();
      expect(WARNING_CONFIG[lamp.id].icon).toBe(lamp.icon);
    }
  });
});

describe('where they sit', () => {
  test('both sides have slots', () => {
    const src = DASH();
    expect(src).toMatch(/<OverflowSlots half="left" \/>/);
    expect(src).toMatch(/<OverflowSlots half="right" \/>/);
  });

  test('they fill the void rather than the panel edges', () => {
    /* Inboard: appended after the left group's fixed lamps and
       before the right group's, so they grow toward the middle,
       which is the gap he pointed at. */
    const src = DASH();
    const left = src.indexOf('<OverflowSlots half="left" />');
    const leftFixed = src.indexOf('WARNING_KEYS.slice(0, LAMP_SPLIT)');
    const right = src.indexOf('<OverflowSlots half="right" />');
    const rightFixed = src.indexOf('WARNING_KEYS.slice(LAMP_SPLIT)');
    expect(leftFixed).toBeLessThan(left);
    expect(right).toBeLessThan(rightFixed);
  });

  test('the void takes a bounded number', () => {
    const n = Number(DASH().match(/const OVERFLOW_PER_SIDE = (\d+);/)[1]);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(6);
    expect(DASH()).toMatch(/\.slice\(0, OVERFLOW_PER_SIDE\)/);
  });

  test('a side with nothing to show renders nothing', () => {
    expect(DASH()).toMatch(/if \(lamps\.length === 0\) return null;/);
  });
});
