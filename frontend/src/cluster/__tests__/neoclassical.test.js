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

/* The photograph-derived proportions used to be pinned here. They
   were superseded on 2026-12-30 by measurements taken off the parts
   themselves with a tape measure, which the block below holds. The
   old assertions are gone rather than loosened: they asserted
   R_TACH > R_FT, and the real gauges are the same size, so keeping
   them would have meant keeping a wrong fact as a test. */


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

  /* These three used to pattern-match the arithmetic as written -
     "R_MAIN - 62", "cy, r - 34". The tape-measure resize changed
     every one of those expressions to a proportion of a bigger
     radius, and all three tests broke without a single label having
     moved closer together. The spelling was never the claim. They
     compute the radii now, so any way of writing them is fine as
     long as the rings stay apart. */

  const NUMERAL_INSET = 34;   // Dial draws its numerals at r - 34

  it('every inner-ring radius clears every outer one', () => {
    const { R_MAIN } = jest.requireActual('../layouts/Neoclassical.jsx');
    const src = live();
    /* Every radius the speedometer's own inner ring is drawn at. */
    const inner = [...src.matchAll(/CY, R_MAIN \* ([\d.]+), a\)/g)]
      .map((m) => R_MAIN * Number(m[1]));
    expect(inner.length).toBeGreaterThan(1);
    const outer = R_MAIN - NUMERAL_INSET;
    for (const i of inner) {
      expect([Math.round(i), outer, outer - i >= 24]).toEqual([Math.round(i), outer, true]);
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
    /* The same radius the km/h numerals use, whatever it is - read
       off the numerals rather than hardcoded, so moving the ring
       moves the 55 with it. */
    const ringRadius = src.match(/CY, R_MAIN \* ([\d.]+), a\);\s*\n\s*return \(/);
    expect(ringRadius).toBeTruthy();
    expect(block).toContain(`R_MAIN * ${ringRadius[1]}`);
    expect(block).toMatch(/KPH_SCALE/);
  });

  /* mph and km/h far enough apart that neither sits on the other.
     They were three pixels apart after the resize and rendered
     superimposed - the Dial draws MPH itself at cy + r - 56, which
     moved when r did, while km/h was pinned to its own fraction. */
  it('separates the two unit labels', () => {
    const { MPH_LABEL_Y, KPH_LABEL_Y } = jest.requireActual('../layouts/Neoclassical.jsx');
    expect(Math.abs(MPH_LABEL_Y - KPH_LABEL_Y)).toBeGreaterThanOrEqual(30);
  });
});

describe('the dials are the real cluster, measured', () => {
  /*
   * Taken off the parts with a tape measure on 2026-12-30, replacing
   * two passes judged by eye and one measured off a photograph. The
   * photograph was closer and still a photograph; these are the
   * parts.
   *
   * The canvas's 1920x720 is the panel's visible glass, 293.10 x
   * 110.20 mm, so one inch is 166.4px at life size. Scaled to 0.92
   * of that: 153.08 px per inch.
   */
  const PPI = 1920 / (293.10 / 25.4) * 0.92;
  /* CODE, not SRC: comments are stripped, so an assertion cannot be
     satisfied by the note explaining a number. Twice already in this
     project a guard matched its own explanation. */
  const src = () => CODE;
  const constOf = (name) => {
    const m = src().match(new RegExp(`const ${name} = (\\d+)`));
    expect(m).toBeTruthy();
    return Number(m[1]);
  };

  it.each([
    ['R_MAIN', 4.25 / 2, 'speedometer'],
    ['R_TACH', 3.75 / 2, 'tachometer'],
    ['R_FT', 3.75 / 2, 'fuel and temperature'],
    ['DIAL_GAP', 4.25, 'centre spacing'],
  ])('%s is %s in', (name, inches) => {
    expect(constOf(name)).toBe(Math.round(inches * PPI));
  });

  /* The fuel gauge measured the same as the tach, not smaller. The
     earlier photograph-derived figures had it a step down. */
  it('the fuel gauge is the same size as the tachometer', () => {
    expect(constOf('R_FT')).toBe(constOf('R_TACH'));
  });

  /* WIDTH is the constraint, which corrects what this file used to
     say. Three dials plus their outer radii span 12.25 x 4.25 in,
     2.88:1, against the canvas's 2.66:1 - so the width runs out
     first and a height-fitted scale would overflow it. */
  it('fits the width, which is the tighter of the two', () => {
    const r = constOf('R_MAIN'), rt = constOf('R_TACH'), gap = constOf('DIAL_GAP');
    const totalWidth = 2 * gap + 2 * rt;
    expect(totalWidth).toBeLessThanOrEqual(1920);
    expect(totalWidth).toBeGreaterThan(1800);        // and actually uses it
    expect(2 * r).toBeLessThanOrEqual(720);          // the tallest dial fits
  });

  it('is centred on the canvas, not above it', () => {
    const cy = constOf('CY'), r = constOf('R_MAIN');
    expect(cy).toBe(360);
    expect(cy - r).toBeGreaterThan(0);
    expect(cy + r).toBeLessThan(720);
    /* Equal air above and below - the dead space below the dials was
       a real complaint about the first build. */
    expect(Math.abs((cy - r) - (720 - (cy + r)))).toBeLessThanOrEqual(2);
  });

  /* 2 inches on the 2.125in-radius speedo reaches 94% of the way
     out. The same 2 inches on the 1.875in tach would hang over its
     edge, so the measurement is the speedometer's and the others
     take the ratio. */
  /* "The tip of the needle touches the tick." So the length is the
     dial's own tick geometry, not a fraction of the radius. The old
     NEEDLE_REACH = 0.94 landed at 305.5 against this rule's 305 -
     right by coincidence at this radius, and a coincidence that
     would not survive either number changing. */
  it('needles run to the ticks, on every dial', () => {
    const s = src();
    expect(s).toMatch(/needleLen = \(r\) => r - TICK_INNER/);
    expect(s).toMatch(/len=\{needleLen\(R_MAIN\)\}/);
    expect(s).toMatch(/len=\{needleLen\(R_SIDE\)\}/);
    expect(s).not.toMatch(/NEEDLE_REACH/);
    /* TICK_INNER has to be the inset the Dial actually draws its
       major ticks to, or the needle stops short of them or runs
       past. Read it off the Dial rather than trusting the two
       numbers to stay in step. */
    const drawn = s.match(/r - \(major \? (\d+) :/);
    expect(drawn).toBeTruthy();
    const declared = s.match(/const TICK_INNER = (\d+)/);
    expect(Number(declared[1])).toBe(Number(drawn[1]));
  });

  /* Three distinct things, from his description of the part: a boxy
     parallel shaft, a trapezoid at the tip only, and a flat end. A
     continuous taper gets all three wrong at once. */
  it('is a boxy shaft with the trapezoid confined to the tip', () => {
    const s = src();
    expect(s).toMatch(/NEEDLE_SHOULDER_AT = 0\.9/);
    expect(Number(s.match(/NEEDLE_SHOULDER_AT = ([\d.]+)/)[1])).toBeGreaterThanOrEqual(0.85);
    /* Not zero: he measured a flat, not a point. */
    expect(Number(s.match(/NEEDLE_TIP_W = ([\d.]+)/)[1])).toBeGreaterThan(0.1);
  });

  /* "The base of the needle goes through the center and comes out
     1/16 past the center circle" - so the tail is the hub plus a
     sixteenth, tied to HUB_R so they cannot drift apart. */
  it('the tail clears the hub by the measured sixteenth', () => {
    expect(src()).toMatch(/NEEDLE_TAIL = HUB_R \+ Math\.round\(\(1 \/ 16\) \* PX_PER_IN\)/);
  });

  /* "It sits on top of it. That's why" - which is what makes the
     tail visible at all. Drawn the other way round, the cap covers
     it and the 1/16 means nothing. */
  it('draws the needle over the hub, not under it', () => {
    const needle = src().slice(src().indexOf('const Needle ='), src().indexOf('const Dial ='));
    expect(needle.length).toBeGreaterThan(200);
    expect(needle.indexOf('<circle')).toBeLessThan(needle.indexOf('<polygon'));
  });

  it('the needle is a drawn shape, not a stroke of its full width', () => {
    const s = src();
    /* 3/16in is 29px here. A uniform 29px line is a plank with a
       rounded cap the size of a thumb; a real needle tapers. */
    /* 15px, chosen by eye off a three-way comparison after the
       measured 3/16 (29px) rendered as a slab. Pinned as a number
       rather than a fraction because that is what it is. */
    expect(s).toMatch(/NEEDLE_BASE_W = 12\.5;/);
    const needle = s.slice(s.indexOf('const Needle ='), s.indexOf('const Dial ='));
    expect(needle.length).toBeGreaterThan(200);
    expect(needle).toMatch(/<polygon/);
    expect(needle).not.toMatch(/strokeWidth=\{(w|baseW|shaftW)\}/);
  });

  it('the hub is the measured half inch', () => {
    expect(src()).toMatch(/HUB_R = Math\.round\(0\.5 \/ 2 \* PX_PER_IN\)/);
  });

  it('both readout boxes are 1.25 x 0.25 in', () => {
    const s = src();
    expect(s).toMatch(/BOX_W = Math\.round\(1\.25 \* PX_PER_IN\)/);
    expect(s).toMatch(/BOX_H = Math\.round\(0\.25 \* PX_PER_IN\)/);
    /* Both boxes, not just the odometer - he measured the trip and
       it came back identical. */
    expect((s.match(/width=\{BOX_W\} height=\{BOX_H\}/g) || []).length).toBe(2);
  });

  /* The hub grew from a 5px cap to a measured 38px radius, and the
     odometer box had been positioned against the old one. */
  it('the odometer box clears the hub it used to sit inside', () => {
    const s = src();
    expect(s).toMatch(/y=\{CY - HUB_R - BOX_H - 12\}/);
  });

  /* The Dial component draws MPH itself at cy + r - 56 = 629. km/h
     had been at CY + R_MAIN * 0.82 = 626, three pixels away, and the
     two rendered on top of each other. */
  it('MPH and km/h do not land on each other', () => {
    const { MPH_LABEL_Y, KPH_LABEL_Y } = jest.requireActual('../layouts/Neoclassical.jsx');
    const gap = Math.abs(MPH_LABEL_Y - KPH_LABEL_Y);
    expect(gap).toBeGreaterThan(30);
  });
});

describe('the needle reads as a real one', () => {
  const src = () => CODE;

  /* "The end of the needle that isn't touching any numbers looks
     like it's tapering. It's supposed to be just flat rectangle, and
     you did a perfect job of that on the fuel gauge."
   
     The fuel gauge got it right by accident: those needles pass
     tail={0}, so there is no counterweight to taper. The speedo and
     tach tails narrowed to 62% of the shaft, which read as a second
     taper at the blunt end. */
  it('the counterweight is a flat rectangle, not a second taper', () => {
    const s = src();
    const needle = s.slice(s.indexOf('const Needle ='), s.indexOf('const Dial ='));
    expect(needle.length).toBeGreaterThan(300);
    expect(needle).toMatch(/const \[tailA, tailB\] = at\(-tail, halfShaft\);/);
    expect(needle).not.toMatch(/at\(-tail, halfShaft \* 0\./);
  });

  /* "It's like a soft triangle shape with a line down the center, or
     technically it's two lines down the center. It's like a bevel
     almost." A raised spine catching the light on one side and
     shading on the other. */
  it('carries a bevel down its spine', () => {
    const s = src();
    const needle = s.slice(s.indexOf('const Needle ='), s.indexOf('const Dial ='));
    const bevels = needle.match(/x1=\{bevelBack\.x\}/g) || [];
    expect(bevels.length).toBe(2);
    /* One lighter than the blade, one darker - a single line is a
       scratch, two is a ridge. */
    expect(needle).toMatch(/stroke="#ffffff"/);
    expect(needle).toMatch(/stroke="#7d7468"/);
  });

  /* A ridge on a blade stops where the chamfer starts. */
  it('the bevel stops at the trapezoid', () => {
    expect(src()).toMatch(/const bevelTip = polar\(cx, cy, len \* NEEDLE_SHOULDER_AT, angle\)/);
  });

  /* Two thin strokes rather than a gradient: a gradient on a
     rotating element re-renders its paint server every frame, and
     this needle is already driven imperatively 60 times a second. */
  it('uses strokes rather than a gradient', () => {
    const s = src();
    const needle = s.slice(s.indexOf('const Needle ='), s.indexOf('const Dial ='));
    expect(needle).not.toMatch(/linearGradient|radialGradient|url\(#/);
  });
});

describe('what the owner saw on the panel, once it was legible', () => {
  const src = () => CODE;

  /* "The needle sits on top of the bevel, nothing sits on top of the
     needle." Which is how a real instrument is built - the needle is
     the last thing fitted, pressed onto the spindle, so nothing is
     above it to cast a shadow on it. There was a small cap drawn
     after the polygon. */
  it('nothing is drawn over the needle', () => {
    const s = src();
    const needle = s.slice(s.indexOf('const Needle ='), s.indexOf('const Dial ='));
    expect(needle.length).toBeGreaterThan(300);
    const poly = needle.indexOf('<polygon');
    expect(poly).toBeGreaterThan(-1);
    /* Every circle belongs before the needle, not after it. */
    const after = needle.slice(poly);
    expect(after).not.toMatch(/<circle/);
  });

  /* "Their bevels are very small." The fuel and temperature needles
     were left on the component's old defaults - a 2.1px shaft on a
     4px hub - while the main dials took the measured ones. */
  it('the fuel and temp needles are scaled to their dial', () => {
    const s = src();
    /* The CALL SITES, not the declarations. The first version
       asserted the constants existed, which stayed true with both
       needles switched back to hairlines - declared and unused is
       exactly the shape this project keeps finding. */
    const uses = (s.match(/shaftW=\{FT_SHAFT_W\}/g) || []).length;
    expect(uses).toBe(2);                 // fuel and temperature
    expect((s.match(/hub=\{FT_HUB\}/g) || []).length).toBe(2);
    expect(s).not.toMatch(/hub=\{4\}/);
    /* Derived from the measured numbers rather than typed again, so
       a change to the hub moves both. */
    expect(s).toMatch(/FT_HUB = Math\.round\(HUB_R \* /);
    expect(s).toMatch(/FT_SHAFT_W = Math\.round\(NEEDLE_BASE_W \* /);
  });

  /* "For the fuel and cooling gauges, for one, they don't have the
     ISO symbols." It is a combined gauge with no label of its own,
     so without them the only thing saying which half is which is a
     letter. */
  it('the combined gauge carries a pump and a thermometer', () => {
    const s = src();
    /* Matched on the element, not the attribute. "icon=" survives
       the component being swapped for a plain <g>, which is how the
       first version of this passed against a version that drew
       nothing at all. */
    expect(s).toMatch(/<IsoSymbol x=\{fx\}[\s\S]{0,120}icon="fuel"/);
    expect(s).toMatch(/<IsoSymbol x=\{tx\}[\s\S]{0,120}icon="temp"/);
  });
});
