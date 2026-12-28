/*
 * The driver is told what hiding a telltale costs.
 *
 * LAMP_CONSEQUENCE is one plain sentence per lamp naming what that
 * lamp failing to reach you actually means. It was written alongside
 * `lamp_visibility` and then rendered nowhere at all, because there
 * was no settings control to put it on - so for its whole life it was
 * copy that existed, was tested for length, and could not be read by
 * anybody.
 *
 * Now that there is a screen, this pins the part that matters: the
 * sentence appears when the lamp is switched off, and not before.
 * Showing it permanently would make it wallpaper; showing it never is
 * where this started.
 *
 * Written because a deliberate break - replacing the render condition
 * with `false` - left every other test in this change green. The
 * copy's existence was pinned. Its visibility was not.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { VehicleParamsTab } from '../SettingsTab';
import { LAMP_CONSEQUENCE } from '../WarningPanel';
import { SettingsProvider, DEFAULT_SETTINGS } from '../../../contexts/SettingsContext';

const KEY = 'fran.dashboard.settings.v2';

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
});

afterEach(() => { container.remove(); container = null; });

function mount(visibility) {
  if (visibility) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, lamp_visibility: visibility }));
  }
  const root = createRoot(container);
  act(() => { root.render(<SettingsProvider><VehicleParamsTab /></SettingsProvider>); });
  return () => act(() => { root.unmount(); });
}

const consequence = (key) =>
  container.querySelector(`[data-testid="lamp-consequence-${key}"]`);

const HIDEABLE = Object.keys(DEFAULT_SETTINGS.lamp_visibility);

describe('with everything shown', () => {
  it('offers a switch for each hideable lamp', () => {
    const unmount = mount(null);
    const boxes = [...container.querySelectorAll('input[type="checkbox"]')];
    expect(boxes.length).toBeGreaterThanOrEqual(HIDEABLE.length);
    unmount();
  });

  it.each(HIDEABLE)('says nothing about the cost of hiding %s', (key) => {
    const unmount = mount(null);
    expect(consequence(key)).toBeNull();
    unmount();
  });
});

describe('the moment one is switched off', () => {
  it.each(HIDEABLE)('spells out what hiding %s costs', (key) => {
    const unmount = mount({ [key]: false });
    const el = consequence(key);
    expect(el).not.toBeNull();
    expect(el.textContent).toBe(LAMP_CONSEQUENCE[key]);
    unmount();
  });

  it('warns about that lamp only, not the others', () => {
    const unmount = mount({ check_engine: false });
    expect(consequence('check_engine')).not.toBeNull();
    for (const key of HIDEABLE.filter((k) => k !== 'check_engine')) {
      expect(consequence(key)).toBeNull();
    }
    unmount();
  });

  it('warns about each of them when all are switched off', () => {
    const unmount = mount(Object.fromEntries(HIDEABLE.map((k) => [k, false])));
    for (const key of HIDEABLE) expect(consequence(key)).not.toBeNull();
    unmount();
  });
});

describe('the switch actually writes the setting', () => {
  /* The last link in the chain. Everything else here proves the screen
     reacts to a stored value, and the band tests prove the cluster
     honours one - but nothing proved the checkbox was wired to
     anything at all. Replacing its onChange with a no-op left all 85
     tests green, which is a control that looks alive and does
     nothing: the very thing this change set out to fix. */
  const toggle = (label) => container.querySelector(`input[aria-label="${label}"]`);

  it('starts on and turns off', () => {
    const unmount = mount(null);
    const box = toggle('Check engine');
    expect(box).not.toBeNull();
    expect(box.checked).toBe(true);

    act(() => { box.click(); });

    const stored = JSON.parse(localStorage.getItem(KEY));
    expect(stored.lamp_visibility.check_engine).toBe(false);
    unmount();
  });

  it('brings up that lamp\'s consequence once it is off', () => {
    const unmount = mount(null);
    expect(consequence('check_engine')).toBeNull();

    act(() => { toggle('Check engine').click(); });

    const el = consequence('check_engine');
    expect(el).not.toBeNull();
    expect(el.textContent).toBe(LAMP_CONSEQUENCE.check_engine);
    unmount();
  });

  it('turns back on again, and leaves the others alone', () => {
    const unmount = mount({ check_engine: false, low_fuel: false });

    act(() => { toggle('Check engine').click(); });

    const stored = JSON.parse(localStorage.getItem(KEY));
    expect(stored.lamp_visibility.check_engine).toBe(true);
    expect(stored.lamp_visibility.low_fuel).toBe(false);
    expect(consequence('check_engine')).toBeNull();
    expect(consequence('low_fuel')).not.toBeNull();
    unmount();
  });
});

describe('the copy itself', () => {
  /* The sentence has to name a consequence, not restate the label.
     "Hides the check engine light" would satisfy a length check and
     tell the driver nothing they did not already know by flicking
     the switch. */
  it.each(HIDEABLE)('gives %s a real sentence', (key) => {
    const text = LAMP_CONSEQUENCE[key];
    expect(typeof text).toBe('string');
    expect(text.length).toBeGreaterThan(60);
    expect(text).toMatch(/Hidden|hiding|hide/i);
  });

  it('covers every hideable lamp and nothing that cannot be hidden', () => {
    expect(Object.keys(LAMP_CONSEQUENCE).sort()).toEqual([...HIDEABLE].sort());
  });
});
