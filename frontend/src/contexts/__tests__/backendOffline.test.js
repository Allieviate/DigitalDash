/*
 * A backend that has stopped answering is not a backend we have not
 * asked yet.
 *
 * Both were null. Null means UNKNOWN, UNKNOWN counts as available -
 * deliberately, so one missed poll does not blank the cluster - and
 * the result was that the backend dying looked exactly like the first
 * two seconds after boot. Every gauge kept its last reading at full
 * brightness with nothing to say the numbers had stopped being
 * measured.
 *
 * That is the honesty rule's central case, in the one situation where
 * the driver cannot tell by looking: a needle sitting on 2,400 rpm is
 * a claim about the engine, and a dash that cannot reach its own
 * backend has no business making it.
 */

import {
  AVAILABILITY, SOURCE_UNREACHABLE, SOURCE_FAIL_LIMIT, availabilityOf,
} from '../VehicleDataContext';

const LIVE_STATUS = {
  source: { name: 'hondata_can', implemented: true, mode: 'live',
    live_fields: ['rpm', 'speed_mph'] },
  fresh: true,
};

describe('three states, not two', () => {
  it('says unknown before the first answer', () => {
    expect(availabilityOf(null, null, 'rpm')).toBe(AVAILABILITY.UNKNOWN);
  });

  it('says unavailable once the backend has stopped answering', () => {
    expect(availabilityOf(SOURCE_UNREACHABLE, null, 'rpm'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  /* The distinction is the entire point, so it gets its own test
     rather than being implied by the two above. */
  it('tells those two apart', () => {
    expect(availabilityOf(null, null, 'rpm'))
      .not.toBe(availabilityOf(SOURCE_UNREACHABLE, null, 'rpm'));
  });

  it('still reports a live source as live', () => {
    expect(availabilityOf(LIVE_STATUS, new Set(['rpm']), 'rpm'))
      .toBe(AVAILABILITY.LIVE);
  });

  it('holds for every signal, not just the ones with senders', () => {
    for (const key of ['rpm', 'speed_mph', 'coolant_temp_c', 'oil_pressure_psi']) {
      expect(availabilityOf(SOURCE_UNREACHABLE, null, key))
        .toBe(AVAILABILITY.UNAVAILABLE);
    }
  });
});

describe('the sentinel', () => {
  /* Carrying no `source` is what makes every existing consumer
     handle it correctly without being taught to - ecuLinkState reads
     a sourceless status as a fault and lights the lamp, which is
     what an unreachable backend is. */
  it('carries no source, so the ECU lamp treats it as a fault', () => {
    expect(SOURCE_UNREACHABLE.source).toBeUndefined();
  });

  it('cannot be mutated into looking healthy', () => {
    expect(Object.isFrozen(SOURCE_UNREACHABLE)).toBe(true);
  });

  it('is not simply null wearing a hat', () => {
    expect(SOURCE_UNREACHABLE).not.toBeNull();
    expect(SOURCE_UNREACHABLE.unreachable).toBe(true);
  });
});

describe('it waits before declaring the backend gone', () => {
  /* Blanking on the first failure is what made a blip look like a
     boot. The limit is the compromise: steady through a hiccup,
     bounded so it cannot become a standing lie. */
  it('needs more than one failure', () => {
    expect(SOURCE_FAIL_LIMIT).toBeGreaterThan(1);
  });

  it('does not wait so long that the lie outlives the blip', () => {
    const POLL_MS = 2000;
    expect(SOURCE_FAIL_LIMIT * POLL_MS).toBeLessThanOrEqual(10000);
  });
});
