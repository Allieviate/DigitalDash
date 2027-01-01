import fs from 'fs';
import path from 'path';
import {
  RETRO89_ROW_1, RETRO89_ROW_2, RETRO89_SLOTS, RETRO89_SOURCES,
} from '../layouts/Retro89Telltales';
import {
  LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
} from '../chrome';
import { TELLTALE_BAND_H, DIAL_SCALE } from '../layouts/Neoclassical';

const PPI = 153.08;

const SRC = fs.readFileSync(
  path.join(__dirname, '..', 'layouts', 'Retro89Telltales.jsx'), 'utf8');
const CATALOGUE = [
  ...LAMP_CATALOGUE, ...LAMP_OVERFLOW_CATALOGUE, ...TURN_SIGNAL_CATALOGUE,
];

describe("the '89's telltale row", () => {
  it('is twelve squares, eight over four', () => {
    /* The owner, counting them off the part: "at the very top I see
       4 slots... in the second row there's 4 in total, 2 on each
       side." Eight and four. */
    expect(RETRO89_ROW_1).toHaveLength(8);
    expect(RETRO89_ROW_2).toHaveLength(4);
    expect(RETRO89_SLOTS).toHaveLength(12);
  });

  it('names every lamp it draws in a catalogue that exists', () => {
    /* THE FAILURE THIS GUARDS, which happened twice while the row
       was being written.

       `maintenance` was put in a slot because the Default Layout
       uses that name - it lives in WarningPanel's own WARNING_CONFIG
       and has never been in the cluster catalogue. And the turn
       signals were missed because they are in a THIRD list,
       TURN_SIGNAL_CATALOGUE, not the two that were imported.

       Neither broke the build. Neither threw. Both rendered a square
       with nothing in it - identical to the seatbelt and cruise
       slots that are empty on purpose. A deliberate absence and a
       typo look exactly alike here, which is why this asserts the
       names resolve rather than trusting the picture. */
    for (const slot of RETRO89_SLOTS) {
      if (slot.lamp === null) continue;
      const entry = CATALOGUE.find((l) => l.id === slot.lamp);
      expect(entry).toBeDefined();
      expect(entry.icon).toBeTruthy();
    }
  });

  it('leaves empty exactly the slots this car cannot fill, by name', () => {
    /* BY NAME, not by count. Counting would pass if a lamp silently
       failed to resolve and a deliberate blank were filled in the
       same change. */
    const empty = RETRO89_SLOTS.filter((s) => s.lamp === null).map((s) => s.was);
    expect(empty.sort()).toEqual(['blank', 'cruise', 'seatbelt']);
  });

  it('draws nothing for seatbelt and cruise, rather than drawing them faint', () => {
    /* The honesty rule, at its sharpest. Faint means "this exists
       and nothing is watching it yet" and is right for a signal
       whose wiring has not been run. Seatbelt and cruise have no
       catalogue entry, no sender and no path to one on a 1989
       Accord - faint would claim a watch that cannot happen.

       Same reasoning that took the SRS lamp off this row: a lamp
       that cannot light is not a lamp. */
    const seatbelt = RETRO89_SLOTS.find((s) => s.was === 'seatbelt');
    const cruise = RETRO89_SLOTS.find((s) => s.was === 'cruise');
    expect(seatbelt.lamp).toBeNull();
    expect(cruise.lamp).toBeNull();
    expect(CATALOGUE.find((l) => l.id === 'seatbelt')).toBeUndefined();
    expect(CATALOGUE.find((l) => l.id === 'cruise')).toBeUndefined();
  });

  it('gives every drawn lamp a real source', () => {
    /* A lamp with source null - ecu_link is the one - reports where
       the numbers come from rather than anything about the car, and
       has no place in a row of the car's own telltales. */
    RETRO89_SLOTS.forEach((slot, i) => {
      if (slot.lamp === null) {
        expect(RETRO89_SOURCES[i]).toBeNull();
        return;
      }
      expect(RETRO89_SOURCES[i]).toBeTruthy();
    });
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'ecu_link')).toBe(false);
  });

  it('does not repeat what the dials already carry', () => {
    /* "The oil is already not oil. The coolant is already there. The
       fuel is already there." The combined gauge carries fuel and
       coolant with their own arcs, letters and symbols, so a lamp
       repeating either adds a second and less informative place to
       look - a lamp says something is wrong, a gauge says that and
       how wrong.

       Oil STAYS: this face has no oil gauge, so its lamp is the only
       thing watching it. */
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'low_fuel')).toBe(false);
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'high_coolant')).toBe(false);
    expect(RETRO89_SLOTS.some((s) => s.lamp === 'oil_pressure_warning')).toBe(true);
  });

  it('keeps the stock position of every lamp the car still has', () => {
    /* The row is the real cluster's, so a lamp that exists on both
       sits where the part puts it. `was` records the stock contents
       so a swap is visibly a decision. */
    const at = (row, i) => row[i];
    expect(at(RETRO89_ROW_1, 2)).toMatchObject({ lamp: 'charging', was: 'battery' });
    expect(at(RETRO89_ROW_1, 3)).toMatchObject({ lamp: 'oil_pressure_warning', was: 'oil' });
    expect(at(RETRO89_ROW_1, 4)).toMatchObject({ lamp: 'brake_warning', was: 'brake' });
    expect(at(RETRO89_ROW_2, 0)).toMatchObject({ lamp: 'high_beam', was: 'high beam' });
    expect(at(RETRO89_ROW_2, 1)).toMatchObject({ lamp: 'turn_left', was: 'turn left' });
    expect(at(RETRO89_ROW_2, 2)).toMatchObject({ lamp: 'turn_right', was: 'turn right' });
  });

  it('clears all three dials, which is the constraint that matters', () => {
    /* NOT "fits inside the band", which is what this asserted and
       which the row no longer does - row two hangs 75px below it.
     
       That looked for an hour like a 1/2in square forcing a 12%
       shrink of every dial: two rows of 73px against a 76px band.
       It forces nothing. The dials are CIRCLES and the row sits
       outboard of 1 1/4in, where their corners are empty. The band
       was the wrong thing to measure against; each dial's
       half-width at the row's own depth is the right one.
     
       A constraint that dissolves when you measure the right thing,
       so this asserts the thing that actually has to hold. */
    const sq = Number(SRC.match(/const SQ = px89\(0\.5\);/) ? 73 : 0);
    expect(sq).toBe(73);
    const CY = 386;
    const R_MAIN = Math.round((4.25 / 2) * PPI * DIAL_SCALE);
    const R_SIDE = Math.round((3.75 / 2) * PPI * DIAL_SCALE);
    const start = Math.round(1.25 * PPI * DIAL_SCALE);
    const start2 = start + Math.round(0.5 * PPI * DIAL_SCALE);
    /* READ OFF THE SOURCE, not recomputed here. Written as local
       arithmetic this test passed against a row pushed 90px down
       into the dials, because nothing it looked at came from the
       file. Same shape as every other guard in this project that
       proved only that its own copy of the numbers was consistent. */
    const r1y = eval(SRC.match(/const ROW1_Y = ([^;]+);/)[1]
      .replace(/SQ/g, String(sq)));
    const r2y = eval(SRC.match(/const ROW2_Y = ([^;]+);/)[1]
      .replace(/ROW1_Y/g, String(r1y)).replace(/SQ/g, String(sq)));
    const halfWidth = (r, y) => {
      const dy = Math.abs(y - CY);
      return Math.sqrt(Math.max(0, r * r - dy * dy));
    };
    const dials = [[339, R_SIDE], [960, R_MAIN], [1581, R_SIDE]];
    for (const [rowY, rowStart, n] of [[r1y, start, 4], [r2y, start2, 2]]) {
      const bottom = rowY + sq / 2;
      for (let k = 0; k < n; k += 1) {
        const inner = rowStart + k * sq;
        const slots = [[960 - inner - sq, 960 - inner], [960 + inner, 960 + inner + sq]];
        for (const [cx, r] of dials) {
          const hw = halfWidth(r, bottom);
          for (const [a, b] of slots) {
            const overlaps = b > cx - hw && a < cx + hw;
            expect(overlaps).toBe(false);
          }
        }
      }
    }
  });

  it('reads all its sources in one call, not a hook per square', () => {
    /* Twelve squares, each asking whether its signal is available,
       is a hook inside a loop - a lint error even where the array is
       a fixed-length constant. useSignalsAreAvailable exists for
       exactly this. */
    expect(SRC).toMatch(/useSignalsAreAvailable\(/);
    expect(SRC).not.toMatch(/useSignalIsAvailable\(/);
  });

  it('sizes and places the row from the housing, not by eye', () => {
    /* MEASURED off the spare housing: "the first line of where the
       first telltale should start is an inch and a quarter away from
       centre, and the width of each telltale is 3/4 of an inch."
     
       Two numbers fix the whole row. The first version used 34px
       squares with a 16px gap, bunched into 384px over the
       speedometer; these put row one across 1246px of the 1920, ends
       over the side dials, which is what the part does. */
    /* SQUARES, half an inch. The 3/4in reading was one re-measure
       away from right: "these are squares, so it needs to be half an
       inch, which is more accurate." A 1/2in square is 73px against
       the 110 x 34 it replaced - narrower, not wider, which is what
       had made the row look wrong on the panel. */
    expect(SRC).toMatch(/const SQ = px89\(0\.5\);/);
    expect(SRC).toMatch(/const SQ_W = SQ;/);
    /* RECTANGLES, not squares. The housing he measured had been cut
       about to test-fit the panel, straight through the telltale
       area, so "squares" was a fair reading of a damaged part. A
       photograph of an intact cluster put them at roughly 1.6:1.
     
       The width is his tape and is trusted; the ratio came off a
       dark reflective lens shot at an angle and is the number least
       worth trusting on this face, which is why it is named. */
    expect(SRC).toMatch(/const TELLTALE_RATIO = 0\.\d+;/);
    expect(SRC).toMatch(/const SQ_H = Math\.round\(SQ \* TELLTALE_RATIO\);/);
    const ratio = Number(SRC.match(/const TELLTALE_RATIO = ([\d.]+);/)[1]);
    expect(ratio).toBeLessThan(1);          // wider than tall
    expect(ratio).toBeGreaterThan(0.4);     // but not the 3:1 slab it replaced
    expect(SRC).toMatch(/const ROW_START = px89\(1\.25\)/);
    expect(SRC).not.toMatch(/const GAP =/);
    expect(SRC).not.toMatch(/px89\(0\.75\)/);
  });

  it('steps row two half an inch further out than row one', () => {
    /* "They're a little weird. The second row starts an extra half
       an inch after the start of the first row." Written as a base
       plus an offset rather than two independent measurements, so
       the relationship survives a re-measure of either. */
    expect(SRC).toMatch(/const ROW2_OFFSET = px89\(0\.5\)/);
    expect(SRC).toMatch(/const ROW2_START = ROW_START \+ ROW2_OFFSET/);
    expect(SRC).toMatch(/rowX\(RETRO89_ROW_2\.length, i, cx, ROW2_START\)/);
    expect(SRC).toMatch(/rowX\(RETRO89_ROW_1\.length, i, cx, ROW_START\)/);
  });

  it('takes its scale from theme, never from the layout it draws in', () => {
    /* THE SIXTH BLANK PAGE, and the first caused by a cycle rather
       than by declaration order.
     
       This module sizes itself in inches, so it needs the face's
       scale; the scale lived in Neoclassical, which imports THIS
       module to draw the row. The two imported each other, and this
       one read PX_PER_IN at module load while it was still in its
       temporal dead zone: "Cannot access 'Ny' before
       initialization". Compiled clean, blank screen.
     
       theme.js imports nothing, so nothing it holds can be caught in
       a cycle. That property is the fix, not tidiness. */
    expect(SRC).toMatch(/import \{[^}]*px89[^}]*\} from '\.\.\/theme'/);
    expect(SRC).not.toMatch(/from '\.\/Neoclassical'/);
  });

  it('makes the whole box the lens, with the symbol masked out of it', () => {
    /* How the part works, and the inversion is the whole point.
     
       "Since the old one had the telltale lights with the lens, do
        we basically want to replicate the same thing where the
        entire box glows?"
     
       On the original there is no icon printed on a dark face with a
       bulb behind it - there is a coloured lens with the symbol
       MASKED OUT, and a bulb behind the whole thing. Lit, the square
       glows and the symbol reads as the dark shape inside it.
     
       So the square carries the lamp colour and the symbol is drawn
       in near-black ALWAYS. A symbol drawn in the lamp colour over
       an unfilled box is a modern dash, and is what this replaced. */
    expect(SRC).toMatch(/fill=\{empty \? 'none' : lens\}/);
    expect(SRC).toMatch(/color=\{LENS_SYMBOL\}/);
    expect(SRC).not.toMatch(/color=\{lit \?/);
  });

  it('keeps a tint in the lens when it is dark', () => {
    /* An unlit lens is not black - it is its own colour, dimmed, the
       way a red lens looks red in daylight with no bulb behind it.
       At zero the row reads as empty boxes and the cluster loses the
       thing that makes it look like a lens at all. */
    const unlit = Number(SRC.match(/const LENS_UNLIT = ([\d.]+);/)[1]);
    expect(unlit).toBeGreaterThan(0.05);
    expect(unlit).toBeLessThan(0.4);
    expect(SRC).toMatch(/fillOpacity=\{empty \? 0 : \(lit \? 1 : LENS_UNLIT\)\}/);
  });

  it('lights the lens with flat colour, never a filter', () => {
    /* A glow filter re-rasterises its subject every frame the lamp
       changes. This project already paid for that lesson on the
       needles, where a drop shadow became an offset polygon for the
       same reason. The lens needs no filter because the colour IS
       the light. */
    expect(SRC).not.toMatch(/feGaussianBlur|feDropShadow|filter=/);
  });

  it('sizes the symbol to the box it sits in', () => {
    /* "The telltale light needs to fit that box." Derived from SQ_H
       rather than fixed, so the symbol follows the square if the
       square is ever re-measured - which it has been once already,
       from a 110 x 34 rectangle to a 73px square. */
    expect(SRC).toMatch(/const GLYPH = Math\.round\(SQ_H \* 0\.\d+\)/);
    expect(SRC).not.toMatch(/const GLYPH = \d+;/);
  });
});
