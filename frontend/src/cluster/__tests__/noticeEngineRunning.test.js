/*
 * Nothing takes over the speedo face until the engine is running.
 *
 * The owner, working through what key-on actually looks like: "I
 * know with key on engine off, there's occasions where the lamp
 * stays on because the engine isn't running."
 *
 * Exactly so, and the lamp is right to. The pump is not turning, so
 * there is no oil pressure, and the oil lamp says that honestly.
 * But oil pressure is one of the two faults that paint "Stop safely"
 * across the middle of the speedometer, so without this gate the
 * dash would throw its most serious message every single time the
 * key went on. A warning that fires on every start is a warning its
 * owner learns to look past.
 *
 * The lamps are deliberately NOT gated. They keep telling the truth
 * at key-on; only the full-face notice waits for an engine to warn
 * about.
 */
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useGaugeNotice, ENGINE_RUNNING_RPM } from '../gaugeNotice';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useSignalsAreAvailable: jest.fn(),
}));
// eslint-disable-next-line import/first
import { useSignalsAreAvailable } from '../../contexts/VehicleDataContext';

let container; let root; let seen;

const Probe = ({ signals }) => { seen = useGaugeNotice(signals); return null; };

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  useSignalsAreAvailable.mockImplementation((keys) => keys.map(() => true));
  container = document.createElement('div');
  document.body.appendChild(container);
  seen = undefined;
});
afterEach(() => {
  if (root) act(() => root.unmount());
  root = null; container.remove();
});

const mount = (signals) => {
  root = createRoot(container);
  act(() => { root.render(<Probe signals={signals} />); });
  return seen;
};

const OIL_FAULT = { oil_pressure_warning: true };

describe('the engine-running threshold', () => {
  /* A K24 cranks around 200-300 rpm and idles near 750, so the
     threshold has to sit in the gap: unreachable by the starter
     alone, and cleared the moment the engine catches. */
  it('is above cranking and below idle', () => {
    expect(ENGINE_RUNNING_RPM).toBeGreaterThan(300);
    expect(ENGINE_RUNNING_RPM).toBeLessThan(700);
  });
});

describe('key on, engine off', () => {
  it('shows no notice at rest', () => {
    expect(mount({ ...OIL_FAULT, rpm: 0 })).toBeNull();
  });

  it('shows no notice while cranking', () => {
    expect(mount({ ...OIL_FAULT, rpm: 250 })).toBeNull();
  });

  it('shows no notice one rpm below the threshold', () => {
    expect(mount({ ...OIL_FAULT, rpm: ENGINE_RUNNING_RPM - 1 })).toBeNull();
  });
});

describe('engine running', () => {
  it('shows the notice at the threshold', () => {
    expect(mount({ ...OIL_FAULT, rpm: ENGINE_RUNNING_RPM })).not.toBeNull();
  });

  it('shows the notice at idle', () => {
    const n = mount({ ...OIL_FAULT, rpm: 850 });
    expect(n).not.toBeNull();
    expect(n.type).toBe('oil_pressure_warning');
  });

  /* The fault does not have to be new. A lamp lit since key-on
     because the engine was not running is still a real fault once it
     is - the notice simply arrives when there is something to warn
     about. */
  it('a fault held since key-on surfaces once the engine catches', () => {
    expect(mount({ ...OIL_FAULT, rpm: 0 })).toBeNull();
    if (root) act(() => root.unmount());
    root = createRoot(container);
    act(() => { root.render(<Probe signals={{ ...OIL_FAULT, rpm: 900 }} />); });
    expect(seen).not.toBeNull();
  });
});

describe('what happens when rpm cannot be read', () => {
  /* The test is "available AND below", not "below". If the ECU link
     drops, rpm reads as nothing, and the looser form would silence
     every dial notice for the rest of the drive - a missing sensor
     muting the warnings, which is the failure this project keeps
     writing rules against. Not knowing whether the engine is running
     is not the same as knowing it is not. */
  it('does not suppress the notice when rpm is unavailable', () => {
    useSignalsAreAvailable.mockImplementation(
      (keys) => keys.map((k) => k !== 'rpm'),
    );
    expect(mount({ ...OIL_FAULT, rpm: 0 })).not.toBeNull();
  });

  it('still suppresses when rpm is available and reads zero', () => {
    useSignalsAreAvailable.mockImplementation((keys) => keys.map(() => true));
    expect(mount({ ...OIL_FAULT, rpm: 0 })).toBeNull();
  });
});
