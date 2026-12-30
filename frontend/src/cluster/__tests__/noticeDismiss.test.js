/*
 * Tapping a notice acknowledges it.
 *
 * The owner, on the difference between this dash and the car it is
 * modelled on: "the 10th gen has buttons to get rid of the
 * notifications or to hide the notifications temporarily. We don't
 * have that. We don't have buttons. So unless you tap the screen
 * where that notification is... it'll just stay there."
 *
 * And on when it should return: "not after a while because that'll
 * become annoying for the user... upon every key start. It comes
 * back, or whenever the Pi restarts."
 *
 * That second part is why there is no timer and nothing written to
 * disk. The kiosk reloads the dash on every start, so the lifetime
 * of ordinary component state IS "until the next key start" - no
 * expiry to tune, no stored flag to go stale, and no way for a
 * dismissal to outlive the drive it was made on.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useGaugeNotice, GaugeNotice, GAUGE_NOTICES, NOTICE_PRIORITY } from '../gaugeNotice';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useSignalsAreAvailable: jest.fn(),
}));
// eslint-disable-next-line import/first
import { useSignalsAreAvailable } from '../../contexts/VehicleDataContext';

let container;
let root;
let seen;

const Probe = ({ signals }) => {
  seen = useGaugeNotice(signals);
  return seen ? (
    <svg viewBox="0 0 100 100">
      <GaugeNotice notice={seen} cx={50} cy={50} idSuffix="speedo" />
    </svg>
  ) : null;
};

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  useSignalsAreAvailable.mockImplementation((keys) => keys.map(() => true));
  container = document.createElement('div');
  document.body.appendChild(container);
  seen = undefined;
});

afterEach(() => {
  if (root) act(() => root.unmount());
  root = null;
  container.remove();
});

/*
 * Every case in this file is about a notice that is already on
 * screen, which now means an engine that is already running: nothing
 * takes over the speedo face below ENGINE_RUNNING_RPM, so a fixture
 * without an rpm would be a key-on, engine-off dash with nothing to
 * dismiss. Defaulted here rather than at fourteen call sites, and
 * overridable for any case that wants to say otherwise.
 */
const RUNNING = { rpm: 900 };

const mount = (signals) => {
  root = createRoot(container);
  act(() => root.render(<Probe signals={{ ...RUNNING, ...signals }} />));
};

const rerender = (signals) =>
  act(() => root.render(<Probe signals={{ ...RUNNING, ...signals }} />));
const tap = () => {
  const hit = container.querySelector('[data-testid="gauge-notice-dismiss"]');
  act(() => hit.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};

describe('acknowledging a fault', () => {
  it('shows the notice before it is tapped', () => {
    mount({ check_engine: true });
    expect(seen.type).toBe('check_engine');
  });

  it('offers a tap target big enough to hit', () => {
    mount({ check_engine: true });
    const hit = container.querySelector('[data-testid="gauge-notice-dismiss"]');
    expect(hit).not.toBeNull();
    /* The whole fade, not the words. A finger on a car dashboard is
       wider than a line of 3.5px type. */
    expect(Number(hit.getAttribute('r'))).toBeGreaterThan(20);
  });

  it('goes away when tapped', () => {
    mount({ check_engine: true });
    tap();
    expect(seen).toBeNull();
  });

  it('stays gone while the fault is still lit', () => {
    mount({ check_engine: true });
    tap();
    rerender({ check_engine: true });
    expect(seen).toBeNull();
  });

  /* Deliberately NOT cleared when the fault clears. A check engine
     light that flickers off and back on would otherwise re-announce
     itself mid-drive, which is the annoyance he asked to avoid - and
     the telltale on the band never went out. */
  it('stays gone even if the fault clears and returns', () => {
    mount({ check_engine: true });
    tap();
    rerender({ check_engine: false });
    rerender({ check_engine: true });
    expect(seen).toBeNull();
  });

  /* A fresh mount is a fresh key start. */
  it('comes back on the next start', () => {
    mount({ check_engine: true });
    tap();
    expect(seen).toBeNull();
    act(() => root.unmount());
    root = null;
    mount({ check_engine: true });
    expect(seen.type).toBe('check_engine');
  });

  it('lets a different fault through after one is acknowledged', () => {
    mount({ check_engine: true });
    tap();
    rerender({ check_engine: true, brake_warning: true });
    expect(seen.type).toBe('brake_warning');
  });
});

describe('the two that mean stop the car', () => {
  const stopTypes = NOTICE_PRIORITY.filter((t) => GAUGE_NOTICES[t].stop);

  it('there are some', () => {
    expect(stopTypes.length).toBeGreaterThan(0);
  });

  it('offer no tap target at all', () => {
    for (const t of stopTypes) {
      mount({ [t]: true });
      expect(seen.type).toBe(t);
      expect(container.querySelector('[data-testid="gauge-notice-dismiss"]')).toBeNull();
      expect(seen.dismissable).toBe(false);
      act(() => root.unmount());
      root = null;
    }
  });

  /* Belt and braces: even called directly, the dismiss function
     refuses. A tap target could be added back by a later layout
     change without anyone rechecking this rule. */
  it('refuse to be dismissed even if asked directly', () => {
    for (const t of stopTypes) {
      mount({ [t]: true });
      act(() => seen.dismiss());
      expect(seen).not.toBeNull();
      expect(seen.type).toBe(t);
      act(() => root.unmount());
      root = null;
    }
  });

  it('are not hidden by having acknowledged something milder first', () => {
    mount({ check_engine: true });
    tap();
    rerender({ check_engine: true, oil_pressure_warning: true });
    expect(seen.type).toBe('oil_pressure_warning');
  });
});
