/**
 * Is a signal actually arriving?
 *
 * One definition, shared, because this judgement now governs two
 * different things - whether the ECU panel may print an all-clear, and
 * whether a hardware-dependent setting is usable - and two copies of a
 * rule drift apart. The coolant thresholds had already proved that:
 * two screens warning at 90C and 102C for the same signal.
 *
 * Deliberately stricter than useSignalIsAvailable, which folds UNKNOWN
 * in with LIVE. That fold is right for a telltale, which should not
 * flicker while a poll is in flight, and wrong wherever the answer is
 * a claim rather than a pixel: "no fault" and "this setting works" are
 * both claims, and neither should be made before anything has been
 * heard.
 *
 * SIMULATED counts. The simulator exists so the dash can be proved on
 * a bench, and a bench full of greyed-out controls proves nothing.
 * Callers that must distinguish real from simulated check that
 * separately - the ECU panel does, and says so on screen.
 */

import { AVAILABILITY } from '../contexts/VehicleDataContext';

export function isReceiving(availability) {
  return availability === AVAILABILITY.LIVE
    || availability === AVAILABILITY.SIMULATED;
}

/** Whether a toggle should render as on. */
export function controlIsLit(enabled, unavailable) {
  // An unavailable control must never read as on, even when a previous
  // session saved it that way - it would be claiming to do something
  // it cannot.
  return Boolean(enabled) && !unavailable;
}
