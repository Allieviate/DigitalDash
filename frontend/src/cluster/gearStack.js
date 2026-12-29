/**
 * How many forward gears the transmission has, and what follows from it.
 *
 * ## Why this is a setting and not a detection
 *
 * The owner asked for it directly - "some people might do six, some
 * people might do five" - and considered having the dash work it out
 * from the ratios before rejecting that. The rejection is right, and
 * worth recording: a gearbox is a fact about the car that the owner
 * knows and the dash does not, and a detector would be guessing from
 * exactly the data that is already suspect here.
 *
 * ## What was hardcoded
 *
 * Both clusters assumed six. Track's strip was built from a literal
 * [-1, 0, 1, 2, 3, 4, 5, 6], so a five-speed car carried a phantom
 * sixth slot that nothing could ever reach. The Default Layout's
 * readout had `if (g === 6) return ' '` as its top-of-stack test, so
 * standing in fifth in a five-speed it offered a sixth gear as the
 * next one up.
 *
 * ## What this can and cannot catch
 *
 * KPro does not sense forward gears. It calculates them from the
 * rpm/speed ratio against a table configured in KManager, so until
 * that table matches the gearbox in the car the gear reported can be
 * wrong. Only neutral and reverse are measured, by real switches.
 *
 * Worth being accurate about the hardware, because an earlier version
 * of this comment was not: there is no KPro in FRAN yet. The ECU in
 * hand is a STOCK RSX ECU with no KPro board, and a KPro is a ~$700
 * purchase that has not been made. The ECU came from an RSX; it is
 * not a KPro that came from an RSX. Everything above describes how
 * this will behave once one is fitted.
 *
 * A gear ABOVE the count is provably impossible and this rejects it.
 * A wrong gear within range is indistinguishable from a right one and
 * this does nothing about it. Worth being blunt about rather than
 * letting the setting imply the gear readout is now trustworthy: it
 * catches the detectable subset, which is the ratio table being wrong
 * at the top of the box, and nothing else.
 */

/* Four is here for a car keeping the original automatic - FRAN's own
   Prindle read P R N D4 D3 2 - not as padding. Seven and up exist but
   not behind a K-series, and an option nobody can use is clutter. */
export const GEAR_COUNT_OPTIONS = [4, 5, 6];

/* Six, because that is what both clusters already assumed. A default
   that changed the dash for anyone who had not chosen yet would be a
   setting arriving as a regression. */
export const GEAR_COUNT_DEFAULT = 6;

const clampCount = (count) => {
  const n = Math.trunc(Number(count));
  if (!Number.isFinite(n)) return GEAR_COUNT_DEFAULT;
  return Math.min(Math.max(n, GEAR_COUNT_OPTIONS[0]), GEAR_COUNT_OPTIONS[GEAR_COUNT_OPTIONS.length - 1]);
};

/**
 * The slots a gear strip draws, in order: reverse, neutral, then the
 * forward gears.
 *
 * Dash convention, matching VehicleSignals: -1 reverse, 0 neutral,
 * 1..n forward.
 */
export function gearSlots(count) {
  const n = clampCount(count);
  return [-1, 0, ...Array.from({ length: n }, (_, i) => i + 1)];
}

/**
 * Whether a reported gear is one this transmission actually has.
 *
 * Not the same question as whether it is correct - see the note above.
 * This rejects only what is impossible.
 */
export function gearPlausible(gear, count) {
  /* A number, not something that converts to one. The store coerces
     every signal through numeric() before it gets here, so a string
     arriving means the shape changed upstream - and Number('3') being
     a perfectly good 3 is exactly how that would go unnoticed. The
     first version of this used Number() and a test caught it. */
  if (typeof gear !== 'number' || !Number.isInteger(gear)) return false;
  return gear >= -1 && gear <= clampCount(count);
}

/**
 * The three glyphs the Default Layout's readout shows: the gear below,
 * the gear engaged, and the gear above.
 *
 * A blank rather than a number where there is nothing there. Below
 * reverse and above top gear, the stack simply ends - drawing a
 * number would claim a gear the box does not have, which is the same
 * mistake as the hardcoded six.
 *
 * Returns dashes for an implausible gear rather than rendering it. A
 * readout that says nothing is better than one that says 6 to a
 * driver holding a five-speed shifter.
 */
export function gearLabels(gear, count) {
  const n = clampCount(count);
  if (!gearPlausible(gear, n)) return { prev: ' ', current: '--', next: ' ', known: false };

  const g = gear;
  const name = (x) => {
    if (x === -1) return 'R';
    if (x === 0) return 'N';
    if (x < -1 || x > n) return ' ';
    return String(x);
  };

  return {
    prev: name(g - 1),
    current: name(g),
    next: name(g + 1),
    known: true,
  };
}
