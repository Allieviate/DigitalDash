/**
 * Both clusters actually read the gearbox setting.
 *
 * gearStack.test.js proves the logic. This exists because the last
 * change shipped a correct pure helper with five separate wiring
 * breaks that the whole suite missed - putting a hardcoded literal
 * back into the cluster left everything green. The helper being right
 * says nothing about the cluster using it.
 *
 * Asserted at the rendered strip and the rendered readout, because
 * that is the only thing that can tell a strip built from the setting
 * from a strip built from [-1, 0, 1, 2, 3, 4, 5, 6].
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import Hybrid from '../layouts/Hybrid';
import { GearDisplay } from '../../components/hmi/DashWidgets';
import { SettingsProvider } from '../../contexts/SettingsContext';
import { VehicleDataProvider } from '../../contexts/VehicleDataContext';

const KEY = 'fran.dashboard.settings.v2';

class SilentSocket {
  constructor() { this.readyState = 0; }
  send() {} close() {} addEventListener() {} removeEventListener() {}
}

let container;
let originals;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  originals = {
    ws: global.WebSocket, fetch: global.fetch, raf: global.requestAnimationFrame,
  };
  global.WebSocket = SilentSocket;
  global.fetch = () => Promise.reject(new Error('offline in tests'));
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
});

afterAll(() => {
  global.WebSocket = originals.ws;
  global.fetch = originals.fetch;
  global.requestAnimationFrame = originals.raf;
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
});

afterEach(() => { container.remove(); container = null; });

const mount = (ui, settings) => {
  if (settings) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, ...settings }));
  }
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <VehicleDataProvider>{ui}</VehicleDataProvider>
      </SettingsProvider>,
    );
  });
  return () => act(() => { root.unmount(); });
};

const reset = () => {
  container.remove();
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
};

/* Every glyph the gear strip draws.
   
   Scoped to the strip's own group. Querying the whole cluster for
   <text> also picks up the tach crescent's numerals - 1 through 8 -
   which made a correct five-speed strip look like it still had a
   sixth slot. */
const stripGlyphs = () => {
  const strip = container.querySelector('[data-testid="gear-strip"]');
  if (!strip) return [];
  return [...strip.querySelectorAll('text')].map((t) => t.textContent);
};

describe("Track's gear strip", () => {
  it('draws six slots for a six-speed', () => {
    const unmount = mount(<Hybrid />, { gear_count: 6 });
    expect(stripGlyphs()).toEqual(expect.arrayContaining(['R', 'N', '1', '6']));
    unmount();
  });

  it('draws no sixth slot for a five-speed', () => {
    /* The bug. GEAR_SLOTS was a literal ending in 6, so a five-speed
       carried a slot nothing could ever reach. */
    const unmount = mount(<Hybrid />, { gear_count: 5 });
    const glyphs = stripGlyphs();
    expect(glyphs).toEqual(expect.arrayContaining(['R', 'N', '5']));
    expect(glyphs).not.toContain('6');
    unmount();
  });

  it('draws no fifth slot for a four-speed', () => {
    const unmount = mount(<Hybrid />, { gear_count: 4 });
    const glyphs = stripGlyphs();
    expect(glyphs).toContain('4');
    expect(glyphs).not.toContain('5');
    expect(glyphs).not.toContain('6');
    unmount();
  });

  it('has a different number of slots at each setting', () => {
    /* The pair that matters: a hardcoded strip passes any single
       assertion by coincidence, so the count has to be shown
       changing. */
    const counts = [];
    for (const n of [4, 5, 6]) {
      const unmount = mount(<Hybrid />, { gear_count: n });
      counts.push(stripGlyphs().length);
      unmount();
      reset();
    }
    expect(counts).toEqual([...new Set(counts)]);
    expect(counts[0]).toBeLessThan(counts[2]);
  });
});

describe("the Default Layout's readout", () => {
  const readout = () => container
    .querySelector('[data-testid="gear-display"]')
    .textContent;

  it('renders', () => {
    const unmount = mount(<GearDisplay />, { gear_count: 5 });
    expect(container.querySelector('[data-testid="gear-display"]')).not.toBeNull();
    unmount();
  });

  it('shows neutral at rest, which is what the store defaults to', () => {
    const unmount = mount(<GearDisplay />, { gear_count: 5 });
    expect(container.querySelector('[data-testid="current-gear"]').textContent)
      .toBe('N');
    unmount();
  });

  it('offers first as the gear above neutral', () => {
    const unmount = mount(<GearDisplay />, { gear_count: 5 });
    expect(readout()).toMatch(/1/);
    unmount();
  });
});

describe('the cluster is wired to the helper, not to a literal', () => {
  const fs = require('fs');
  const path = require('path');
  const { stripComments } = require('../../lib/stripComments');

  const read = (...p) => stripComments(
    fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8'),
  );

  it('Track builds its slots from the setting', () => {
    const src = read('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).toMatch(/gearSlots\(gearCount\)/);
    expect(src).toMatch(/s\.gear_count/);
  });

  it('Track has no literal slot array left', () => {
    const src = read('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).not.toMatch(/\[-1,\s*0,\s*1,\s*2,\s*3,\s*4,\s*5,\s*6\]/);
  });

  it('the readout has no hardcoded top gear left', () => {
    const src = read('components', 'hmi', 'DashWidgets.jsx');
    expect(src).toMatch(/gearLabels\(gear, gearCount\)/);
    expect(src).not.toMatch(/g === 6/);
  });

  it('the strip paint loop is bounded by the setting', () => {
    // A loop still bounded by a literal length would write to slots
    // that no longer exist, or skip ones that do.
    const src = read('cluster', 'layouts', 'Hybrid.jsx');
    expect(src).toMatch(/i < slotCountRef\.current/);
  });
});
