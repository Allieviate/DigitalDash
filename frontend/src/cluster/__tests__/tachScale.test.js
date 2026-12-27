/**
 * The tach scale, the redline and the shift lights, as three things
 * that do not touch each other.
 *
 * Every case here is one of the symptoms the owner reported, turned
 * into an assertion. The point of the file is that moving one of these
 * settings must not move any of the others.
 */
import fs from 'fs';
import path from 'path';
import {
  TACH_MIN, TACH_MAX, TACH_STEP, TACH_DEFAULT_MAX,
  REDLINE_DEFAULT_START, SHIFT_DEFAULTS, MIN_GAP,
  tachMax, tachNumerals, tachFraction,
  redlineStart, redlineFraction, numeralIsRedline,
  shiftPoints, shiftTier, shiftFill,
} from '../tachScale';

describe('the dial scale', () => {
  it('counts to the chosen maximum', () => {
    expect(tachMax(9000)).toBe(9000);
    expect(tachMax(11000)).toBe(11000);
  });

  it('snaps to the step and clamps to the range', () => {
    /* The scale was four fixed choices and anything else fell back to
     * the default. It is a slider now, so an off-step value rounds to
     * the nearest 500 rather than being thrown away - which matters
     * most for the editable field, where someone can type 8347. */
    expect(tachMax(8347)).toBe(8500);
    expect(tachMax(8740)).toBe(8500);
    expect(tachMax(8760)).toBe(9000);
    expect(tachMax(0)).toBe(TACH_MIN);
    expect(tachMax(-9000)).toBe(TACH_MIN);
    expect(tachMax(99000)).toBe(TACH_MAX);
  });

  it('accepts the half steps the slider can reach', () => {
    for (const rpm of [7500, 8500, 9500, 10500, 11500]) {
      expect(tachMax(rpm)).toBe(rpm);
    }
  });

  it('falls back on junk, nulls included', () => {
    // Number(null) is 0 and finite, which is how null first slipped
    // through as a legitimate zero. A real settings blob contains
    // nulls.
    for (const bad of [undefined, null, NaN, '', 'nine thousand', false, {}, []]) {
      expect(tachMax(bad)).toBe(TACH_DEFAULT_MAX);
    }
  });

  it('draws a numeral every 1000, including zero and the top', () => {
    expect(tachNumerals(8000).map((d) => d.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(tachNumerals(11000).map((d) => d.n))
      .toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('does not invent a numeral past the end of a half-step scale', () => {
    /* THE bug this rework exists to prevent. Math.round(8500/1000) is
     * 9, so a rounded version prints a numeral 9 on a dial that stops
     * at 8500 - and prints it at the very end of the arc, as though
     * the arc meant 9000. */
    expect(tachNumerals(8500).map((d) => d.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(tachNumerals(11500).map((d) => d.n))
      .toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });

  it('places each numeral at its own rpm, not at its index', () => {
    // On 8500, numeral 8 belongs at 94.1% of the arc, not at 100%.
    const half = tachNumerals(8500);
    expect(half[8].frac).toBeCloseTo(8000 / 8500, 4);
    expect(half[half.length - 1].frac).toBeLessThan(1);
    // On a whole multiple the last numeral does reach the end.
    const whole = tachNumerals(9000);
    expect(whole[whole.length - 1].frac).toBeCloseTo(1, 6);
  });

  it('spreads the same rpm differently as the scale grows', () => {
    // The whole point of a settable scale: 6000 is most of the way
    // round an 8000 dial and barely half of an 11000 one.
    expect(tachFraction(6000, 8000)).toBeCloseTo(0.75);
    expect(tachFraction(6000, 11000)).toBeCloseTo(0.5454, 3);
  });

  it('pins the ends', () => {
    expect(tachFraction(-100, 8000)).toBe(0);
    expect(tachFraction(99000, 8000)).toBe(1);
  });
});

describe('the redline, as a range on that scale', () => {
  it('starts where it is told', () => {
    expect(redlineStart(7000, 8000)).toBe(7000);
    expect(redlineStart(9500, 11000)).toBe(9500);
  });

  it('cannot be set past the end of the dial', () => {
    /* This is the bug. The old default was 8500 against a hardcoded
     * 8000, which asked for cell 85 of 80 and had to be clamped to
     * the top - so every redline at or above 8000 drew identically
     * and the control was dead across half its range. */
    expect(redlineStart(99000, 8000)).toBe(8000 - MIN_GAP);
    expect(redlineStart(8500, 8000)).toBe(8000 - MIN_GAP);
  });

  it('leaves room for a band at the top', () => {
    expect(redlineStart(8000, 8000)).toBeLessThan(8000);
  });

  it('is measured against the scale, not against 8000', () => {
    // Same redline, two scales, two different places on the dial.
    expect(redlineFraction(7000, 8000)).toBeCloseTo(0.875);
    expect(redlineFraction(7000, 11000)).toBeCloseTo(0.6364, 3);
  });

  it('reddens the numerals from the redline up', () => {
    expect(numeralIsRedline(7, 7000, 8000)).toBe(true);
    expect(numeralIsRedline(8, 7000, 8000)).toBe(true);
    expect(numeralIsRedline(6, 7000, 8000)).toBe(false);
    // And it moves with the setting, where the old `n < 7` could not.
    expect(numeralIsRedline(6, 6000, 8000)).toBe(true);
    expect(numeralIsRedline(5, 6000, 8000)).toBe(false);
  });

  it('defaults sensibly for the engine in the car', () => {
    expect(redlineStart(undefined, 8000)).toBe(REDLINE_DEFAULT_START);
  });
});

describe('the shift lights, which do not read the redline', () => {
  it('keeps the three points in order', () => {
    const p = shiftPoints({ start: 5500, stage1: 6500, stage2: 7000 }, 8000);
    expect(p).toEqual({ start: 5500, stage1: 6500, stage2: 7000 });
  });

  it('pushes neighbours rather than refusing the edit', () => {
    /* Raise stage one past stage two and stage two moves up to meet
     * it. This is the difference between a control that cooperates
     * and the one described as having to be fought into position. */
    const p = shiftPoints({ start: 5500, stage1: 7500, stage2: 7000 }, 8000);
    expect(p.stage1).toBe(7500);
    expect(p.stage2).toBeGreaterThanOrEqual(p.stage1 + MIN_GAP);
  });

  it('never lets two points sit on top of each other', () => {
    const p = shiftPoints({ start: 6000, stage1: 6000, stage2: 6000 }, 8000);
    expect(p.stage1 - p.start).toBeGreaterThanOrEqual(MIN_GAP);
    expect(p.stage2 - p.stage1).toBeGreaterThanOrEqual(MIN_GAP);
  });

  it('keeps everything inside the dial', () => {
    const p = shiftPoints({ start: 20000, stage1: 30000, stage2: 40000 }, 8000);
    expect(p.stage2).toBeLessThanOrEqual(8000);
    expect(p.start).toBeLessThan(p.stage1);
    expect(p.stage1).toBeLessThan(p.stage2);
  });

  it('colours by rpm, not by where a lamp sits', () => {
    /* The old bar tiered lamps positionally - green for the outer
     * three pairs, amber for the next two - so neither stage setting
     * picked a colour at all. */
    const p = shiftPoints({}, 8000);
    expect(shiftTier(3000, p)).toBe('off');
    expect(shiftTier(p.start, p)).toBe('green');
    expect(shiftTier(p.stage1, p)).toBe('amber');
    expect(shiftTier(p.stage2, p)).toBe('red');
    expect(shiftTier(99000, p)).toBe('red');
  });

  it('moves the colours when the stages move', () => {
    const low = shiftPoints({ start: 3000, stage1: 3500, stage2: 4000 }, 8000);
    expect(shiftTier(3600, low)).toBe('amber');
    const high = shiftPoints({ start: 6000, stage1: 6800, stage2: 7400 }, 8000);
    expect(shiftTier(3600, high)).toBe('off');
  });

  it('fills from start to stage two, not to the redline', () => {
    /* The bar is advice about shifting; the redline is a limit.
     * Conflating them was the original bug, so the fill must reach
     * 1 at stage two regardless of where the redline sits. */
    const p = shiftPoints({ start: 5000, stage1: 6000, stage2: 7000 }, 11000);
    expect(shiftFill(5000, p)).toBe(0);
    expect(shiftFill(6000, p)).toBeCloseTo(0.5);
    expect(shiftFill(7000, p)).toBe(1);
    expect(shiftFill(10000, p)).toBe(1);
  });

  it('takes no redline argument at all', () => {
    // Stated as a test so that passing one becomes a visible decision.
    expect(shiftTier.length).toBe(2);
    expect(shiftFill.length).toBe(2);
  });

  it('defaults are ordered and inside an 8000 dial', () => {
    expect(SHIFT_DEFAULTS.start).toBeLessThan(SHIFT_DEFAULTS.stage1);
    expect(SHIFT_DEFAULTS.stage1).toBeLessThan(SHIFT_DEFAULTS.stage2);
    expect(SHIFT_DEFAULTS.stage2).toBeLessThanOrEqual(TACH_DEFAULT_MAX);
  });
});

describe('the three do not touch each other', () => {
  it('changing the scale leaves the shift points where they were', () => {
    const a = shiftPoints({ start: 5500, stage1: 6500, stage2: 7000 }, 8000);
    const b = shiftPoints({ start: 5500, stage1: 6500, stage2: 7000 }, 11000);
    expect(b).toEqual(a);
  });

  it('changing the redline leaves the shift points where they were', () => {
    /* There is no redline argument to pass, which is the assertion.
     *
     * Function.length is the wrong instrument for it and this test
     * first used it: the count stops at the first defaulted parameter,
     * so shiftPoints(stored = {}, maxRpm) reports 0 rather than 2.
     * Reading the source says what is actually meant. */
    const src = fs.readFileSync(
      path.join(__dirname, '..', 'tachScale.js'), 'utf8',
    );
    const body = src.match(/export function shiftPoints[\s\S]*?\n}/);
    expect(body).not.toBeNull();
    expect(body[0]).not.toMatch(/redline/i);

    const p = shiftPoints({ start: 5500, stage1: 6500, stage2: 7000 }, 8000);
    expect(p.stage2).toBe(7000);
  });

  it('a shift point above the redline is allowed', () => {
    // You can legitimately want the last lamp past the red band.
    const p = shiftPoints({ start: 6000, stage1: 7000, stage2: 7800 }, 8000);
    expect(p.stage2).toBeGreaterThan(redlineStart(7000, 8000));
  });

  it('every reachable scale can hold the default points', () => {
    const all = [];
    for (let m = TACH_MIN; m <= TACH_MAX; m += TACH_STEP) all.push(m);
    for (const max of all) {
      const p = shiftPoints({}, max);
      expect(p.start).toBeLessThan(p.stage1);
      expect(p.stage1).toBeLessThan(p.stage2);
      expect(p.stage2).toBeLessThanOrEqual(max);
      expect(redlineStart(undefined, max)).toBeLessThan(max);
    }
  });
});
