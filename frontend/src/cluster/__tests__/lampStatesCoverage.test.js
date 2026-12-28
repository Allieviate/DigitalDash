/*
 * Every lamp the cluster can draw must be fed.
 *
 * #175 added the overflow rows, the sixteen slots and four ISO
 * symbols, and stopped there. `useLampStates` walked `LAMP_CATALOGUE`
 * alone — the main eight — so the new lamps had no state at all:
 * `states.turn_left` was `undefined`, the visibility check read that
 * as "not arriving", and nothing was ever going to draw.
 *
 * The PR said all four reported unavailable, which was true in effect
 * and wrong in substance. They did not report. The band was not
 * waiting on hardware, it was unreachable, and wiring the loom would
 * have changed nothing — the bug would have surfaced months later as
 * "the turn signals don't work", with the cause three PRs behind.
 *
 * Nothing caught it because every test asked the band what it drew
 * when handed a state, and none asked whether anything produces one.
 * So this walks the catalogues and asserts the hook covers them —
 * the property, not the four names, so it fires on the fifth lamp
 * somebody adds.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import {
  LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
} from '../chrome';
import { useLampStates } from '../useLampStates';
import { SettingsProvider } from '../../contexts/SettingsContext';
import {
  VehicleDataProvider, useSourceStatus,
} from '../../contexts/VehicleDataContext';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useSourceStatus: jest.fn(),
}));

const ALL = [
  ...LAMP_CATALOGUE,
  ...LAMP_OVERFLOW_CATALOGUE,
  ...TURN_SIGNAL_CATALOGUE,
];

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let seen;
let saved = {};

function Probe() {
  seen = useLampStates();
  return null;
}

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  saved = { ws: global.WebSocket, fetch: global.fetch };
  global.WebSocket = SilentSocket;
  global.fetch = jest.fn(() => Promise.reject(new Error('no backend')));
});

afterAll(() => {
  global.WebSocket = saved.ws;
  global.fetch = saved.fetch;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  seen = null;
  useSourceStatus.mockReset();
  useSourceStatus.mockReturnValue({ source: { mode: 'live' }, fresh: true });
});

afterEach(() => { container.remove(); container = null; });

function read() {
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <VehicleDataProvider><Probe /></VehicleDataProvider>
      </SettingsProvider>
    );
  });
  act(() => root.unmount());
  return seen;
}

describe('useLampStates covers every drawable lamp', () => {
  it('returns a state for each one', () => {
    const states = read();
    for (const lamp of ALL) {
      expect(states).toHaveProperty(lamp.id);
    }
  });

  it('returns a state this cluster knows how to draw', () => {
    const states = read();
    const legal = ['on', 'off', 'unavailable', 'warn', 'sim'];
    for (const lamp of ALL) {
      expect(legal).toContain(states[lamp.id]);
    }
  });

  /* The guard has to know it is looking at a real list. A catalogue
   * import that quietly resolved to an empty array would satisfy every
   * case above. */
  it('is walking a catalogue that actually has lamps in it', () => {
    expect(LAMP_CATALOGUE.length).toBe(8);
    expect(LAMP_OVERFLOW_CATALOGUE.length).toBeGreaterThan(0);
    expect(TURN_SIGNAL_CATALOGUE.length).toBe(2);
    expect(ALL.length).toBeGreaterThanOrEqual(12);
  });

  it('gives every lamp a distinct id', () => {
    const ids = ALL.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  /* Each lamp names a signal the hook can look up. A catalogue entry
   * whose `source` the hook does not read is the same gap in a
   * different place: it would resolve to `off`, which is a telltale
   * claiming to watch something nothing is watching. */
  it('names a source for every lamp but the ECU link', () => {
    for (const lamp of ALL) {
      if (lamp.id === 'ecu_link') continue;
      expect(typeof lamp.source).toBe('string');
      expect(lamp.source.length).toBeGreaterThan(0);
    }
  });
});
