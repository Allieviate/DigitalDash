/**
 * The side gauges are drawn as instruments, not as web widgets.
 *
 * The owner's report was that they "don't fit... it's their style",
 * and that was the whole of it: a 12px rounded pill with a gradient
 * fill, a box-shadow glow and rounded ends on the track. Nothing else
 * on this cluster is a glowing capsule - the dials are marks and
 * numerals on a dark face.
 *
 * They are a column of marks now, the way Track's edge gauges are, so
 * the two clusters read the same way. Reading a level off counted
 * marks is also easier at a glance than judging the height of a
 * continuous bar.
 */

/* The provider polls /api/source-status with axios. Without a stale
   answer the status stays unknown, which counts as live on purpose so
   the dash does not blank for the first second of every boot - and
   the gauges show their defaults. Testing the no-signal case means
   actually answering the poll. The implementation goes in beforeEach
   because CRA's jest config has resetMocks on. */
jest.mock('axios', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import axios from 'axios';

import {
  CoolantGauge, FuelGauge, BatteryGauge, OilPressureGauge,
  SIDE_GAUGE_STYLE,
} from '../InfoGauges';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../../contexts/VehicleDataContext';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let originals;

const STALE = { fresh: false, source: { implemented: true, name: 'hondata_can' } };

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.__SOURCE_STATUS__ = null;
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
  axios.get.mockImplementation(
    () => Promise.resolve({ data: global.__SOURCE_STATUS__ }),
  );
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

/* The cluster can draw these two ways and the choice is one
   constant, so the tests follow it rather than pinning one shape.
   The properties below hold either way; only where to look for them
   changes. Writing them against the mark columns alone meant that
   switching style broke eleven tests that were not about the
   switch. */
const ROUND = SIDE_GAUGE_STYLE === 'round';

const marks = (label) => {
  const id = ROUND ? `info-gauge-round-${label}` : `info-gauge-marks-${label}`;
  const svg = container.querySelector(`[data-testid="${id}"]`);
  return svg ? [...svg.querySelectorAll('line')] : [];
};

/* What says "there is a reading" in each style. The mark column
   lights its marks; the round dial puts a needle on the face and
   draws none at all without a signal, because a needle resting at
   the bottom of the scale is a reading - it says the tank is empty
   or the engine is stone cold. */
const showsLevel = (label) => (ROUND
  ? container.querySelector(`[data-testid="info-gauge-needle-${label}"]`) !== null
  : marks(label)
    .some((l) => (l.getAttribute('stroke') || '').toLowerCase() === '#ffffff'));

const GAUGES = [
  ['COOLANT', <CoolantGauge key="c" />, 'top'],
  ['FUEL', <FuelGauge key="f" />, 'bottom'],
  ['BATTERY', <BatteryGauge key="b" />, 'bottom'],
  ['OIL PRESSURE', <OilPressureGauge key="o" />, 'bottom'],
];

describe('every side gauge is a column of marks', () => {
  for (const [label, ui] of GAUGES) {
    it(`${label} draws separate marks`, () => {
      const unmount = mount(ui);
      expect(marks(label).length).toBeGreaterThan(8);
      unmount();
    });

    it(`${label} has no gradient, glow or rounded track`, () => {
      /* The three things that made it read as a web component. A
         box-shadow glow in particular is the house rule's other half:
         this project does not use blur, and a glow around a bar is
         the same effect by another route. */
      const unmount = mount(ui);
      const html = container.innerHTML;
      expect(html).not.toMatch(/linear-gradient/);
      expect(html).not.toMatch(/box-shadow|boxShadow/);
      expect(html).not.toMatch(/rounded-full/);
      unmount();
    });
  }
});

describe('the danger marks sit at the end that goes wrong', () => {
  /* Hot is the top of a coolant gauge. Empty is the bottom of a fuel
     gauge, and low is the bottom of oil pressure and volts. Painting
     them at the wrong end would mark the limit where nothing ever
     goes wrong - a gauge lying about where its own red zone is. */

  const dangerIndices = (label) => marks(label)
    .map((l, i) => [i, l.getAttribute('stroke')])
    .filter(([, c]) => c && c.toLowerCase() === '#5a1a20')
    .map(([i]) => i);

  for (const [label, ui, end] of GAUGES) {
    it(`${label} marks its limit at the ${end}`, () => {
      const unmount = mount(ui);
      const all = marks(label).length;
      const danger = dangerIndices(label);
      expect(danger.length).toBeGreaterThan(0);
      // Marks are rendered bottom-first, so a low index is the bottom.
      if (end === 'top') {
        expect(Math.min(...danger)).toBeGreaterThan(all / 2);
      } else {
        expect(Math.max(...danger)).toBeLessThan(all / 2);
      }
      unmount();
    });
  }

  it('does not put them at both ends', () => {
    // Without this, a function returning true for every mark would
    // satisfy every assertion above.
    const unmount = mount(<CoolantGauge />);
    const all = marks('COOLANT').length;
    expect(dangerIndices('COOLANT').length).toBeLessThan(all / 2);
    unmount();
  });
});

describe('with the source gone stale', () => {
  /* Backend up, CAN interface down - which is this car today. */

  beforeEach(() => { global.__SOURCE_STATUS__ = STALE; });
  afterEach(() => { global.__SOURCE_STATUS__ = null; });

  const mountAsync = async (ui) => {
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <SettingsProvider><VehicleDataProvider>{ui}</VehicleDataProvider></SettingsProvider>,
      );
    });
    await act(async () => { await Promise.resolve(); });
    return () => act(() => { root.unmount(); });
  };

  const strokes = (label) => marks(label)
    .map((l) => (l.getAttribute('stroke') || '').toLowerCase());

  it('shows no level at all', async () => {
    /* The honesty rule at the side of the panel. A gauge with nothing
       feeding it must not show a level - no lit marks on a column,
       and no needle on a dial. */
    const unmount = await mountAsync(<CoolantGauge />);
    expect(showsLevel('COOLANT')).toBe(false);
    unmount();
  });

  it('still shows where the limit is', async () => {
    // The red zone is furniture: it says where the limit sits, which
    // is true whether or not anything is reporting.
    const unmount = await mountAsync(<CoolantGauge />);
    expect(strokes('COOLANT').filter((c) => c === '#5a1a20').length)
      .toBeGreaterThan(0);
    unmount();
  });

  it('draws its scale either way', async () => {
    // The marks are the instrument; only the level is unknown.
    const unmount = await mountAsync(<CoolantGauge />);
    expect(marks('COOLANT').length).toBeGreaterThan(8);
    unmount();
  });

  it('marks the tile as having no reading', async () => {
    const unmount = await mountAsync(<CoolantGauge />);
    expect(
      container.querySelector('[data-testid="info-gauge-COOLANT"]')
        .getAttribute('data-available'),
    ).toBe('false');
    unmount();
  });

  it('does show a level when a reading is arriving', async () => {
    /* The other half, or the three above would pass against a gauge
       that never shows anything at all. */
    global.__SOURCE_STATUS__ = { fresh: true, source: { implemented: true, name: 'hondata_can' } };
    const unmount = await mountAsync(<CoolantGauge />);
    expect(showsLevel('COOLANT')).toBe(true);
    unmount();
  });
});
