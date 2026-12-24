/*
 * The cluster must actually mount.
 *
 * This exists because of a black screen that shipped. The shift
 * points were declared below the useMemo and useCallback that read
 * them; `const` hoists without initialising, so those closures hit
 * the temporal dead zone and the cluster threw "Cannot access
 * 'shiftPoints' before initialization" the moment it mounted. The
 * boot sequence completed normally and then the screen went black.
 *
 * It compiled cleanly. Every one of the 206 tests passed. Nothing
 * caught it because nothing rendered this component - the suite was
 * entirely pure functions, which test what a layout computes and not
 * whether it can exist.
 *
 * So this asserts almost nothing about behaviour and everything about
 * existence. It catches the whole class: temporal dead zones, hooks
 * called conditionally or out of order, a missing import, a bad
 * destructure - anything that throws on first render.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import Hybrid from '../layouts/Hybrid';
import { SettingsProvider } from '../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../contexts/VehicleDataContext';

// jsdom has no WebSocket and no useful fetch, and the vehicle data
// context reaches for both. Stubbed rather than mocked out, so the
// providers run their real code paths.
class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {}
  close() {}
  addEventListener() {}
  removeEventListener() {}
}

let container;
let originalWebSocket;
let originalFetch;
let originalRaf;

beforeAll(() => {
  originalWebSocket = global.WebSocket;
  originalFetch = global.fetch;
  originalRaf = global.requestAnimationFrame;

  global.WebSocket = SilentSocket;
  global.fetch = () => Promise.reject(new Error('offline in tests'));
  // Returning a handle but never calling back: the animation loop
  // registers and then simply never runs, which is what we want - we
  // are testing that it mounts, not that it animates.
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};

  // React 19 wants this flag for act().
  global.IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  global.WebSocket = originalWebSocket;
  global.fetch = originalFetch;
  global.requestAnimationFrame = originalRaf;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  container.remove();
  container = null;
});

function mount(ui) {
  const root = createRoot(container);
  act(() => { root.render(ui); });
  return () => act(() => { root.unmount(); });
}

const withProviders = (child) => (
  <SettingsProvider>
    <VehicleDataProvider>
      {child}
    </VehicleDataProvider>
  </SettingsProvider>
);

describe('the hybrid cluster mounts', () => {
  it('renders without throwing', () => {
    let unmount;
    expect(() => { unmount = mount(withProviders(<Hybrid />)); }).not.toThrow();
    expect(container.querySelector('svg')).not.toBeNull();
    unmount();
  });

  it('renders with settings that exercise the shift points', () => {
    // The values that broke it were read inside useMemo/useCallback,
    // so a mount that never touches them would not have caught it.
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, yellow_shift: 6200, red_shift: 7100, redline: 7600,
      brightness: 45,
    }));
    let unmount;
    expect(() => { unmount = mount(withProviders(<Hybrid />)); }).not.toThrow();
    unmount();
    localStorage.clear();
  });

  it('renders with a redline above the dial full scale', () => {
    // 8500 against CRESCENT.maxRpm of 8000 - the case redlineFromCell
    // clamps. Unclamped it indexes past the last cell.
    localStorage.setItem('fran.dashboard.settings.v2', JSON.stringify({
      version: 2, redline: 8500, yellow_shift: 7000,
    }));
    let unmount;
    expect(() => { unmount = mount(withProviders(<Hybrid />)); }).not.toThrow();
    unmount();
    localStorage.clear();
  });

  it('renders with no stored settings at all', () => {
    // A fresh card, which is how a replacement Pi starts.
    localStorage.clear();
    let unmount;
    expect(() => { unmount = mount(withProviders(<Hybrid />)); }).not.toThrow();
    unmount();
  });
});
