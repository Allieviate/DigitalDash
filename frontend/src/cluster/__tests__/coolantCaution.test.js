/*
 * The amber sliver before the coolant red.
 *
 * This reverses a documented decision - there was deliberately no
 * amber lead-in - so the reasons it is safe to reverse are asserted
 * here rather than left in a comment.
 */
import fs from 'fs';
import path from 'path';
import {
  COOLANT_CAUTION_C, COOLANT_WARN_C, COOLANT_WARM_C,
  COOLANT_GAUGE_MIN_C, COOLANT_GAUGE_MAX_C,
} from '../markerState';

const GAUGES = fs.readFileSync(
  path.join(__dirname, '..', '..', 'components', 'hmi', 'InfoGauges.jsx'), 'utf8');

describe('the coolant caution point', () => {
  it('is 105C, which is 221F', () => {
    expect(COOLANT_CAUTION_C).toBe(105);
    expect(COOLANT_CAUTION_C * 9 / 5 + 32).toBe(221);
  });

  /* The name collision this nearly became. COOLANT_WARM_C was
     already taken, at 80, for the point where the cold blue has
     finished fading - the opposite end of the same gauge. Reusing
     "warm" would have been two unrelated facts under one word. */
  it('is not COOLANT_WARM_C, which means something else entirely', () => {
    expect(COOLANT_WARM_C).toBe(80);
    expect(COOLANT_CAUTION_C).not.toBe(COOLANT_WARM_C);
  });

  it('sits between the cold fade ending and the overheat point', () => {
    expect(COOLANT_CAUTION_C).toBeGreaterThan(COOLANT_WARM_C);
    expect(COOLANT_CAUTION_C).toBeLessThan(COOLANT_WARN_C);
  });

  /* "I wouldn't make that band too big though. Just make it like one
     little line for orange." The round gauge has 13 marks over the
     scale, so one mark is 6.67C. A band wider than a mark stops
     reading as a line and starts reading as a zone. */
  it('is narrower than one mark on the dial', () => {
    const ROUND_MARKS = 13;
    const perMark = (COOLANT_GAUGE_MAX_C - COOLANT_GAUGE_MIN_C) / (ROUND_MARKS - 1);
    const band = COOLANT_WARN_C - COOLANT_CAUTION_C;
    expect(band).toBe(5);
    expect(band).toBeLessThan(perMark);
  });

  /* Leaves room above normal running. A K24's fan holds it under
     about 100 in traffic, and this car lives somewhere hot. */
  it('leaves at least 5C of headroom above 100', () => {
    expect(COOLANT_CAUTION_C).toBeGreaterThanOrEqual(105);
  });
});

describe('what the amber does not touch', () => {
  /* The whole argument for having no amber was that a second
     threshold is a second thing to drift out of step with the
     backend. That is answered by the amber raising no lamp: it has
     no counterpart in signals.py, so there is nothing to drift
     against. If this constant ever appears there, that argument is
     live again. */
  it('raises no backend signal', () => {
    const py = fs.readFileSync(
      path.join(__dirname, '..', '..', '..', '..', 'backend', 'signals.py'), 'utf8');
    expect(py).not.toMatch(/CAUTION/);
    expect(py).toMatch(/COOLANT_WARN_C/);
  });

  it('red still comes only from the overheat point', () => {
    expect(GAUGES).toMatch(/const hot = coolantMarkerState\(coolantTemp, available\) === 'hot';/);
    expect(GAUGES).toMatch(/danger=\{hot\}/);
  });

  it('the gauge takes its amber from the constant, not from a literal', () => {
    expect(GAUGES).toMatch(/warning=\{coolantTemp >= COOLANT_CAUTION_C\}/);
    expect(GAUGES).not.toMatch(/warning=\{false\}/);
  });
});
