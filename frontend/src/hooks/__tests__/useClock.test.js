/*
 * The wire between the setting and the screen.
 *
 * clockFormat.test.js pins the two forms thoroughly - midnight, noon,
 * the leading zero, the meridiem - and every one of those passed with
 * App.js ignoring the setting and hardcoding 12-hour. So did the
 * other 1,343. A pure helper with good tests and no caller is a fix
 * on paper, which is the second time that shape has turned up
 * tonight.
 *
 * So this drives the hook through the real SettingsProvider: flip the
 * setting the way the settings screen does, and check the string the
 * cluster would draw actually changes.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { useClock, CLOCK_TICK_MS } from '../useClock';
import { SettingsProvider, useSettings } from '../../contexts/SettingsContext';

let container;
let root;
let seen;
let update;

const Probe = () => {
  seen = useClock();
  const { updateSetting } = useSettings();
  update = updateSetting;
  return null;
};

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  seen = undefined;
  update = undefined;
});

afterEach(() => {
  if (root) act(() => root.unmount());
  root = null;
  container.remove();
  localStorage.clear();
});

const mount = () => {
  root = createRoot(container);
  act(() => root.render(<SettingsProvider><Probe /></SettingsProvider>));
};

describe('the clock follows the setting', () => {
  it('starts on 12-hour', () => {
    mount();
    expect(seen).toMatch(/[AP]M/i);
  });

  /* The one that was missing. */
  it('switches to 24-hour when the setting is turned on', async () => {
    mount();
    await act(async () => { await update('clock_24h', true); });
    expect(seen).not.toMatch(/[AP]M/i);
  });

  it('switches back', async () => {
    mount();
    await act(async () => { await update('clock_24h', true); });
    await act(async () => { await update('clock_24h', false); });
    expect(seen).toMatch(/[AP]M/i);
  });

  it('actually changes the string, not just the suffix', async () => {
    mount();
    const twelve = seen;
    await act(async () => { await update('clock_24h', true); });
    expect(seen).not.toBe(twelve);
  });

  /* Changed by someone watching the screen, so it cannot wait up to
     twenty seconds for the next tick to take effect. */
  it('changes immediately, without waiting for the tick', async () => {
    mount();
    const before = seen;
    await act(async () => { await update('clock_24h', true); });
    // No timer advanced at all.
    expect(seen).not.toBe(before);
  });

  it('starts on 24-hour if that is what was saved', async () => {
    mount();
    await act(async () => { await update('clock_24h', true); });
    await act(async () => { root.unmount(); });
    root = null;

    mount();
    expect(seen).not.toMatch(/[AP]M/i);
  });
});

describe('the tick', () => {
  it('is once per some seconds, not per frame', () => {
    expect(CLOCK_TICK_MS).toBeGreaterThanOrEqual(1000);
  });

  /* Lag behind the real minute has to stay well under one, or the
     dash clock visibly disagrees with a phone sitting next to it. */
  it('is fast enough that the minute is never far wrong', () => {
    expect(CLOCK_TICK_MS).toBeLessThanOrEqual(30000);
  });

  it('keeps updating while mounted', () => {
    jest.useFakeTimers();
    try {
      mount();
      const spy = jest.spyOn(Date.prototype, 'toLocaleTimeString');
      const before = spy.mock.calls.length;
      act(() => { jest.advanceTimersByTime(CLOCK_TICK_MS * 2); });
      expect(spy.mock.calls.length).toBeGreaterThan(before);
      spy.mockRestore();
    } finally {
      jest.useRealTimers();
    }
  });
});

/*
 * App actually calls it.
 *
 * A source check, which is weaker than rendering and is used here on
 * purpose: mounting App means the router, the boot sequence and a
 * backend poll, and a test that heavy fails for a dozen reasons that
 * have nothing to do with the clock.
 *
 * The specific thing it protects against was a real break test on
 * this change: replacing App's `useClock()` call with an empty string
 * left all nine tests above passing. The hook was correct and
 * unreached - the same shape, three times tonight, as a tested pure
 * function with no caller.
 */
describe('App is wired to the hook', () => {
  const fs = require('fs');
  const path = require('path');
  const APP = fs.readFileSync(
    path.join(__dirname, '..', '..', 'App.js'), 'utf8'
  );

  /* Comments stripped first. A guard that matches its own
     explanation is this project's lesson number two, walked into
     twice already. */
  const code = APP
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('left real code behind after stripping comments', () => {
    expect(code).toContain('function App');
  });

  it('imports the hook', () => {
    expect(code).toMatch(/import\s*\{[^}]*useClock[^}]*\}\s*from/);
  });

  it('calls it and does not fake the value', () => {
    expect(code).toMatch(/const\s+clock\s*=\s*useClock\(\)/);
  });

  it('hands the result to the cluster', () => {
    expect(code).toMatch(/clock=\{clock\}/);
  });
});
