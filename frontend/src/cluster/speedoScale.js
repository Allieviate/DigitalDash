/**
 * How far the speedometer dial counts, and what its numerals read.
 *
 * ## Why this is a setting at all
 *
 * FRAN's factory dial stopped at 130, because that is what a 98hp
 * carburetted A20 could be argued toward. There is a K24A2 in the bay
 * now. The owner's reasoning for raising it is the honesty rule
 * pointed at the furniture: a dial that stops short of what the car
 * can actually do reads as a governor, as if the dash were telling
 * you there is nothing past the end of the scale. 160 is the default
 * because it is also what the TSX used, which is the factory cluster
 * for this engine.
 *
 * ## Why it is stored in mph
 *
 * Canonical units, the same rule the rest of the project follows: the
 * ECU broadcasts speed_mph, so mph is canonical and anything stored in
 * code is canonical. A number stored in display units would mean the
 * dial silently rescaling when someone switched to km/h - the setting
 * would read 160 and mean 160 km/h, which is 99mph, and the car would
 * appear to have grown a governor after all.
 *
 * ## Why the numerals cannot just be the converted values
 *
 * GaugePod spaces its major ticks EVENLY across the sweep and uses
 * the tick values purely as labels. So the values have to be evenly
 * spaced from zero to the dial's top, or the numerals lie about where
 * the needle is. 160mph is 257.5km/h, and a dial reading 0, 32, 64 ...
 * 257 is not a dial anybody would fit to a car.
 *
 * The resolution is to let the dial's top be a round number in
 * whichever unit is being shown, chosen to never understate the mph
 * value it came from. 160mph becomes a 270km/h dial: nine intervals
 * of 30, needle position exact, numerals round, and the top of the
 * scale 4% beyond the mph figure rather than short of it. Rounding
 * DOWN is the one thing this must not do - that is the governor
 * problem again, arrived at by arithmetic.
 */

import { convert } from '../lib/units';

/** The dial tops offered, in mph. All divide cleanly by 20. */
export const SPEEDO_MAX_OPTIONS = [120, 140, 160, 180, 200];

export const SPEEDO_MAX_DEFAULT = 160;

/* Steps a real speedometer's numerals actually go up in. 30 is in
   here for the km/h side, where it is the step that lands closest
   above the converted mph figures without producing a crowded dial. */
const STEPS = [10, 20, 25, 30, 40, 50];

/* How many gaps between numerals reads well on a dial this size.
   Below five the scale is coarse enough that intermediate speeds are
   guesswork; above nine the numerals start colliding at the 56px pod
   the Default Layout draws them in.
 
   Nine is a property of THAT POD, not of speedometers. The '89 face
   draws its speedo 620px across and the real cluster numbers it every
   10 all the way to 160 - sixteen numerals, which is fine at that
   size and impossible at 56px. So the ceiling is a parameter with the
   pod's value as its default, rather than a constant that quietly
   imposes one layout's crowding limit on every other. */
const MIN_INTERVALS = 5;
const MAX_INTERVALS = 9;

/**
 * Choose a dial top and numeral step at or above `target`.
 *
 * Returns the candidate whose top is closest to `target` without
 * going under it. Ties go to MORE intervals - the finer scale.
 *
 * That tie-break was the other way round first, on the reasoning that
 * fewer numerals is less crowded. Printing the dials showed what it
 * actually did: a 200mph dial came out counting in 40s and a 180 in
 * 30s, when 20s fit both exactly. Crowding is already bounded by
 * MAX_INTERVALS, so among tops that fit equally well the finer scale
 * is simply the better instrument - a driver reads a speedo by its
 * numerals, and 0-40-80 makes you interpolate across a third of the
 * sweep.
 */
const roundUpToDial = (target, maxIntervals = MAX_INTERVALS) => {
  let best = null;

  for (const step of STEPS) {
    const intervals = Math.ceil(target / step);
    if (intervals < MIN_INTERVALS || intervals > maxIntervals) continue;
    const top = step * intervals;
    const excess = top - target;
    if (
      best === null
      || excess < best.excess
      || (excess === best.excess && intervals > best.intervals)
    ) {
      best = { top, step, intervals, excess };
    }
  }

  /* Nothing fit - target is either tiny or enormous. Fall back to ten
     even divisions rather than returning null and leaving a caller to
     draw a dial with no scale at all. An ugly dial beats no dial, and
     this is reachable only from a corrupted setting. */
  if (best === null) {
    const top = Math.max(20, Math.ceil(target / 20) * 20);
    return { top, step: top / maxIntervals, intervals: maxIntervals };
  }

  return best;
};

/**
 * The speedometer's scale for a given setting and display unit.
 *
 * `maxMph` is the stored setting, canonical. `unit` is 'mph' or
 * 'kph'. Returns the dial's top and its numerals, both in the display
 * unit, plus the unit itself so a caller cannot pass the scale to one
 * component and the label to another and have them disagree.
 */
export function speedoScale(maxMph, unit = 'mph', maxIntervals = MAX_INTERVALS) {
  const wanted = Number.isFinite(Number(maxMph)) && Number(maxMph) > 0
    ? Number(maxMph)
    : SPEEDO_MAX_DEFAULT;

  /* Both units go through the same snap. Every offered mph option
     divides by 20 and therefore comes back unchanged, so there is no
     special case to write - and an off-list value, from a corrupted
     store or a hand-edited file, gets round numerals instead of a
     dial counting 0, 18.6, 37.1. An earlier draft returned `wanted`
     unsnapped for mph and did exactly that for a stored 130. */
  const target = unit === 'kph' ? convert('speed', wanted, 'kph') : wanted;
  const { top, intervals } = roundUpToDial(target, maxIntervals);
  const step = top / intervals;

  return {
    max: top,
    step,
    ticks: Array.from({ length: intervals + 1 }, (_, i) => step * i),
    unit: unit === 'kph' ? 'kph' : 'mph',
    /* True when the dial's top is the setting itself rather than a
       round number above it. Always true in mph; in km/h it says
       whether the conversion happened to land on a numeral. Exposed
       so the settings screen can show what the dial will actually
       read rather than claiming the stored figure. */
    exact: Math.abs(top - target) < 0.5,
    fromMph: wanted,

    /* Put a canonical mph reading onto this dial.
     *
     * The scale owns the conversion so the call site cannot mismatch
     * it. Handing a km/h dial a raw mph value puts the needle at
     * 62% of where it belongs and nothing about the code looks
     * wrong - a break test proved exactly that slip passes
     * everything, because at a standstill both are zero and the
     * cluster only mounts at a standstill in tests.
     *
     * Returns undefined, not 0, for a reading that is not there:
     * GaugePod treats undefined as "no needle" and would clamp a
     * null to the bottom of the scale, which is a claim. */
    toDial: (mph) => convert('speed', mph, unit === 'kph' ? 'kph' : 'mph') ?? undefined,
  };
}
