/**
 * Quarter marks on the small dials.
 *
 * The owner: "every quarter is a bigger tick, instead of doing just
 * three, because three doesn't make sense." He is right. A fuel
 * gauge reads E, quarter, half, three quarters, F. Nobody looks for
 * thirds.
 *
 * The dial had eleven marks with majors at the two ends and the
 * middle, and eleven cannot do quarters at all - a quarter of the
 * way along eleven marks is mark 2.5. Thirteen gives twelve gaps,
 * so the quarters land exactly on marks 0, 3, 6, 9 and 12.
 *
 * The count is asserted off the rendered dial rather than the
 * source, because the majors are picked by arithmetic on the index
 * and arithmetic is the part that can be wrong while reading
 * perfectly.
 */

jest.mock('axios', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import axios from 'axios';

import {
  CoolantGauge, FuelGauge, BatteryGauge, OilPressureGauge, SIDE_GAUGE_STYLE,
} from '../InfoGauges';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';

const SRC = () => fs.readFileSync(path.join(__dirname, '..', 'InfoGauges.jsx'), 'utf8');
const ROUND = SIDE_GAUGE_STYLE === 'round';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let originals;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  originals = { ws: global.WebSocket, fetch: global.fetch };
  global.WebSocket = SilentSocket;
  global.fetch = () => Promise.reject(new Error('offline in tests'));
});
afterAll(() => { global.WebSocket = originals.ws; global.fetch = originals.fetch; });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.clear();
  axios.get.mockImplementation(() => Promise.resolve({ data: null }));
  axios.post.mockImplementation(() => Promise.resolve({ data: {} }));
});
afterEach(() => { container.remove(); container = null; });

const mount = (ui) => {
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider><VehicleDataProvider>{ui}</VehicleDataProvider></SettingsProvider>,
    );
  });
  return () => act(() => { root.unmount(); });
};

const DIALS = [
  ['FUEL', <FuelGauge key="f" />],
  ['COOLANT', <CoolantGauge key="c" />],
  ['BATTERY', <BatteryGauge key="b" />],
  ['OIL PRESSURE', <OilPressureGauge key="o" />],
];

/* A mark's weight is what makes it major. The needle is drawn in
   the same group, so it is excluded by its testid. */
const marks = (label) => {
  const svg = container.querySelector(`[data-testid="info-gauge-round-${label}"]`);
  if (!svg) return { major: [], minor: [] };
  const lines = [...svg.querySelectorAll('line')]
    .filter((l) => !(l.dataset.testid || '').startsWith('info-gauge-needle'));
  const widths = lines.map((l) => Number(l.getAttribute('stroke-width')));
  const heavy = Math.max(...widths);
  return {
    major: lines.filter((l) => Number(l.getAttribute('stroke-width')) === heavy),
    minor: lines.filter((l) => Number(l.getAttribute('stroke-width')) < heavy),
  };
};

describe('the dial can express a quarter at all', () => {
  test('the gaps divide by four', () => {
    const n = Number(SRC().match(/const ROUND_MARKS = (\d+);/)[1]);
    /* Eleven marks put a quarter at mark 2.5, which is why the dial
       only ever had thirds and ends. */
    expect((n - 1) % 4).toBe(0);
  });

  test('the quarter step is derived, not written down twice', () => {
    expect(SRC()).toMatch(/const ROUND_QUARTER = \(ROUND_MARKS - 1\) \/ 4;/);
    expect(SRC()).toMatch(/i % ROUND_QUARTER === 0/);
  });
});

(ROUND ? describe : describe.skip)('what the dial actually draws', () => {
  test.each(DIALS)('%s has five major marks, not three', (label, ui) => {
    const un = mount(ui);
    expect(marks(label).major).toHaveLength(5);
    un();
  });

  test.each(DIALS)('%s has minor marks between them', (label, ui) => {
    const un = mount(ui);
    const { major, minor } = marks(label);
    /* Five majors and nothing else would be a sparse dial, not a
       scale. Twelve gaps, five on quarters, eight between. */
    expect(minor.length).toBeGreaterThan(major.length);
    expect(major.length + minor.length).toBe(13);
    un();
  });

  test('the majors sit at the ends and the quarters, evenly spaced', () => {
    /* Measured off the drawn geometry: equal arc steps between
       consecutive majors is what "every quarter" means, and it is
       the thing that silently breaks if the mark count changes
       without the step following it. */
    const un = mount(<FuelGauge />);
    const xs = marks('FUEL').major
      .map((l) => Number(l.getAttribute('x1')))
      .sort((a, b) => a - b);
    expect(xs).toHaveLength(5);
    const steps = xs.slice(1).map((v, i) => v - xs[i]);
    /* The dial is an arc, so steps in x are not equal - but the
       outer pairs mirror the inner ones about the centre. */
    expect(Math.abs(steps[0] - steps[3])).toBeLessThan(0.6);
    expect(Math.abs(steps[1] - steps[2])).toBeLessThan(0.6);
    un();
  });
});
