/**
 * The notification slot, and the fact that everything in it is made up.
 *
 * FRAN has no door, hood, trunk or belt switch wired to anything FRANK
 * can read. KPro broadcasts rpm, speed, gear, battery, coolant, intake
 * air, MAP, throttle and the check-engine bit, and nothing else. So
 * every notification this produces is fabricated, which is in direct
 * tension with the rule the rest of the dash is built on - a driver
 * who sees DOOR AJAR pulls over and checks their doors.
 *
 * The tests that matter most here are therefore not about the look.
 * They are the ones holding the default off, the tag on, and the
 * cadence irregular.
 */

import React from 'react';
import { act } from 'react';
import fs from 'fs';
import path from 'path';
import { createRoot } from 'react-dom/client';

import {
  NOTIFICATIONS, SHOW_MS, GAP_MIN_MS, GAP_MAX_MS,
  nextGapMs, pickNotification, SCRIM_STOPS,
} from '../notifications';
import { NotificationSlot } from '../chrome';
import { DEFAULT_SETTINGS } from '../../contexts/SettingsContext';

describe('the setting', () => {
  it('is off by default, and that is not a matter of taste', () => {
    // A fabricated warning is the strongest form of the mistake the
    // honesty rule exists to prevent. Nothing about wanting to look
    // at the slot changes that.
    expect(DEFAULT_SETTINGS.demo_notifications).toBe(false);
  });

  it('is strictly false, not merely falsy', () => {
    // The hook tests === true, so a stored 0, '' or null reads as off
    // rather than as something to interpret.
    expect(DEFAULT_SETTINGS.demo_notifications).not.toBeUndefined();
    expect(typeof DEFAULT_SETTINGS.demo_notifications).toBe('boolean');
  });
});

describe('the gap between notices', () => {
  it('is drawn from a window rather than being fixed', () => {
    /* Asked for directly: "not like every single 10 minutes or
       anything like that. It can queue randomly." A fixed cadence
       reads as a demo loop. */
    const gaps = [0, 0.25, 0.5, 0.75, 0.999].map(nextGapMs);
    expect(new Set(gaps).size).toBe(gaps.length);
  });

  it('stays inside the window at the extremes', () => {
    expect(nextGapMs(0)).toBe(GAP_MIN_MS);
    expect(nextGapMs(1)).toBe(GAP_MAX_MS);
    for (const r of [0, 0.3, 0.6, 1]) {
      expect(nextGapMs(r)).toBeGreaterThanOrEqual(GAP_MIN_MS);
      expect(nextGapMs(r)).toBeLessThanOrEqual(GAP_MAX_MS);
    }
  });

  it('clamps a value outside 0..1 rather than running away', () => {
    expect(nextGapMs(-5)).toBe(GAP_MIN_MS);
    expect(nextGapMs(99)).toBe(GAP_MAX_MS);
    expect(nextGapMs(NaN)).toBeGreaterThanOrEqual(GAP_MIN_MS);
    expect(nextGapMs(undefined)).toBeLessThanOrEqual(GAP_MAX_MS);
  });

  it('leaves a notice up long enough to read and not longer', () => {
    expect(SHOW_MS).toBeGreaterThan(2500);
    expect(SHOW_MS).toBeLessThan(12000);
    // And the gap is always longer than the notice, or they overlap.
    expect(GAP_MIN_MS).toBeGreaterThan(SHOW_MS);
  });
});

describe('which notice comes up', () => {
  it('covers the whole catalogue across the range', () => {
    const seen = new Set();
    for (let i = 0; i < 100; i += 1) {
      seen.add(pickNotification(i / 100, null).id);
    }
    expect(seen.size).toBe(NOTIFICATIONS.length);
  });

  it('never repeats the one just shown', () => {
    /* Two of the same in a row reads as the dash being stuck rather
       than as two events, and with seven entries a naive pick
       repeats about one time in seven. */
    for (const last of NOTIFICATIONS.map((n) => n.id)) {
      for (let i = 0; i < 50; i += 1) {
        expect(pickNotification(i / 50, last).id).not.toBe(last);
      }
    }
  });

  it('still returns something when handed nonsense', () => {
    for (const r of [undefined, NaN, -1, 2]) {
      expect(pickNotification(r, null)).toBeTruthy();
      expect(pickNotification(r, null).text).toBeTruthy();
    }
  });

  it('marks the belt as the more urgent tone', () => {
    const belt = NOTIFICATIONS.find((n) => n.id === 'belt');
    const door = NOTIFICATIONS.find((n) => n.id === 'door_fl');
    expect(belt.tone).toBe('alert');
    expect(door.tone).toBe('warn');
    expect(belt.tone).not.toBe(door.tone);
  });

  it('names which door, rather than just saying a door is open', () => {
    // The owner's own ask: show WHICH door. A cluster that says "door
    // open" sends you round all four.
    const doors = NOTIFICATIONS.filter((n) => n.id.startsWith('door_'));
    expect(doors).toHaveLength(4);
    expect(new Set(doors.map((d) => d.text)).size).toBe(4);
  });
});

describe('the scrim', () => {
  it('fades to nothing at the edge', () => {
    /* So a notice dims the band it sits in without flattening the
       readouts either side, and the zone comes back exactly as it
       was. The owner described wanting it to "kind of blur it out...
       and then when it goes away, it returns back to the way it
       was". */
    expect(SCRIM_STOPS[0].opacity).toBeGreaterThan(0.5);
    expect(SCRIM_STOPS[SCRIM_STOPS.length - 1].opacity).toBe(0);
  });

  it('gets weaker outward, never stronger', () => {
    for (let i = 1; i < SCRIM_STOPS.length; i += 1) {
      expect(SCRIM_STOPS[i].opacity).toBeLessThanOrEqual(SCRIM_STOPS[i - 1].opacity);
      expect(SCRIM_STOPS[i].offset).toBeGreaterThan(SCRIM_STOPS[i - 1].offset);
    }
  });

  it('is opacity, not a blur', () => {
    // The Pi's V3D GPU is poor at filters and backdrop-filter is the
    // worst of them: it reads back everything behind the element every
    // frame. No blur, anywhere, is a standing rule in this project.
    for (const stop of SCRIM_STOPS) {
      expect(typeof stop.opacity).toBe('number');
    }
  });
});

describe('what the slot renders', () => {
  let container;

  beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });
  afterEach(() => { container.remove(); container = null; });

  const draw = (props) => {
    const root = createRoot(container);
    act(() => {
      root.render(<svg><NotificationSlot {...props} /></svg>);
    });
    return () => act(() => { root.unmount(); });
  };

  it('draws nothing at all when there is no notice', () => {
    const unmount = draw({ note: null });
    expect(container.querySelector('[data-testid="notification-slot"]')).toBeNull();
    unmount();
  });

  it('draws the text when there is one', () => {
    const unmount = draw({ note: NOTIFICATIONS[0] });
    expect(container.querySelector('[data-testid="notification-text"]').textContent)
      .toBe(NOTIFICATIONS[0].text);
    unmount();
  });

  it('carries the SIMULATED tag', () => {
    /* The honest part, and the arguable one - it costs a little of
       the look, and the look is the point of the feature. Shipping an
       unmarked fabricated warning is the one thing this project has
       consistently refused to do, so it is on until the owner says
       otherwise. */
    const unmount = draw({ note: NOTIFICATIONS[0] });
    expect(container.querySelector('[data-testid="notification-simulated"]'))
      .not.toBeNull();
    unmount();
  });

  it('drops the tag when the notice is a real measurement', () => {
    // When door switches exist they feed this same slot, and then the
    // tag would be the lie.
    const unmount = draw({ note: NOTIFICATIONS[0], simulated: false });
    expect(container.querySelector('[data-testid="notification-simulated"]'))
      .toBeNull();
    expect(container.querySelector('[data-testid="notification-text"]'))
      .not.toBeNull();
    unmount();
  });

  it('lays a scrim behind it', () => {
    const unmount = draw({ note: NOTIFICATIONS[0] });
    const scrim = container.querySelector('[data-testid="notification-scrim"]');
    expect(scrim).not.toBeNull();
    expect(scrim.getAttribute('fill')).toBe('url(#cl-noticescrim)');
    unmount();
  });

  it('covers the whole lower zone, not just the text', () => {
    const unmount = draw({ note: NOTIFICATIONS[0] });
    const scrim = container.querySelector('[data-testid="notification-scrim"]');
    expect(Number(scrim.getAttribute('width'))).toBeGreaterThan(1000);
    unmount();
  });
});

/**
 * How the notice reads, and the slot the car will sit in.
 *
 * The owner sent a photograph of a factory cluster doing this: a
 * small plan-view car with the open door swung out in red, and the
 * message in plain words beside it. These hold the half of that
 * which is buildable today - the words - and keep the reasoning
 * about the other half from being lost.
 */
describe('the notice reads as words, not as an alarm', () => {
  const SLOT = () => fs.readFileSync(
    path.join(__dirname, '..', 'chrome.jsx'), 'utf8',
  );

  test.each(NOTIFICATIONS.map((n) => [n.id, n.text]))(
    '%s is title case, not block capitals', (id, text) => {
      expect(text).not.toBe(text.toUpperCase());
      /* Every word starts with a capital and carries on in lower
         case: "Rear Right Door Open". */
      for (const word of text.split(' ')) {
        expect(word).toMatch(/^[A-Z][a-z]*$/);
      }
    },
  );

  test('the tracking that capitals needed is gone', () => {
    /* Letter spacing exists to keep capitals legible. On title case
       at six words it was the difference between a line that fits
       the band and one that crowds its own edges. */
    const spacing = Number(
      SLOT().match(/letterSpacing="([\d.]+)"[^>]*data-testid="notification-text"/s)[1],
    );
    expect(spacing).toBeLessThan(1.5);
  });

  test('the text still carries which door it is', () => {
    /* The photograph just says "Door Open", because the car beside
       it says which one. Nothing says which here yet, so the words
       have to - and four distinct strings is not enough to prove
       that, since four different vague strings are also distinct.
       Each one has to locate the door. */
    const doors = NOTIFICATIONS.filter((n) => n.id.startsWith('door_'));
    expect(doors).toHaveLength(4);
    expect(new Set(doors.map((n) => n.text)).size).toBe(4);
    for (const door of doors) {
      expect(door.text).toMatch(/Driver|Passenger|Rear|Front|Left|Right/);
    }
  });
});

describe('the car slot', () => {
  const SLOT = () => fs.readFileSync(
    path.join(__dirname, '..', 'chrome.jsx'), 'utf8',
  );

  test('nothing is drawn in it yet', () => {
    /* There is no asset and no door switch wired, so a car here
       would have nothing to report. */
    const src = SLOT();
    const i = src.indexOf('export const NotificationSlot');
    const body = src.slice(i, src.indexOf('export const LowerZone'));
    expect(body).not.toMatch(/<CarPanels|<Car\b|carPaths/);
  });

  test('the plan-view finding is recorded where the car will go', () => {
    /* This is the expensive part of the first attempt and the thing
       most likely to be re-learned: in three quarter view the far
       doors are hidden by the roof at every angle worth using, and
       from directly above nothing occludes anything. */
    const src = SLOT();
    const i = src.indexOf('export const NotificationSlot');
    const head = src.slice(Math.max(0, i - 1400), i);
    expect(head).toMatch(/plan view/i);
    expect(head).toMatch(/far doors/i);
  });

  test('the clusters that draw it get it from the one component', () => {
    /* This counted built clusters as a proxy for "they all draw
       this", which held while exactly two existed and both did. The
       Neoclassical made three and does not draw it - that cluster is
       a first look, with no notification zone yet - so the count
       said nothing true any more.
       
       Named explicitly instead. When the Neoclassical grows its
       lower zone it joins the first list, and this is the test that
       should be edited to say so rather than a number that quietly
       went up. */
    const reg = fs.readFileSync(path.join(__dirname, '..', 'registry.js'), 'utf8');
    const built = [...reg.matchAll(/component:\s*(\w+)/g)]
      .map((m) => m[1]).filter((c) => c !== 'null');
    expect(built.sort()).toEqual(['Dashboard', 'Hybrid', 'Neoclassical']);

    const draws = (f) => fs.readFileSync(
      path.join(__dirname, '..', '..', f), 'utf8').includes('NotificationSlot');
    expect(draws('cluster/layouts/Hybrid.jsx')).toBe(true);
    expect(draws('cluster/layouts/Neoclassical.jsx')).toBe(false);
  });
});
