/**
 * What the boot screen does NOT do any more.
 *
 * It used to end with a `sweep` phase: a tach pod mounted purely to
 * animate a needle, and (briefly, in #232) a row of telltales beside
 * it. Both were thrown away a moment later when the real cluster
 * mounted.
 *
 * The owner's objection was the right one - "move that gauge sweep
 * and bulb check to the actual gauges and bulbs that are on the
 * dash" - and it is what a factory cluster does. A replica sweeping
 * next door proves nothing about the instrument you then drive away
 * watching. The self-test lives on the Dashboard now; its tests are
 * in dashSelfTest.test.js.
 *
 * What is left here guards the boot screen against growing a gauge
 * back: no artwork, no pod, no sweep phase. The earlier fossils are
 * worth remembering - four 800x800 PNGs per gauge, rpm-gauge.png and
 * spd-gauge.png being the same 129 KB file shipped twice, and a dial
 * painted with a fixed 8000 top whatever the tach was set to.
 */

import fs from 'fs';
import path from 'path';

import { stripComments } from '../../../lib/stripComments';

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




describe('the sweep phase is gone from the boot screen', () => {
  const src = () => stripComments(read('BootSequence.jsx'));

  it('has no sweep phase left to enter', () => {
    expect(src()).not.toMatch(/setPhase\('sweep'\)/);
    expect(src()).not.toMatch(/phase === 'sweep'/);
  });

  it('mounts no gauge pod of its own', () => {
    expect(src()).not.toMatch(/<GaugePod/);
    expect(src()).not.toMatch(/GaugePod/);
  });

  it('draws no telltales of its own', () => {
    expect(src()).not.toMatch(/WARNING_CONFIG/);
    expect(src()).not.toMatch(/IsoSymbol/);
  });

  /* The text phase was the last step before the sweep. It now hands
     straight over, which is where the ~2s saving comes from. */
  it('completes straight from the text phase', () => {
    const body = src();
    /* lastIndexOf, not indexOf: the first STEP_SETTLE_MS in the file
       is the constant's own declaration, and 200 characters around
       that is the import block. The call site is the last one. */
    const i = body.lastIndexOf('STEP_SETTLE_MS');
    expect(i).toBeGreaterThan(-1);
    expect(body.slice(Math.max(0, i - 300), i + 60)).toMatch(/setPhase\('complete'\)/);
  });
});
