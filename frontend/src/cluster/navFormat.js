/*
 * Turning what the phone sends into what the arrow shows.
 *
 * Pure functions, separately tested, because both of them have a way
 * of being wrong that looks completely fine on screen: an arrow
 * pointing the wrong way, or a distance off by a factor of three. The
 * cluster cannot tell either of those from correct output, so the
 * tests have to.
 */

/* Maneuver x direction -> arrow.
 *
 * Android Auto sends the turn and the side it goes as two separate
 * fields, so this is a pair lookup rather than the flat list of
 * fifty-odd maneuvers that the Android Automotive cluster API uses.
 * Those are different protocols. */
const SIDED = {
  slight_turn: ['slight_left', 'slight_right'],
  turn: ['turn_left', 'turn_right'],
  sharp_turn: ['sharp_left', 'sharp_right'],
  u_turn: ['uturn_left', 'uturn_right'],
  on_ramp: ['merge_left', 'merge_right'],
  off_ramp: ['keep_left', 'keep_right'],
  fork: ['keep_left', 'keep_right'],
  merge: ['merge_left', 'merge_right'],
};

const SIDELESS = {
  depart: 'straight',
  name_change: 'straight',
  straight: 'straight',
  roundabout_enter: 'roundabout',
  roundabout_exit: 'roundabout',
  roundabout_enter_and_exit: 'roundabout',
  ferry_boat: 'ferry',
  ferry_train: 'ferry',
  destination: 'destination',
};

/**
 * Which arrow to draw, or null for none.
 *
 * Null is a real answer here and is used freely. A maneuver that
 * needs a side and did not come with one gets no arrow at all: the
 * street name and the distance are still true and still shown, and
 * an arrow is the one part that cannot be hedged. Guessing a side is
 * the worst failure this code has available to it - telling someone
 * to turn left across traffic when the turn was right - and it is
 * strictly worse than drawing nothing, because the driver has no way
 * to tell a guess from a reading.
 */
export const arrowFor = (maneuver, direction) => {
  if (!maneuver) return null;
  if (SIDELESS[maneuver]) return SIDELESS[maneuver];
  const pair = SIDED[maneuver];
  if (!pair) return null;
  if (direction === 'left') return pair[0];
  if (direction === 'right') return pair[1];
  return null;
};

const M_PER_FOOT = 0.3048;
const M_PER_YARD = 0.9144;
const M_PER_MILE = 1609.344;

const round10 = (n) => Math.round(n / 10) * 10;

/**
 * Distance to the turn, as text plus its unit.
 *
 * The phone sends metres always, and separately says which unit it
 * would like them shown in - that second part is a display
 * preference, and following it is how the dash agrees with the phone
 * screen rather than contradicting it two feet away.
 *
 * Returns null when there is nothing to say, so the caller renders
 * nothing rather than a zero.
 */
export const formatDistance = (meters, unit) => {
  if (!Number.isFinite(meters) || meters < 0) return null;

  switch (unit) {
    case 'meters':
      return { value: String(round10(meters)), unit: 'm' };
    case 'kilometers':
      return { value: String(Math.round(meters / 1000)), unit: 'km' };
    case 'kilometers_partial':
      return { value: (meters / 1000).toFixed(1), unit: 'km' };
    case 'yards':
      return { value: String(round10(meters / M_PER_YARD)), unit: 'yd' };
    case 'miles':
      return { value: String(Math.round(meters / M_PER_MILE)), unit: 'mi' };
    case 'miles_partial':
      return { value: (meters / M_PER_MILE).toFixed(1), unit: 'mi' };
    case 'feet':
      return { value: String(round10(meters / M_PER_FOOT)), unit: 'ft' };
    default:
      // No unit preference, or one this build does not know. The car
      // is in Arizona, so imperial, with the handover at a tenth of a
      // mile the way Maps does it. Stated rather than derived - if
      // this dash ever leaves the country, this is the line to change.
      if (meters >= M_PER_MILE / 10) {
        const mi = meters / M_PER_MILE;
        return { value: mi < 10 ? mi.toFixed(1) : String(Math.round(mi)), unit: 'mi' };
      }
      return { value: String(round10(meters / M_PER_FOOT)), unit: 'ft' };
  }
};

export default { arrowFor, formatDistance };
