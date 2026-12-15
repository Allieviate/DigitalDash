import {
  useSignalAvailability, useVehicleSignal, useSourceStatus, AVAILABILITY,
} from '../contexts/VehicleDataContext';
import { LAMP_CATALOGUE } from './chrome';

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

  const avail = {
    check_engine: useSignalAvailability('check_engine'),
    oil_pressure_warning: useSignalAvailability('oil_pressure_warning'),
    high_coolant: useSignalAvailability('high_coolant'),
    battery_voltage: useSignalAvailability('battery_voltage'),
    brake_warning: useSignalAvailability('brake_warning'),
    abs_warning: useSignalAvailability('abs_warning'),
    airbag_warning: useSignalAvailability('airbag_warning'),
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
  };

  const out = {};
  LAMP_CATALOGUE.forEach((lamp) => {
    if (lamp.id === 'ecu_link') {
      const mode = status && status.mode;
      if (!status) out.ecu_link = 'on';            // nothing heard yet
      else if (mode === 'simulation') out.ecu_link = 'sim';
      else if (mode === 'stale') out.ecu_link = 'on';
      else out.ecu_link = 'off';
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
