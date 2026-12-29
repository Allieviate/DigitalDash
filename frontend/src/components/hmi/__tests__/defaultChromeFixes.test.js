/**
 * Two things the owner spotted looking at the panel.
 *
 * "Little dots interfering with the miles per hour text, on both
 * gauges" - the band's dot pattern ran through the dial unit labels.
 * cl-lowerfade is a horizontal fade only, so the pattern started
 * hard at the band's top edge with nothing softening it vertically.
 * That is harmless on Track, where nothing sits at that height, and
 * not on the Default Layout, where the dial faces end at y=494 and
 * their labels sit in the band's first few pixels.
 *
 * "The arrows can go back to being horizontal with the gear
 * selection, but basically almost touching the gauges" - level with
 * the gear readout rather than halfway down the dials.
 */

import fs from 'fs';
import path from 'path';

const HERE = __dirname;
const DASH = () => fs.readFileSync(path.join(HERE, '..', 'Dashboard.jsx'), 'utf8');
const ZONE = () => fs.readFileSync(path.join(HERE, '..', 'DefaultLowerZone.jsx'), 'utf8');
const CHROME = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', 'cluster', 'chrome.jsx'), 'utf8',
);
const HYBRID = () => fs.readFileSync(
  path.join(HERE, '..', '..', '..', 'cluster', 'layouts', 'Hybrid.jsx'), 'utf8',
);

describe('the dot pattern clears the dial labels', () => {
  test('the band starts the pattern below them', () => {
    const drop = Number(ZONE().match(/const BAND_DROP = (\d+);/)[1]);
    const trim = Number(ZONE().match(/const PATTERN_TRIM = (\d+);/)[1]);
    /* Measured off the render: the dial faces end at y=494 and the
       unit labels bottom out around y=502. The pattern's first row
       has to start below that. */
    expect(470 + drop + trim).toBeGreaterThan(502);
  });

  test('it is the pattern that moves, not the band', () => {
    /* Trimming the decorative rect costs nothing because every
       piece of content sits below y=540. Moving the whole band down
       instead would push it off a 720px panel. */
    const drop = Number(ZONE().match(/const BAND_DROP = (\d+);/)[1]);
    const trim = Number(ZONE().match(/const PATTERN_TRIM = (\d+);/)[1]);
    expect(470 + drop + 216).toBeLessThanOrEqual(720);
    expect(ZONE()).toMatch(/<LowerZone topTrim=\{PATTERN_TRIM\}>/);
    expect(trim).toBeGreaterThan(0);
  });

  test('the rect shrinks by exactly what it is trimmed', () => {
    const src = CHROME();
    expect(src).toMatch(/y=\{470 \+ topTrim\}/);
    expect(src).toMatch(/height=\{216 - topTrim\}/);
  });

  test('Track is untouched by it', () => {
    /* Nothing sits at that height on Track, so its band keeps the
       full pattern. A default of 0 is what keeps this a Default
       Layout fix rather than a change to both. */
    expect(CHROME()).toMatch(/LowerZone = \(\{ children, topTrim = 0 \}\)/);
    expect(HYBRID()).toMatch(/<LowerZone>/);
    expect(HYBRID()).not.toMatch(/<LowerZone topTrim/);
  });
});

describe('the turn arrows sit on the gear line', () => {
  test('their centre line is the gear readout, not the dial centre', () => {
    const y = Number(DASH().match(/const ARROW_CENTRE_Y = (\d+);/)[1]);
    /* Measured: the gear block runs y=144 to 257, centre 201. The
       dials centre at 293, which is where the arrows used to be. */
    expect(y).toBeGreaterThan(144);
    expect(y).toBeLessThan(257);
  });

  test('the box carries the arrow, so its height is not a second number', () => {
    /* A top margin would need the arrow's own height, which is one
       more thing to get wrong when the arrow changes size. A box of
       twice the centre line, anchored to the top with its content
       centred, lands on that line whatever the arrow measures. */
    const src = DASH();
    /* Both of them. toMatch is satisfied by one arrow, which is how
       a break that changed only the left one slipped past this the
       first time it was written. */
    expect((src.match(/style=\{\{ height: ARROW_CENTRE_Y \* 2 \}\}/g) || []).length)
      .toBe(2);
    expect((src.match(/self-start flex items-center/g) || []).length).toBe(2);
  });

  test('they still hug the dials rather than being placed in panel pixels', () => {
    /* This is the property that cost two fixes before: positioned
       absolutely, the arrows ended up drawn across a dial face every
       time the dials moved. They are flex items in the gauge row, so
       they follow whatever the dials do next. */
    const src = DASH();
    for (const side of ['left', 'right']) {
      const i = src.indexOf(`data-testid="turn-arrow-${side}-slot"`);
      expect(i).toBeGreaterThan(-1);
      const around = src.slice(Math.max(0, i - 260), i);
      expect(around).toMatch(/shrink-0/);
      expect(around).not.toMatch(/absolute|left:|right:/);
    }
  });

  test('both slots exist and neither is pinned to a panel coordinate', () => {
    const src = DASH();
    expect((src.match(/data-testid="turn-arrow-\w+-slot"/g) || []).length).toBe(2);
    expect(src).not.toMatch(/TURN_X|TURN_Y/);
  });
});
