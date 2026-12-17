import { useVehicleSignal, useSourceStatus } from '../contexts/VehicleDataContext';

/**
 * Whether the car is moving, for the purpose of locking things out.
 *
 * Changing cluster or opening the editor takes your eyes off the road
 * for as long as it takes to read a list. That is fine stopped and not
 * fine at 60, so both are blocked while moving. This is the rule that
 * was agreed for the editor and sim switching and never built.
 *
 * The threshold is deliberately not zero. A speed signal jitters, a
 * parked car on a slope can read a fraction of a mile an hour, and a
 * lockout that flickers on and off while stationary is worse than one
 * that is slightly generous.
 */
export const MOVING_ABOVE_MPH = 3;

/**
 * The interesting case is not "moving" or "stopped". It is **unknown**.
 *
 * If there is no speed reading, the honest answer to "are we stopped?"
 * is "I cannot tell", and the safe reading of that in a car is "assume
 * we are moving". That is the same reasoning as a dark TPMS lamp
 * meaning no information rather than tyres fine.
 *
 * But applied flatly it would brick the dash on a bench: no ECU, no
 * speed, locked out of your own settings forever. So the latch decides.
 * If CAN has never been live this session there is no car to be moving -
 * it is a desk, and the lockout stands down. Once CAN has latched, the
 * car is real, and losing speed from that point is a fault rather than
 * a bench, so it locks.
 */
export const isMotionLocked = (speedMph, canSeen) => {
  // The latch gates everything, and it has to come first.
  //
  // An earlier version tested the speed reading first and only fell
  // back to the latch when speed was missing. That locked the dash on
  // a bench, because the simulator reports a plausible road speed -
  // sweeping to 100mph - and a simulated number is not a moving car.
  // It was caught by driving the built app rather than by the unit
  // tests, which had no case for "a bench reporting 45".
  if (!canSeen) return false;

  if (Number.isFinite(speedMph)) return speedMph > MOVING_ABOVE_MPH;
  return true;
};

/**
 * Why the lockout is on, for telling the person something useful.
 *
 * "Not while driving" is wrong and confusing when the real reason is a
 * speed signal that dropped out.
 */
export const motionLockReason = (speedMph, canSeen) => {
  if (!isMotionLocked(speedMph, canSeen)) return null;
  if (Number.isFinite(speedMph)) return 'moving';
  return 'speed-unknown';
};

export const useMotionLock = () => {
  const speedMph = useVehicleSignal('speed_mph');
  const sourceStatus = useSourceStatus();
  const canSeen = Boolean(sourceStatus?.source?.can_seen);

  return {
    locked: isMotionLocked(speedMph, canSeen),
    reason: motionLockReason(speedMph, canSeen),
  };
};

export default useMotionLock;
