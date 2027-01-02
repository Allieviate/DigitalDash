import fs from 'fs';
import path from 'path';
import {
  RETRO89_ROW_1, RETRO89_ROW_2, RETRO89_SLOTS, RETRO89_SOURCES,
} from '../layouts/Retro89Telltales';
import {
  LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
  LAMP_PENDING_CATALOGUE,
} from '../chrome';
import { TELLTALE_BAND_H, DIAL_SCALE } from '../layouts/Neoclassical';
import { stripComments } from '../../lib/stripComments';

const PPI = 153.08;

const SRC = fs.readFileSync(
  path.join(__dirname, '..', 'layouts', 'Retro89Telltales.jsx'), 'utf8');
const CATALOGUE = [
  ...LAMP_CATALOGUE, ...LAMP_OVERFLOW_CATALOGUE, ...TURN_SIGNAL_CATALOGUE,
  ...LAMP_PENDING_CATALOGUE,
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
      /* A lamp carries EITHER a pictogram or lettering. BRAKE, DOOR
         and CRUISE CONTROL are printed words in the real lens, so
         demanding an icon of them would force the invention of
         symbols the car does not use. */
      expect(Boolean(entry.icon) || Boolean(entry.text)).toBe(true);
    }
  });

  it('has no empty slots left - every one carries a lamp', () => {
    /* REVERSED, deliberately. Seatbelt, door and cruise were drawn
       as empty squares on the reasoning that nothing could light
       them. The owner's photograph of an intact cluster shows all
       three, and the reasoning was wrong in a way worth keeping on
       record:
     
       The AIRBAG lamp came off this row because a 1989 Accord never
       had airbags - nothing could ever feed it, on any '89. But FRAN
       has doors, it has seatbelts, and the model line had cruise.
       Those senders simply are not run yet, which is exactly what
       the faint unmonitored state means - "this exists and nothing
       is watching it". An empty square said the opposite.
     
       "Can't ever" and "not yet" are different, and drawing them the
       same way loses the difference. */
    expect(RETRO89_SLOTS.every((s2) => s2.lamp !== null)).toBe(true);
    expect(SRC).not.toMatch(/\{ lamp: null/);
  });

  it('draws seatbelt, door and cruise faint rather than not at all', () => {
    /* They have no source, so nothing lights them today and the row
       dims them. That is the honest state and it resolves itself
       the day a sender appears - no layout change needed. */
    for (const id of ['seatbelt', 'door_ajar', 'cruise_control']) {
      const slot = RETRO89_SLOTS.find((s2) => s2.lamp === id);
      expect(slot).toBeDefined();
      const entry = CATALOGUE.find((l) => l.id === id);
      expect(entry).toBeDefined();
      expect(entry.source).toBeNull();
    }
    /* And the row still dims what has no source. */
    expect(SRC).toMatch(/UNMONITORED_OPACITY/);
  });

  it('keeps the airbag lamp off this row, which is a different case', () => {
    /* The distinction the reversal above turns on. No '89 Accord can
       feed this one, so faint would claim a watch that can never
       happen rather than one not yet wired. */
    expect(RETRO89_SLOTS.some((s2) => s2.lamp === 'airbag_warning')).toBe(false);
  });

  it('keeps the ECU link off the row, source or no source', () => {
    /* Not the same as the pending three. ecu_link reports where the
       numbers come from rather than anything about the car, so it
       has no place among the car's own telltales whether or not it
       ever gains a source. */
    expect(RETRO89_SLOTS.some((s2) => s2.lamp === 'ecu_link')).toBe(false);
  });

  it('gives every lamp the car is wired for a real source', () => {
    /* The pending three excepted, a lamp on this row reads something
       real. A drawn lamp with no source and no reason to be pending
       is a lamp that can never light. */
    const pending = ['seatbelt', 'door_ajar', 'cruise_control'];
    RETRO89_SLOTS.forEach((slot, n) => {
      if (pending.includes(slot.lamp)) {
        expect(RETRO89_SOURCES[n]).toBeNull();
        return;
      }
      expect(RETRO89_SOURCES[n]).toBeTruthy();
    });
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
    expect(SRC).toMatch(/const lensFill = empty \? 'none' : lens;/);
    expect(SRC).toMatch(/color=\{LENS_SYMBOL\}/);
    expect(SRC).not.toMatch(/color=\{lit \?/);
    /* Both lens shapes take the same fill - the arrow windows are a
       different outline, not a different rule. */
    expect((SRC.match(/fill=\{lensFill\}/g) || []).length).toBe(2);
  });

  it('keeps a tint in the lens when it is dark', () => {
    /* An unlit lens is not black - it is its own colour, dimmed, the
       way a red lens looks red in daylight with no bulb behind it.
       At zero the row reads as empty boxes and the cluster loses the
       thing that makes it look like a lens at all. */
    const unlit = Number(SRC.match(/const LENS_UNLIT = ([\d.]+);/)[1]);
    expect(unlit).toBeGreaterThan(0.05);
    expect(unlit).toBeLessThan(0.4);
    expect(SRC).toMatch(/const lensOpacity = empty \? 0 : \(lit \? 1 : LENS_UNLIT\);/);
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

  it('leaves a gap between neighbouring lenses', () => {
    /* "There's a gap between that and the box next to it." They were
       laid edge to edge because the 1/2in width arrived with no gap
       beside it, and a row of touching windows reads as one long
       strip rather than as separate lamps.
     
       ESTIMATED, not measured - one of only two numbers on this row
       that are not his tape, the other being TELLTALE_RATIO. */
    expect(SRC).toMatch(/const LENS_GAP = Math\.round\(px89\(0\.5\) \* 0\.\d+\);/);
    expect(SRC).toMatch(/outward \* \(SQ_W \+ LENS_GAP\)/);
    expect(SRC).not.toMatch(/outward \* SQ_W\b/);
  });

  it('has no turn glyph ratio to tune, because there is no turn glyph', () => {
    /* WHAT THIS REPLACED, kept because the shape of the mistake is
       worth more than the assertion was.

       It read:

           expect(SRC).toMatch(/const TURN_GLYPH_RATIO = 0\.86;/);
           expect(0.86).toBeGreaterThan(0.72);
           expect(0.86).toBeLessThan(1);

       The first line pinned a number's spelling in a file, which is
       not the same as the number reaching the screen. The other two
       compare literals to literals: they cannot fail, cannot detect
       any edit, and passed for the whole time the arrows were wrong.

       And the arrows WERE wrong, in a way the suite could not have
       seen: the ratio is a DISCOUNT, so at 0.86 they were still
       smaller than every other telltale on the row. The owner raised
       it from 0.72, looked at the panel and reported no change in
       size - correctly, because the change moved along a trade-off
       rather than off it.

       The glyph is gone. The aperture is already the arrow, which
       arrowLens and the owner's own description of the part both
       say. What replaces this lives in
       retro89TelltaleDimming.test.js and RENDERS the row.

       Comments stripped for both assertions, and the first one
       failed without it on the first run: the note in the source
       explaining why the ratio was removed NAMES the ratio, so a
       plain `not.toMatch` matched the explanation and called it the
       code. The comment trap runs in this direction too - an
       absence assertion can be broken by prose exactly as a presence
       assertion can be satisfied by it. */
    const code = stripComments(SRC);
    expect(code).not.toMatch(/TURN_GLYPH_RATIO/);
    expect(code).not.toMatch(/GLYPH \* 0\.\d+/);
  });

  it('fills the lens with the symbol', () => {
    /* "Make the telltale lights fit the actual squares." At 0.62 the
       glyph sat small inside a window nearly twice as wide as tall
       and read as an icon floating in a box rather than a shape cut
       out of a lens. */
    const k = Number(SRC.match(/const GLYPH = Math\.round\(SQ_H \* ([\d.]+)\)/)[1]);
    expect(k).toBeGreaterThan(0.7);
    expect(k).toBeLessThan(0.95);   // beyond this the rounded corners clip it
  });

  it('draws the turn signal lenses as arrows, not rectangles', () => {
    /* "The box for them isn't a box - it's like a box mixed with a
       triangle, to indicate an arrow." The APERTURE is the arrow.
       On the real lens the window comes to a point in the direction
       of travel, so a lit indicator reads as a moving arrow at the
       edge of vision where a pictogram in a rectangle would not. */
    expect(SRC).toMatch(/const arrowLens = \(x, y, w, h, dir\)/);
    expect(SRC).toMatch(/d=\{arrowLens\(x, y, SQ_W, SQ_H, arrow\)\}/);
    expect(SRC).toMatch(/slot\.lamp === 'turn_left' \? -1/);
    expect(SRC).toMatch(/slot\.lamp === 'turn_right' \? 1/);
  });
});

describe("the unlit lenses are dark glass", () => {
  it('keeps almost none of its colour until the lamp lights', () => {
    /* "their tints that are covering them need to be a lot darker
       ... they're pretty bright right now. But when they do
       activate, the light that they have is fine."
     
       That second clause decides the fix. Lit is right and unlit is
       wrong, so this is the ONLY number to move - dimming the lamp
       would have answered the complaint and broken what works. An
       unlit telltale is a coloured filter over a dead bulb on a
       dark face: a hint of what is about to light up, not a preview
       of it. */
    expect(SRC).toMatch(/const LENS_UNLIT = 0\.07;/);
    expect(SRC).not.toMatch(/const LENS_UNLIT = 0\.16;/);
  });

  it('leaves the lit lamp exactly as it was', () => {
    /* The half of this that must NOT change. */
    expect(SRC).toMatch(/lit \? 1 : LENS_UNLIT/);
  });
});
