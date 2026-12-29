/*
 * The Default Layout tells the truth about what it is being fed.
 *
 * This is the honesty rule applied to the layout that had never
 * obeyed it. The tachometer and speedometer read `signals.rpm || 0`
 * and `signals.speed_mph || 0`, so with no ECU attached both needles
 * sat at zero — and a needle at zero is a reading. It says the engine
 * is stopped and the car is still, which with no link is not this
 * dash's claim to make.
 *
 * Mocked rather than scanned. The source guard that came first
 * asserted the file contained `useSignalIsAvailable('rpm')`, and a
 * break that replaced the gauge's call with `true` slipped past it,
 * because the RPM readout further down the same file still carried
 * the string. Asking the rendered cluster what it drew is the only
 * version of this that cannot be satisfied by a coincidence.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import Dashboard from '../Dashboard';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import {
  VehicleDataProvider, useSignalIsAvailable,
} from '../../../contexts/VehicleDataContext';

jest.mock('../../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../../contexts/VehicleDataContext'),
  useSignalIsAvailable: jest.fn(),
}));

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let saved = {};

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
  localStorage.removeItem('fran.dashboard.settings.v2');
  useSignalIsAvailable.mockReset();
});

afterEach(() => { container.remove(); container = null; });

function mount(available) {
  useSignalIsAvailable.mockImplementation(() => available);
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <VehicleDataProvider><Dashboard /></VehicleDataProvider>
      </SettingsProvider>
    );
  });
  return () => act(() => root.unmount());
}

const needle = (id) => container.querySelector(`[data-testid="${id}-needle"]`);
const face = (id) => container.querySelector(`[data-testid="${id}-face"]`);

describe('with nothing arriving', () => {
  it('draws no needle on either gauge', () => {
    const unmount = mount(false);
    expect(needle('tach')).toBeNull();
    expect(needle('speedo')).toBeNull();
    unmount();
  });

  /* The dial stays. A gauge that vanished when its sender went quiet
   * would be worse than one reading zero: the driver would have to
   * notice an absence rather than read a state. */
  it('still draws both dials, dimmed', () => {
    const unmount = mount(false);
    expect(face('tach')).not.toBeNull();
    expect(face('speedo')).not.toBeNull();
    expect(Number(face('tach').getAttribute('opacity'))).toBeLessThan(1);
    unmount();
  });

  it('dashes the RPM readout rather than printing a zero', () => {
    /* The readout moved onto the tach face - below the needle, above
       the x1000r/min label - when the telltales went to the top and
       the floating widget started colliding with the GEAR label. The
       honesty behaviour has to survive the move, which is the point
       of still asserting it here rather than deleting the test with
       the widget. */
    const unmount = mount(false);
    const el = container.querySelector('[data-testid="tach-digital-readout"]');
    expect(el).not.toBeNull();
    expect(el.textContent).not.toMatch(/\b0\b/);
    expect(el.textContent).toContain('-');
    unmount();
  });
});

describe('with signals arriving', () => {
  it('draws both needles', () => {
    const unmount = mount(true);
    expect(needle('tach')).not.toBeNull();
    expect(needle('speedo')).not.toBeNull();
    unmount();
  });

  it('leaves the dials at full strength', () => {
    const unmount = mount(true);
    expect(Number(face('tach').getAttribute('opacity'))).toBe(1);
    unmount();
  });
});
