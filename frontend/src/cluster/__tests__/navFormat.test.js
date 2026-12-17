import { arrowFor, formatDistance } from '../navFormat';
import { ARROWS } from '../arrows';

describe('arrowFor', () => {
  it('maps the sided maneuvers to the right side', () => {
    expect(arrowFor('turn', 'left')).toBe('turn_left');
    expect(arrowFor('turn', 'right')).toBe('turn_right');
    expect(arrowFor('slight_turn', 'left')).toBe('slight_left');
    expect(arrowFor('sharp_turn', 'right')).toBe('sharp_right');
    expect(arrowFor('u_turn', 'left')).toBe('uturn_left');
    expect(arrowFor('fork', 'right')).toBe('keep_right');
    expect(arrowFor('off_ramp', 'left')).toBe('keep_left');
    expect(arrowFor('merge', 'right')).toBe('merge_right');
  });

  it('never returns the opposite side', () => {
    // The failure that matters. Walk every sided maneuver and assert
    // left never yields a _right arrow and vice versa.
    const sided = ['slight_turn', 'turn', 'sharp_turn', 'u_turn',
      'on_ramp', 'off_ramp', 'fork', 'merge'];
    sided.forEach((m) => {
      expect(arrowFor(m, 'left')).toMatch(/_left$/);
      expect(arrowFor(m, 'right')).toMatch(/_right$/);
    });
  });

  it('draws no arrow when the side is missing', () => {
    // Guessing is worse than silence: the driver cannot tell a guess
    // from a reading.
    expect(arrowFor('turn', 'unknown')).toBeNull();
    expect(arrowFor('turn', 'unspecified')).toBeNull();
    expect(arrowFor('merge', undefined)).toBeNull();
  });

  it('ignores the side on maneuvers that do not have one', () => {
    expect(arrowFor('destination', 'unknown')).toBe('destination');
    expect(arrowFor('straight', 'left')).toBe('straight');
    expect(arrowFor('roundabout_enter', 'unspecified')).toBe('roundabout');
    expect(arrowFor('ferry_boat', 'unknown')).toBe('ferry');
  });

  it('draws no arrow for an unknown maneuver', () => {
    expect(arrowFor('unknown', 'left')).toBeNull();
    expect(arrowFor('something_new_in_the_protocol', 'left')).toBeNull();
    expect(arrowFor(null, 'left')).toBeNull();
  });

  it('only ever names an arrow that exists', () => {
    const maneuvers = ['slight_turn', 'turn', 'sharp_turn', 'u_turn', 'on_ramp',
      'off_ramp', 'fork', 'merge', 'depart', 'name_change', 'straight',
      'roundabout_enter', 'roundabout_exit', 'roundabout_enter_and_exit',
      'ferry_boat', 'ferry_train', 'destination', 'unknown'];
    const directions = ['left', 'right', 'unknown', 'unspecified'];
    maneuvers.forEach((m) => directions.forEach((d) => {
      const arrow = arrowFor(m, d);
      if (arrow !== null) expect(ARROWS[arrow]).toBeDefined();
    }));
  });
});

describe('formatDistance', () => {
  it('converts to the unit the phone asked for', () => {
    // 152.4m is exactly 500ft, 0.0947 miles.
    expect(formatDistance(152.4, 'feet')).toEqual({ value: '500', unit: 'ft' });
    expect(formatDistance(1609.344, 'miles')).toEqual({ value: '1', unit: 'mi' });
    expect(formatDistance(804.672, 'miles_partial')).toEqual({ value: '0.5', unit: 'mi' });
    expect(formatDistance(1000, 'kilometers')).toEqual({ value: '1', unit: 'km' });
    expect(formatDistance(1500, 'kilometers_partial')).toEqual({ value: '1.5', unit: 'km' });
    expect(formatDistance(91.44, 'yards')).toEqual({ value: '100', unit: 'yd' });
    expect(formatDistance(250, 'meters')).toEqual({ value: '250', unit: 'm' });
  });

  it('rounds short distances to something a driver can read', () => {
    // Not "497 ft" - nobody reads three significant figures at speed.
    expect(formatDistance(151, 'feet').value).toBe('500');
  });

  it('falls back to imperial when the phone states no preference', () => {
    expect(formatDistance(30, 'unknown')).toEqual({ value: '100', unit: 'ft' });
    expect(formatDistance(30, null)).toEqual({ value: '100', unit: 'ft' });
    expect(formatDistance(3218.7, 'unknown')).toEqual({ value: '2.0', unit: 'mi' });
  });

  it('switches from feet to miles at a tenth of a mile', () => {
    const justUnder = formatDistance(M_TENTH - 1, 'unknown');
    const justOver = formatDistance(M_TENTH + 1, 'unknown');
    expect(justUnder.unit).toBe('ft');
    expect(justOver.unit).toBe('mi');
  });

  it('drops the decimal on long distances', () => {
    expect(formatDistance(1609.344 * 25, 'unknown')).toEqual({ value: '25', unit: 'mi' });
  });

  it('returns null rather than a zero when there is nothing to say', () => {
    expect(formatDistance(null, 'feet')).toBeNull();
    expect(formatDistance(undefined, 'feet')).toBeNull();
    expect(formatDistance(NaN, 'feet')).toBeNull();
    expect(formatDistance(-1, 'feet')).toBeNull();
  });

  it('shows zero as zero, which is not nothing', () => {
    // At the turn. Distinct from "no distance known".
    expect(formatDistance(0, 'feet')).toEqual({ value: '0', unit: 'ft' });
  });
});

const M_TENTH = 1609.344 / 10;
