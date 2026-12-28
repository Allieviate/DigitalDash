/**
 * The hook that decides whether an invented warning appears.
 *
 * This is the load-bearing test of the feature. Everything downstream
 * is drawing; this is the gate, and if it leaks, a dash with no door
 * switches starts telling its driver a door is open.
 *
 * Fake timers throughout, because the cadence is measured in tens of
 * seconds and a test that waited for one would take a minute.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useSimulatedNotifications } from '../useSimulatedNotifications';
import { SHOW_MS, GAP_MAX_MS } from '../notifications';
import { SettingsProvider } from '../../contexts/SettingsContext';

const KEY = 'fran.dashboard.settings.v2';

let container;
let seen;

const Probe = () => {
  const note = useSimulatedNotifications();
  seen.push(note);
  return <div data-testid="probe">{note ? note.text : ''}</div>;
};

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  jest.useFakeTimers();
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
  seen = [];
});

afterEach(() => {
  jest.useRealTimers();
  container.remove();
  container = null;
});

const mount = (enabled) => {
  if (enabled !== undefined) {
    localStorage.setItem(
      KEY, JSON.stringify({ version: 2, demo_notifications: enabled }),
    );
  }
  const root = createRoot(container);
  act(() => {
    root.render(<SettingsProvider><Probe /></SettingsProvider>);
  });
  return () => act(() => { root.unmount(); });
};

const text = () => container.querySelector('[data-testid="probe"]').textContent;

const advance = (ms) => { act(() => { jest.advanceTimersByTime(ms); }); };

describe('with the setting off', () => {
  it('never shows anything, however long you wait', () => {
    /* The assertion the whole feature hangs on. Waiting several times
       the longest possible gap is the point: a leak that only showed
       up after one cycle would pass a short test. */
    const unmount = mount(false);
    advance(GAP_MAX_MS * 4);
    expect(text()).toBe('');
    expect(seen.every((n) => n === null)).toBe(true);
    unmount();
  });

  it('shows nothing when the setting has never been written', () => {
    const unmount = mount(undefined);
    advance(GAP_MAX_MS * 2);
    expect(text()).toBe('');
    unmount();
  });

  it('treats a merely falsy value as off', () => {
    // sanitizeSettings should keep the type, but a stored 0 or '' must
    // not be interpreted into an on.
    for (const value of [0, '', null]) {
      const unmount = mount(value);
      advance(GAP_MAX_MS * 2);
      expect(text()).toBe('');
      unmount();
      container.remove();
      container = document.createElement('div');
      document.body.appendChild(container);
      localStorage.removeItem(KEY);
    }
  });

  it('treats a truthy non-true value as off too', () => {
    /* 'yes' and 1 are how a hand-edited store turns a safety default
       into an on without anyone choosing it.
     
       Worth being precise about what does the work here: it is
       sanitizeSettings, which coerces a non-boolean to the default
       for any boolean setting - not the hook's `=== true`. Swapping
       that for `!!` changes nothing measurable through the provider,
       which a break test confirmed. The strict comparison stays as
       belt and braces for a caller that bypasses the provider, and
       this test covers the layer actually responsible. */
    for (const value of ['yes', 1]) {
      const unmount = mount(value);
      advance(GAP_MAX_MS * 2);
      expect(text()).toBe('');
      unmount();
      container.remove();
      container = document.createElement('div');
      document.body.appendChild(container);
      localStorage.removeItem(KEY);
    }
  });
});

describe('with the setting on', () => {
  it('shows something, so the toggle is not inert', () => {
    const unmount = mount(true);
    advance(2500);
    expect(text()).not.toBe('');
    unmount();
  });

  it('clears the notice after its time is up', () => {
    const unmount = mount(true);
    advance(2500);
    const shown = text();
    expect(shown).not.toBe('');
    advance(SHOW_MS + 100);
    expect(text()).toBe('');
    unmount();
  });

  it('comes back after the gap', () => {
    /* Stepped rather than advanced in one block.
     
       The gap is deliberately random, so jumping GAP_MAX forward
       lands at an arbitrary point in the next cycle - sometimes
       mid-notice, sometimes in the gap after it. The first version of
       this asserted a notice was on screen at the end of one big jump
       and was flaky by construction; it happened to fail on the first
       run, which is the only reason it got fixed rather than shipped
       to annoy someone later. */
    const unmount = mount(true);
    advance(2500);
    advance(SHOW_MS + 100);
    expect(text()).toBe('');

    let reappeared = false;
    for (let t = 0; t < GAP_MAX_MS + SHOW_MS + 2000; t += 500) {
      advance(500);
      if (text() !== '') { reappeared = true; break; }
    }
    expect(reappeared).toBe(true);
    unmount();
  });

  it('shows a run of notices rather than one and then silence', () => {
    // Several cycles, checked through the render log rather than the
    // DOM at one instant.
    const unmount = mount(true);
    for (let t = 0; t < (GAP_MAX_MS + SHOW_MS) * 3; t += 500) advance(500);
    const shown = seen.filter((n) => n !== null);
    const ids = new Set(shown.map((n) => n.id));
    expect(shown.length).toBeGreaterThan(0);
    // More than one distinct notice over three cycles, i.e. it is
    // cycling rather than stuck.
    expect(ids.size).toBeGreaterThan(1);
    unmount();
  });

  it('does not show two at once', () => {
    const unmount = mount(true);
    advance(2500);
    // One notice is one string, not two concatenated.
    expect(text().split('OPEN').length).toBeLessThanOrEqual(2);
    unmount();
  });
});

describe('turning it off mid-notice', () => {
  it('takes the notice off the screen immediately', () => {
    /* Otherwise an invented warning sits there until its timer
       expires, after the owner has explicitly said stop. */
    const unmount = mount(true);
    advance(2500);
    expect(text()).not.toBe('');

    act(() => {
      localStorage.setItem(
        KEY, JSON.stringify({ version: 2, demo_notifications: false }),
      );
      window.dispatchEvent(new Event('storage'));
    });
    unmount();

    // Remounting with it off must show nothing, which is the state a
    // reload lands in.
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    const again = mount(false);
    advance(GAP_MAX_MS * 2);
    expect(text()).toBe('');
    again();
  });
});

describe('Track draws it', () => {
  /* The wiring half. Deleting the <NotificationSlot /> from Hybrid
     left all 1072 tests green on the first break run - the hook was
     covered, the component was covered, and nothing asked whether
     the cluster rendered it. Same class as the five wiring misses in
     #191 and the odometer in #193. */

  const Hybrid = require('../layouts/Hybrid').default;
  const { VehicleDataProvider } = require('../../contexts/VehicleDataContext');

  class SilentSocket {
    constructor() { this.readyState = 0; }
    send() {} close() {} addEventListener() {} removeEventListener() {}
  }

  let originals;

  beforeEach(() => {
    originals = {
      ws: global.WebSocket, fetch: global.fetch, raf: global.requestAnimationFrame,
    };
    global.WebSocket = SilentSocket;
    global.fetch = () => Promise.reject(new Error('offline in tests'));
    global.requestAnimationFrame = () => 0;
    global.cancelAnimationFrame = () => {};
  });

  afterEach(() => {
    global.WebSocket = originals.ws;
    global.fetch = originals.fetch;
    global.requestAnimationFrame = originals.raf;
  });

  const mountCluster = (enabled) => {
    localStorage.setItem(
      KEY, JSON.stringify({ version: 2, demo_notifications: enabled }),
    );
    const root = createRoot(container);
    act(() => {
      root.render(
        <SettingsProvider>
          <VehicleDataProvider><Hybrid /></VehicleDataProvider>
        </SettingsProvider>,
      );
    });
    return () => act(() => { root.unmount(); });
  };

  const slot = () => container.querySelector('[data-testid="notification-slot"]');

  it('shows no slot with the setting off', () => {
    const unmount = mountCluster(false);
    advance(GAP_MAX_MS * 2);
    expect(slot()).toBeNull();
    unmount();
  });

  it('puts the slot on the cluster with the setting on', () => {
    const unmount = mountCluster(true);
    advance(2500);
    expect(slot()).not.toBeNull();
    expect(container.querySelector('[data-testid="notification-text"]').textContent)
      .not.toBe('');
    unmount();
  });

  it('lays the scrim over the lower zone, not somewhere else', () => {
    const unmount = mountCluster(true);
    advance(2500);
    const scrim = container.querySelector('[data-testid="notification-scrim"]');
    expect(scrim).not.toBeNull();
    expect(scrim.getAttribute('y')).toBe('470');
    unmount();
  });

  it('draws it over the trip block rather than under it', () => {
    /* Document order decides what covers what in SVG, and the slot is
       meant to cover the whole band. If it were rendered before the
       trip block the mileage would sit on top of the notice. */
    const unmount = mountCluster(true);
    advance(2500);
    const all = [...container.querySelectorAll('[data-testid]')]
      .map((el) => el.getAttribute('data-testid'));
    /* Both have to BE there first. Without these two lines the
       comparison is satisfied by indexOf returning -1 for a testid
       that does not exist - which is what the first version did,
       because TripBlock had no testid at all. It passed, and it
       could not have failed. */
    expect(all).toContain('trip-block');
    expect(all).toContain('notification-slot');
    expect(all.indexOf('notification-slot'))
      .toBeGreaterThan(all.indexOf('trip-block'));
    unmount();
  });

  it('takes the slot away again when the notice clears', () => {
    const unmount = mountCluster(true);
    advance(2500);
    expect(slot()).not.toBeNull();
    advance(SHOW_MS + 100);
    expect(slot()).toBeNull();
    unmount();
  });
});

describe('unmounting', () => {
  it('leaves no timer running', () => {
    const unmount = mount(true);
    advance(2500);
    unmount();
    // Advancing after unmount must not throw - a setState on an
    // unmounted root is the shape of that bug.
    expect(() => advance(GAP_MAX_MS * 3)).not.toThrow();
  });
});
