import {
  useSignalAvailability, useVehicleSignal, useSourceStatus, AVAILABILITY,
} from '../contexts/VehicleDataContext';
import {
  LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
} from './chrome';
import { ecuLinkState } from './ecuLink';

/* Re-exported so the existing importers and tests keep their path.
 * The function itself moved to ./ecuLink, which imports nothing, so
 * that chrome.jsx can draw the matching label without importing this
 * module and closing a cycle back through LAMP_CATALOGUE. */
export { ecuLinkState };

/**
 * Resolve every lamp in the catalogue to one of four states.
 *
 *   unavailable - nothing reports this. Drawn dark, and it is NOT the
 *                 same as "off": a dark TPMS lamp on a car with no
 *                 TPMS means no information, not tyres fine. The
 *                 difference matters once these become configurable,
 *                 because an unavailable lamp must not be switchable.
 *   off         - a source reports, and it is not complaining.
 *   on          - fault.
 *   sim         - the ECU link lamp only, saying the numbers are made
 *                 up. Amber, because it is not a fault but it must
 *                 never be mistaken for a live car.
 *
 * The ECU link lamp is the one that cannot derive from a signal: it
 * reports whether the ECU is heard at all, and with the link down
 * every other lamp's state is unknown rather than clear.
 */
export const useLampStates = () => {
  const status = useSourceStatus();

  const checkEngine = useVehicleSignal('check_engine');
  const oilWarn = useVehicleSignal('oil_pressure_warning');
  const coolantWarn = useVehicleSignal('high_coolant');
  const volts = useVehicleSignal('battery_voltage');
  const brakeWarn = useVehicleSignal('brake_warning');
  const absWarn = useVehicleSignal('abs_warning');
  const airbagWarn = useVehicleSignal('airbag_warning');
  /* The body-electrical lamps. None of these is wired yet - all four
   * are BODY_GPIO "not yet wired" - but they are read here so that
   * they light the day the loom lands rather than needing this file
   * remembered.
   *
   * #175 added the slots and the ISO symbols and stopped there. This
   * hook walked LAMP_CATALOGUE alone, so the overflow lamps had no
   * state at all: `states[turn_left]` was undefined, the visibility
   * check read that as "not arriving", and nothing was ever going to
   * draw. The band was not waiting on hardware, it was unreachable. */
  const turnLeft = useVehicleSignal('turn_left');
  const turnRight = useVehicleSignal('turn_right');
  const headlights = useVehicleSignal('headlights');
  const highBeams = useVehicleSignal('high_beams');

  const avail = {
    check_engine: useSignalAvailability('check_engine'),
    oil_pressure_warning: useSignalAvailability('oil_pressure_warning'),
    high_coolant: useSignalAvailability('high_coolant'),
    battery_voltage: useSignalAvailability('battery_voltage'),
    brake_warning: useSignalAvailability('brake_warning'),
    abs_warning: useSignalAvailability('abs_warning'),
    airbag_warning: useSignalAvailability('airbag_warning'),
    turn_left: useSignalAvailability('turn_left'),
    turn_right: useSignalAvailability('turn_right'),
    headlights: useSignalAvailability('headlights'),
    high_beams: useSignalAvailability('high_beams'),
  };

  const raw = {
    check_engine: !!checkEngine,
    oil_pressure_warning: !!oilWarn,
    high_coolant: !!coolantWarn,
    // No dedicated charging signal; the alternator's output is the
    // evidence. Below 12.0V the battery is being drained rather than
    // charged, whatever the engine is doing.
    battery_voltage: Number.isFinite(volts) && volts < 12.0,
    brake_warning: !!brakeWarn,
    abs_warning: !!absWarn,
    airbag_warning: !!airbagWarn,
    turn_left: !!turnLeft,
    turn_right: !!turnRight,
    headlights: !!headlights,
    high_beams: !!highBeams,
  };

  const out = {};
  /* Every lamp the cluster can draw, not just the main eight: the
   * overflow rows and the turn arrows are fed from the same table by
   * the same rule. A lamp absent from this walk is a lamp that can
   * never light. */
  [...LAMP_CATALOGUE, ...LAMP_OVERFLOW_CATALOGUE, ...TURN_SIGNAL_CATALOGUE]
    .forEach((lamp) => {
    if (lamp.id === 'ecu_link') {
      out.ecu_link = ecuLinkState(status);
      return;
    }
    if (avail[lamp.source] === AVAILABILITY.UNAVAILABLE) {
      out[lamp.id] = 'unavailable';
      return;
    }
    out[lamp.id] = raw[lamp.source] ? 'on' : 'off';
  });
  return out;
};

export default useLampStates;
