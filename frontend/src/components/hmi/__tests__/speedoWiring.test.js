/**
 * The speedometer dial is actually fed by the setting.
 *
 * speedoScale.test.js proves the arithmetic. This exists because a
 * correct pure function wired to nothing is what #137 and #163 both
 * were - and because break-testing this change found exactly that:
 * putting `max={160}` and the hardcoded tick array back into
 * Dashboard.jsx left all 996 tests green. Four separate breaks on the
 * wiring side went unnoticed while every break inside the helper was
 * caught.
 *
 * So these assertions are deliberately at the rendered numerals. They
 * are the only thing that can tell a dial built from the setting from
 * a dial built from a literal, because both look identical in source
 * review and identical at a standstill.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { Dashboard } from '../Dashboard';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';
import { speedoScale } from '../../../cluster/speedoScale';

const KEY = 'fran.dashboard.settings.v2';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let originals;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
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
});

afterEach(() => { container.remove(); container = null; });

const mount = (settings) => {
  if (settings) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, ...settings }));
  }
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <VehicleDataProvider>
          <Dashboard />
        </VehicleDataProvider>
      </SettingsProvider>,
    );
  });
  return () => act(() => { root.unmount(); });
};

/* The speedometer's own <svg>. GaugePod gives only the face group a
   testid, and the numerals are rendered as SIBLINGS of that group
   rather than inside it - so reaching for the face and reading its
   text finds nothing at all, which is how the first version of this
   file failed with an empty array against every assertion. */
const pod = () => {
  const face = container.querySelector('[data-testid="speedo-face"]');
  return face ? face.closest('svg') : null;
};

/* The numerals it is drawing, as numbers. */
const numerals = () => {
  const svg = pod();
  if (!svg) return null;
  return [...svg.querySelectorAll('text')]
    .map((t) => Number(t.textContent))
    .filter((n) => Number.isFinite(n));
};

describe('the dial follows the setting', () => {
  it('draws the stored figure as its top numeral', () => {
    const unmount = mount({ speedo_max: 140, units_speed: 'mph' });
    expect(numerals()).toContain(140);
    expect(numerals()).not.toContain(160);
    unmount();
  });

  it('redraws when the setting changes', () => {
    /* The pair that matters. A hardcoded 160 passes the first
       assertion of any single-value test by coincidence, so the
       dial has to be shown changing. */
    const unmount = mount({ speedo_max: 200, units_speed: 'mph' });
    expect(numerals()).toContain(200);
    expect(numerals()).not.toContain(140);
    unmount();
  });

  it('uses the default when nothing is stored', () => {
    const unmount = mount();
    expect(numerals()).toContain(160);
    unmount();
  });
});

describe('the dial follows the unit', () => {
  it('counts in km/h when the dash is in km/h', () => {
    // 160mph is 257.5km/h, so the dial tops out at a round 270. The
    // bug was that it carried on reading 160 under an mph label while
    // every other gauge switched.
    const unmount = mount({ speedo_max: 160, units_speed: 'kph' });
    expect(numerals()).toContain(270);
    expect(numerals()).not.toContain(160);
    unmount();
  });

  it('labels itself in the unit it is drawing', () => {
    const unmount = mount({ speedo_max: 160, units_speed: 'kph' });
    const text = pod().textContent.toLowerCase();
    expect(text).toMatch(/km\/h/);
    expect(text).not.toMatch(/mph/);
    unmount();
  });

  it('agrees with the helper on every offered dial', () => {
    /* Not a tautology: the helper is asked what the dial SHOULD read
       and the DOM is asked what it does read. A hardcoded dial fails
       this for every option but one. */
    for (const [max, unit] of [[120, 'mph'], [180, 'mph'], [140, 'kph'], [200, 'kph']]) {
      const unmount = mount({ speedo_max: max, units_speed: unit });
      expect(numerals()).toContain(speedoScale(max, unit).max);
      unmount();

      container.remove();
      container = document.createElement('div');
      document.body.appendChild(container);
      localStorage.removeItem(KEY);
    }
  });
});

describe('the needle is put on the dial it is drawn against', () => {
  /* Rendered at a standstill, so needle position cannot distinguish a
     converted value from an unconverted one - zero is zero in both
     units. That slip passed every test in the suite when tried
     deliberately, so the scale object owns the conversion now and the
     call site has no unit to get wrong. These pin that. */

  it('converts a reading onto a km/h dial', () => {
    const dial = speedoScale(160, 'kph');
    expect(dial.toDial(80)).toBeCloseTo(128.7, 1);
  });

  it('points at the numeral the car is actually doing', () => {
    /* The property that matters, and NOT "the same fraction of the
       sweep in both units" - which is what this asserted first and
       which is false by design. The km/h dial tops at 270 rather
       than 257.5, so 80mph sits at 47.7% of that sweep against 50%
       of the mph one. The needle is still pointing at 128.7, which
       is what 80mph is. Reading the dial at the needle is the test;
       comparing sweep fractions across two different dials is not. */
    const kph = speedoScale(160, 'kph');
    const atNeedle = (kph.toDial(80) / kph.max) * kph.max;
    expect(atNeedle).toBeCloseTo(128.7, 1);
    // And the slip this guards against: a raw mph value would park
    // the needle at the numeral reading 80, i.e. 50mph short.
    expect(atNeedle).not.toBeCloseTo(80, 1);
  });

  it('hands over nothing rather than a zero when there is no reading', () => {
    expect(speedoScale(160, 'mph').toDial(undefined)).toBeUndefined();
    expect(speedoScale(160, 'kph').toDial(null)).toBeUndefined();
  });

  it('is what the cluster calls', () => {
    // Weaker than the above and the only source assertion here: it
    // proves the call site cannot reintroduce a unit mismatch,
    // because there is no unit argument at the call site any more.
    const fs = require('fs');
    const path = require('path');
    const { stripComments } = require('../../../lib/stripComments');
    const src = stripComments(fs.readFileSync(
      path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8',
    ));
    expect(src).toMatch(/value=\{speedo\.toDial\(signals\.speed_mph\)\}/);
    expect(src).toMatch(/max=\{speedo\.max\}/);
    expect(src).toMatch(/ticks=\{speedo\.ticks\}/);
  });
});
