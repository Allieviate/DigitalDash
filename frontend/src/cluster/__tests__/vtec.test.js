/**
 * The VTEC indicator must report the ECU, not the tachometer.
 *
 * The classic cluster has always derived VTEC from rpm alone:
 *
 *     vtecRange={{ start: 3000, end: 8000 }}
 *     inVtec = value >= vtecRange.start
 *
 * On a K24A2 the cam changes at 5800 (VTEC_ENGAGE_RPM in
 * backend/signals.py). So that indicator lights 2800 rpm early, during
 * ordinary driving, and it lights whether or not an ECU is connected -
 * it is a statement about the engine derived from a number that does
 * not contain it.
 *
 * `vtec_active` is real: hondata_can.py reads it from 0x661 with
 * origin ECU_CAN. There is nothing to infer.
 */
import {
  vtecIndicatorState,
  coolantMarkerState,
} from '../markerState';

describe('vtecIndicatorState', () => {
  it('lights only when the ECU says so', () => {
    expect(vtecIndicatorState(true, true)).toBe('on');
  });

  it('is off when the ECU says it is off', () => {
    // A real negative. The ECU is connected and reports no engagement,
    // which is worth showing.
    expect(vtecIndicatorState(false, true)).toBe('off');
  });

  it('shows nothing at all when the signal is not arriving', () => {
    // Not 'off'. A dark VTEC wordmark reads as "not engaged", and with
    // no ECU link that is not a claim this dash gets to make.
    expect(vtecIndicatorState(false, false)).toBe('hidden');
    expect(vtecIndicatorState(true, false)).toBe('hidden');
    expect(vtecIndicatorState(undefined, false)).toBe('hidden');
    expect(vtecIndicatorState(null, false)).toBe('hidden');
  });

  it('treats a missing value as off rather than on', () => {
    // Available but undefined should never light. Lighting on absence
    // is how the classic cluster's "No Active Faults" bug worked.
    expect(vtecIndicatorState(undefined, true)).toBe('off');
    expect(vtecIndicatorState(null, true)).toBe('off');
  });

  it('does not light on a truthy non-boolean', () => {
    // The signal is a bool off the CAN bus. If something ever puts an
    // rpm number in there, that must not read as engagement - which is
    // precisely the bug being avoided.
    expect(vtecIndicatorState(6000, true)).toBe('off');
    expect(vtecIndicatorState('true', true)).toBe('off');
  });

  it('never consults rpm, because it has no way to', () => {
    // Two arguments, and neither is rpm. Stated as a test so that
    // adding one is a visible decision rather than a quiet one.
    expect(vtecIndicatorState.length).toBe(2);
  });

  it('leaves the other marker helpers alone', () => {
    // Appending to markerState.js must not disturb what is there.
    expect(coolantMarkerState(120, true)).toBe('hot');
  });
});
