/**
 * The tachometer's scale, its redline, and the shift lights - as three
 * independent things.
 *
 * They were one tangled thing, and every symptom the owner reported
 * traces to that:
 *
 *   - CRESCENT.maxRpm was a hardcoded 8000 while `redline` was a
 *     setting defaulting to 8500. redlineFromCell(8500) asks for cell
 *     85 of 80, so it clamped to the top and every redline at or above
 *     8000 drew identically. The control worked in the bottom half of
 *     its range and was dead in the top half.
 *
 *   - `redline` did double duty: the top of the shift bar's fill range
 *     AND the start of the crescent's red band. One number moving two
 *     unrelated things is what "they run in conjunction" meant.
 *
 *   - `yellow_shift` was passed as the bar's fromRpm, so "stage one"
 *     set where the bar STARTS rather than where it turns amber.
 *
 *   - `red_shift` was read by the Default Layout and by the settings
 *     control, and never by the Track cluster. Stage two did nothing
 *     on the cluster in the car.
 *
 *   - the bar's colours were positional - green for the outer three
 *     pairs, amber for the next two, red beyond - so neither stage
 *     threshold chose a colour at all.
 *
 * So: a scale that says how far the dial counts, a redline that is a
 * RANGE from a start point to the top of that scale, and shift lights
 * with their own start and two stages that genuinely drive colour. The
 * shift bar does not read the redline. On a real car you often shift
 * before it, and tying them together was the original mistake.
 */

/**
 * What the dial can count to: 7000 to 12000, in steps of 500.
 *
 * It was four fixed choices, snapped, on the reasoning that every
 * numeral had to land on the arc. That reasoning was wrong, and it was
 * wrong because the numerals were positioned by INDEX rather than by
 * rpm - see tachNumerals. Fixing that makes a half-step scale draw
 * correctly, so the choice can be continuous.
 *
 * 500 rather than 100: numerals are drawn every 1000, and a maximum
 * like 8347 leaves a sliver of unlabelled arc that reads as a mistake
 * rather than a setting. 8500 leaves a clean half-interval, which is
 * what most factory tachometers do anyway - the scale running a little
 * past the last numeral is normal.
 */
export const TACH_MIN = 7000;
export const TACH_MAX = 12000;
export const TACH_STEP = 500;

export const TACH_DEFAULT_MAX = 8000;



/* A K24A2 runs out of breath around 7000, which is where the stock
 * redline sits, so these are defaults for THIS engine rather than
 * round numbers. All of them are settings; none is load-bearing. */
export const REDLINE_DEFAULT_START = 7000;
export const SHIFT_DEFAULTS = { start: 5500, stage1: 6500, stage2: 7000 };

/** Smallest gap between two adjacent points, so none can sit on top of another. */
export const MIN_GAP = 100;

/**
 * A stored setting as a number, or the fallback.
 *
 * Deliberately NOT `Number(value)` with a finite check, which is what
 * this was first written as. Number(null) is 0, and so are Number('')
 * and Number(false) - all finite, so every one of them sailed through
 * as a legitimate zero instead of falling back. A settings blob really
 * does contain nulls: the mount tests plant `brightness: null` because
 * that is what a half-written blob from a power cut looks like.
 *
 * Numeric strings are accepted, because a text input hands back a
 * string and refusing it would be a different kind of wrong.
 */
const num = (value, fallback) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The dial's maximum: clamped into range and snapped to the step.
 *
 * Snapping here rather than trusting the control means a value typed
 * into the editable field, or carried over from an older build, lands
 * somewhere the dial can actually draw.
 */
export function tachMax(stored) {
  const n = num(stored, NaN);
  if (!Number.isFinite(n)) return TACH_DEFAULT_MAX;
  const snapped = Math.round(n / TACH_STEP) * TACH_STEP;
  return clamp(snapped, TACH_MIN, TACH_MAX);
}

/**
 * The numerals on the dial, with where each one sits.
 *
 * `floor`, not `round`. With a 500 step, round(8500 / 1000) is 9 - so
 * the dial would print a numeral 9 on a scale that stops at 8500, and
 * print it at the very end of the arc as though the arc meant 9000.
 *
 * And the position is the rpm fraction, not n/top. Those two agree
 * only when the maximum is a whole multiple of 1000, which is exactly
 * the assumption that made the fixed choices look necessary. At 8500
 * the numeral 8 belongs at 94.1% of the arc, not at 100%.
 *
 * The unlabelled remainder past the last numeral is deliberate and is
 * what a factory tachometer looks like.
 */
export function tachNumerals(maxRpm) {
  const max = tachMax(maxRpm);
  const top = Math.floor(max / 1000);
  return Array.from({ length: top + 1 }, (_, n) => ({
    n,
    frac: (n * 1000) / max,
  }));
}

/** Fraction along the dial for an rpm. 0 at rest, 1 at the top. */
export function tachFraction(rpm, maxRpm) {
  const max = tachMax(maxRpm);
  return clamp((num(rpm, 0) || 0) / max, 0, 1);
}

/**
 * Where the red band starts, as a fraction of the dial.
 *
 * Defined against the scale rather than against a fixed 8000, which is
 * what removes the clamp: a redline cannot be "past the end" when the
 * end is the thing it is measured against.
 */
export function redlineStart(stored, maxRpm) {
  const max = tachMax(maxRpm);
  /* Below 1000 the whole dial is red, which is never what anyone
   * means; at max there is no band at all. Both ends are kept
   * reachable but not nonsensical. */
  return clamp(num(stored, REDLINE_DEFAULT_START), 1000, max - MIN_GAP);
}

export function redlineFraction(stored, maxRpm) {
  return redlineStart(stored, maxRpm) / tachMax(maxRpm);
}

/** True when a numeral sits at or past the redline, so it draws red. */
export function numeralIsRedline(n, stored, maxRpm) {
  return n * 1000 >= redlineStart(stored, maxRpm);
}

/**
 * The three shift points, ordered and inside the scale.
 *
 * Ordering is enforced by pushing neighbours rather than by refusing
 * the edit. Raise stage one above stage two and stage two moves up to
 * meet it. That is how tuning software behaves, and it is the
 * difference between a control that cooperates and the one the owner
 * described as having to be fought into position.
 *
 * `start` is where the bar begins filling. stage1 is where it turns
 * amber, stage2 where it turns red. None of them is the redline.
 */
export function shiftPoints(stored = {}, maxRpm) {
  const max = tachMax(maxRpm);
  const ceiling = max;

  let start = clamp(num(stored.start, SHIFT_DEFAULTS.start), 0, ceiling - 2 * MIN_GAP);
  let stage1 = clamp(num(stored.stage1, SHIFT_DEFAULTS.stage1), start + MIN_GAP, ceiling - MIN_GAP);
  let stage2 = clamp(num(stored.stage2, SHIFT_DEFAULTS.stage2), stage1 + MIN_GAP, ceiling);

  return { start, stage1, stage2 };
}

/**
 * What colour the bar is at this rpm.
 *
 * By rpm, not by lamp position. The old version coloured lamps by
 * where they sat in the row, so the stage settings chose nothing.
 */
export function shiftTier(rpm, points) {
  const r = num(rpm, 0) || 0;
  if (r >= points.stage2) return 'red';
  if (r >= points.stage1) return 'amber';
  if (r >= points.start) return 'green';
  return 'off';
}

/**
 * How much of the bar is lit, 0 to 1.
 *
 * Fills from `start` to `stage2`, so the bar is full when it turns
 * red. It deliberately does NOT run to the redline: the bar is advice
 * about shifting, and the redline is a limit. Conflating them is the
 * bug this file exists to undo.
 */
export function shiftFill(rpm, points) {
  const span = Math.max(1, points.stage2 - points.start);
  return clamp(((num(rpm, 0) || 0) - points.start) / span, 0, 1);
}

/**
 * How long the bar holds each half of the flash, in milliseconds.
 *
 * Was 70, which the owner reported as "weird flash nonsense" on the
 * car and which measuring confirmed. Traced on a machine holding a
 * steady 59.6fps: 36 half-cycles with a mean of 69.4ms and a SPREAD
 * OF 33ms. A 70ms period is 4.2 frames at 60Hz, so it lands on four
 * frames or five - 67ms or 83ms - in a repeating beat. Each half of
 * the blink varies by nearly half its own length, which reads as a
 * stutter rather than a blink. The Pi does not hold 60fps with this
 * dash, so it is worse in the car than it was on the bench.
 *
 * 200ms is not merely slower, it is frame-ALIGNED, and that is the
 * part that actually fixes it. A period divides evenly into the frame
 * interval when 200 / (1000/fps) is a whole number - that is fps/5,
 * so ANY frame rate that is a multiple of 5 lands exactly: 60, 45, 30,
 * 25, 20, 15. The Pi can sit anywhere in that range and the blink
 * stays even.
 *
 * 70ms needs 7*fps/100 to be whole, which happens at 100fps and
 * essentially nowhere else. It was never going to be even at any
 * frame rate this dash runs at.
 *
 * Measured after the change, same machine, same method: ten complete
 * half-cycles of 200ms each, spread 1ms. Before: 23ms spread on a
 * 70ms mean.
 *
 * It is also the right rate for the thing being flashed. At the
 * redline every cell is lit, so this is a bar most of the dash wide
 * going full red to dim and back. 7Hz on an area that size is a
 * strobe, and it sits in the 3-30Hz band that accessibility guidance
 * treats as a seizure risk for large saturated areas. 2.5Hz reads as
 * a deliberate warning pulse.
 *
 * If it wants to be faster, this is the number - but keep it well
 * above about 120ms or the beat comes back.
 */
export const SHIFT_FLASH_MS = 200;

/** The dim half of the flash. 1 is the lit half. */
export const SHIFT_FLASH_DIM = 0.3;

/**
 * Opacity of the whole shift bar at a given moment.
 *
 * Pure, and taking the clock as an argument, for two reasons. It is
 * the only way to test a flash without waiting for one - a test that
 * sleeps 70ms to watch an interval is slow and flaky, and the one on
 * the Default Layout had to fake timers to get at it. And it lets the
 * caller drive this from the frame it is already painting instead of
 * standing up a second timer: the Default Layout runs setState inside
 * a 70ms setInterval, re-rendering its subtree fourteen times a
 * second to change one number.
 *
 * `atRedline` is the caller's decision, not this function's, because
 * the two clusters reach it differently - one has rpm in state, the
 * other reads it from a ref mid-frame - and because a reading that is
 * unavailable is not a reading below the redline. A gauge with no
 * signal must not flash.
 */
export function shiftFlashOpacity(nowMs, atRedline) {
  if (!atRedline) return 1;
  const phase = Math.floor(num(nowMs, 0) / SHIFT_FLASH_MS);
  return phase % 2 === 0 ? 1 : SHIFT_FLASH_DIM;
}

/**
 * Fill colour for one shift lamp.
 *
 * `classic` is the Style setting from Settings > Vehicle Parameters:
 * one orange-red for every lit lamp, against the green-amber-red
 * progression. It governs colour only - which lamps are lit is the
 * stage thresholds' business, and conflating the two would make the
 * style control quietly change where the lamps come on.
 *
 * Shared by both clusters so neither can drift on what the setting
 * means. Track read none of this until #190 and tiered its lamps
 * regardless, while the stored default said classic.
 */
export function shiftCellFill(isLit, tier, classic, colors) {
  if (!isLit) return colors.unlit;
  if (classic) return colors.classic;
  if (tier === 'green') return colors.green;
  if (tier === 'amber') return colors.amber;
  return colors.red;
}
