/**
 * The Neoclassical '89 — first look.
 *
 * Three dials reading as the third-generation Accord cluster in the
 * owner's own photograph. This covers the spec decisions that are
 * easy to undo by accident, not the look itself, which needs his
 * eyes rather than a test.
 */
import fs from 'fs';
import path from 'path';
import { CLUSTERS } from '../registry';

const RAW = fs.readFileSync(
  path.join(__dirname, '..', 'layouts', 'Neoclassical.jsx'), 'utf8');
const SRC = RAW;
/* Comments stripped, for the absence checks below. The file's own
   header lists what is deliberately missing, so matching raw source
   finds the word in the note that explains why it is not there -
   which is exactly what happened on the first run. */
const CODE = RAW.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('it is registered and built', () => {
  const entry = CLUSTERS.find((c) => c.id === 'neoclassical');

  it('no longer says it does not exist', () => {
    expect(entry.built).toBe(true);
    expect(entry.component).not.toBeNull();
  });
});

describe('the governing rule: look from the car, numbers from the engine', () => {
  /* "The '89 cluster tells us how it should look. It never tells us
     what the numbers are." The stock car redlines about 6,500 because
     it had an A20; FRAN has a K24A2. Drawing 6,500 would be
     period-accurate and wrong about the car. */
  it('the tach counts to the configured maximum, not a painted one', () => {
    expect(SRC).toMatch(/max=\{tach\.maxRpm \/ 1000\}/);
    expect(SRC).not.toMatch(/max=\{8\}/);
    expect(SRC).not.toMatch(/6500|6\.5/);
  });

  it('the band starts at the configured redline', () => {
    expect(SRC).toMatch(/band=\{\{ from: tach\.redline \/ 1000 \}\}/);
  });
});

describe('the details that date the face', () => {
  /* Orange, not red. Borrowing another car's convention here would
     be the one thing a period cluster cannot get away with. */
  it("the tach band is the stock orange, not a red one", () => {
    expect(SRC).toMatch(/const TACH_BAND = '#E06A2B'/);
    expect(SRC).not.toMatch(/const TACH_BAND = '#EF4444'/);
  });

  /* Warm off-white, picked from five candidates. Pure white read
     "too blech". */
  it('the needles are the colour he picked, not white', () => {
    expect(SRC).toMatch(/const NEEDLE = '#F5EFE3'/);
    expect(SRC).not.toMatch(/const NEEDLE = '#fff'/i);
  });

  it('the face is dark warm grey rather than black', () => {
    expect(SRC).toMatch(/const FACE = '#2a2724'/);
    expect(SRC).not.toMatch(/const FACE = '#000'/);
  });

  /* Both scales printed at once, which the factory did and this dash
     does nowhere else - we convert and relabel, so a km/h driver
     never sees mph again. */
  it('prints both speed scales rather than converting one', () => {
    expect(SRC).toMatch(/neo-speedo-kph/);
    expect(SRC).toMatch(/const KPH_SCALE = '#E8A33D'/);
  });

  /* The old US national limit, marked on the stock face. No function
     whatsoever, which is why it belongs: it is what makes the dial
     read as that car rather than a generic one. */
  it('keeps the amber 55', () => {
    expect(SRC).toMatch(/neo-speedo-55/);
  });
});

describe('the gear, and the space held for the car', () => {
  /* The Prindle stack went in first and came straight back out. The
     owner, once he had it beside the real cluster: "the more I think
     about it, the more it doesn't make sense to have it there."
     
     His reference is a MANUAL cluster, which has no selector stack at
     all - the Prindle only existed on the automatic. Drawing one on a
     car going manual is a callback to a part it will not have. */
  it('draws a plain numeral, not a selector stack', () => {
    expect(CODE).toMatch(/neo-gear/);
    expect(CODE).not.toMatch(/Prindle|prindle/);
  });

  it('is not oversized - "not too big, obviously"', () => {
    const m = CODE.match(/data-testid="neo-gear"[\s\S]{0,400}?/);
    expect(m).not.toBeNull();
    const size = Number(
      CODE.slice(CODE.indexOf('export const GearNumeral'))
        .match(/fontSize="(\d+)"/)[1]);
    expect(size).toBeLessThan(40);
  });

  /* The box is drawn and the space held, but no car is drawn in it.
     There is no door, hood or trunk signal on this car, and an
     outline sitting there unlit claims the doors are shut and being
     watched. Same rule as the empty lamp slots. */
  it('holds the car-model space without drawing a car', () => {
    expect(CODE).toMatch(/neo-car-slot/);
    expect(CODE).not.toMatch(/door_open|doorAjar/);
  });
});

describe('the proportions came off the photograph', () => {
  /* The first look drew the dials far too large and far apart. On the
     stock housing they sit close together over maybe two thirds of
     its height, with the speedometer the big one - the dark space
     around them is a large part of why it reads as that cluster. */
  /* Measured off the photograph rather than judged, after judging
     got it wrong in both directions - first far too large, then too
     small. On his cluster the face is about 955 x 445, with the
     speedometer 255 across, the tach 240 and the fuel/temp 225.
     Those are the ratios below, scaled against this canvas's 720 of
     height - height being the constraint, since the real housing is
     about 2.15:1 and this canvas is 2.67:1. */
  it('the three dials keep the ratios off the real face', () => {
    const r = (name) => Number(CODE.match(new RegExp(`const ${name} = (\\d+)`))[1]);
    const main = r('R_MAIN'), tach = r('R_TACH'), ft = r('R_FT');
    expect(main).toBeGreaterThan(tach);
    expect(tach).toBeGreaterThan(ft);
    /* Within a couple of percent of 0.573 / 0.539 / 0.506 of the
       canvas height, which is what the photograph measures. */
    expect(main * 2 / 720).toBeCloseTo(0.573, 2);
    expect(tach * 2 / 720).toBeCloseTo(0.539, 2);
    expect(ft * 2 / 720).toBeCloseTo(0.506, 2);
  });

  /* "The odometer is actually in between the center of the needle
     and the readouts... the actual needle can overlap the odometer
     numbers." Draw order is the whole mechanism: the drums are
     emitted before the needle, so the needle passes over them. */
  it('puts the odometer above the hub, under the needle', () => {
    const odo = CODE.indexOf('neo-odo');
    const needle = CODE.indexOf('angle={angleFor(mph, MPH_MAX)}');
    expect(odo).toBeGreaterThan(-1);
    expect(odo).toBeLessThan(needle);
    expect(CODE).toMatch(/y=\{CY - 26\}/);
  });

  /* Long, thin, reaching nearly to the numerals, on a small hub -
     the single thing that most separated the first look from a 1989
     dial. */
  it('the needles reach most of the way to the numerals', () => {
    expect(CODE).toMatch(/len=\{R_MAIN - 26\}/);
    expect(CODE).toMatch(/len=\{R_SIDE - 26\}/);
  });

  /* Odometer over trip, under the speedometer hub, where the stock
     drums sit. Both read dashes rather than zero until something
     feeds them - a zeroed odometer looks like a fresh car. */
  it('carries the odometer and trip under the speedo', () => {
    expect(CODE).toMatch(/neo-odo/);
    expect(CODE).toMatch(/neo-trip/);
    expect(CODE).toMatch(/'------'/);
  });
});

describe('what is deliberately not here yet', () => {
  /* Five spec decisions that want his eyes before they are drawn.
     Guessing at all of them at once is how a cluster ends up looking
     like nobody's car. If one appears, this test should be updated
     rather than deleted. */
  it('has no New/Aged palette toggle yet', () => {
    expect(CODE).not.toMatch(/aged|AGED/i);
    expect(CODE).toMatch(/const NEEDLE/);   // the strip left real code behind
  });

  it('has no words-or-symbols lamp toggle yet', () => {
    expect(CODE).not.toMatch(/stock_mix|stockMix/);
  });

  it('says so in its own header', () => {
    expect(SRC).toMatch(/WHAT THIS IS NOT, YET/);
  });
});

describe('the speedometer labels do not collide', () => {
  /*
   * Three collisions, all radius problems rather than font ones,
   * which is why they read as rendering faults:
   *
   *   the km/h ring sat 16px inside the mph numerals, so "140" ran
   *     into "90" and "160" into "100"
   *   the amber 55 sat 4px from the 50 and the 60 - it is nine
   *     degrees from each, which at this radius is narrower than the
   *     numerals themselves
   *   the two unit labels sat 14px apart and touched
   *
   * Read fresh here rather than off a module-level constant. An
   * earlier attempt at this test was never actually added to the
   * file - a replace aimed at a test name that had been reworded,
   * with no assertion that it matched - so the mutations went
   * uncaught and it looked like weak assertions rather than missing
   * ones.
   */
  const live = () => fs.readFileSync(
    path.join(__dirname, '..', 'layouts', 'Neoclassical.jsx'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  it('every inner-ring radius clears every outer one', () => {
    const src = live();
    const inner = [...src.matchAll(/R_MAIN - (\d+), a\)/g)].map((m) => Number(m[1]));
    const outer = [...src.matchAll(/cy, r - (\d+), a\)/g)].map((m) => Number(m[1]));
    expect(inner.length).toBeGreaterThan(0);
    expect(outer.length).toBeGreaterThan(0);
    for (const i of inner) {
      for (const o of outer) {
        expect([i, o, i - o >= 24]).toEqual([i, o, true]);
      }
    }
  });

  /* On the inner ring with the km/h numerals, in their amber, which
     is where the real one is and the only place it fits: 55 mph is
     88.5 km/h, between the 80 and 100 marks. */
  it('puts the 55 on the inner ring, in the km/h amber', () => {
    const src = live();
    const at = src.indexOf('angleFor(55, MPH_MAX)');
    expect(at).toBeGreaterThan(-1);
    const block = src.slice(at, at + 320);
    expect(block).toMatch(/R_MAIN - 62/);
    expect(block).toMatch(/KPH_SCALE/);
  });

  /* mph above km/h, as the real face has them, and far enough apart
     that neither sits on the other. */
  it('separates the two unit labels', () => {
    const src = live();
    const mph = Number(src.match(/cy \+ r - (\d+)\} fill=\{LETTERING\} fontSize="15"/)[1]);
    const kph = Number(src.match(/CY \+ R_MAIN - (\d+)\} fill=\{KPH_SCALE\}/)[1]);
    expect(Math.abs(mph - kph)).toBeGreaterThanOrEqual(16);
  });
});
