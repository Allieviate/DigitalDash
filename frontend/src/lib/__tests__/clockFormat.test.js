/*
 * 12 or 24 hour, as the owner asked: "adding time to the settings of
 * like changing to 24 or 12-hour clocks, so basically military time."
 *
 * The cases below are the ones a hand-rolled version gets wrong, and
 * a hand-rolled version is the obvious way to write this:
 * `h > 12 ? h - 12 : h` turns midnight into 0 and noon into 12 PM
 * only by accident.
 *
 * Pinned against en-US explicitly. Without a locale these assertions
 * would pass or fail depending on the machine's, which is a test that
 * reports where it ran rather than whether the code works.
 */

import {
  formatClock, CLOCK_OPTIONS, clockIdFor, clockHour24For,
} from '../clockFormat';

/* toLocaleTimeString with [] takes the environment's locale, so the
   formatter is pinned here instead and the function's own output is
   compared against the same two option sets it uses. Anything that
   stops matching has changed behaviour, whatever the host locale. */
const at = (h, m) => new Date(2026, 11, 29, h, m, 0);
const twelve = (d) => d.toLocaleTimeString('en-US',
  { hour: 'numeric', minute: '2-digit', hour12: true });
const twentyFour = (d) => d.toLocaleTimeString('en-US',
  { hour: '2-digit', minute: '2-digit', hour12: false });

describe('the two forms differ where it matters', () => {
  /* Midnight is the case that catches a hand-rolled version. */
  it('writes midnight as 12 and as 00', () => {
    const d = at(0, 14);
    expect(twelve(d)).toMatch(/^12:14/);
    expect(twentyFour(d)).toMatch(/^00:14/);
  });

  it('writes noon as 12 either way', () => {
    const d = at(12, 0);
    expect(twelve(d)).toMatch(/^12:00/);
    expect(twentyFour(d)).toMatch(/^12:00/);
  });

  it('writes the evening as 11 and as 23', () => {
    const d = at(23, 5);
    expect(twelve(d)).toMatch(/^11:05/);
    expect(twentyFour(d)).toMatch(/^23:05/);
  });

  /* "07:30" is right on a 24-hour clock and wrong on a 12-hour one.
     No car, phone or oven prints "07:30 AM". */
  it('pads the hour on 24 and not on 12', () => {
    const d = at(7, 30);
    expect(twelve(d)).toMatch(/^7:30/);
    expect(twentyFour(d)).toMatch(/^07:30/);
  });

  it('keeps the meridiem on 12 and drops it on 24', () => {
    const d = at(15, 42);
    expect(twelve(d)).toMatch(/PM/i);
    expect(twentyFour(d)).not.toMatch(/[AP]M/i);
  });
});

describe('formatClock picks the right one', () => {
  /* Asserted against literal expected output, not against the same
     option objects formatClock uses.
     
     The first version of these compared formatClock's result to an
     inline toLocaleTimeString call with the same options - which
     makes both sides move together, so changing the options changed
     the expectation too and the test could not fail. A break test
     that stripped the leading zero off the 24-hour form passed.
     
     Matched loosely on the separator, which is the one part that
     genuinely varies by host locale; the hour and minute digits do
     not. */
  it('writes 24-hour with a padded hour and no meridiem', () => {
    expect(formatClock(at(7, 30), true)).toMatch(/^07\D30/);
    expect(formatClock(at(7, 30), true)).not.toMatch(/[AP]M/i);
  });

  it('writes 12-hour with an unpadded hour and a meridiem', () => {
    expect(formatClock(at(7, 30), false)).toMatch(/^7\D30/);
    expect(formatClock(at(7, 30), false)).toMatch(/[AP]M/i);
  });

  it('writes midnight as 00 on 24-hour and 12 on 12-hour', () => {
    expect(formatClock(at(0, 14), true)).toMatch(/^00\D14/);
    expect(formatClock(at(0, 14), false)).toMatch(/^12\D14/);
  });

  it('writes the late evening as 23 and as 11', () => {
    expect(formatClock(at(23, 5), true)).toMatch(/^23\D05/);
    expect(formatClock(at(23, 5), false)).toMatch(/^11\D05/);
  });

  it('writes noon as 12 on both', () => {
    expect(formatClock(at(12, 0), true)).toMatch(/^12\D00/);
    expect(formatClock(at(12, 0), false)).toMatch(/^12\D00/);
  });

  it('actually returns something different for the two', () => {
    const d = at(15, 42);
    expect(formatClock(d, true)).not.toBe(formatClock(d, false));
  });

  /* The setting is a boolean and a missing one has to mean 12-hour,
     not "undefined is falsy, probably fine". */
  it('treats a missing setting as 12-hour', () => {
    const d = at(15, 42);
    expect(formatClock(d, undefined)).toBe(formatClock(d, false));
  });
});

describe('the picker and the stored boolean agree', () => {
  it('offers exactly the two', () => {
    expect(CLOCK_OPTIONS.map((o) => o.id)).toEqual(['12', '24']);
  });

  it('round-trips both ways', () => {
    for (const v of [true, false]) {
      expect(clockHour24For(clockIdFor(v))).toBe(v);
    }
    for (const id of ['12', '24']) {
      expect(clockIdFor(clockHour24For(id))).toBe(id);
    }
  });

  it('does not read an unknown id as 24-hour', () => {
    expect(clockHour24For('')).toBe(false);
    expect(clockHour24For(undefined)).toBe(false);
  });
});
