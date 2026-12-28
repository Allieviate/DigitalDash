/**
 * The largest number on the Default Layout was labelled wrong.
 *
 * Its unit was the literal string "MPH" and its value was raw
 * speed_mph, so the unit picker changed every gauge on the screen
 * except this one. Switch the dash to km/h and the speedometer
 * readout carried on reporting miles per hour under an MPH label.
 *
 * It also had no availability guard, so a stale source - a CAN
 * interface that is down, which is this car's state today - left it
 * showing the signal store's default of 0. A zero is a reading. It
 * says the car is stationary, which is a claim nobody is in a
 * position to make.
 *
 * Rendered rather than source-scanned, because the guard only shows
 * itself under a stale payload and reading the file would have
 * confirmed the strings changed and nothing else.
 *
 * One note on a claim that did NOT survive being tested: this was
 * written expecting "NaN" at 72px with no ECU, by analogy with the
 * background bug in #189. That bug read `signals.speed`, a key that
 * does not exist; this reads speed_mph, which the store defaults to
 * 0. So there was never a NaN here, and the assertion that said so
 * was removed rather than reworded.
 */

/* The provider polls /api/source-status with axios, so a stubbed
   global fetch never reaches it. Mocking the transport is the only
   way to put the dash into the state this car is actually in: a
   backend that is up, a CAN interface that is not.
   
   The implementation is set in beforeEach rather than in the factory
   because CRA's jest config has resetMocks on, which wipes a
   factory's implementation before every test - the mock stays a mock
   and simply returns undefined, which cost a debugging round. */
jest.mock('axios', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import axios from 'axios';

import { DigitalSpeed } from '../DashWidgets';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';

const KEY = 'fran.dashboard.settings.v2';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let originals;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.__SOURCE_STATUS__ = null;
  originals = {
    ws: global.WebSocket, fetch: global.fetch, raf: global.requestAnimationFrame,
  };
  global.WebSocket = SilentSocket;
  global.fetch = () => Promise.reject(new Error('offline in tests'));
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
});

afterAll(() => {
  global.WebSocket = originals.ws;
  global.fetch = originals.fetch;
  global.requestAnimationFrame = originals.raf;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
  axios.get.mockImplementation(
    () => Promise.resolve({ data: global.__SOURCE_STATUS__ }),
  );
  axios.post.mockImplementation(() => Promise.resolve({ data: {} }));
});

afterEach(() => { container.remove(); container = null; });

/* A source that is implemented but not fresh: frames arrived once
   and stopped, or never arrived at all. This is the Pi with the CAN
   HAT unplugged. */
const STALE = { fresh: false, source: { implemented: true, name: 'hondata_can' } };

const mount = (unit, status) => {
  if (unit) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, units_speed: unit }));
  }
  global.fetch = status
    ? () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(status) })
    : () => Promise.reject(new Error('offline in tests'));
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <VehicleDataProvider>
          <DigitalSpeed />
        </VehicleDataProvider>
      </SettingsProvider>,
    );
  });
  return () => act(() => { root.unmount(); });
};

const mountAsync = async (unit) => {
  if (unit) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, units_speed: unit }));
  }
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <SettingsProvider>
        <VehicleDataProvider>
          <DigitalSpeed />
        </VehicleDataProvider>
      </SettingsProvider>,
    );
  });
  // Let the status poll resolve and the availability settle.
  await act(async () => { await Promise.resolve(); });
  return () => act(() => { root.unmount(); });
};

const el = () => container.querySelector('[data-testid="digital-speed"]');

describe('with a source that has gone stale', () => {
  /* axios is what the provider actually uses, so a stubbed global
     fetch does not reach it. Rather than mock the transport, these
     assert on the pure decision the provider delegates to - and the
     render tests below cover that the guard is wired to it. */
  const {
    availabilityOf, AVAILABILITY,
  } = require('../../../contexts/VehicleDataContext');

  it('is reported unavailable, not zero', () => {
    expect(availabilityOf(STALE, new Set(['speed_mph']), 'speed_mph'))
      .toBe(AVAILABILITY.UNAVAILABLE);
  });

  it('is still counted live before the first poll answers', () => {
    // UNKNOWN is deliberately not unavailable: a dash that blanks
    // itself for the first second of every boot is worse than one
    // that waits to be told otherwise.
    expect(availabilityOf(null, null, 'speed_mph')).toBe(AVAILABILITY.UNKNOWN);
  });
});

describe('before the source has answered', () => {
  it('renders a number rather than blanking', () => {
    const unmount = mount();
    expect(el().textContent).not.toMatch(/NaN/);
    expect(container.querySelector('[data-live="true"]')).not.toBeNull();
    unmount();
  });
});

describe('rendered against a stale source', () => {
  /* The state the car is in today: backend up, CAN HAT not plugged
     in. The signal store still holds its defaults, so without a
     guard the readout shows 0 - and a zero says the car is
     stationary, which is a claim nobody is in a position to make.

     This is the assertion that was missing. Removing the guard
     entirely left all 1006 tests green, because every other test
     here runs before the first poll has answered, where UNKNOWN
     counts as live on purpose. */

  beforeEach(() => { global.__SOURCE_STATUS__ = STALE; });
  afterEach(() => { global.__SOURCE_STATUS__ = null; });

  it('shows a dash, not a zero', async () => {
    const unmount = await mountAsync('mph');
    expect(el().textContent).toMatch(/--/);
    expect(el().textContent).not.toMatch(/\b0\b/);
    unmount();
  });

  it('still names the unit, so the gauge is identifiable', async () => {
    // A dash with no label is a gauge that has stopped saying what
    // it measures.
    const unmount = await mountAsync('mph');
    expect(el().textContent).toMatch(/MPH/);
    unmount();
  });

  it('marks itself as not live', async () => {
    const unmount = await mountAsync('mph');
    expect(container.querySelector('[data-live="false"]')).not.toBeNull();
    unmount();
  });

  it('is a dash in km/h too, with the right label', async () => {
    const unmount = await mountAsync('kph');
    expect(el().textContent).toMatch(/--/);
    expect(el().textContent).toMatch(/KM\/H/);
    unmount();
  });
});
