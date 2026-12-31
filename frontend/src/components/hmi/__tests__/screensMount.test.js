/*
 * Every screen must be able to exist.
 *
 * Companion to cluster/__tests__/clusterMounts.test.js, which was
 * written after a black screen shipped: shift points were declared
 * below the closures that read them, so the cluster threw "Cannot
 * access 'shiftPoints' before initialization" on mount. It compiled,
 * and all 206 tests passed, because nothing rendered the component.
 *
 * The settings tabs had the same hole. They are where most of the
 * recent work has gone, and a tab that throws takes the whole
 * settings overlay with it - on a dash where settings is the only way
 * to reach brightness, units or Android Auto.
 *
 * These assert existence, not behaviour. They catch temporal dead
 * zones, hooks out of order, missing imports, bad destructures -
 * anything that throws on first render.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';

import ConnectivityTab from '../ConnectivityTab';
import GeneralSettingsTab from '../GeneralSettingsTab';
import DiagnosticsTab from '../DiagnosticsTab';
import ClusterTab from '../ClusterTab';
import AndroidAutoTab from '../AndroidAutoTab';
import Dashboard from '../Dashboard';
import fs from 'fs';
import path from 'path';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let saved = {};

beforeAll(() => {
  saved = {
    ws: global.WebSocket,
    fetch: global.fetch,
    raf: global.requestAnimationFrame,
  };
  global.WebSocket = SilentSocket;
  // Rejecting rather than returning empty: these tabs call real
  // endpoints, and a backend that is simply not there is the state a
  // bench Pi is actually in.
  global.fetch = () => Promise.reject(new Error('offline in tests'));
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
  global.IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  global.WebSocket = saved.ws;
  global.fetch = saved.fetch;
  global.requestAnimationFrame = saved.raf;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
  container = null;
  localStorage.clear();
});

function mountOnce(ui) {
  const root = createRoot(container);
  act(() => { root.render(ui); });
  return () => act(() => { root.unmount(); });
}

const wrap = (child) => (
  <SettingsProvider>
    <VehicleDataProvider>{child}</VehicleDataProvider>
  </SettingsProvider>
);

const TABS = [
  ['ConnectivityTab', <ConnectivityTab />],
  ['GeneralSettingsTab', <GeneralSettingsTab />],
  ['DiagnosticsTab', <DiagnosticsTab />],
  ['ClusterTab', <ClusterTab />],
  ['AndroidAutoTab', <AndroidAutoTab />],
];

describe('settings tabs mount', () => {
  it.each(TABS)('%s renders without throwing', (_name, element) => {
    let unmount;
    expect(() => { unmount = mountOnce(wrap(element)); }).not.toThrow();
    unmount();
  });

  it.each(TABS)('%s survives junk in stored settings', (_name, element) => {
    // A settings blob can be anything: half-written by a power cut,
    // or carried over from an older build. Nothing here may throw on
    // the way to rendering.
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2,
      brightness: null,
      units_temperature: 'furlongs',
      wifi_enabled: 'yes',
      chime_volume: [],
      redline: 'eight thousand',
    }));
    let unmount;
    expect(() => { unmount = mountOnce(wrap(element)); }).not.toThrow();
    unmount();
  });
});

describe('the classic cluster mounts', () => {
  // The hybrid one is covered in cluster/__tests__. This is the other
  // layout the registry can select, and until now nothing rendered it
  // either - so the same class of bug could ship to anyone running it.
  it('renders without throwing', () => {
    let unmount;
    expect(() => { unmount = mountOnce(wrap(<Dashboard />)); }).not.toThrow();
    unmount();
  });

  it('renders with settings that exercise the shift points', () => {
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, yellow_shift: 6200, red_shift: 7100, redline: 7600,
    }));
    let unmount;
    expect(() => { unmount = mountOnce(wrap(<Dashboard />)); }).not.toThrow();
    unmount();
  });
});

describe('the Default Layout reads the tach settings', () => {
  /* The scale and the redline were literals in the markup here -
   * max={8000} redlineStart={7000} - so both controls worked on the
   * Track cluster and silently did nothing on this one. That is the
   * #137 shape, and the gauge face being a PNG painted to 8000 is
   * what hid it: the drawn ticks moved and the painted dial behind
   * them did not.
   *
   * Asserted by reading the numerals back off the mounted cluster,
   * not by scanning the source, because a source scan passes the
   * moment someone moves the literal into a variable. */
  const numeralsOf = () => [...container.querySelectorAll('text')]
    .map((t) => t.textContent);

  it('counts to the scale the settings ask for', () => {
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, tach_max_rpm: 11000, redline_start: 9000,
    }));
    const unmount = mountOnce(wrap(<Dashboard />));
    const t = numeralsOf();
    expect(t).toContain('11');
    expect(t).toContain('10');
    unmount();
  });

  /* The numerals and the scale have to be the SAME scale.
   *
   * Numerals come from the tick list and the red band from the
   * maximum, so hardcoding one and deriving the other leaves a dial
   * that counts to eleven with its redline computed against eight -
   * which puts the red zone off the end of the dial, and nothing
   * renders to say so. That exact split is what the PNG face did for
   * years. Red ticks existing at all is the cheapest proof the two
   * agree. */
  it('puts the red band on the dial it actually drew', () => {
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, tach_max_rpm: 11000, redline_start: 9000,
    }));
    const unmount = mountOnce(wrap(<Dashboard />));
    /* Which numerals are red, not merely that some are. Asserting
     * "there is red somewhere" passed with the redline hardcoded to
     * 7000 against an 11000 dial, because 7000 is still on the dial -
     * it was just the wrong four numerals. A break-test found that. */
    const red = [...container.querySelectorAll('text[fill="#dc2626"]')]
      .map((t) => t.textContent);
    expect(red).toEqual(['9', '10', '11']);
    unmount();
  });

  it('moves the red band when the redline setting moves', () => {
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, tach_max_rpm: 11000, redline_start: 7000,
    }));
    const unmount = mountOnce(wrap(<Dashboard />));
    const red = [...container.querySelectorAll('text[fill="#dc2626"]')]
      .map((t) => t.textContent);
    expect(red).toEqual(['7', '8', '9', '10', '11']);
    unmount();
  });

  it('counts to a different scale when the setting changes', () => {
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, tach_max_rpm: 8000, redline_start: 7000,
    }));
    const unmount = mountOnce(wrap(<Dashboard />));
    const t = numeralsOf();
    expect(t).toContain('8');
    expect(t).not.toContain('11');
    unmount();
  });

  /* VTEC came from `rpm >= 3000` on an engine whose cam changes at
   * 5800, and lit whether or not an ECU was attached. With no signal
   * arriving the indicator must not be drawn at all - a dark VTEC
   * wordmark is a claim that the cam has not changed, and with no
   * ECU link that is not this dash's claim to make. */
  /* VTEC came from `rpm >= 3000` on an engine whose cam changes at
   * 5800, so it lit 2800 rpm early during ordinary driving and lit
   * whether or not an ECU was attached. It reads vtec_active now,
   * the same signal the Track cluster took in #164.
   *
   * Note what is NOT asserted here: that the indicator disappears.
   * With no source status the availability helper answers UNKNOWN,
   * which this project counts as available on purpose - dimming on a
   * missed poll would make the whole cluster flicker. So the honest
   * state here is the dark one, exactly as on Track. */
  it('puts the VTEC indicator only on the tachometer', () => {
    localStorage.removeItem('fran.dashboard.settings.v2');
    const unmount = mountOnce(wrap(<Dashboard />));
    const marks = container.querySelectorAll('[data-testid="vtec-indicator"]');
    expect(marks).toHaveLength(1);
    unmount();
  });

  it('does not light VTEC off the rev counter', () => {
    localStorage.removeItem('fran.dashboard.settings.v2');
    const unmount = mountOnce(wrap(<Dashboard />));
    const mark = container.querySelector('[data-testid="vtec-indicator"]');
    /* rpm is 0 here, but that is not the point: the point is that the
     * state is decided by the signal rather than by a threshold. */
    expect(mark.getAttribute('data-state')).not.toBe('on');
    unmount();
  });

  /* Stated as the condition rather than hunted for as a pattern.
   * The first version of this looked for a vtec assignment mentioning
   * rpm anywhere before the next semicolon - which, inside a JSX
   * block that contains no semicolons at all, happily matched the
   * comment "RPM Digital Readout" several elements later. A guard
   * that fires on a nearby comment is noise. */
  it('decides VTEC from the signal, not from a threshold', () => {
    const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const pod = read('Retro89Cluster.jsx');
    const dash = read('Dashboard.jsx');

    expect(pod).toContain("const inVtec = vtecState === 'on';");
    /* The prop, not the word. Both files carry notes explaining that
     * the fabricated range was removed, and a guard that fires on the
     * note teaches people to delete the note. */
    expect(pod).not.toMatch(/vtecRange\s*[={,}]/);
    expect(dash).not.toMatch(/vtecRange\s*[={,}]/);
    expect(dash).toContain("vtecIndicatorState(");
  });
});

describe('the Android Auto mark follows the phone, not the emulator', () => {
  const fs = require('fs');
  const path = require('path');
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  /*
   * The mark by the settings cog polled /api/dhu/status - the
   * Desktop Head Unit, which is the development emulator. On the car
   * there is no DHU, so it never appeared however connected the
   * phone was, while the lower zone's button, on the real handoff
   * state, did.
   *
   * Two indicators for one fact, reading two different sources, and
   * the one in the obvious place was wired to the one that is never
   * true on the hardware.
   */
  it('the mark reads the handoff, not the DHU', () => {
    expect(src).toMatch(/visible=\{aaActive\}/);
    expect(src).not.toMatch(/<AALogoIndicator visible=\{dhuRunning\}/);
    expect(src).toMatch(/const aaHandoff = useScreenHandoff\(\)/);
  });

  /* Foreground as well as background: the phone is connected in
     both, and the mark is about the phone. */
  it('counts both handoff states as connected', () => {
    expect(src).toMatch(/aaHandoff\.state === 'background' \|\| aaHandoff\.state === 'foreground'/);
  });

  /* The emulator is a real thing, just not this one - its own
     controls still read it. */
  it('leaves the DHU poll alone for the emulator controls', () => {
    expect(src).toMatch(/api\/dhu\/status/);
    expect(src).toMatch(/const \[dhuRunning, setDhuRunning\]/);
  });
});
