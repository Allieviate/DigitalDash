/*
 * The ECU panel must not reassure us about a signal it isn't getting.
 *
 * It used to read from `const faultCodes = []` - a literal nothing
 * ever wrote to - and print "No Active Faults — System Normal" in
 * green whenever that list was empty, which was always. On a car with
 * no ECU attached, that is a green all-clear sourced from nothing.
 *
 * These pin the three things the panel may say, so the next person to
 * touch it cannot quietly collapse them back into one.
 */

import { AVAILABILITY } from '../../../contexts/VehicleDataContext';
import { faultPanelState } from '../DiagnosticsTab';

describe('only a signal we are receiving earns an all-clear', () => {
  it.each([
    ['UNAVAILABLE', AVAILABILITY.UNAVAILABLE],
    ['UNKNOWN', AVAILABILITY.UNKNOWN],
  ])('%s cannot report a fault either way', (_label, availability) => {
    // Both lamp values, because "unknown" must not depend on the
    // value of a signal we are not receiving.
    expect(faultPanelState(availability, false).state).toBe('unknown');
    expect(faultPanelState(availability, true).state).toBe('unknown');
  });

  it('LIVE and dark is the only unqualified all-clear', () => {
    const { state, simulated } = faultPanelState(AVAILABILITY.LIVE, false);
    expect(state).toBe('clear');
    expect(simulated).toBe(false);
  });

  it('LIVE and lit reports the fault', () => {
    expect(faultPanelState(AVAILABILITY.LIVE, true).state).toBe('fault');
  });
});

describe('the simulator does not get to say "system normal"', () => {
  it('a simulated all-clear is flagged as simulated', () => {
    const { state, simulated } = faultPanelState(AVAILABILITY.SIMULATED, false);
    expect(state).toBe('clear');
    expect(simulated).toBe(true);
  });

  it('a simulated fault is still a fault, and still flagged', () => {
    const { state, simulated } = faultPanelState(AVAILABILITY.SIMULATED, true);
    expect(state).toBe('fault');
    expect(simulated).toBe(true);
  });

  it('UNKNOWN is never silently treated as receiving', () => {
    // useSignalIsAvailable folds UNKNOWN in with LIVE, which is right
    // for a telltale and wrong here. If this panel is ever rewired to
    // that two-state helper, this fails.
    expect(faultPanelState(AVAILABILITY.UNKNOWN, false).state)
      .not.toBe('clear');
  });
});
