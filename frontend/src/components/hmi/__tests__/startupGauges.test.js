/**
 * The boot sweep and the bulb check draw real gauges now.
 *
 * Both were stacks of 800x800 PNGs - five layers per gauge on the
 * bulb check, four on the boot sweep, with rpm-gauge.png and
 * spd-gauge.png being the same 129 KB file shipped twice under
 * different names. Ten image loads on the bulb check and a preload
 * step on the boot screen, at the moment the car is starting up.
 *
 * The weight was the smaller problem. A picture of a dial cannot be
 * configured, and these two screens each carried their own idea of
 * what the dial read: the bulb check had RPM_RANGE maxValue 8000 and
 * SPEED_RANGE maxValue 170 - a THIRD hardcoded speedo top,
 * disagreeing with both the dial's old 160 and the speedo_max setting
 * - while the boot sweep ran a fixed -120 to +120 degrees over
 * artwork that claimed 8000 whatever the tach was set to.
 *
 * A bulb check exists to show you the instruments work. One that
 * sweeps a needle across the wrong scale is checking something other
 * than the instrument.
 *
 * These tests exist because converting both files changed the suite
 * count by zero - nothing had ever touched either screen.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import { BulbCheckSequence } from '../BulbCheckSequence';
import { SettingsProvider } from '../../../contexts/SettingsContext';
import { stripComments } from '../../../lib/stripComments';
import {
  GAUGE_START_ANGLE, GAUGE_END_ANGLE,
} from '../../../cluster/analogGauge';

const KEY = 'fran.dashboard.settings.v2';
const HMI = path.join(__dirname, '..');

const read = (file) => stripComments(
  fs.readFileSync(path.join(HMI, file), 'utf8'),
);

let container;

beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};
});

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.removeItem(KEY);
});

afterEach(() => { container.remove(); container = null; });

const mountBulbCheck = (settings) => {
  if (settings) {
    localStorage.setItem(KEY, JSON.stringify({ version: 2, ...settings }));
  }
  const root = createRoot(container);
  act(() => {
    root.render(
      <SettingsProvider>
        <BulbCheckSequence onComplete={() => {}} />
      </SettingsProvider>,
    );
  });
  return () => act(() => { root.unmount(); });
};

const labelIn = (testid) => {
  const wrap = container.querySelector(`[data-testid="${testid}"]`);
  return wrap ? wrap.textContent.toLowerCase() : '';
};

const numeralsIn = (testid) => {
  const wrap = container.querySelector(`[data-testid="${testid}"]`);
  if (!wrap) return null;
  return [...wrap.querySelectorAll('text')]
    .map((t) => Number(t.textContent))
    .filter((n) => Number.isFinite(n));
};

describe('the gauge artwork is gone from both screens', () => {
  for (const file of ['BootSequence.jsx', 'BulbCheckSequence.jsx']) {
    it(`${file} loads no gauge image`, () => {
      const src = read(file);
      expect(src).not.toMatch(/rpm-gauge\.png/);
      expect(src).not.toMatch(/spd-gauge\.png/);
      expect(src).not.toMatch(/rpm-needle\.png/);
      expect(src).not.toMatch(/rpm-numbers\.png/);
      expect(src).not.toMatch(/large-ticks\.png/);
      expect(src).not.toMatch(/needle-center\.png/);
    });

    it(`${file} draws the cluster's own pod`, () => {
      // Not a reimplementation beside it: the same component, so the
      // startup screens cannot drift from the dash they hand over to.
      expect(read(file)).toMatch(/<GaugePod/);
    });
  }

  it('the boot screen no longer preloads anything', () => {
    // The preload existed only because the sweep used to start on an
    // image decode. There is nothing to fetch now.
    const src = read('BootSequence.jsx');
    expect(src).not.toMatch(/SWEEP_ASSETS/);
    expect(src).not.toMatch(/new Image\(\)/);
  });

  it('the honda logo is still an image, which is correct', () => {
    /* Guards against over-applying this change. The logo is a brand
       asset with a deliberate geometric fallback behind it; it is not
       a gauge and has no scale to disagree with. */
    expect(read('BootSequence.jsx')).toMatch(/honda-logo\.png/);
  });
});

describe('the bulb check draws two real dials', () => {
  it('renders both gauges', () => {
    const unmount = mountBulbCheck();
    expect(container.querySelector('[data-testid="sequence-gauge-tach"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="sequence-gauge-speedo"]')).not.toBeNull();
    unmount();
  });

  it('renders no img elements at all', () => {
    const unmount = mountBulbCheck();
    expect(container.querySelectorAll('img')).toHaveLength(0);
    unmount();
  });

  it('counts the tach to whatever the tach is set to', () => {
    /* The hardcoded 8000 is the thing being removed. With the dial
       set to 10000 the old screen still swept painted numerals
       ending at 8. */
    const unmount = mountBulbCheck({ tach_max_rpm: 10000 });
    expect(numeralsIn('sequence-gauge-tach')).toContain(10);
    unmount();
  });

  it('counts the speedo to the speedo setting, not to 170', () => {
    const unmount = mountBulbCheck({ speedo_max: 140, units_speed: 'mph' });
    const nums = numeralsIn('sequence-gauge-speedo');
    expect(nums).toContain(140);
    expect(nums).not.toContain(170);
    unmount();
  });

  it('follows the unit picker like every other gauge', () => {
    const unmount = mountBulbCheck({ speedo_max: 160, units_speed: 'kph' });
    expect(numeralsIn('sequence-gauge-speedo')).toContain(270);
    // And says so. Swapping the label back to a hardcoded "mph" went
    // unnoticed until this line existed - the numerals test reads
    // tick text and never looked at the unit.
    expect(labelIn('sequence-gauge-speedo')).toMatch(/km\/h/);
    expect(labelIn('sequence-gauge-speedo')).not.toMatch(/mph/);
    unmount();
  });

  it('redraws when the settings change', () => {
    // A single-value assertion passes against a hardcoded dial by
    // coincidence; two different settings cannot.
    const first = (() => {
      const unmount = mountBulbCheck({ tach_max_rpm: 9000 });
      const n = numeralsIn('sequence-gauge-tach');
      unmount();
      return n;
    })();

    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    localStorage.removeItem(KEY);

    const unmount = mountBulbCheck({ tach_max_rpm: 12000 });
    const second = numeralsIn('sequence-gauge-tach');
    expect(second).not.toEqual(first);
    expect(second).toContain(12);
    unmount();
  });
});

describe('the dials are handed the scale, not just the numerals', () => {
  /* Source assertions, and the reason they are here rather than in a
     render: `max` governs needle POSITION, not tick text. Swapping
     max={speedo.max} for max={170} leaves every numeral identical
     and parks full deflection 20% past the last one - and at a
     standstill, which is the only state these screens mount in for a
     test, the needle is at rest either way. Three breaks went
     unnoticed on exactly that. */

  it('the bulb check tach takes the real rpm top', () => {
    expect(read('BulbCheckSequence.jsx')).toMatch(/max=\{tach\.maxRpm\}/);
    expect(read('BulbCheckSequence.jsx')).not.toMatch(/max=\{8000\}/);
  });

  it('the bulb check speedo takes the real dial top', () => {
    expect(read('BulbCheckSequence.jsx')).toMatch(/max=\{speedo\.max\}/);
    expect(read('BulbCheckSequence.jsx')).not.toMatch(/max=\{170\}/);
  });

  it('the boot sweep pod takes the real rpm top', () => {
    expect(read('BootSequence.jsx')).toMatch(/max=\{tach\.maxRpm\}/);
    expect(read('BootSequence.jsx')).not.toMatch(/max=\{8000\}/);
  });

  it('the sweep runs to the same top the pod is drawn to', () => {
    // Otherwise the needle stops short of, or past, the last numeral.
    const src = read('BulbCheckSequence.jsx');
    expect(src).toMatch(/tops\.current = \{ rpm: tach\.maxRpm, speed: speedo\.max \}/);
  });
});

describe('the boot sweep goes to the end of its own dial', () => {
  /* Angles rather than a render: the sweep is driven imperatively
     against a pod rendered once, so there is nothing in the DOM at
     rest that says where it will go. The pair of constants it runs
     between is the claim worth holding. */

  it('starts at the dial\'s rest position and ends at its top', () => {
    const src = read('BootSequence.jsx');
    expect(src).toMatch(/GAUGE_START_ANGLE \+ GAUGE_SWEEP \* eased/);
    expect(src).toMatch(/GAUGE_END_ANGLE - GAUGE_SWEEP \* eased/);
  });

  it('no longer runs between fixed degrees', () => {
    const src = read('BootSequence.jsx');
    expect(src).not.toMatch(/-120 \+ 240 \* eased/);
    expect(src).not.toMatch(/setAngle\(-120\)/);
  });

  it('rests where the pod rests, at both ends of the sweep', () => {
    /* A sweep that parks somewhere other than the pod's own zero
       leaves the needle visibly offset when the cluster takes over.
     
       BOTH occurrences, counted. The first version matched the
       pattern once, so replacing only the opening setAngle with a
       zero still passed - the closing one kept the test green while
       the needle started in the wrong place. */
    const src = read('BootSequence.jsx');
    const hits = src.match(/setAngle\(GAUGE_START_ANGLE\)/g) || [];
    expect(hits).toHaveLength(2);
    expect(src).not.toMatch(/setAngle\(0\)/);
    expect(GAUGE_END_ANGLE).toBeGreaterThan(GAUGE_START_ANGLE);
  });

  it('drives the needle without re-rendering the pod', () => {
    /* setState inside requestAnimationFrame is what had this screen
       at 25fps before it was rewritten, and handing GaugePod a new
       `value` every frame would be that mistake wearing a third hat. */
    const src = read('BootSequence.jsx');
    expect(src).toMatch(/querySelector\('\[data-testid="tach-needle"\]'\)/);
    expect(src).toMatch(/node\.style\.transform = `rotate\(/);
  });

  it('takes the pod\'s transition off first', () => {
    // A 100ms ease chasing a per-frame write fights the animation
    // rather than smoothing it.
    expect(read('BootSequence.jsx')).toMatch(/node\.style\.transition = 'none'/);
  });
});
