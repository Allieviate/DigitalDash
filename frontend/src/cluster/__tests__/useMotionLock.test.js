import {
  isMotionLocked,
  motionLockReason,
  MOVING_ABOVE_MPH,
} from '../useMotionLock';

// Shorthand: has CAN ever been live this session?
const BENCH = false;
const IN_A_CAR = true;

describe('motion lockout', () => {
  test('stopped is not locked', () => {
    expect(isMotionLocked(0, IN_A_CAR)).toBe(false);
  });

  test('driving is locked', () => {
    expect(isMotionLocked(45, IN_A_CAR)).toBe(true);
  });

  test('a parked car that reads a fraction of a mph is not locked', () => {
    // A speed signal jitters and a car on a slope can read above zero.
    // A lockout that flickers while stationary is worse than one that
    // is slightly generous, so the threshold is not zero.
    expect(isMotionLocked(1.5, IN_A_CAR)).toBe(false);
    expect(isMotionLocked(MOVING_ABOVE_MPH, IN_A_CAR)).toBe(false);
    expect(isMotionLocked(MOVING_ABOVE_MPH + 0.1, IN_A_CAR)).toBe(true);
  });

  test('a bench reporting road speed does not lock', () => {
    // The regression. The simulator sweeps speed up past 100mph to
    // exercise the gauges, and an earlier version read that as a car
    // doing 100 - locking the dash out of its own settings on a desk,
    // permanently, with no way back but the address bar.
    //
    // A simulated number is not a moving car. No CAN has ever latched,
    // so there is no car at all.
    expect(isMotionLocked(45, BENCH)).toBe(false);
    expect(isMotionLocked(105, BENCH)).toBe(false);
    expect(motionLockReason(105, BENCH)).toBeNull();
  });

  describe('when speed is unknown', () => {
    test('on a bench it stays unlocked', () => {
      // No ECU has ever spoken, so there is no car to be moving. Locking
      // here would brick the dash out of its own settings on a desk.
      expect(isMotionLocked(undefined, BENCH)).toBe(false);
      expect(isMotionLocked(NaN, BENCH)).toBe(false);
      expect(isMotionLocked(null, BENCH)).toBe(false);
    });

    test('in a car it locks', () => {
      // CAN has latched, so the car is real, and speed going away is a
      // fault rather than a bench. "I cannot tell if we are stopped"
      // has to read as "assume we are moving".
      expect(isMotionLocked(undefined, IN_A_CAR)).toBe(true);
      expect(isMotionLocked(NaN, IN_A_CAR)).toBe(true);
    });
  });

  describe('reason', () => {
    test('is null when nothing is locked', () => {
      expect(motionLockReason(0, IN_A_CAR)).toBeNull();
      expect(motionLockReason(undefined, BENCH)).toBeNull();
    });

    test('distinguishes moving from a lost speed signal', () => {
      // "Not while driving" is the wrong thing to say when the real
      // reason is that the speed reading went away.
      expect(motionLockReason(45, IN_A_CAR)).toBe('moving');
      expect(motionLockReason(undefined, IN_A_CAR)).toBe('speed-unknown');
    });
  });
});
