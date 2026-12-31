/**
 * The four warnings that left the top lamp row and landed on the
 * gauge that measures the same thing, and the geometry that lets
 * them sit there.
 *
 * The owner spotted the duplication from the car: "we have the fuel
 * having its own logo for fuel, but then there's a fuel light that's
 * kind of slowly flashing up at the top." Two warnings for one fact.
 * With four NSX dials down the sides, each can carry its own state,
 * so low fuel went to the fuel dial, the temperature lamp to the
 * coolant dial, the oil lamp to the oil dial and the battery lamp to
 * the voltmeter.
 *
 * Written after the change, because the change went in and all 1124
 * tests stayed green - four telltales left the cluster and nothing
 * asked. Same shape as "a correct unit nobody calls", one level up:
 * the lamps themselves were tested, the row that holds them never
 * was.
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
  CoolantGauge, FuelGauge, BatteryGauge, OilPressureGauge,
  SIDE_GAUGE_STYLE,
} from '../InfoGauges';
import { GAUGE_START_ANGLE, GAUGE_SWEEP } from '../../../cluster/analogGauge';
import {
  COOLANT_WARN_C, COOLANT_GAUGE_MIN_C, COOLANT_GAUGE_MAX_C,
  LOW_FUEL_FRAC,
} from '../../../cluster/markerState';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';

const SRC = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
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

afterAll(() => {
  global.WebSocket = originals.ws;
  global.fetch = originals.fetch;
});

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

const GAUGES = [
  ['FUEL', <FuelGauge key="f" />, 'fuel'],
  ['COOLANT', <CoolantGauge key="c" />, 'temp'],
  ['BATTERY', <BatteryGauge key="b" />, 'batt'],
  ['OIL PRESSURE', <OilPressureGauge key="o" />, 'oil'],
];

describe('the top lamp row gave four lamps to the gauges', () => {
  const dash = () => SRC('Dashboard.jsx');
  const keys = () => {
    const block = dash().match(/const WARNING_KEYS = \[([\s\S]*?)\n\];/)[1];
    return [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  };

  test('fuel, coolant and oil no longer sit up top', () => {
    const named = keys();
    for (const gone of ['low_fuel', 'high_coolant', 'oil_pressure_warning']) {
      expect(named).not.toContain(gone);
    }
  });

  test('what is left is what has no gauge of its own', () => {
    /* ecu_link joined the row afterwards, replacing the green LIVE
       tag that used to sit off in the top corner - then left it
       again for the gap between the right-hand gauges, along with
       both beams. The owner's rule once those gaps existed: "we can
       have the four meaningful ones up top, and then the ones that
       are either not really used or used different times of days or
       whatever have you, can be on the side." What is up here now is
       only what means something is wrong. */
    expect(keys()).toEqual(
      /* SRS came off this car's row: a 1989 Accord has no airbags, so
         nothing can ever feed that lamp. The catalogue entry stays -
         it is correct for a car that has them - but this layout no
         longer claims FRAN's restraints are watched. */
      ['check_engine', 'maintenance',
       'brake_warning', 'abs_warning', 'ecu_link'],
    );
  });

  test('neither half of the row is left empty', () => {
    const split = Number(dash().match(/const LAMP_SPLIT = (\d+);/)[1]);
    expect(split).toBeGreaterThan(0);
    expect(keys().length - split).toBeGreaterThan(0);
  });
});

(ROUND ? describe : describe.skip)('each dial wears its own ISO symbol', () => {
  test.each(GAUGES)('%s draws one on its face', (label, ui) => {
    const un = mount(ui);
    expect(
      container.querySelector(`[data-testid="info-gauge-iso-${label}"]`),
    ).not.toBeNull();
    un();
  });

  test.each(GAUGES)('%s puts it below the pivot', (label, ui) => {
    const un = mount(ui);
    const hub = container.querySelector(
      `[data-testid="info-gauge-round-${label}"] circle`,
    );
    const sym = container.querySelector(`[data-testid="info-gauge-iso-${label}"]`);
    const y = Number(
      sym.getAttribute('transform').match(/translate\(([-\d.]+),([-\d.]+)\)/)[2],
    );
    /* "Right below the center rotation of the needle" - the same
       place the tach puts its rpm readout. Above the pivot is where
       the needle sweeps. */
    expect(y).toBeGreaterThan(Number(hub.getAttribute('cy')));
    un();
  });

  test('every gauge names a different symbol', () => {
    const named = [...SRC('InfoGauges.jsx').matchAll(/isoIcon="([a-z]+)"/g)]
      .map((m) => m[1]);
    expect(named.slice().sort()).toEqual(['batt', 'fuel', 'oil', 'temp']);
    expect(named.slice().sort()).toEqual(
      GAUGES.map((g) => g[2]).sort(),
    );
  });

  test.each(GAUGES)('%s draws no second symbol above the dial', (label, ui) => {
    const un = mount(ui);
    /* The lucide icon used to sit above the gauge. On the round form
       that is a second picture of the same reading, stacked. */
    const tile = container.querySelector(`[data-testid="info-gauge-${label}"]`);
    const topLevel = [...tile.querySelectorAll('svg')]
      .filter((el) => el.closest('svg') === el);
    expect(topLevel).toHaveLength(1);
    un();
  });
});

(ROUND ? describe : describe.skip)('the dial sweeps like the big ones', () => {
  test('the needle at rest sits below the pivot', () => {
    const un = mount(<BatteryGauge />);
    const hub = container.querySelector(
      '[data-testid="info-gauge-round-BATTERY"] circle',
    );
    const needle = container.querySelector(
      '[data-testid="info-gauge-needle-BATTERY"]',
    );
    /* A half circle puts the needle's ends level with the pivot and
       leaves nothing below it. 240 degrees - the tach and speedo's
       own sweep - drops them below, which is what opens the face up
       for the symbol in the first place. */
    if (needle) {
      const lowest = Math.max(
        Number(needle.getAttribute('y1')),
        Number(needle.getAttribute('y2')),
      );
      expect(lowest).toBeGreaterThanOrEqual(Number(hub.getAttribute('cy')));
    }
    un();
  });

  test('the sweep is the big dials own, not a second number', () => {
    expect(SRC('InfoGauges.jsx')).toMatch(/GAUGE_START_ANGLE \+ f \* GAUGE_SWEEP/);
    expect(GAUGE_SWEEP).toBe(240);
    expect(GAUGE_START_ANGLE).toBe(150);
  });

  test('the arc flag follows the sweep', () => {
    /* At 240 degrees an arc drawn with the large-arc flag at 0 takes
       the short way round and comes out as the 120 we did not want. */
    const src = SRC('InfoGauges.jsx');
    expect(src).toMatch(/const large = .*GAUGE_SWEEP > 180 \? 1 : 0;/);
    expect(src).not.toMatch(/A \$\{r\} \$\{r\} 0 0 1/);
  });
});

describe('the side gauges span the big dial', () => {
  const src = () => SRC('Dashboard.jsx');

  test('the column is the pod tall and padded to the face', () => {
    const pod = Number(src().match(/const POD_SIZE = (\d+);/)[1]);
    const top = Math.round(
      pod * Number(src().match(/const FACE_TOP_FRAC = ([\d.]+);/)[1]),
    );
    const h = Math.round(
      pod * Number(src().match(/const FACE_H_FRAC = ([\d.]+);/)[1]),
    );
    /* Top dial level with the top of the face, bottom one with the
       bottom. They were stacked close together in the middle and the
       owner caught it from memory of the real cluster. */
    expect(top).toBeGreaterThan(0);
    expect(top + h).toBeLessThan(pod);
    expect(h / pod).toBeGreaterThan(0.6);
  });

  test('both columns spread rather than centre', () => {
    expect(src()).toMatch(/justify-between shrink-0/);
    expect(src()).toMatch(/paddingTop: FACE_TOP, paddingBottom: FACE_BOTTOM_PAD/);
    expect(src()).not.toMatch(/items-center justify-center gap-4 shrink-0/);
    expect((src().match(/data-testid="side-gauges-/g) || []).length).toBe(2);
  });

  test('the pod size is not written out twice', () => {
    /* It was a literal in the style prop and a literal in the face
       fractions. Two places to change is one place to forget. */
    expect(src()).not.toMatch(/width: \d+, height: \d+/);
    expect((src().match(/width: POD_SIZE, height: POD_SIZE/g) || []).length)
      .toBe(2);
  });
});

describe('a warning that moved onto a gauge keeps the lamps threshold', () => {
  /* The lamp is gone from the top row, so red on the dial is now the
     whole warning. It has to fire where the car says it fires, not
     where this cluster used to guess. */
  const src = () => SRC('InfoGauges.jsx');
  /* Up out of frontend/src/components/hmi/__tests__ to the repo
     root. markerState's comment says this value "must match
     backend/signals.py"; a comment that says must is a hope, so
     here it is as a test. */
  const backend = () => fs.readFileSync(
    path.join(__dirname, '..', '..', '..', '..', '..', 'backend', 'signals.py'),
    'utf8',
  );

  test('the backend still raises high_coolant at COOLANT_WARN_C', () => {
    const py = Number(backend().match(/COOLANT_WARN_C = ([\d.]+)/)[1]);
    expect(py).toBe(COOLANT_WARN_C);
    expect(backend()).toMatch(/high_coolant = .*>= COOLANT_WARN_C/);
  });

  test('the coolant gauge reads that threshold, not a copy', () => {
    expect(src()).toMatch(/coolantMarkerState\(coolantTemp, available\) === 'hot'/);
    /* THRESHOLDS.coolant is the old pair, 101.7 and 107.2. Reading
       it here is how the two clusters drifted apart. */
    expect(src()).not.toMatch(/const t = THRESHOLDS\.coolant/);
    expect(src()).not.toMatch(/coolantTemp > t\./);
  });

  test('the coolant dial spans the same range as Tracks', () => {
    expect(src()).toMatch(/COOLANT_GAUGE_MAX_C - COOLANT_GAUGE_MIN_C/);
    expect(COOLANT_GAUGE_MIN_C).toBeGreaterThan(0);
    expect(COOLANT_GAUGE_MAX_C).toBeGreaterThan(COOLANT_WARN_C);
  });

  /* There IS an amber lead-in now, which this test used to forbid
     outright. What it was really protecting is intact and is what it
     checks instead.

     The danger was never a second number as such - it was a second
     number that disagreed with the car. THRESHOLDS.coolant held
     101.7 and 107.2, this gauge read them, Track read 110, and the
     dial went red three degrees before the telltale agreed. The
     amber is safe from that failure because it touches neither: red
     still comes from `hot`, and the amber raises no lamp at all, so
     there is nothing for it to disagree with.

     The test that would fail if that stopped being true lives in
     coolantCaution.test.js, which asserts the constant never appears
     in signals.py. */
  test('the amber lead-in stays clear of the red path', () => {
    expect(src()).toMatch(/danger=\{hot\}/);
    expect(src()).toMatch(/warning=\{coolantTemp >= COOLANT_CAUTION_C\}/);
  });

  test('the amber does not resurrect the thresholds that drifted', () => {
    /* Comments stripped first. The old numbers are named in the
       comment that explains why they went, so matching raw source
       fails on the explanation rather than on any live code - which
       is what this assertion did on its first run. */
    const code = src()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/THRESHOLDS\.coolant/);
    expect(code).not.toMatch(/101\.7|107\.2/);
    /* The strip has to leave something behind, or this passes empty. */
    expect(code).toMatch(/COOLANT_CAUTION_C/);
  });

  test('fuel already shared Tracks threshold and still does', () => {
    expect(src()).toMatch(/LOW_FUEL_FRAC/);
    expect(LOW_FUEL_FRAC).toBeGreaterThan(0);
    expect(LOW_FUEL_FRAC).toBeLessThan(1);
  });
});

describe('a lamp the car cannot ever light is not drawn', () => {
  const fs = require('fs');
  const path = require('path');
  const dash = fs.readFileSync(path.join(__dirname, '..', 'Dashboard.jsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  /*
   * A 1989 Accord has no airbags - not "none fitted to this one",
   * the model never had them. Drawing the lamp faint, as unmonitored,
   * is the right default when a signal merely has no wiring yet. It
   * is the wrong answer for one the car cannot produce: that reads
   * as "not watched" when the truth is "does not exist", and it
   * costs a slot in a row where slots are scarce.
   */
  it('SRS is off the row', () => {
    const keys = dash.slice(dash.indexOf('const WARNING_KEYS'),
                            dash.indexOf('const LAMP_SPLIT'));
    expect(keys.length).toBeGreaterThan(100);
    expect(keys).not.toMatch(/'airbag_warning'/);
  });

  /* The entry stays. It is correct for a car that has airbags, and
     this project may yet run on one - what has gone is this layout
     asserting that FRAN's restraints are being watched. */
  it('but the catalogue still knows what it is', () => {
    const chrome = fs.readFileSync(
      path.join(__dirname, '..', '..', '..', 'cluster', 'chrome.jsx'), 'utf8');
    expect(chrome).toMatch(/id: 'airbag_warning'/);
    expect(chrome).toMatch(/severity: 'stop'/);
  });

  /* Dropping the split rather than leaving it at three: at three,
     removing one lamp would have pulled the brake lamp across from
     the right to make up the number, shuffling three lamps to
     remove one. */
  it('the freed slot opens toward the centre, and nothing else moves', () => {
    expect(dash).toMatch(/const LAMP_SPLIT = 2;/);
  });
});
