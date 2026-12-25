import { availabilityOf, AVAILABILITY } from '../VehicleDataContext';

/* Payloads copied from what the backend actually returns, not invented.
 * SimulatorSource inherits SignalSource.status(), which is name +
 * implemented and nothing else. LatchingCanSource builds its own. */

const simulatorPayload = {
  fresh: true,
  source: { name: 'simulation', implemented: true },
};

const latchingBeforeCan = {
  fresh: true,
  source: {
    name: 'hondata_can_or_sim',
    implemented: true,
    mode: 'simulation',
    can_seen: false,
    live_fields: [],
  },
};

const latchingAfterCan = {
  fresh: true,
  source: {
    name: 'hondata_can_or_sim',
    implemented: true,
    mode: 'live',
    can_seen: true,
    live_fields: ['rpm', 'speed_mph', 'coolant_temp_f'],
  },
};

describe('availabilityOf', () => {
  test('the plain simulator counts as simulated', () => {
    expect(availabilityOf(simulatorPayload, null, 'speed_mph'))
      .toBe(AVAILABILITY.SIMULATED);
  });

  test('the latching source counts as simulated before CAN latches', () => {
    // The regression. Its name is not 'simulation', only its mode is,
    // and before the latch live_fields is empty - so a name-only test
    // sent every signal to UNAVAILABLE and blanked the whole dash.
    const fields = new Set(latchingBeforeCan.source.live_fields);
    expect(availabilityOf(latchingBeforeCan, fields, 'speed_mph'))
      .toBe(AVAILABILITY.SIMULATED);
  });

  test('every signal is simulated before the latch, not just the known ones', () => {
    const fields = new Set(latchingBeforeCan.source.live_fields);
    for (const key of ['rpm', 'speed_mph', 'gear', 'oil_pressure_psi']) {
      expect(availabilityOf(latchingBeforeCan, fields, key))
        .toBe(AVAILABILITY.SIMULATED);
    }
  });

  test('an empty live_fields Set is truthy, which is what made the bug bite', () => {
    // Documenting the trap: `!new Set([])` is false, so the UNKNOWN
    // escape hatch below never fired and it fell to .has() === false.
    expect(Boolean(new Set([]))).toBe(true);
  });

  test('after the latch, listed fields are live', () => {
    const fields = new Set(latchingAfterCan.source.live_fields);
    expect(availabilityOf(latchingAfterCan, fields, 'rpm'))
      .toBe(AVAILABILITY.LIVE);
  });

  test('after the latch, an unlisted field is unavailable, not simulated', () => {
    // The honesty rule. Once CAN owns the dash, a field the ECU does
    // not send reads as nothing - never as a simulated stand-in.
    const fields = new Set(latchingAfterCan.source.live_fields);
    expect(availabilityOf(latchingAfterCan, fields, 'oil_temp_f'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  test('stale data is unavailable even while latched', () => {
    const stale = { ...latchingAfterCan, fresh: false };
    const fields = new Set(latchingAfterCan.source.live_fields);
    expect(availabilityOf(stale, fields, 'rpm'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  test('staleness outranks simulation', () => {
    // A simulator that has stopped ticking is not simulating.
    const stale = { ...latchingBeforeCan, fresh: false };
    expect(availabilityOf(stale, new Set(), 'rpm'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  test('an unimplemented source is unavailable', () => {
    const payload = { fresh: true, source: { name: 'replay', implemented: false } };
    expect(availabilityOf(payload, null, 'rpm'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  test('no status yet is unknown, not unavailable', () => {
    // The poll has not answered. That is not evidence of a problem,
    // and dimming on it would flicker the cluster on every miss.
    expect(availabilityOf(null, null, 'rpm')).toBe(AVAILABILITY.UNKNOWN);
    expect(availabilityOf({ fresh: true }, null, 'rpm')).toBe(AVAILABILITY.UNKNOWN);
  });

  test('a live source with no live_fields list is unknown', () => {
    const payload = {
      fresh: true,
      source: { name: 'hondata_can', implemented: true, mode: 'live' },
    };
    expect(availabilityOf(payload, null, 'rpm')).toBe(AVAILABILITY.UNKNOWN);
  });
});


/*
 * A latched CAN bus that has gone quiet.
 *
 * The freshness test above this gate is the primary defence, and for
 * a long time it could never fire: LatchingCanSource handed back the
 * last decoded frame at 60Hz forever, run_source called snapshot.set()
 * on every non-None value, and set() stamps _updated_at - so a dead
 * bus re-asserted its own freshness sixty times a second.
 *
 * A connector shaken loose at speed therefore froze the tach, the
 * speed and the coolant at their last readings, at full brightness,
 * with no dashes. The backend knew (mode: "stale") and said so;
 * nothing on the gauge path read it.
 *
 * The source now returns nothing once stale, which is the real fix.
 * This gate is the second line, and it is tested so it cannot quietly
 * stop working the way the first one did.
 */
describe('a latched bus that has gone quiet', () => {
  // implemented: true matters. Without it availabilityOf returns
  // UNAVAILABLE at the gate above, so a stale test that omits it
  // passes without ever reaching the stale gate - which is how the
  // first version of these tests passed while the gate was deleted.
  const stale = {
    source: { name: 'hondata_can_or_sim', mode: 'stale', implemented: true },
    fresh: true,          // deliberately: the bug was fresh lying
    age_seconds: 0.01,
  };

  it('is unavailable even when the payload claims to be fresh', () => {
    const fields = new Set(['rpm', 'speed_mph', 'coolant_temp_c']);
    expect(availabilityOf(stale, fields, 'rpm'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  it('is unavailable for every signal that was ever seen', () => {
    // live_fields accumulates and is never cleared, so without this
    // gate every signal the bus ever carried reads as LIVE forever.
    const fields = new Set(['rpm', 'speed_mph', 'coolant_temp_c', 'gear']);
    for (const key of fields) {
      expect(availabilityOf(stale, fields, key))
        .toBe(AVAILABILITY.UNAVAILABLE);
    }
  });

  it('still reports SIMULATED rather than stale before the latch', () => {
    // Order matters: a source that has never seen CAN is simulating,
    // not stale, and must keep saying so.
    const beforeLatch = {
      source: { name: 'hondata_can_or_sim', mode: 'simulation', implemented: true },
      fresh: true,
      age_seconds: 0.01,
    };
    expect(availabilityOf(beforeLatch, new Set(), 'rpm'))
      .toBe(AVAILABILITY.SIMULATED);
  });

  it('a live bus is unaffected', () => {
    const live = {
      source: { name: 'hondata_can_or_sim', mode: 'live', implemented: true },
      fresh: true,
      age_seconds: 0.01,
    };
    expect(availabilityOf(live, new Set(['rpm']), 'rpm'))
      .toBe(AVAILABILITY.LIVE);
  });
});
