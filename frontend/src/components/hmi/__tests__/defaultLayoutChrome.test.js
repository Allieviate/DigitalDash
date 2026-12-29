/*
 * The Default Layout's background and brightness.
 *
 * Two findings, both reported by the owner looking at the screen
 * rather than by anything here.
 *
 * The background blended toward red from 85mph, reaching full red at
 * 120. His objection: a calm layout should not put on a show because
 * of how fast you are going. The instruments say the speed; the
 * furniture does not need to agree with them.
 *
 * Chasing that turned up a second thing nobody had noticed. With no
 * ECU attached - the bench state, and the state this car is in today
 * - `speed` is undefined. `undefined <= 85` is false, so it took the
 * red branch and every channel came out Math.round(43 + 18 * NaN).
 * The element was handed `rgb(NaN,NaN,NaN)`, which browsers drop. It
 * looked like a plain dark background, which is what it should have
 * been in the first place, so nothing ever complained.
 *
 * And `brightness` was the sixth setting wired to one cluster only.
 * The slider claimed to dim the dash; on this cluster it did nothing
 * at all. It is applied now, through the same helper Track uses, with
 * the telltales held outside it.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import Dashboard from '../Dashboard';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';
import { dimStyle } from '../../../lib/brightness';
import { stripComments } from '../../../lib/stripComments';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

const KEY = 'fran.dashboard.settings.v2';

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
  localStorage.removeItem(KEY);
});

afterEach(() => { container.remove(); container = null; });

function mount(settings) {
  if (settings) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, ...settings }));
  }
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

const bg = () => container.querySelector('[data-testid="dashboard-bg"]');
const dimmed = () => container.querySelector('[data-testid="dashboard-dimmed"]');
const telltales = () => container.querySelector('[data-testid="dashboard-telltales"]');

describe('the background', () => {
  it('is drawn at all', () => {
    const unmount = mount();
    expect(bg()).not.toBeNull();
    unmount();
  });

  /* jsdom's CSS parser drops values it cannot understand, and
     radial-gradient() is one of them - the style attribute comes back
     empty rather than wrong. So the DOM can be asked whether anything
     NaN-shaped reached it, and the gradient itself has to be checked
     at the source. Splitting them keeps both assertions able to fail
     instead of one that quietly cannot. */
  it('is never handed NaN, which is what it got with no ECU', () => {
    const unmount = mount();
    expect(bg().getAttribute('style') || '').not.toMatch(/NaN/);
    unmount();
  });

  it('is a radial gradient, declared once as a constant', () => {
    const src = stripComments(fs.readFileSync(
      path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8'
    ));
    expect(src).toMatch(/const BG_GRADIENT\s*=\s*\n?\s*'radial-gradient\(/);
  });

  it('names no colour outside the constant', () => {
    /* The red branch built rgb() strings from arithmetic on speed.
       Nothing should be computing a colour here any more. */
    const src = stripComments(fs.readFileSync(
      path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8'
    ));
    expect(src).not.toMatch(/Math\.round\(\s*\d+\s*[+-]/);
    expect(src).not.toMatch(/redIntensity/);
  });

  it('does not read speed to decide how it looks', () => {
    const src = stripComments(fs.readFileSync(
      path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8'
    ));
    const i = src.indexOf('BG_GRADIENT');
    expect(i).toBeGreaterThan(-1);
    /* The constant and its use, with nothing speed-shaped between. */
    const decl = src.slice(i, src.indexOf(';', i));
    expect(decl).not.toMatch(/speed/i);
  });
});

describe('brightness reaches this cluster', () => {
  /* It did not, for the whole life of the setting. dimStyle has been
     in lib/brightness.js all along and only Track read it. */
  it('leaves no filter at full brightness', () => {
    const unmount = mount({ brightness: 100 });
    expect(dimmed().getAttribute('style') || '').not.toMatch(/filter/);
    unmount();
  });

  it('dims the cluster when turned down', () => {
    const unmount = mount({ brightness: 40 });
    expect(dimmed().getAttribute('style') || '').toMatch(/brightness\(0\.4\)/);
    unmount();
  });

  it('agrees with Track about what a given level means', () => {
    /* Through the same helper, not a second filter written out here,
       so the two clusters cannot drift on what 40% looks like. */
    const unmount = mount({ brightness: 40 });
    const expected = dimStyle(40).filter;
    expect(dimmed().getAttribute('style')).toContain(expected);
    unmount();
  });

  it('never blacks the cluster out entirely', () => {
    const unmount = mount({ brightness: 0 });
    const style = dimmed().getAttribute('style') || '';
    const m = style.match(/brightness\(([\d.]+)\)/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBeGreaterThanOrEqual(0.1);
    unmount();
  });
});

describe('the telltales do not fade with it', () => {
  /* The reason #134 took the dim off <html> in the first place. A
     warning lamp that dims with the cluster is a safety regression,
     and Track holds its lamp band outside its dimmed groups for
     exactly this. */
  it('renders them outside the dimmed container', () => {
    const unmount = mount({ brightness: 40 });
    const t = telltales();
    expect(t).not.toBeNull();
    expect(dimmed().contains(t)).toBe(false);
    unmount();
  });

  it('carries no filter of its own at any level', () => {
    for (const level of [100, 40, 10]) {
      const unmount = mount({ brightness: level });
      expect(telltales().getAttribute('style') || '').not.toMatch(/filter/);
      unmount();
    }
  });
});

describe('where the telltale row sits', () => {
  /* It was along the bottom. A cluster puts its warning lamps in the
     top band, in the driver's upper field of view - and on a twin-ring
     layout the bottom is the only strip wide enough for the car
     graphic, so the lamps were occupying the one space the centre
     feature needs.

     Asserted on the positioning class rather than a rendered
     rectangle: jsdom does no layout, so every getBoundingClientRect
     here is zero and a geometric assertion would pass whatever the
     class said. */
  const fs = require('fs');
  const path = require('path');
  const { stripComments } = require('../../../lib/stripComments');
  const src = stripComments(
    fs.readFileSync(path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8'),
  );

  it('is anchored to the top, not the bottom', () => {
    expect(src).toMatch(/className="absolute top-3 [^"]*" data-testid="dashboard-telltales"/);
    expect(src).not.toMatch(/bottom-3[^"]*" data-testid="dashboard-telltales"/);
  });

  it('is still outside the brightness dim', () => {
    /* Asked of the DOM, not of source order. The first version of
       this compared the two testids' positions in the file and
       asserted the lamps came first - which is not what "outside"
       means. A sibling that appears later in the source is still
       outside; a child that appears earlier would not be. The
       question is descendancy, and contains() answers it. */
    const unmount = mount();
    const dimmed = container.querySelector('[data-testid="dashboard-dimmed"]');
    const lamps = container.querySelector('[data-testid="dashboard-telltales"]');
    expect(dimmed).not.toBeNull();
    expect(lamps).not.toBeNull();
    expect(dimmed.contains(lamps)).toBe(false);
    unmount();
  });

  it('leaves the centre column clear of the top edge', () => {
    // The 72px speed readout was clipped by the top edge even before
    // the lamps arrived up there.
    expect(src).toMatch(/flex flex-col items-center pt-24/);
  });

  it('keeps a reserved channel between the two pods', () => {
    /* The gear stack and the speed readout run down the middle in an
       absolutely positioned column that takes no part in the gauge
       row, so without a reserved width the pods close up and the
       tach's 7 and 8 get drawn through the gear numerals. */
    expect(src).toMatch(/className="shrink-0" style=\{\{ width: 200 \}\}/);
  });

  it('puts the rpm figure on the dial rather than floating it', () => {
    expect(src).toMatch(/showDigitalValue/);
    expect(src).not.toMatch(/rpm-readout/);
  });
});
