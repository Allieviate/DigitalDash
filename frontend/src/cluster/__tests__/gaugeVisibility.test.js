/*
 * The gauge toggles work on the cluster that ships.
 *
 * `gauge_visibility` was read by InfoGauges alone - the Default
 * Layout - while the settings screen offered Coolant / Battery / Fuel
 * / Oil pressure under the words "Switch a gauge off and it is gone".
 *
 * Coolant and fuel ARE on Track, as the two edge gauges. So the owner
 * could switch one off, watch it stay exactly where it was, and
 * reasonably conclude the dash was broken. That is the #137 shape -
 * a control that works on one cluster and silently does nothing on
 * another - and it was left alone on purpose until the Default Layout
 * became the work, because wiring it the other way round would have
 * built on something undecided.
 *
 * Battery and oil pressure have no gauge on Track at all, and that is
 * not a bug to fix here: battery is a telltale and oil pressure is
 * one of the middle readouts. The settings screen says which toggles
 * only mean something on the Default Layout, which is the honest
 * version of a switch that cannot do anything where you are standing.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import { EdgeGauges } from '../chrome';
import {
  SettingsProvider, DEFAULT_SETTINGS, sanitizeSettings,
} from '../../contexts/SettingsContext';
import { stripComments } from '../../lib/stripComments';
import { entryFor } from '../../lib/sourceEntry';

const KEY = 'fran.dashboard.settings.v2';

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
});

afterEach(() => { container.remove(); container = null; });

function draw(visibility) {
  if (visibility) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, gauge_visibility: visibility }));
  }
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <svg>
          <EdgeGauges coolantC={88} coolantAvailable fuelFrac={0.6} fuelAvailable />
        </svg>
      </SettingsProvider>
    );
  });
  return () => act(() => root.unmount());
}

/* The gauges have no testid of their own, so they are counted by the
 * letters at each end of their scales - H/C on the coolant side, F/E
 * on the fuel side. Those are the thing a driver actually looks for,
 * which makes them a fair proxy for "is this gauge on screen". */
const letters = () => [...container.querySelectorAll('text')].map((t) => t.textContent);

describe('both gauges, by default', () => {
  it('draws the coolant and fuel scales', () => {
    const unmount = draw(null);
    const t = letters();
    expect(t).toEqual(expect.arrayContaining(['H', 'C', 'F', 'E']));
    unmount();
  });

  it('ships with every gauge on', () => {
    for (const v of Object.values(DEFAULT_SETTINGS.gauge_visibility)) {
      expect(v).toBe(true);
    }
  });
});

describe('switching one off', () => {
  it('takes the coolant gauge away and leaves fuel', () => {
    const unmount = draw({ coolant: false });
    const t = letters();
    expect(t).not.toContain('H');
    expect(t).not.toContain('C');
    expect(t).toEqual(expect.arrayContaining(['F', 'E']));
    unmount();
  });

  it('takes the fuel gauge away and leaves coolant', () => {
    const unmount = draw({ fuel: false });
    const t = letters();
    expect(t).not.toContain('F');
    expect(t).not.toContain('E');
    expect(t).toEqual(expect.arrayContaining(['H', 'C']));
    unmount();
  });

  it('can take both away', () => {
    const unmount = draw({ coolant: false, fuel: false });
    expect(letters()).toEqual([]);
    unmount();
  });

  /* Absent means on, and so does rubbish. A settings blob written
   * before these keys existed has no opinion, and a gauge it never
   * heard of must not vanish because of that.
   *
   * Where that guarantee actually lives is worth knowing, because it
   * is not in the selector. `sanitizeSettings` spreads the defaults
   * into every map it returns and accepts only booleans, so by the
   * time a component reads `gauge_visibility` no sub-key is missing
   * and no value is junk. A break-test proved it: changing the check
   * from "is not false" to "is true" altered nothing at all, because
   * neither case it guards against can reach the component.
   *
   * So these two cases pass through the real settings path, and the
   * sanitiser is pinned directly below. Testing it through the
   * component alone would be testing the sanitiser by accident. */
  it('treats a missing key as on', () => {
    const unmount = draw({ fuel: true });
    expect(letters()).toEqual(expect.arrayContaining(['H', 'C', 'F', 'E']));
    unmount();
  });

  it('treats a junk value as on rather than hiding the gauge', () => {
    const unmount = draw({ coolant: 'nope', fuel: null });
    expect(letters()).toEqual(expect.arrayContaining(['H', 'C', 'F', 'E']));
    unmount();
  });
});

describe('where the defaulting really happens', () => {
  it('fills in every gauge key the caller left out', () => {
    const out = sanitizeSettings({ gauge_visibility: { fuel: false } }).gauge_visibility;
    expect(out).toEqual({ ...DEFAULT_SETTINGS.gauge_visibility, fuel: false });
  });

  it('keeps a non-boolean from reaching the cluster', () => {
    const out = sanitizeSettings({ gauge_visibility: { coolant: 'nope' } }).gauge_visibility;
    expect(out.coolant).toBe(true);
  });

  it('drops a gauge key nobody knows', () => {
    const out = sanitizeSettings({ gauge_visibility: { invented: false } }).gauge_visibility;
    expect(out).not.toHaveProperty('invented');
  });
});

describe('the settings screen tells the truth about reach', () => {
  const src = stripComments(fs.readFileSync(
    path.join(__dirname, '..', '..', 'components', 'hmi', 'SettingsTab.jsx'), 'utf8'
  ));

  /* The two that cannot work on Track have to say so. A switch that
   * does nothing where you are standing, with nothing on screen to
   * explain it, is the thing this whole change is about. */
  /* Bounded at the next key rather than a fixed 460 characters. The
     window reached past the end of its own entry and into the one
     after, so deleting the phrase from an entry whose neighbour also
     carries it left the test green - proved by making that break in
     the lamp version of this test. */
  it.each(['battery', 'oil_pressure'])('says %s is Default Layout only', (key) => {
    expect(src).toContain(`key: '${key}'`);
    expect(entryFor(src, key)).toMatch(/Default Layout only/);
  });

  /* Hiding the fuel gauge on Track removes the only low-fuel
   * indication there is - the band has no fuel telltale, so the edge
   * gauge marker is it. The driver is allowed to do that; they are
   * not allowed to do it without being told. */
  it('warns that hiding fuel removes the low-fuel warning on Track', () => {
    expect(entryFor(src, 'fuel')).toMatch(/low-fuel/);
  });

  it('offers a toggle for each gauge the settings store knows', () => {
    for (const key of Object.keys(DEFAULT_SETTINGS.gauge_visibility)) {
      expect(src).toContain(`key: '${key}'`);
    }
  });
});
