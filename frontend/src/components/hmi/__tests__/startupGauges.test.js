/**
 * The boot sweep draws real gauges, and lights the real lamps.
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
 *
 * BulbCheckSequence.jsx is gone, and most of what this file used to
 * assert went with it. It was imported by nothing: the startup check
 * never ran on the car. Its tests passed for a year against a
 * component no boot ever mounted, which is why a test that a thing
 * works is worth less than a test that the thing is reached.
 *
 * It was also wrong in a way worth recording. It swept its own
 * gauges, duplicating the sweep BootSequence already performs, and
 * its lamps were lucide icons - a wrench for check engine, a droplet
 * for oil, a triangle labelled "Shift Lights" - none of which are
 * the symbols this dash shows. The bulb check now rides along with
 * the existing sweep, costs no extra boot time, and draws the lamps
 * straight out of WARNING_CONFIG so it cannot show a set the dash
 * does not carry.
 */

import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import fs from 'fs';
import path from 'path';

import { SettingsProvider } from '../../../contexts/SettingsContext';
import { stripComments } from '../../../lib/stripComments';
import { BootSequence, BulbCheckRow } from '../BootSequence';
import { WARNING_CONFIG } from '../WarningPanel';
import { ISO_LAMP_ICONS } from '../../../cluster/isoIcons';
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
  for (const file of ['BootSequence.jsx']) {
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

describe('the dials are handed the scale, not just the numerals', () => {
  /* Source assertions, and the reason they are here rather than in a
     render: `max` governs needle POSITION, not tick text. Swapping
     max={speedo.max} for max={170} leaves every numeral identical
     and parks full deflection 20% past the last one - and at a
     standstill, which is the only state these screens mount in for a
     test, the needle is at rest either way. Three breaks went
     unnoticed on exactly that. */

  it('the boot sweep pod takes the real rpm top', () => {
    expect(read('BootSequence.jsx')).toMatch(/max=\{tach\.maxRpm\}/);
    expect(read('BootSequence.jsx')).not.toMatch(/max=\{8000\}/);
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

describe('the bulb check', () => {
  const renderRow = () => {
    const root = createRoot(container);
    act(() => { root.render(<BulbCheckRow />); });
    return () => act(() => { root.unmount(); });
  };

  it('lights every lamp the dash actually carries', () => {
    const unmount = renderRow();
    const expected = Object.entries(WARNING_CONFIG)
      .filter(([, cfg]) => ISO_LAMP_ICONS[cfg.icon])
      .map(([key]) => key);
    expect(expected.length).toBeGreaterThan(8);
    for (const key of expected) {
      expect(container.querySelector(`[data-testid="boot-bulb-${key}"]`)).not.toBeNull();
    }
    unmount();
  });

  /* The old one hand-wrote six, and the list had gone stale: no ABS,
     no SRS, no brake, no coolant, no maintenance, neither beam - and
     an entry for shift lights, which are not a telltale. Reading the
     table is what stops that happening again, so a lamp added to
     WARNING_CONFIG has to turn up here without anyone editing this
     screen. */
  it('is driven from the lamp table, not a list written here', () => {
    const src = read('BootSequence.jsx');
    expect(src).toMatch(/Object\.entries\(WARNING_CONFIG\)/);
    const row = src.slice(src.indexOf('export const BulbCheckRow'),
                          src.indexOf('export const BootSequence'));
    expect(row).not.toMatch(/check_engine|oil_pressure|abs_warning/);
  });

  it('draws each lamp in its own configured colour', () => {
    const unmount = renderRow();
    const [key, cfg] = Object.entries(WARNING_CONFIG)
      .find(([, c]) => ISO_LAMP_ICONS[c.icon]);
    const sym = container.querySelector(`[data-testid="boot-bulb-sym-${key}"]`);
    expect(sym).not.toBeNull();
    /* jsdom normalises colour to rgb(), so the hex has to be
       converted rather than compared as written. */
    const rgb = (hex) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
    };
    expect(sym.style.color).toBe(rgb(cfg.color));
    unmount();
  });

  /* Eleven copies of the same glyph would satisfy every other
     assertion here: the testids are per-key, and checking one lamp's
     colour says nothing about the other ten. A break test pinning
     every icon to 'mil' passed clean until this was added. */
  it('draws a distinct symbol per lamp, not the same one repeated', () => {
    const unmount = renderRow();
    const shapes = [...container.querySelectorAll('[data-testid^="boot-bulb-sym-"]')]
      .map((g) => g.innerHTML);
    expect(shapes.length).toBeGreaterThan(8);
    /* Some lamps legitimately share artwork - the two beams are the
       same drawing in different colours - so this is "mostly
       distinct", not "all". One shape for everything fails it. */
    expect(new Set(shapes).size).toBeGreaterThan(shapes.length - 3);
    unmount();
  });

  /* The ISO drawings, the same ones the running dash uses. A bulb
     check that lights different pictures from the ones you see at
     speed verifies nothing - which is what the lucide version did. */
  it('uses the cluster ISO symbols rather than an icon set', () => {
    const row = (() => {
      const src = read('BootSequence.jsx');
      return src.slice(src.indexOf('export const BulbCheckRow'),
                       src.indexOf('export const BootSequence'));
    })();
    expect(row).toMatch(/<IsoSymbol/);
    expect(row).not.toMatch(/lucide/);
    expect(row).not.toMatch(/Wrench|Droplets|AlertTriangle/);
  });

  /* Rides along with the sweep that already runs, so it adds nothing
     to a boot that is long enough already. If it ever gets a phase of
     its own, this fails. */
  it('runs inside the existing sweep phase', () => {
    const src = stripComments(read('BootSequence.jsx'));
    const sweep = src.slice(src.indexOf("phase === 'sweep'"));
    expect(sweep.slice(0, 900)).toMatch(/<BulbCheckRow \/>/);
    expect(src).not.toMatch(/setPhase\('bulb/);
  });
});
