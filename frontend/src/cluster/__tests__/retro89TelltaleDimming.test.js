/**
 * The '89 telltale row, RENDERED.
 *
 * Its sibling `retro89Telltales.test.js` has 45 source-text matches
 * and not one render, which is why both of the faults below lived in
 * it untouched. A string match can tell you a number is written in a
 * file. It cannot tell you that the number reaches the screen, that
 * it reaches the right element, or that something else multiplies it
 * on the way - and all three of those were the bug.
 *
 * TWO FAULTS, both reported by the owner looking at the real panel:
 *
 *   "So the door bulb, seatbelt bulb, and cruise control bulb are
 *    pretty dark in comparison to the other ones."
 *
 * Those three are exactly the unmonitored ones. The dimming was on
 * the whole slot group, so the lens fill came out at LENS_UNLIT x
 * UNMONITORED_OPACITY = 0.07 x 0.35 = 0.025, and the frame went to
 * 35% with it. The window, not just the symbol.
 *
 *   "those arrows for the turn signals need to be bigger ... see how
 *    close you can get without touching the border."
 *
 * TURN_GLYPH_RATIO was raised 0.72 -> 0.86 and he reported no change
 * in size. He was right: the multiplier is a DISCOUNT, so the arrows
 * stayed smaller than every other telltale either way. The glyph is
 * gone now - the aperture is already the arrow.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { Retro89Telltales, RETRO89_SLOTS, RETRO89_SOURCES } from '../layouts/Retro89Telltales';
import { UNMONITORED_OPACITY } from '../theme';
import { useSignalsAreAvailable, useVehicleData } from '../../contexts/VehicleDataContext';
import { useSelfTest } from '../selfTest';

jest.mock('../../contexts/VehicleDataContext', () => ({
  ...jest.requireActual('../../contexts/VehicleDataContext'),
  useVehicleData: jest.fn(),
  useSignalsAreAvailable: jest.fn(),
}));

jest.mock('../selfTest', () => ({
  ...jest.requireActual('../selfTest'),
  useSelfTest: jest.fn(),
}));

let container;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  useSelfTest.mockReturnValue(false);
  useVehicleData.mockReturnValue({});
  /* Availability mirrors the real rule: a slot is monitored when it
     names a source at all. door_ajar, seatbelt and cruise_control
     have none, which is what makes them the unmonitored three. */
  useSignalsAreAvailable.mockImplementation(
    () => RETRO89_SOURCES.map((s) => Boolean(s)),
  );
});

afterEach(() => { container.remove(); container = null; });

function mountRow() {
  const root = createRoot(container);
  act(() => { root.render(<svg><Retro89Telltales cx={960} /></svg>); });
  return () => act(() => { root.unmount(); });
}

const slotOf = (lamp) => container.querySelector(`[data-testid="neo-telltale-${lamp}"]`);

/** Opacity actually applied to an element and every ancestor of it. */
function effectiveOpacity(el, stopAt) {
  let k = 1;
  let node = el;
  while (node && node !== stopAt) {
    const own = node.getAttribute && node.getAttribute('opacity');
    if (own !== null && own !== undefined && own !== '') k *= Number(own);
    node = node.parentNode;
  }
  return k;
}

const UNMONITORED = ['door_ajar', 'seatbelt', 'cruise_control'];

describe("the '89 row: the window is not dimmed, the symbol is", () => {
  test('every lens and frame is drawn at full strength, monitored or not', () => {
    /* THE FAULT. The group carried opacity={UNMONITORED_OPACITY}, so
       these three lenses landed at 0.025 fill on a frame at 35%, and
       read as holes where lamps should be.

       Checked as the product down the whole ancestor chain rather
       than as one attribute, because the bug was precisely that a
       value on an ANCESTOR multiplied a correct value on the
       element. Reading the lens's own fill-opacity would have shown
       0.07 and looked perfect. */
    const unmount = mountRow();
    for (const lamp of UNMONITORED) {
      const slot = slotOf(lamp);
      expect(slot).not.toBeNull();
      const lens = slot.querySelector('rect, path');
      expect(lens).not.toBeNull();
      expect(effectiveOpacity(lens, container)).toBe(1);
    }
    unmount();
  });

  test('the unwatched three dim their lettering and symbol instead', () => {
    /* The distinction has to survive, not just the brightness. These
       signals genuinely are not wired, and a lamp that looks exactly
       like a watched one is the honesty rule broken in the other
       direction - so the ink carries the dimming the window used to. */
    const unmount = mountRow();
    for (const lamp of UNMONITORED) {
      const slot = slotOf(lamp);
      const ink = slot.querySelector('text') || slot.querySelector('g[opacity]');
      expect(ink).not.toBeNull();
      expect(effectiveOpacity(ink, container)).toBeCloseTo(UNMONITORED_OPACITY, 5);
    }
    unmount();
  });

  test('a watched lamp dims nothing at all', () => {
    /* The control. If everything came back dimmed the test above
       would pass for the wrong reason. */
    const unmount = mountRow();
    const slot = slotOf('oil_pressure_warning');
    expect(slot).not.toBeNull();
    const ink = slot.querySelector('text') || slot.querySelector('g[opacity]') || slot.querySelector('g');
    expect(effectiveOpacity(ink, container)).toBe(1);
    unmount();
  });
});

describe("the '89 row: the aperture is the arrow", () => {
  test('the turn lenses carry no glyph inside them', () => {
    /* An arrow drawn inside an arrow-shaped window is a second arrow
       inside the first. TURN_GLYPH_RATIO existed only to manage that
       duplication, and since it was a discount the arrows were
       smaller than every other telltale at any value it took - which
       is why raising it 0.72 -> 0.86 changed nothing the owner could
       see. */
    const unmount = mountRow();
    for (const lamp of ['turn_left', 'turn_right']) {
      const slot = slotOf(lamp);
      expect(slot).not.toBeNull();
      expect(slot.querySelector('[data-testid^="neo-telltale-glyph-"]')).toBeNull();
    }
    unmount();
  });

  test('the turn lenses are still arrow-shaped paths, not rectangles', () => {
    /* The other half of the same claim, and the reason removing the
       glyph is safe: take the aperture away too and the lamp stops
       being an indicator at all. */
    const unmount = mountRow();
    for (const [lamp, dir] of [['turn_left', 'left'], ['turn_right', 'right']]) {
      const path = slotOf(lamp).querySelector('path');
      expect(path).not.toBeNull();
      expect(path.getAttribute('data-arrow')).toBe(dir);
      expect(slotOf(lamp).querySelector('rect')).toBeNull();
    }
    unmount();
  });

  test('the rectangular lamps DO still carry a glyph', () => {
    /* The control for the test above: "no glyph" must be specific to
       the two arrows, not something that quietly emptied the row.
       abs_warning is a pictogram lamp with a source. */
    const unmount = mountRow();
    const slot = slotOf('abs_warning');
    expect(slot.querySelector('[data-testid="neo-telltale-glyph-abs_warning"]')).not.toBeNull();
    unmount();
  });
});

describe("the '89 row: the self-test still lights everything", () => {
  test('every lamp lights during the bulb check, unwatched ones included', () => {
    /* The bulb check overrides the unmonitored rule deliberately -
       lighting a lamp then claims "this bulb works", not "this is
       wrong". Worth pinning here because removing the turn glyph and
       moving the dimming both touch what a lit lamp looks like. */
    useSelfTest.mockReturnValue(true);
    const unmount = mountRow();
    const lamps = RETRO89_SLOTS.filter((s) => s.lamp).map((s) => s.lamp);
    for (const lamp of lamps) {
      const lens = slotOf(lamp).querySelector('rect, path');
      expect(lens.getAttribute('data-lit')).toBe('1');
      expect(Number(lens.getAttribute('fill-opacity'))).toBe(1);
    }
    unmount();
  });
});
