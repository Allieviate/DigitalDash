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
import SavedDevicesTab from '../SavedDevicesTab';
import AndroidAutoTab from '../AndroidAutoTab';
import Dashboard from '../Dashboard';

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
  ['SavedDevicesTab', <SavedDevicesTab />],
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
