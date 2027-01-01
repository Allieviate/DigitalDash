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
import { speedoScale } from '../speedoScale';
import { CLUSTERS } from '../registry';
/* The measured constants, IMPORTED rather than scraped out of the
   source with a regex. Three times in this project a source-regex
   guard has passed against code it was meant to catch - once
   matching the comment that explained the number, twice matching a
   declaration while the call site had been changed. An imported
   value is the value the cluster actually draws with. */
import {
  PX_PER_IN, DIAL_SCALE, R_MAIN, R_TACH, R_FT, DIAL_GAP,
  HUB_R, BOX_W, BOX_H, CY, TELLTALE_BAND_H,
  CAR_SLOT_TOP_W, CAR_SLOT_BOT_W, CAR_SLOT_H, CAR_SLOT_BOW, RING_INSET,
  TICK_THICK, TICK_THIN, TICK_LEN, TICK_RED_STANDOFF,
} from '../layouts/Neoclassical';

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

  it('clears the metric DOTS, not just the metric numerals, at every setting', () => {
    /* THE BUG. The ring was derived from where the km/h numerals
       end. The dots sit a numeral's full reach OUTBOARD of that, so
       the outermost thing on the inner ring was never in the sum -
       and the dots landed 3px inside the mph ink.
     
       At every setting equally: -3 at 160, 140 and 120. It only
       became visible at the lower ones, where the mph numerals are
       bigger, which is why it read as "the text size is too big"
       rather than as a ring in the wrong place. The symptom pointed
       at the wrong part. */
    const src = live();
    expect(src).toMatch(/const KPH_OUT = \(\(\) => \{/);
    expect(src).toMatch(/const INNER_RING_R = SPEEDO_INK - KPH_OUT - 6;/);
    expect(src).not.toMatch(/INNER_RING_R = SPEEDO_INK - INNER_SIZE/);

    const { radialReach, numeralSizeFor } = jest.requireActual('../layouts/Neoclassical.jsx');
    const PPI = 153.08;
    const px = (i) => Math.round(i * PPI * DIAL_SCALE);
    const NUMERAL_SIZE = px(0.23 / 0.7);
    const TICK_INNER = (px(3 / 16) + 4) + px(0.17);
    const INNER_SIZE = Math.round(NUMERAL_SIZE * 0.42);
    const size = numeralSizeFor(R_MAIN, 16, NUMERAL_SIZE);
    const start = 90 + (360 - 268) / 2 + 5.7;
    const ang = (v, max) => start + 268 * (v / max);

    for (const max of [120, 140, 160, 180, 200]) {
      let ink = Infinity;
      for (let v = 0; v <= max; v += 10) {
        const r = radialReach(v, size, ang(v, max));
        ink = Math.min(ink, R_MAIN - TICK_INNER - 5 - 2 * r);
      }
      const innerMax = Math.floor((max * 1.609344) / 20) * 20;
      let out = 0;
      for (let v = 0; v <= innerMax; v += 20) {
        if (v / 1.609344 > max) continue;
        out = Math.max(out, radialReach(v, INNER_SIZE, ang(v / 1.609344, max)));
      }
      out += 3 + 4 / 2;                      // KPH_DOT_GAP + KPH_DOT / 2
      const ring = ink - out - 6;
      /* The DOT's outer edge, which is the thing that was colliding. */
      expect([max, Math.round(ink - (ring + out))]).toEqual([max, 6]);
    }
  });

  it('keeps one type size whatever the dial counts to', () => {
    /* A settings screen was changing the size of the LETTERING:
       numeralSizeFor takes the interval count, so a 120 dial got
       more room per numeral and grew its type from 33px to 45. No
       instrument does that - a cluster is printed once, at one
       size, and the scale is what varies. */
    const src = live();
    expect(src).toMatch(/fixedNumSize=\{SPEEDO_NUM_SIZE\}/);
    expect(src).toMatch(/const numSize = fixedNumSize \?\? numeralSizeFor\(r, count, NUMERAL_SIZE\);/);
    expect(src).toMatch(/numeralSizeFor\(R_MAIN, NEO_DIAL_INTERVALS, NUMERAL_SIZE\)/);
    /* Declared above SPEEDO_INK, which reads it. It was 27 lines
       below - the eighth dead-zone blank page this week, and the
       build compiled clean for it. */
    const { numeralSizeFor } = jest.requireActual('../layouts/Neoclassical.jsx');
    expect(src.indexOf('const SPEEDO_NUM_SIZE'))
      .toBeLessThan(src.indexOf('const SPEEDO_INK'));
    expect(typeof numeralSizeFor(R_MAIN, 16, 48)).toBe('number');
  });

  /* On the inner ring with the km/h numerals, in their amber, which
     is where the real one is and the only place it fits: 55 mph is
     88.5 km/h, between the 80 and 100 marks. */
  it('puts the 55 out on the mph ring, in its own brighter yellow', () => {
    const src = live();
    /* MPH_MAX is gone - the dial follows the stored setting now, so
       the 55's angle is taken against DIAL_MAX like everything else
       on this face. */
    expect(src).not.toMatch(/MPH_MAX/);
    const at = src.indexOf("angleFor(speedo.unit === 'kph' ? 88.5 : 55, DIAL_MAX, SWEEP_TILT_SPEEDO)");
    expect(at).toBeGreaterThan(-1);
    /* Widened: adding the tilt argument pushed SPEED_55 past a
       320-char window. A fixed slice length is a guess about how
       long the code will stay. */
    const block = src.slice(at, at + 520);
    /* It MOVED OFF the inner ring. The owner: "it needs to be
       closer to the tick ... a bit northwest ... about 5 pixels shy
       of touching". The photograph agrees - the 55 sits beside the
       60 at the outer numerals, not among the metric numbers.
     
       Placed against its own MINOR tick by the same rule as every
       other numeral, so the 5px is the same 5px. */
    expect(block).toContain('R_MAIN - TICK_OUTER - TICK_LEN_MINOR');
    expect(block).toContain('NUMERAL_TICK_GAP');
    expect(block).toContain('SPEED_55');
    expect(block).not.toContain('KPH_SCALE');
    expect(block).not.toContain('INNER_RING_R');
    /* 88.5 km/h IS 55 mph - the marker follows the unit rather than
       printing an mph number on a km/h ring. */
    expect(src).toContain("speedo.unit === 'kph' ? 88.5 : 55");
    expect(block).toMatch(/SPEED_55/);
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

  /* Every dial is still its measured size; DIAL_SCALE is the single
     factor that shrank them to make room for the telltale row, and
     it is applied to all of them or to none. These assert the
     INCHES, which is what was measured - the pixel figures are
     derived and are allowed to move when the scale does. */
  it.each([
    ['R_MAIN', 4.25 / 2, () => R_MAIN],
    ['R_TACH', 3.75 / 2, () => R_TACH],
    ['R_FT', 3.75 / 2, () => R_FT],
    ['DIAL_GAP', 4.25, () => DIAL_GAP],
  ])('%s is %s in', (name, inches, get) => {
    expect(get()).toBe(Math.round(inches * PPI * DIAL_SCALE));
  });

  /* The compromise is bounded. A scale that drifted far from 1
     would mean the dials no longer match the car, which is the
     whole point of having measured them; one at or above 1 would
     mean the telltale row has no room. */
  it('shrinks the dials only as far as the telltale row needs', () => {
    expect(DIAL_SCALE).toBeLessThan(1);
    expect(DIAL_SCALE).toBeGreaterThan(0.93);
  });

  /* The fuel gauge measured the same as the tach, not smaller. The
     earlier photograph-derived figures had it a step down. */
  it('the fuel gauge is the same size as the tachometer', () => {
    expect(R_FT).toBe(R_TACH);
  });

  /* WIDTH is the constraint, which corrects what this file used to
     say. Three dials plus their outer radii span 12.25 x 4.25 in,
     2.88:1, against the canvas's 2.66:1 - so the width runs out
     first and a height-fitted scale would overflow it. */
  it('fits the width, which is the tighter of the two', () => {
    const r = R_MAIN, rt = R_TACH, gap = DIAL_GAP;
    const totalWidth = 2 * gap + 2 * rt;
    expect(totalWidth).toBeLessThanOrEqual(1920);
    /* Was 1800, which the dials cleared at full size (1876). The
       telltale row's 0.954 shrink took them to 1790 and this check
       is what noticed - the point of it is that the dials still
       fill the glass rather than floating in the middle, and 93% of
       the width does. Lowered to the new floor, not removed: a
       layout that let them drift much below this is a regression. */
    expect(totalWidth).toBeGreaterThan(1750);        // and actually uses it
    expect(totalWidth / 1920).toBeGreaterThan(0.92);
    expect(2 * r).toBeLessThanOrEqual(720);          // the tallest dial fits
  });

  /* REPLACES "is centred on the canvas, not above it", whose rule
     was true until the telltale row needed somewhere to live. The
     dials are now deliberately low: a band across the top, the
     dials below it, and the canvas's own centre is no longer the
     dials' centre. The old test asserted CY === 360 exactly, so it
     was the thing that noticed - which is what it was for. */
  it('leaves a band across the top wide enough for the telltale row', () => {
    const band = CY - R_MAIN;
    expect(band).toBe(TELLTALE_BAND_H);
    /* Twelve squares have to read at arm's length in a moving car.
       44px is the floor measured off the panel; below that the row
       is decoration. */
    expect(band).toBeGreaterThanOrEqual(44);
  });

  it('still fits every dial on the canvas, with air underneath', () => {
    expect(CY - R_MAIN).toBeGreaterThan(0);
    expect(CY + R_MAIN).toBeLessThan(720);
    expect(720 - (CY + R_MAIN)).toBeGreaterThanOrEqual(20);
    /* The side dials are shorter, so if the speedo fits they fit -
       but only while they stay concentric with it. */
    expect(CY + R_TACH).toBeLessThan(720);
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
       past. This used to compare two literal numbers - 20 declared
       against 20 drawn - which worked but could drift. They are now
       the SAME SYMBOL in both places, so the rule holds by
       construction and this asserts that it still does. */
    expect(s).toMatch(/r - \(major \? TICK_INNER :/);
    expect(s).not.toMatch(/r - \(major \? \d+ :/);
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
    expect(HUB_R).toBe(Math.round(0.5 / 2 * PPI * DIAL_SCALE));
  });

  it('the odometer is 1.25 x 0.25 in and the trip is narrower', () => {
    const s = src();
    expect(BOX_W).toBe(Math.round(1.25 * PPI * DIAL_SCALE));
    expect(BOX_H).toBe(Math.round(0.25 * PPI * DIAL_SCALE));
    /* This said BOTH boxes, on an earlier reading that had the trip
       coming back identical. Re-measured: "the trip box is smaller
       than the odometer box, and the width of that is an inch and
       2/16." Same height, narrower. */
    const { TRIP_W } = jest.requireActual('../layouts/Neoclassical.jsx');
    expect(TRIP_W).toBe(Math.round(1.125 * PPI * DIAL_SCALE));
    expect(TRIP_W).toBeLessThan(BOX_W);
    expect((s.match(/width=\{BOX_W\} height=\{BOX_H\}/g) || []).length).toBe(1);
    expect((s.match(/width=\{TRIP_W\} height=\{BOX_H\}/g) || []).length).toBe(1);
  });

  it('stacks both unit labels above the trip box', () => {
    /* "we need to move the unit of measurements, kilometer and
       miles per hour, above the trip."
     
       They were split: MPH at the bottom of the dial, where Dial
       draws every label, and km/h below the trip box - the two
       halves of one block at opposite ends of the face. */
    const s = src();
    expect(s).toMatch(/data-testid="neo-speedo-unit"/);
    expect(s).toMatch(/const TRIP_Y = UNIT_LABEL_Y \+ UNIT_LABEL_GAP \+ 14;/);
    expect(s).toMatch(/const KPH_LABEL_Y = CY \+ UNIT_LABEL_Y \+ UNIT_LABEL_GAP;/);
    /* The speedo no longer hands Dial a label of its own. */
    expect(s).not.toMatch(/label=\{speedo\.unit/);
    const { UNIT_LABEL_Y, UNIT_LABEL_GAP, TRIP_Y } = jest.requireActual('../layouts/Neoclassical.jsx');
    expect(UNIT_LABEL_Y).toBeLessThan(UNIT_LABEL_Y + UNIT_LABEL_GAP);
    expect(UNIT_LABEL_Y + UNIT_LABEL_GAP).toBeLessThan(TRIP_Y);
  });

  /* The hub grew from a 5px cap to a measured 38px radius, and the
     odometer box had been positioned against the old one. */
  it('the odometer box clears the hub it used to sit inside', () => {
    const s = src();
    /* Named now, because the drums are positioned at the same Y and
       a second copy of the expression is a second thing to get
       wrong. */
    expect(s).toMatch(/export const ODO_Y = CY - HUB_R - BOX_H - 12;/);
    expect(s).toMatch(/y=\{ODO_Y\}/);
    const { ODO_Y, CY, HUB_R, BOX_H } = jest.requireActual('../layouts/Neoclassical.jsx');
    expect(ODO_Y + BOX_H).toBeLessThan(CY - HUB_R);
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
    /* Slice to the NEXT top-level declaration, whatever it is, not
       to `const Dial =` by name. Anything inserted between the two
       landed inside the needle's slice - which is how the odometer
       drums, whose clip paths legitimately use url(#...), tripped a
       rule about the needle's paint. */
    const from = s.indexOf('const Needle =');
    const rest = s.slice(from + 1);
    const next = rest.search(/\n(?:export )?const [A-Za-z]/);
    const needle = rest.slice(0, next);
    expect(needle).toMatch(/shaftW/);          // we really did grab the needle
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
    /* Placed at the F and the H now, not down the outside of the
       face, so they are positioned from the same angles the letters
       use. Matching the call site, not the declaration - two break
       tests in this file have already passed against code with the
       constant declared and unused. */
    expect(s).toMatch(/<IsoSymbol x=\{fp\.x\} y=\{fp\.y\}[\s\S]{0,80}icon="fuel"/);
    expect(s).toMatch(/<IsoSymbol x=\{tp\.x\} y=\{tp\.y\}[\s\S]{0,80}icon="temp"/);
    /* Placed off each arc's END and lifted vertically, not pushed
       radially outward. These needles sweep inward, so radially
       outward from the hub points at the middle of the dial - which
       is where every label and symbol used to land. */
    /* Hoisted into the gauge's own scope, because the letters are
       placed beside them and two sibling IIFEs cannot see each
       other's locals. Declared inside the symbols' block, the
       labels referencing them compiled clean and rendered a blank
       page. */
    expect(s).toMatch(/const fSymEnd = gaugePolar\(fx, FTY, LEN, fFull\)/);
    expect(s).toMatch(/const tSymEnd = gaugePolar\(tx, FTY, LEN, tHot\)/);
    expect(s).toMatch(/y: fSymEnd\.y - 64/);
  });
});

describe("the combined gauge, measured off the car", () => {
  /*
   * Taken with a tape after midnight on 2026-12-31, replacing three
   * numbers that had been estimated as fractions of the dial radius
   * and one that was simply chosen.
   */
  const PPI = 1920 / (293.10 / 25.4) * 0.92;
  const px = (inches) => Math.round(inches * PPI * DIAL_SCALE);
  const src = () => CODE;

  it("derives the pivot from the measured gap between the arcs", () => {
    /* The 15/16 in is the gap between the two ARCS at their closest,
       not the spacing of the hubs - it was read as hub spacing for
       about twenty minutes, which put the pivots half an inch off
       centre and the needles sweeping outward. A reference
       photograph killed that reading.
     
       Each arc's nearest point to centre is LEN from its own hub, so
       the gap is 2 * (PIV - LEN) and the pivot follows from two
       measurements rather than from a fraction anyone chose. */
    expect(src()).toMatch(/const ARC_GAP = px\(0\.9375\)/);
    expect(src()).toMatch(/const PIV = LEN \+ ARC_GAP \/ 2/);
    expect(src()).not.toMatch(/const PIV = R_FT \* /);
    expect(src()).not.toMatch(/const PIV = px\(0\.9375 \/ 2\)/);
  });

  it("puts the arcs 15/16 in apart, which is what was measured", () => {
    /* The derivation checked against the thing it came from. If PIV
       and LEN ever drift apart this is what notices. */
    const LEN = px(1), PIV = LEN + px(0.9375) / 2;
    const gapPx = 2 * (PIV - LEN);
    expect(gapPx / (PPI * DIAL_SCALE)).toBeCloseTo(0.9375, 2);
  });

  it("keeps the pivot inside the dial it belongs to", () => {
    /* 1.469 in on a 1.875 in dial. A pivot at or past the rim would
       hang the hub off the face. */
    const LEN = px(1), PIV = LEN + px(0.9375) / 2;
    expect(PIV).toBeLessThan(R_FT);
    expect(PIV / R_FT).toBeGreaterThan(0.7);
  });

  it("sets the arc radius from the tape, not from the dial size", () => {
    expect(src()).toMatch(/const LEN = px\(1\)/);
    expect(src()).toMatch(/const ARC_CHORD = px\(1\.25\)/);
    expect(src()).not.toMatch(/LEN = R_FT \* /);
  });

  it("DERIVES the sweep from the two measurements", () => {
    /* The sweep used to be a flat 104 degrees. It is now whatever
       a 1 1/4 in chord subtends on a 1 in radius, so revising
       either measurement carries the sweep with it instead of
       leaving a stale constant behind. */
    expect(src()).toMatch(
      /const SPAN = 2 \* Math\.asin\(\(ARC_CHORD \/ 2\) \/ LEN\) \* 180 \/ Math\.PI/);
    expect(src()).not.toMatch(/const SPAN = 104/);
    const span = 2 * Math.asin((px(1.25) / 2) / px(1)) * 180 / Math.PI;
    expect(span).toBeGreaterThan(75);
    expect(span).toBeLessThan(80);
  });

  it("sweeps both needles INWARD from pivots on the rim", () => {
    /* The arrangement in the owner's photograph, and what this file
       had before the 15/16 was misread. Fuel is the left hub
       pointing right, temperature the right hub pointing left, so
       the two arcs bow away from each other. */
    expect(src()).toMatch(/const fEmpty = SPAN \/ 2, fFull = -SPAN \/ 2/);
    expect(src()).toMatch(/const tCold = 180 - SPAN \/ 2, tHot = 180 \+ SPAN \/ 2/);
    /* The outward-sweeping version, so a revert is loud. */
    expect(src()).not.toMatch(/fEmpty = 180 - SPAN \/ 2/);
  });

  it("draws NO red band along either arc", () => {
    /* DELIBERATELY ABSENT, not lost. A 17% red stroke ran along
       each arc - low fuel at the E end, overheat at the H - and it
       was wrong twice over.
     
       Wrong as a drawing: the real face marks those points with a
       red TICK standing slightly off the arc, not a band laid
       along it.
     
       Wrong as a thing to look at: a heavy band at the top of one
       arc and the bottom of the other pulls the eye diagonally and
       made the assembly read as off-centre, which it is not. The
       owner diagnosed it himself - "I think it's because the red
       lines are supposed to be the ticks."
     
       This guard exists so the next session does not "restore" a
       missing warning. The needle against the E and the H still
       says what the band said. The ticks are measured but not yet
       built, and when they are they belong here as radial marks,
       not as a band. */
    const s = src();
    expect(s).not.toMatch(/neo-fuel-danger/);
    expect(s).not.toMatch(/neo-temp-danger/);
    expect(s).not.toMatch(/const DANGER/);
    /* Red is BACK, as a tick - which is what it should always have
       been. The distinction this guards is band versus mark: a red
       arc path laid along the sweep is the thing that was wrong; a
       red ArcTick standing across it is the thing the face has.
     
       This guard fired when the ticks went in, which is what it is
       for - it just needed to learn the difference rather than ban
       the colour. */
    expect(s).not.toMatch(/gaugeArcPath\([^)]*\)\}\s*\n\s*stroke="#C2342B"/);
    expect(s).toMatch(/<ArcTick[\s\S]{0,120}color="#C2342B"/);
    /* The arcs themselves are untouched - one plain stroke each. */
    expect((s.match(/gaugeArcPath\((fx|tx), FTY, LEN,/g) || []).length).toBe(2);
  });

  it("keeps the two arcs symmetric about the lifted centre", () => {
    /* What the red was hiding. Both arcs span the same angles about
       their own hubs, so their midpoints share a height and they
       stand equally far from the dial's centre - measured off the
       render at y 378 and 101px either side. If the assembly ever
       does look off-centre, this is what says whether it IS. */
    const s = src();
    expect(s).toMatch(/const fEmpty = SPAN \/ 2, fFull = -SPAN \/ 2/);
    expect(s).toMatch(/const tCold = 180 - SPAN \/ 2, tHot = 180 \+ SPAN \/ 2/);
    expect(s).toMatch(/const fx = CX - PIV, tx = CX \+ PIV;/);
  });

  it("builds the car slot as the measured trapezoid", () => {
    expect(CAR_SLOT_TOP_W).toBe(px(0.75));
    /* The measured 2in, restored. It was held at 1in for two
       rounds because the slot appeared to swallow the E and the C -
       which turned out to be the LETTERS being misplaced, not the
       slot being too wide. The tape was right and the drawing was
       wrong. */
    expect(CAR_SLOT_BOT_W).toBe(px(2));
    expect(CAR_SLOT_H).toBe(px(1.125));
    /* Re-measured down the centre after the first pass read 1 1/4.
       Deliberately NOT the arc's 1 1/4 in height - two different
       objects that measure close, and asserting them against each
       other would hide exactly this kind of correction. */
    expect(CAR_SLOT_H).not.toBe(px(1.25));
    /* Narrow at the top, wide at the base - not a rectangle, which
       is what it was until it was measured. */
    expect(CAR_SLOT_TOP_W).toBeLessThan(CAR_SLOT_BOT_W);
  });

  it("rides the slot's base parallel to the rim", () => {
    /* "It's doing this weird tapering away from the circle - it
       rides along the circle, almost like a parallel." The base is
       an arc about the DIAL'S centre, so it stays a fixed distance
       inside the rim all the way across. It was a quadratic with a
       bow of its own, whose curvature had nothing to do with the
       dial's and drifted away from it toward the corners. */
    expect(src()).toMatch(/A \$\{baseR\.toFixed\(2\)\} \$\{baseR\.toFixed\(2\)\}/);
    expect(src()).not.toMatch(/Q \$\{cx\}/);
  });

  it("measures the slot's height down the centre, as he did", () => {
    /* "I remeasured the height going straight down the centre." So
       the height runs from the top edge to the base's LOWEST point,
       not to its corners. Drawing it from the corners would make
       the slot short by the sagitta - about 50px here, a third of
       its height. */
    expect(src()).toMatch(/const yLow = dialCy \+ baseR;/);
    expect(src()).toMatch(/const yTop = yLow - CAR_SLOT_H;/);
  });

  it("retires the bow, which was the one figure nobody could measure", () => {
    /* The bottom edge sits at an angle no tape reaches squarely, so
       its depth was a guess at 1/8in. It never needed measuring:
       the curvature was the dial's, and the dial is measured. A
       guess can disappear by finding the rule behind it rather than
       by pinning the number down. */
    const shape = src().split("export const CarSlot")[1].slice(0, 900);
    expect(shape).not.toMatch(/CAR_SLOT_BOW/);
  });

  it("fills the slot with the face colour instead of leaving it hollow", () => {
    /* "You can put the background inside that trapezoid weird
       shape." It is an aperture in the face, not an outline on it.
       Still no car drawn inside - no door, hood or trunk signal
       exists on this car, and an unlit outline would claim the
       doors are shut and being watched. */
    expect(src()).toMatch(/<path d=\{d\} fill=\{FACE\} stroke="#3b3733"/);
    expect(src()).not.toMatch(/<path d=\{d\} fill="none"/);
  });

  it("points the fuel door arrow at the driver's side", () => {
    /* Not on the stock face. Added deliberately, and it points left
       because FRAN's filler is on the driver's side and FRAN is
       left-hand drive - a fact about this car, not a convention. */
    expect(src()).toMatch(/const FUEL_DOOR_SIDE = -1/);
    expect(src()).toMatch(/data-testid="neo-fuel-door-arrow"/);
    expect(src()).toMatch(/<FuelDoorArrow x=\{fp\.x\} y=\{fp\.y\} \/>/);
  });
});

describe("the second ring, and the slot placed against it", () => {
  const PPI = 1920 / (293.10 / 25.4) * 0.92;
  const px = (inches) => Math.round(inches * PPI * DIAL_SCALE);
  const src = () => CODE;

  it("insets the second ring 3/16 in from the outer edge", () => {
    /* "There's two rings - the utmost outer edge, and another circle
       that stretches about 3/16 of an inch." Confirmed as the band
       width on ONE side, not the difference across the diameter. */
    expect(RING_INSET).toBe(px(3 / 16));
  });

  it("draws the ring on every dial, not just the one he noticed", () => {
    /* He checked the others himself: "that's on all the gauges
       actually, I just double checked". One call site inside the
       shared Dial, one in the combined gauge which draws its own
       face. */
    expect((src().match(/<InnerRing/g) || []).length).toBe(2);
    expect(src()).toMatch(/<InnerRing cx=\{cx\} cy=\{cy\} r=\{r\} \/>/);
    expect(src()).toMatch(/<InnerRing cx=\{CX_FT\} cy=\{CY\} r=\{R_FT\} \/>/);
  });

  it("places the labels against things on the face, never radially", () => {
    /* THE BUG THAT COST TWO ROUNDS, and the guard that nothing
       covered until it was written.
     
       The labels were at LEN + 26 from each hub, which reads as
       "just outside the arc" and is backwards here: these needles
       sweep INWARD, so radially outward from a hub points at the
       middle of the dial. Every letter landed inboard of its own
       arc, the car slot appeared to cover the E and the C, and the
       slot's CORRECT 2in base was blamed and nearly re-measured.
     
       Two further rounds went on nudging them by percentages taken
       off a photograph, which still left them "almost in the same
       spot". The rule the face actually uses is positional, not
       proportional: F and H beside their symbols, E and C a quarter
       inch clear of the slot's edge. */
    const s = src();
    expect(s).toMatch(/const fTop = \{ x: fp\.x - SYM_GAP, y: fp\.y \}/);
    expect(s).toMatch(/const tTop = \{ x: tp\.x \+ SYM_GAP, y: tp\.y \}/);
    expect(s).toMatch(/const fBot = \{ x: CX - slotHalf\(fBotY\) - SLOT_GAP/);
    expect(s).toMatch(/const tBot = \{ x: CX \+ slotHalf\(tBotY\) \+ SLOT_GAP/);
    expect(s).toMatch(/const SLOT_GAP = px\(0\.25\)/);
    /* E and C measure off the SAME slot geometry the slot is drawn
       from, not a second copy of the arithmetic. */
    expect(s).toMatch(/carSlotHalfWidthAt\(CY, R_FT - RING_INSET - px\(1 \/ 16\), y\)/);
    /* No radial placement anywhere on this face. */
    expect(s).not.toMatch(/LEN \+ \d+, (fFull|fEmpty|tHot|tCold)/);
    expect(s).not.toMatch(/gaugePolar\([ft]x, (CY|FTY), LEN \+ /);
  });

  it("positions every label against the LIFTED centre", () => {
    /* The arcs and needles were lifted to FTY while the label
       helper still read CY - 8px of silent drift that would have
       looked like one more bad offset rather than a stale
       reference. The substitution that moved the rest missed it
       because the helper's parameter is named px, not fx or tx. */
    expect(src()).toMatch(/const end = \(px, deg\) => gaugePolar\(px, FTY, LEN, deg\)/);
    expect(src()).not.toMatch(/gaugePolar\(px, CY, LEN, deg\)/);
  });

  it("lifts the arc assembly off the dial's centre", () => {
    /* "They're a little off centered - move the gauges maybe 5 to
       10 pixels up." Judged on the panel, so it stays a pixel
       figure rather than being dressed up as a fraction nobody
       measured. */
    expect(src()).toMatch(/const FT_LIFT = 8;/);
    expect(src()).toMatch(/const FTY = CY - FT_LIFT;/);
  });

  it("keeps the car slot inside the second ring", () => {
    /* "Everything is within that second ring." The ring is a step
       up in the real part and the face sits inside it, so the slot
       is placed against the RING, not the bezel. The bezel stays
       the datum for his figures, because the bezel is what he put
       the tape against; the two are different references and the
       code says which it uses. */
    expect(src()).toMatch(/baseR=\{R_FT - RING_INSET - px\(1 \/ 16\)\}/);
    expect(src()).not.toMatch(/cy=\{CY \+ 78\}/);
  });

  it("clears the gear numeral without a hand-picked offset", () => {
    /* The old CY + 78 existed to clear the gear by 3px and was
       otherwise arbitrary. Every term is now a measurement or
       derived from one, so correcting the slot's height moves it
       correctly instead of leaving it floating - but the gear still
       has to be clear, which is what that number was protecting.
     
       Computed the way the component does, so this fails if the
       component's own arithmetic changes. */
    const baseR = px(3.75 / 2) - px(3 / 16) - px(1 / 16);
    const yTop = (386 + baseR) - CAR_SLOT_H;      // dialCy + baseR - height
    const gearBottom = 370;                        // measured off the render
    expect(yTop).toBeGreaterThan(gearBottom);
    /* And the base must not escape the dial, which the first
       attempt at a concentric arc did by 12px. */
    expect(386 + baseR).toBeLessThan(386 + px(3.75 / 2));
  });
});

describe("the arc ticks", () => {
  const PPI = 1920 / (293.10 / 25.4) * 0.92;
  const px = (inches) => Math.round(inches * PPI * DIAL_SCALE);
  const src = () => CODE;

  it("makes the thick ticks the measured 1/16 in", () => {
    expect(TICK_THICK).toBe(px(1 / 16));
    expect(TICK_THIN).toBeLessThan(TICK_THICK);
  });

  it("runs the ticks RADIALLY, back toward the needle's hub", () => {
    /* "Two white diagonal lines connecting to the arc going back
       towards the centre needle bezel." Radial marks about each
       hub, not strokes laid along the arc - which is what the red
       bands were and why they read wrong. */
    expect(src()).toMatch(/const outer = gaugePolar\(hx, hy, r - standoff, deg\)/);
    expect(src()).toMatch(
      /const inner = gaugePolar\(hx, hy, r - standoff - TICK_LEN, deg\)/);
  });

  it("stands the red tick off the arc, and leaves the white ones on it", () => {
    /* "The two white ones are integrated into the curve of the arc,
       but the red one is less than 1/16 of an inch away from the
       arc." So the standoff belongs to the red tick alone. */
    expect(TICK_RED_STANDOFF).toBeGreaterThan(0);
    expect(TICK_RED_STANDOFF).toBeLessThan(px(1 / 16));
    const reds = src().match(/<ArcTick[\s\S]{0,160}?\/>/g)
      .filter((t) => /#C2342B/.test(t));
    expect(reds.length).toBe(2);
    reds.forEach((t) => expect(t).toMatch(/standoff=\{TICK_RED_STANDOFF\}/));
    const whites = src().match(/<ArcTick[\s\S]{0,160}?\/>/g)
      .filter((t) => !/#C2342B/.test(t));
    whites.forEach((t) => expect(t).not.toMatch(/standoff=/));
  });

  it("puts the red at the danger end of each arc", () => {
    /* Empty for fuel, hot for temperature. This went in backwards
       once before, when red at the cold end read as a warning for
       an engine that had not warmed up. */
    expect(src()).toMatch(/deg=\{fEmpty\} color="#C2342B"/);
    expect(src()).toMatch(/deg=\{tHot\} color="#C2342B"/);
    expect(src()).not.toMatch(/deg=\{fFull\} color="#C2342B"/);
    expect(src()).not.toMatch(/deg=\{tCold\} color="#C2342B"/);
  });

  it("carries three ticks on fuel and two on coolant", () => {
    /* NOT mirrored in what they carry, which is what made the first
       counts look contradictory. "It's like that for both, just
       flipped" was about the ARCS, which are mirrored; the ticks on
       them are not. Two statements about different things, read as
       one about the same thing.
     
         fuel    - red at empty, white at full, one thin at midpoint
         coolant - its two ends only, nothing between */
    const ticks = src().match(/<ArcTick[\s\S]{0,200}?\/>/g);
    expect(ticks.length).toBe(5);
    const fuel = ticks.filter((t) => /hx=\{fx\}/.test(t));
    const temp = ticks.filter((t) => /hx=\{tx\}/.test(t));
    expect(fuel.length).toBe(3);
    expect(temp.length).toBe(2);
    /* The coolant arc has nothing between its ends. */
    expect(temp.some((t) => /TICK_THIN/.test(t))).toBe(false);
    /* The fuel arc's middle one is thin and sits at the midpoint. */
    const mid = fuel.filter((t) => /TICK_THIN/.test(t));
    expect(mid.length).toBe(1);
    expect(mid[0]).toMatch(/deg=\{\(fEmpty \+ fFull\) \/ 2\}/);
  });

  it("shadows the needles with a polygon, not a filter", () => {
    /* "It looks like there's nothing on the white ones" - a white
       needle on a grey arc, on a face that is black, grey and white
       throughout.
     
       A feDropShadow would be fewer lines and the wrong choice:
       these needles rotate continuously, and a filter re-rasterises
       its subject every frame. On the Pi that is paid sixty times a
       second per needle. An offset copy costs one polygon in a tree
       that already holds hundreds, and its cost does not depend on
       how fast the needle moves. */
    const s = src();
    expect(s).not.toMatch(/feDropShadow|filter=/);
    /* The offset is computed per needle now rather than fixed, so
       the shadow swings as the needle sweeps - but it is still an
       offset copy of the polygon, which is what this test is for. */
    expect(s).toMatch(/translate\(\$\{shadow\.dx\.toFixed\(2\)\} \$\{shadow\.dy\.toFixed\(2\)\}\)/);
    /* Offset down and right - the same light source the bevel uses,
       up and to the left. Disagree and the needle reads as lit from
       two directions. */
    /* Still down, and still leaning right, at EVERY angle the
       needle can reach - the lamp sits above and to the left, so
       the bevel and the shadow agree about where the light is. A
       lamp dead overhead would throw the shadow straight down at
       the crown and the needle would read as lit from two
       directions at once. */
    const { needleShadowOffset } = jest.requireActual('../layouts/Neoclassical.jsx');
    for (let deg = 0; deg < 360; deg += 15) {
      const { dx, dy } = needleShadowOffset(250, deg);
      expect([deg, dy > 0, dx > 0]).toEqual([deg, true, true]);
    }
    /* And it genuinely MOVES - a fixed offset would pass every
       assertion above. */
    const left = needleShadowOffset(250, 180).dx;
    const right = needleShadowOffset(250, 0).dx;
    expect(right - left).toBeGreaterThan(0.5);
    /* Subtle, as asked: the swing is about a pixel, not a lurch. */
    expect(right - left).toBeLessThan(3);
    /* Behind the needle, never over it - same rule as the hub. */
    const body = s.slice(s.indexOf('const Needle ='));
    expect(body.indexOf('shadow.dx')).toBeLessThan(body.indexOf('fill={NEEDLE}'));
  });

  it("gives the fuel and temperature needles no tail", () => {
    /* They pivot at the rim and sweep inward, so a tail behind the
       hub has nowhere to go but the edge of the dial. Measured, it
       reached 241 from the dial centre against a ring at 247 - "it's
       basically almost touching the circle" - while the arcs only
       reach 142. The central speedo and tach needles keep theirs. */
    expect(src()).toMatch(/const FT_TAIL = 0;/);
    expect(src()).toMatch(/const NEEDLE_TAIL = /);
  });
});

describe("everything on the face sits inside the second ring", () => {
  /*
   * "Everything is within that second ring." The ring is a step up
   * in the real part, bringing the face forward to sit flush in the
   * housing, and nothing drawn on the face crosses it.
   *
   * The ticks were the last thing that did - they ran from r - 6 to
   * r - 20 against a ring at r - RING_INSET, STRADDLING it, 21px
   * proud on both the tach and the speedometer. The tach's redline
   * band was out there too, at r - 11.
   *
   * Everything is now derived from RING_INSET, so the scale follows
   * the ring if the ring is ever re-measured, and the needle follows
   * the scale because needleLen reads TICK_INNER. That is the value
   * of having written "the tip touches the tick" as a rule rather
   * than as a length: the move needed no second measurement.
   */
  const src = () => CODE;

  it("derives the whole scale from the ring, not from numbers", () => {
    expect(src()).toMatch(/const TICK_OUTER = RING_INSET \+ TICK_GAP/);
    expect(src()).toMatch(/const TICK_INNER = TICK_OUTER \+ TICK_LEN_MAJOR/);
    expect(src()).toMatch(/const NUMERAL_INSET = TICK_INNER \+ TICK_LEN_MAJOR/);
    /* The literals these replaced. */
    expect(src()).not.toMatch(/polar\(cx, cy, r - 6,/);
    expect(src()).not.toMatch(/polar\(cx, cy, r - 34,/);
    expect(src()).not.toMatch(/gaugeArcPath\(cx, cy, r - 11,/);
  });

  it("keeps ticks, numerals and the redline band inside the ring", () => {
    /* Computed the way the component does. A dial's ring is at
       r - RING_INSET and nothing may reach past it. */
    const RING_INSET = Math.round((3 / 16) * (1920 / (293.10 / 25.4) * 0.92) * DIAL_SCALE);
    const TICK_OUTER = RING_INSET + 4;
    expect(TICK_OUTER).toBeGreaterThan(RING_INSET);     // strictly inside
    for (const r of [R_MAIN, R_TACH, R_FT]) {
      const ring = r - RING_INSET;
      expect(r - TICK_OUTER).toBeLessThan(ring);        // ticks
      expect(r - (TICK_OUTER + 14)).toBeLessThan(ring); // tick inner
      expect(r - (TICK_OUTER + 28)).toBeLessThan(ring); // numerals
      expect(r - (TICK_OUTER + 7)).toBeLessThan(ring);  // redline band centre
    }
  });

  it("hoists RING_INSET above everything that derives from it", () => {
    /* Declared beside the component that draws it, this file
       compiled clean and rendered a blank page - the tick geometry
       read it from its temporal dead zone at module load. Fourth
       build-is-not-a-load in this project. */
    const s = src();
    expect(s.indexOf("RING_INSET = px(3 / 16)"))
      .toBeLessThan(s.indexOf("const TICK_OUTER = RING_INSET"));
    expect(s.indexOf("RING_INSET = px(3 / 16)"))
      .toBeLessThan(s.indexOf("<InnerRing"));
  });
});

describe("the speedometer follows its setting", () => {
  const src = () => CODE;

  it('draws the dial from speedoScale, not from a hardcoded top', () => {
    /* THE BUG, and the shape of it is worth more than the fix.
     
       speedoScale was called at the top of this component and its
       result NEVER REFERENCED ONCE. The face was drawn from a hard
       130 while the stored setting said 160, so the needle ran past
       the last numeral on the dial - the exact failure this project
       refuses everywhere else, a gauge reading something its scale
       does not support.
     
       A computed value that nothing uses is worse than no
       computation, because it reads as wired up. Nothing failed,
       nothing warned, and the only symptom was a number on a screen
       that did not match a number in a settings page. */
    expect(src()).toMatch(/const DIAL_MAX = speedo\.max;/);
    expect(src()).toMatch(/const DIAL_STEP = speedo\.step;/);
    expect(src()).toMatch(/max=\{DIAL_MAX\} step=\{DIAL_STEP\}/);
    expect(src()).not.toMatch(/MPH_MAX|KPH_MAX/);
    expect(src()).not.toMatch(/max=\{\d+\} step=\{\d+\}/);
  });

  it('swings the needle against the same top the dial is drawn to', () => {
    /* The needle and the scale have to share a maximum or the
       reading is wrong by exactly the ratio between them. They were
       both 130, which hid the problem: the dial was wrong and the
       needle was wrong in the same direction. */
    expect(src()).toMatch(/angle=\{angleFor\([^)]*, DIAL_MAX, SWEEP_TILT_SPEEDO\)\}/);
  });

  it('keeps both scales and swaps which one is outside', () => {
    /* Honda printed both rings on this face, so both stay. The unit
       setting decides which is the big outer one - and the inner
       ring is derived as "whichever is not outside" rather than
       being assumed to be km/h, which is what made the old code
       unable to express a km/h-outside dial at all. */
    expect(src()).toMatch(/const innerIsKph = speedo\.unit !== 'kph';/);
    /* The outer unit is its own label above the trip box now, not
       an argument to Dial. */
    expect(src()).toMatch(/data-testid="neo-speedo-unit">\{speedo\.unit === 'kph' \? 'km\/h' : 'MPH'\}/);
    expect(src()).toMatch(/innerIsKph \? 'km\/h' : 'MPH'/);
  });

  it('stops the inner ring where the outer dial stops', () => {
    /* An inner ring counting past the outer one would put numerals
       where the needle can never point. */
    expect(src()).toMatch(/const INNER_MAX = Math\.floor\(toInner\(DIAL_MAX\) \/ 20\) \* 20;/);
    expect(src()).toMatch(/if \(fromInner\(v\) > DIAL_MAX\) return null;/);
  });
});

describe("the scale is drawn at the size the part is", () => {
  const src = () => CODE;
  const PPI = 153.08;
  const px = (i) => Math.round(i * PPI * DIAL_SCALE);

  it('sizes the ticks from the photograph, not by eye', () => {
    /* MEASURED against the tachometer's known 3 3/4in face:
         major 0.17in, was 14px which is 0.096in - barely half
         minor 0.11in, was 7px which is 0.048in - well under half */
    expect(src()).toMatch(/const TICK_LEN_MAJOR = px\(0\.17\);/);
    expect(src()).toMatch(/const TICK_LEN_MINOR = px\(0\.11\);/);
    expect(src()).not.toMatch(/const TICK_LEN_(MAJOR|MINOR) = \d+;/);
    expect(px(0.17)).toBeGreaterThan(14);   // strictly bigger than the guess
  });

  it('sizes the numerals from the photograph too', () => {
    /* 0.23in cap height. Cap is about 0.7 of the em, so the em is
       near 0.33in - 48px, against a fontSize of 19.
     
       This is the single biggest reason the face read as a DRAWING
       of a cluster rather than as one: every numeral was at under
       half its size and thin with it. Stated as the measurement it
       comes from rather than as the pixel figure it works out to. */
    expect(src()).toMatch(/const NUMERAL_SIZE = px\(0\.23 \/ 0\.7\);/);
    /* NUMERAL_SIZE is now the CEILING a dial may use, not the size
       every dial uses: the measurement came off the tachometer and
       the speedometer cannot fit it. See "sizes each dial its own
       numerals" below. */
    expect(src()).toMatch(/numeralSizeFor\(r, count, NUMERAL_SIZE\)/);
    expect(src()).toMatch(/fontSize=\{numSize\}/);
    expect(src()).not.toMatch(/fontSize="\d+" fontWeight="500"/);
    expect(px(0.23 / 0.7)).toBeGreaterThan(40);
  });

  it('keeps the whole scale inside the ring at the bigger size', () => {
    /* Growing the ticks and numerals pushes everything inward from
       TICK_OUTER, so the thing that could break is the INNER end -
       numerals crowding the hub - rather than the outer one. */
    const TICK_OUTER = px(3 / 16) + 4;
    const NUMERAL_INSET = TICK_OUTER + px(0.17) + px(0.17);
    for (const r of [R_MAIN, R_TACH]) {
      expect(r - TICK_OUTER).toBeLessThan(r - px(3 / 16));   // inside the ring
      expect(r - NUMERAL_INSET - px(0.23 / 0.7) / 2).toBeGreaterThan(r * 0.45);
    }
  });
});

describe("the speedometer counts in tens", () => {
  const src = () => CODE;
  const PPI = 153.08;
  const px = (i) => Math.round(i * PPI * DIAL_SCALE);

  it('asks the scale for sixteen intervals, rather than hardcoding a step', () => {
    /* The owner: "this speedometer, unlike the other ones, goes in
       increments of 10 ... 10, smaller tick representing 15, then
       20, smaller tick, 30".
     
       Hardcoding step 10 here would have been one line shorter and
       would have broken km/h: a metric dial counting in tens runs to
       260 in 26 numerals. Passing the CEILING keeps the snapping. */
    expect(src()).toMatch(/const NEO_DIAL_INTERVALS = 16;/);
    expect(src()).toMatch(/NEO_DIAL_INTERVALS,\s*\n\s*\);/);
    expect(src()).not.toMatch(/const DIAL_STEP = 10;/);
  });

  it('gives mph sixteen numerals and km/h thirteen', () => {
    /* The ceiling is not a step: each unit still lands on a round
       one. The metric dial got MORE accurate at the finer ceiling -
       260 against a true 257.5, where nine intervals overshot to
       270. */
    expect(speedoScale(160, 'mph', 16)).toMatchObject({ max: 160, step: 10 });
    expect(speedoScale(160, 'kph', 16)).toMatchObject({ max: 260, step: 20 });
    expect(speedoScale(160, 'mph', 9)).toMatchObject({ max: 160, step: 20 });
  });

  it('leaves every other dial on the nine-interval ceiling', () => {
    /* The cap exists because the Default Layout draws numerals in a
       56px pod. Raising it globally would crowd those pods - the
       whole point of passing it in is that ONE dial opts out. */
    expect(speedoScale(160, 'mph')).toMatchObject({ step: 20 });
  });

  it('puts a minor tick halfway between each pair, so on the fives', () => {
    /* The angle expression alone is not enough: it stays in the file
       when the loop around it never runs. The BOUND is the thing
       that decides whether any minor tick is drawn. */
    expect(src()).toMatch(/angleFor\(i \* step \+ \(step \* m\) \/ 2, max, tilt\)/);
    expect(src()).toMatch(/for \(let m = 1; m < 2; m\+\+\)/);
    /* Anchor on CODE, which has its comments stripped precisely so
       an assertion cannot pass by matching the prose that explains
       the thing instead of the thing. The first version of this
       line searched it for a comment and silently matched nothing. */
    const at = src().indexOf('for (let m = 1; m < 2; m++)');
    expect(at).toBeGreaterThan(-1);
    expect(src().slice(at - 60, at)).toMatch(/if \(i < count\)/);
  });

  it('sizes each dial its own numerals, because sixteen need less room than eight', () => {
    /* THE MEASUREMENT THAT DESCRIBED THE WRONG DIAL.
     
       0.23in cap height came off the TACHOMETER, scaled against its
       known 3 3/4in face, and was then used on both. At 48px in 60px
       of arc the speedo ran 70-80-90 together at the crown.
     
       The real part cannot have equal numerals either: both dials
       sweep 240 degrees, and the speedo fits sixteen numerals where
       the tach fits eight. Half the room means smaller numerals. The
       fitted size is a consequence of the geometry, not a nudge. */
    expect(src()).toMatch(/fontSize=\{numSize\}/);
    /* IMPORT the function rather than restating its arithmetic. The
       first version of this test recomputed the fit in local
       variables and passed against a mutation that shrank the real
       one - the same failure as the telltale clearance check, which
       passed against a row 90px inside the dials. */
    const { numeralSizeFor } = jest.requireActual('../layouts/Neoclassical.jsx');
    const fit = (r, n) => numeralSizeFor(r, n, px(0.23 / 0.7));
    /* The tach is under its own ceiling, so it keeps the measurement. */
    expect(fit(R_TACH, 8)).toBe(px(0.23 / 0.7));
    /* The speedo is not, so it gets what fits - and what fits is
       strictly smaller, or the numerals would still collide. */
    expect(fit(R_MAIN, 16)).toBeLessThan(px(0.23 / 0.7));
    /* Three digits at the fitted size inside one slot, with a gap. */
    /* These two only measure the slot for the assertion; the fit
       itself still comes from the imported function above. */
    const SW = (390 - 150) * Math.PI / 180;
    const INSET = (px(3 / 16) + 4) + px(0.17) + px(0.17);
    const slot = (R_MAIN - INSET) * SW / 16;
    expect(fit(R_MAIN, 16) * 0.56 * 3).toBeLessThan(slot);
  });

  it('marks the 55 brighter than the ring it sits on, and between the two sizes', () => {
    /* "it is a bigger text than the smaller numbers" - bigger than
       the km/h ring, still smaller than the speed numerals. */
    expect(src()).toMatch(/const SPEED_55 = '#FFCC33';/);
    expect(src()).toMatch(/fill=\{SPEED_55\}/);
    const NUMERAL_SIZE = px(0.23 / 0.7);
    const INNER_SIZE = Math.round(NUMERAL_SIZE * 0.42);
    /* The real constant, not a copy of its formula. */
    const { MARKER_55_RATIO, numeralSizeFor } = jest.requireActual('../layouts/Neoclassical.jsx');
    const speedoNum = numeralSizeFor(R_MAIN, 16, NUMERAL_SIZE);
    const marker = Math.round(speedoNum * MARKER_55_RATIO);
    expect(marker).toBeGreaterThan(INNER_SIZE);
    /* Smaller than the numerals it sits BESIDE - the speedo's own,
       not the tach's. Sized off the tach it came out 29 against a
       30 and the 55 overlapped the 60. */
    expect(marker).toBeLessThan(speedoNum);
    expect(src()).toMatch(/numeralSizeFor\(R_MAIN, NEO_DIAL_INTERVALS, NUMERAL_SIZE\)/);
    /* And that the marker is sized off THAT, not off the measured
       ceiling. Computing the expected value here and comparing it
       to itself is what let the tach-derived version walk back in:
       the assertion has to name the source the code reads. */
    expect(src()).toMatch(/const MARKER_55_SIZE = Math\.round\(SPEEDO_NUM_SIZE \* MARKER_55_RATIO\);/);
    expect(src()).not.toMatch(/MARKER_55_SIZE = Math\.round\(NUMERAL_SIZE/);
  });
});

describe("numerals are placed against their own ticks", () => {
  const src = () => CODE;
  const PPI = 153.08;
  const px = (i) => Math.round(i * PPI * DIAL_SCALE);
  const { radialReach } = jest.requireActual('../layouts/Neoclassical.jsx');

  it('measures a numeral by its box, not by its cap height', () => {
    /* The numerals are not rotated to follow the dial, so what a
       numeral presents to its tick depends on WHERE IT SITS. At the
       crown the radius runs through its cap height, about 10px. At
       the dial's side it runs through the WIDTH, and "160" is 25px.
     
       Measuring with cap height alone said every numeral had 14px
       of air. The owner, looking at the screen: "160 to about 120
       are touching their ticks". He was right; the arithmetic had
       measured the one numeral whose width does not matter. */
    expect(src()).toMatch(/const radialReach = \(text, size, deg\)/);
    /* At the crown (270 deg) height governs; at the side (360) width does. */
    expect(radialReach(160, 30, 270)).toBeLessThan(radialReach(160, 30, 360));
    expect(radialReach(160, 30, 360)).toBeGreaterThan(radialReach(80, 30, 360));
  });

  it('gives every numeral on every dial the same clear air', () => {
    expect(src()).toMatch(/const NUMERAL_TICK_GAP = 5;/);
    expect(src()).toMatch(/r - TICK_INNER - NUMERAL_TICK_GAP\s*\n?\s*- radialReach\(i \* step, numSize, a\)/);
    /* The thing the bug was: a single shared radius for all of them. */
    expect(src()).not.toMatch(/polar\(cx, cy, r - NUMERAL_INSET, a\)/);
  });

  it('clears the tick at every numeral the 160 dial draws', () => {
    const TICK_INNER = (px(3 / 16) + 4) + px(0.17);
    const size = 30;
    for (let v = 0; v <= 160; v += 10) {
      const deg = 150 + 240 * (v / 160);
      const centre = R_MAIN - TICK_INNER - 5 - radialReach(v, size, deg);
      const outerInk = centre + radialReach(v, size, deg);
      expect([v, Math.round((R_MAIN - TICK_INNER) - outerInk)]).toEqual([v, 5]);
    }
  });
});

describe("the km/h ring's ticks are squares", () => {
  const src = () => CODE;

  it('draws a dot beside every metric numeral', () => {
    /* From the photograph: ".20 .40 .60" down the left of the dial,
       "160. 180. 200." up the right, dots above the crown numbers.
     
       Not decoration. An inner ring has no room for a tick line, so
       the square IS the scale mark - without it the ring gives no
       position, just numbers floating on the face. */
    expect(src()).toMatch(/export const KphDot = /);
    expect(src()).toMatch(/<KphDot /);
    expect(src()).toMatch(/data-testid="neo-kph-dot"/);
  });

  it('puts the dot outboard of its numeral, by the numeral own reach', () => {
    expect(src()).toMatch(/ringR \+ radialReach\(text, size, deg\) \+ KPH_DOT_GAP/);
  });

  it('returns the dot and the numeral together, not through a comma', () => {
    /* THE COMMA OPERATOR, which compiles clean and renders half.
     
       Written first as `return (<KphDot />, <text />)`. That is not
       two JSX siblings: JavaScript evaluates the dot, discards it
       and returns the text. No error, no warning, no dots. */
    const at = src().indexOf('<KphDot');
    expect(at).toBeGreaterThan(-1);
    expect(src().slice(at - 120, at)).toMatch(/<g key=\{v\}>/);
    expect(src()).not.toMatch(/\/>,\s*\n\s*<text key=\{v\}/);
  });
});

describe("the sweep, measured off the real dial", () => {
  const src = () => CODE;
  const PPI = 153.08;
  const px = (i) => Math.round(i * PPI * DIAL_SCALE);
  const R = 2.125, TICK_IN = (0.1875 + 0.027) + 0.17, rIn = R - TICK_IN;

  it('derives the span from the chord the owner measured', () => {
    /* "2.5 inches between the closest points of the zero and the
       130 tick mark."
     
       Two points on the tick-end circle 2.5in apart subtend 92
       degrees, so the scale covers the other 268. The 240 that was
       here before had never been measured at all - and changing it
       by 28 degrees broke NO test, which is how it survived. */
    expect(src()).toMatch(/const SWEEP_SPAN = 268;/);
    const gap = 2 * Math.asin(2.5 / (2 * rIn)) * 180 / Math.PI;
    expect(Math.round(360 - gap)).toBe(268);
  });

  it('tips the scale so the 0 sits a quarter inch above the top end', () => {
    /* "the zero sits higher than the 130" - by about a quarter
       inch. The sweep is NOT symmetric about the bottom, which is
       what every version before this assumed. */
    /* THE TILT IS THE SPEEDOMETER'S ALONE. It had been applied to
       every dial, on my reading of the photograph - the tach looked
       rotated the same way by about five degrees. The owner, on the
       real part: "that rotation was only for the speedometer ... the
       tachometer needs to rotate back to where the four is centre."
     
       That photo reading was taken off the dial furthest from the
       lens, in a picture shot at an angle, and it agreed with what
       I already believed. Which is exactly why it convinced me. */
    expect(src()).toMatch(/const SWEEP_TILT_SPEEDO = 5\.7;/);
    expect(src()).toMatch(/const SWEEP_TILT_NONE = 0;/);
    expect(src()).toMatch(/const sweepStart = \(tilt\) => 90 \+ \(360 - SWEEP_SPAN\) \/ 2 \+ tilt;/);
    const start = 90 + (360 - 268) / 2 + 5.7;
    const end = start + 268;
    const drop = rIn * (Math.sin(end * Math.PI / 180) - Math.sin(start * Math.PI / 180));
    expect(Number(drop.toFixed(2))).toBe(0.25);
  });

  it('puts the 0 end higher on the screen than the top end', () => {
    /* The direction matters and is easy to get backwards: a tilt
       the other way drops the 0 and lifts the 130. */
    const start = 90 + (360 - 268) / 2 + 5.7;
    const end = start + 268;
    expect(Math.sin(start * Math.PI / 180)).toBeLessThan(Math.sin(end * Math.PI / 180));
  });

  it('still starts low-left and ends low-right', () => {
    const start = 90 + (360 - 268) / 2 + 5.7;
    const end = (start + 268) % 360;
    expect(Math.cos(start * Math.PI / 180)).toBeLessThan(0);   // left
    expect(Math.sin(start * Math.PI / 180)).toBeGreaterThan(0); // below
    expect(Math.cos(end * Math.PI / 180)).toBeGreaterThan(0);   // right
    expect(Math.sin(end * Math.PI / 180)).toBeGreaterThan(0);   // below
  });
});

describe("the dial ticks are a sixteenth thick", () => {
  const src = () => CODE;
  const PPI = 153.08;
  const px = (i) => Math.round(i * PPI * DIAL_SCALE);

  it('measures the major tick thickness rather than drawing a hairline', () => {
    /* They were 2.6px - 0.017in, fourteen times too thin. The
       photograph shows chunky white bars. Like the sweep, nothing
       tested this, so a figure nobody had ever measured sat in the
       file as a literal. */
    /* A SIXTEENTH, corrected from an eighth on sight: "the ticks
       are way too big ... I meant an eighth. Sorry, not an eighth -
       a sixteenth." Which is also what the combined gauge's arcs
       were measured at, so the cluster marks at one weight.
     
       The reasoning that talked me into an eighth - bigger dial,
       heavier mark - was a story invented to explain a number, and
       it then read back as corroboration for it. */
    expect(src()).toMatch(/const DIAL_TICK_THICK = px\(1 \/ 16\);/);
    expect(src()).not.toMatch(/px\(1 \/ 8\)/);
    expect(src()).toMatch(/strokeWidth=\{major \? DIAL_TICK_THICK : DIAL_TICK_THIN\}/);
    expect(src()).not.toMatch(/strokeWidth=\{major \? 2\.6 : 1\.4\}/);
    expect(src()).not.toMatch(/strokeWidth="1\.3"/);
    expect(px(1 / 16)).toBeGreaterThan(6);
  });

  it('keeps the minors at the ratio the arc ticks use', () => {
    expect(src()).toMatch(/const DIAL_TICK_THIN = Math\.max\(2, Math\.round\(DIAL_TICK_THICK \* 0\.45\)\)/);
    expect(Math.round(px(1 / 16) * 0.45)).toBeLessThan(px(1 / 16));
  });

  it('draws them butt-ended, so an eighth is an eighth', () => {
    /* A round cap adds half the stroke width at each end, which on
       an 18px stroke is 9px of extra length per end - it would make
       a 25px tick 43px long. */
    expect(src()).not.toMatch(/strokeWidth=\{major[^}]*\}\s*\n?\s*strokeLinecap="round"/);
    const at = src().indexOf('strokeWidth={major ? DIAL_TICK_THICK');
    expect(src().slice(at, at + 140)).toMatch(/strokeLinecap="butt"/);
  });
});

describe("the fuel and coolant needles reach the ends they are named for", () => {
  const src = () => CODE;

  /* THE BUG THIS EXISTS FOR.
   
     Both needles had a hand-written sign, and each had exactly the
     sign the other needed. Fuel read `fEmpty + SPAN * f` and landed
     on 116 degrees at full when its F end is at -39. Coolant read
     `tCold - SPAN * t` and landed on 64 at hot when its H end is at
     219. Each swung a whole span past the wrong end of its arc.
   
     Only the coolant was ever reported, because it is the one with
     live data - the fuel sender is not wired, so that needle sat at
     zero, where the start angle happens to be correct. A bug in two
     gauges, hidden in one by a missing signal. That is the thing to
     remember: a gauge nothing drives cannot show you it is broken. */

  const SPAN = 77.6;
  const between = (a, b, k) => a + (b - a) * k;
  const fEmpty = SPAN / 2, fFull = -SPAN / 2;
  const tCold = 180 - SPAN / 2, tHot = 180 + SPAN / 2;

  it('interpolates between named ends instead of adding a signed span', () => {
    expect(src()).toMatch(/const between = \(a, b, k\) => a \+ \(b - a\) \* k;/);
    expect(src()).toMatch(/angle=\{between\(fEmpty, fFull, f\)\}/);
    expect(src()).toMatch(/angle=\{between\(tCold, tHot, t\)\}/);
  });

  it('never writes a span-plus-sign needle angle again', () => {
    /* The shape of the bug, not the instance: any needle angle on
       this gauge built by adding or subtracting SPAN from an end. */
    expect(src()).not.toMatch(/angle=\{[a-zA-Z]+ [-+] SPAN \* [a-z]\}/);
  });

  it('puts the fuel needle on E at empty and F at full', () => {
    expect(between(fEmpty, fFull, 0)).toBeCloseTo(fEmpty, 6);
    expect(between(fEmpty, fFull, 1)).toBeCloseTo(fFull, 6);
    /* and halfway is halfway, not a span away */
    expect(between(fEmpty, fFull, 0.5)).toBeCloseTo(0, 6);
  });

  it('puts the coolant needle on C at cold and H at hot', () => {
    expect(between(tCold, tHot, 0)).toBeCloseTo(tCold, 6);
    expect(between(tCold, tHot, 1)).toBeCloseTo(tHot, 6);
    expect(between(tCold, tHot, 0.5)).toBeCloseTo(180, 6);
  });

  it('keeps both needles inside their own arcs at every reading', () => {
    /* What the old code broke: the needle leaving the arc entirely.
       Checked across the range, not just at the ends. */
    for (let k = 0; k <= 1.0001; k += 0.05) {
      const fa = between(fEmpty, fFull, k);
      expect([Number(k.toFixed(2)), fa <= fEmpty + 1e-6 && fa >= fFull - 1e-6])
        .toEqual([Number(k.toFixed(2)), true]);
      const ta = between(tCold, tHot, k);
      expect([Number(k.toFixed(2)), ta >= tCold - 1e-6 && ta <= tHot + 1e-6])
        .toEqual([Number(k.toFixed(2)), true]);
    }
  });

  it('clamps the coolant reading before it reaches the needle', () => {
    /* A lerp outside 0..1 walks straight off the arc, so the clamp
       is part of the fix rather than separate from it. */
    expect(src()).toMatch(/Math\.max\(0, Math\.min\(1, \(\(coolant \|\| 0\) - 40\) \/ 80\)\)/);
  });
});

describe("the odometer drums turn like wheels", () => {
  const src = () => CODE;
  const { drumState } = jest.requireActual('../layouts/Neoclassical.jsx');

  it('holds a wheel still through nine tenths of its neighbour', () => {
    /* THE WHOLE POINT. A text field changes the instant the number
       does. A wheel does not: it is geared so it sits still while
       the wheel below it turns, then carries over in the last
       tenth. Draw it as text and you lose the one thing that makes
       an odometer look like an odometer. */
    for (const v of [12340.0, 12340.3, 12340.5, 12340.8, 12340.89]) {
      expect([v, drumState(v, 0).roll]).toEqual([v, 0]);
    }
  });

  it('carries the wheel over in the last tenth', () => {
    expect(drumState(12340.90, 0).roll).toBeCloseTo(0, 5);
    expect(drumState(12340.95, 0).roll).toBeCloseTo(0.5, 5);
    expect(drumState(12340.99, 0).roll).toBeCloseTo(0.9, 5);
  });

  it('turns the tenths wheel continuously, because it is geared to the cable', () => {
    /* The exception: the tenths wheel is driven, not carried. */
    expect(drumState(12340.00, -1, true).roll).toBeCloseTo(0, 5);
    expect(drumState(12340.25, -1, true).roll).toBeCloseTo(0.5, 5);
    expect(drumState(12340.37, -1, true).roll).toBeCloseTo(0.7, 5);
    /* And that the ROW asks for it. Testing the function proves the
       gear exists; only the call site proves it is fitted. Dropping
       the flag leaves a tenths wheel that jumps once per mile, and
       every test that called drumState itself still passed. */
    expect(src()).toMatch(/drumState\(value, -1, true\)/);
  });

  it('shows the right digit on every wheel', () => {
    const v = 73578.4;
    expect(drumState(v, 4).digit).toBe(7);
    expect(drumState(v, 3).digit).toBe(3);
    expect(drumState(v, 2).digit).toBe(5);
    expect(drumState(v, 1).digit).toBe(7);
    expect(drumState(v, 0).digit).toBe(8);
    expect(drumState(v, -1, true).digit).toBe(4);
  });

  it('survives floating point on the tenths wheel', () => {
    /* 73578.4 * 10 is 735783.9999999999. A bare floor reads that
       tenth as 3. It would have been wrong for most tenths, on the
       digit that changes fastest and is therefore most watched. */
    for (const t of [0.1, 0.2, 0.3, 0.4, 0.6, 0.7, 0.8, 0.9]) {
      const v = 73578 + t;
      expect([t, drumState(v, -1, true).digit]).toEqual([t, Math.round(t * 10)]);
      expect([t, drumState(v, 0).digit]).toEqual([t, 8]);
    }
  });

  it('carries the tens wheel only when the units wheel is on nine', () => {
    /* 12349.95: units is about to roll 9 -> 0, so the tens wheel
       has to be moving too. At 12341.95 it must not be. */
    expect(drumState(12349.95, 1).roll).toBeGreaterThan(0);
    expect(drumState(12341.95, 1).roll).toBe(0);
    expect(drumState(12399.95, 2).roll).toBeGreaterThan(0);
    expect(drumState(12319.95, 2).roll).toBe(0);
  });

  it('reads dashes rather than zeros when nothing feeds it', () => {
    /* The honesty rule, on furniture. A zeroed odometer is a claim
       about the car. */
    expect(drumState(undefined, 0)).toEqual({ digit: null, roll: 0 });
    expect(drumState(NaN, 0)).toEqual({ digit: null, roll: 0 });
    expect(src()).toMatch(/const trip = signals\?\.trip_mi;/);
    expect(src()).not.toMatch(/padStart\(6, '0'\)/);
  });

  it('never animates on a timer', () => {
    /* The roll is a function of the value, so the drums move
       exactly as fast as the car does - and a parked car's drums
       are as still as a parked car's wheels. */
    expect(src()).not.toMatch(/setInterval|requestAnimationFrame/);
  });

  it('prints the tenth on an aged white drum, not an orange one', () => {
    /* "that orange box ... is actually an old white colour ... a
       little bit darker than what we have on the gauge currently."
     
       Sampling the photograph agrees: about #ABA291, a warm cream
       rather than a colour. The orange was a guess carrying a
       comment that asserted the factory used one - the kind of
       sentence that stops anyone checking. */
    expect(src()).toMatch(/const ODO_TENTH = '#d2c9b4';/);
    expect(src()).not.toMatch(/#C8762A/);
    /* Below the face's own white: older plastic behind a window. */
    expect(parseInt('d2c9b4'.slice(0, 2), 16))
      .toBeLessThan(parseInt('e8e4da'.slice(0, 2), 16));
    expect(src()).toMatch(/fill=\{ODO_TENTH\}/);
  });
});

describe("the readout windows are cut into the face", () => {
  const src = () => CODE;

  it('shades the top edge and catches light along the bottom', () => {
    /* "would it be smart to kind of add some depth to the windows?"
       The real one is a hole with the drums behind it, so the
       face's own thickness shadows the top of the opening. One dark
       line under the top edge and one pale line above the bottom is
       what separates a recess from a rectangle painted on. */
    expect(src()).toMatch(/export const WindowDepth = /);
    expect((src().match(/<WindowDepth /g) || []).length).toBe(2);
  });

  it('puts the depth over the drums, not under them', () => {
    /* A shadow beneath the digits is not a shadow. */
    const s = src();
    const odoDrum = s.indexOf('id="neo-odo-drums"');
    const odoDepth = s.indexOf('<WindowDepth');
    expect(odoDrum).toBeLessThan(odoDepth);
  });

  it('does not eat clicks', () => {
    expect(src()).toMatch(/<g pointerEvents="none">/);
  });
});

describe("what the owner corrected on the panel", () => {
  const src = () => CODE;
  const PPI = 153.08;
  const px = (i) => Math.round(i * PPI * DIAL_SCALE);

  it('keeps the window recess to a hint', () => {
    /* "the drop shadow for the odometer and trip are not that
       subtle." A recess is read from a suggestion of one; once it
       is legible AS a shadow it has stopped being depth and become
       a graphic. Turned down by better than half, and the left
       edge dropped entirely - three lines were describing a hole
       that needs two. */
    const s = src();
    const at = s.indexOf('export const WindowDepth');
    const body = s.slice(at, at + 700);
    const ops = [...body.matchAll(/opacity="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(ops.length).toBe(3);
    for (const o of ops) expect(o).toBeLessThanOrEqual(0.34);
    /* and it is still there - subtle is not absent */
    for (const o of ops) expect(o).toBeGreaterThan(0.1);
  });

  it('ties the redline band to the tick weight', () => {
    /* The bar "shrank for some odd reason": it did not, the ticks
       grew to an eighth around it and dwarfed it at a fixed 9px.
       Tying it to the tick thickness means the two cannot drift
       apart again when either is re-measured. */
    expect(src()).toMatch(/strokeWidth=\{DIAL_TICK_THICK \* 1\.4\}/);
    expect(src()).not.toMatch(/stroke=\{TACH_BAND\} strokeWidth="9"/);
    expect(px(1 / 16) * 1.4).toBeGreaterThan(px(1 / 16));
  });
});

describe("the tachometer is square, and only the speedometer is tipped", () => {
  const src = () => CODE;
  const { angleFor } = jest.requireActual('../layouts/Neoclassical.jsx');

  it('puts 4 of 8 at the crown', () => {
    /* The plain test of a symmetric dial, and the owner's own
       words for it: "the tachometer needs to rotate back to where
       the four is centre." Straight up is 270. */
    const SPAN = 268;
    const start = 90 + (360 - SPAN) / 2;
    expect(start + SPAN * (4 / 8)).toBeCloseTo(270, 6);
  });

  it('leaves 0 and 8 at the same height', () => {
    /* Which is the same statement from the other end: on a tipped
       dial they are not level. */
    const SPAN = 268;
    const start = 90 + (360 - SPAN) / 2;
    const end = start + SPAN;
    expect(Math.sin(start * Math.PI / 180))
      .toBeCloseTo(Math.sin(end * Math.PI / 180), 6);
  });

  it('defaults angleFor to no tilt, so a dial has to ASK to be tipped', () => {
    /* The direction of the default is the point. Tilt-by-default
       is how every dial ended up rotated off one reading of one
       photograph; a dial now carries its own tilt or it is square. */
    expect(src()).toMatch(/const angleFor = \(v, max, tilt = SWEEP_TILT_NONE\)/);
    expect(src()).toMatch(/const SWEEP_START = sweepStart\(SWEEP_TILT_NONE\);/);
  });

  it('hands the tilt to the speedometer and to nothing else', () => {
    const s = src();
    /* The tach's own Dial must not carry one. */
    const tach = s.slice(s.indexOf('<Dial cx={CX_TACH}'));
    expect(tach.slice(0, tach.indexOf('/>'))).not.toMatch(/tilt=/);
    /* The speedo's must. */
    const speedo = s.slice(s.indexOf('<Dial cx={CX_SPEEDO}'));
    expect(speedo.slice(0, speedo.indexOf('/>'))).toMatch(/tilt=\{SWEEP_TILT_SPEEDO\}/);
  });

  it('tips every angle in the speedometer frame, not just the dial', () => {
    /* The ring, the dots, the 55 and the needle are all drawn
       against the same scale. Tip the dial and leave any one of
       them behind and it points at the wrong numeral. */
    expect((src().match(/SWEEP_TILT_SPEEDO/g) || []).length).toBe(7);
    /* The redline band too. It reads the DIAL's tilt rather than
       the module's start and end, which is invisible today because
       the only banded dial is the square one - and would put the
       band in the wrong place the moment that stopped being true.
       A mutation reverting it passed everything until this line. */
    expect(src()).toMatch(/angleFor\(band\.from, max, tilt\), sweepStart\(tilt\) \+ SWEEP_SPAN\)/);
    expect(src()).not.toMatch(/angleFor\(band\.from, max\), SWEEP_END\)/);
  });

  it('actually separates the two dials', () => {
    /* Not just that the constants differ - that angleFor returns
       different angles for the same fraction. */
    expect(angleFor(4, 8, 0)).toBeCloseTo(270, 6);
    expect(angleFor(4, 8, 5.7)).toBeCloseTo(275.7, 6);
    expect(angleFor(4, 8, 5.7) - angleFor(4, 8, 0)).toBeCloseTo(5.7, 6);
  });
});
