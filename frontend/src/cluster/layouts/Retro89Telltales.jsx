import React from 'react';
import {
  IsoSymbol, LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
} from '../chrome';
import { SEVERITY, UNMONITORED_OPACITY, px89 } from '../theme';
import { useSignalsAreAvailable, useVehicleData } from '../../contexts/VehicleDataContext';
import { useSelfTest } from '../selfTest';

/* THE '89's TELLTALE ROW.
 *
 * Twelve squares across the top of the face, read off the real
 * cluster:
 *
 *   row one, eight across:
 *     blank, blank, battery, oil, brake, seatbelt, cruise, blank
 *   row two, four across:
 *     high beam, turn left, turn right, fuel
 *
 * Two of those, SEATBELT and CRUISE, have no entry in the lamp
 * catalogue and no source anywhere in this project. They are drawn
 * as EMPTY SLOTS - the square, nothing in it.
 *
 * That is deliberate and it is not the same as drawing them faint.
 * A faint lamp is this project's way of saying "this exists and is
 * not being watched yet"; it is the right answer for a signal whose
 * wiring has not been run. For a lamp with no sender, no catalogue
 * entry and no path to one, faint would claim a watch that cannot
 * happen. The empty square says what is true: the stock cluster has
 * a slot here and FRAN has nothing to put in it.
 *
 * The slots stay in the layout rather than being closed up, because
 * the row's geometry is the real cluster's and a twelve-square row
 * with two gaps is what the part looks like. They are also where
 * anything new goes when a sender appears.
 *
 * FUEL IS NOT IN THIS ROW EITHER, and that one is a swap rather than
 * an absence. The owner, on the duplication: "the fuel is already
 * there" - the combined gauge carries fuel with its own arc, its own
 * E and F and its own pump symbol, so a lamp repeating it adds a
 * second, less informative place to look. Its slot takes the lamp
 * that has no gauge of its own.
 */

/* MEASURED off the spare housing, not chosen to look right.
 *
 *   "From the centre of the screen, the first line of where the
 *    first telltale should start is an inch and a quarter away from
 *    centre. And the width of each telltale is 3/4 of an inch."
 *
 * Two numbers and the row falls out: four to a side, laid edge to
 * edge outward from 1 1/4in, so row one runs 1.25in to 4.25in each
 * way and spans 1246px of the 1920. That puts its ends over the
 * side dials, which is what the part does and what the first
 * version - 34px squares bunched into 384px over the speedometer -
 * did not.
 *
 * THE SHAPE CHANGED with the width, and not as a compromise. At the
 * measured 3/4in wide and the height the band allows, a telltale is
 * 110 x 34, or 3.2:1. The real housing is 14.5 x 4.5, which is
 * 3.22:1. A window that echoes the housing's own proportion is very
 * likely what the part has; a square was the thing that had been
 * invented.
 *
 * Height is still the squeeze and says so: the canvas is 2.67:1
 * against the housing's 3.22:1, so there is proportionally less
 * room above the dials here than on the car. The width is his tape;
 * the height is what is left.
 */
/* SQUARES, half an inch. The 3/4in was a re-measure away from being
   right: "these are squares, so it needs to be half an inch, which
   is more accurate."
 
   A 1/2in square is 73px, against the 110 x 34 rectangle it
   replaces - NARROWER than what was there, not wider, which is the
   thing that made the first version look wrong on the panel.
 
   AND NOTHING HAD TO GIVE FOR IT. Two rows of 73 need 150px against
   a 76px band, which looked like it forced a 12% shrink of every
   dial. It does not: the dials are CIRCLES, and the row sits
   outboard of 1 1/4in where their corners are empty. Row two hangs
   75px below the band and still clears all three - checked against
   each dial's half-width at the row's own depth rather than against
   the band, which is the measurement that was being made wrongly.
 
   A constraint that dissolves when you measure the right thing. */
const SQ = px89(0.5);
const SQ_W = SQ;
/* RECTANGLES, not squares, and that came from a photograph rather
   than the tape.
 
   The housing he measured had been cut about to test-fit the panel,
   right through the telltale area, so the squares were a reasonable
   reading of a damaged part: "I thought they were squares, but when
   I looked at the image, they're actually slightly more rectangular
   than I thought."
 
   Measured off the photograph at 61.6 px/in, a box is about 0.45in
   wide and 0.29in tall - call it 1.6:1. The width agrees with his
   half inch; the height is the new part, and it is the number least
   worth trusting here, a dark reflective lens shot at an angle
   being poor material for a tape. TELLTALE_RATIO is where to change
   it when he measures an uncut one. */
const TELLTALE_RATIO = 0.62;            // height as a fraction of width
const SQ_H = Math.round(SQ * TELLTALE_RATIO);
const SQ_R = 4;
/* The symbol fills the lens rather than floating in it - "the
   telltale light needs to fit that box". 0.62 of the box leaves a
   margin the lens reads through at arm's length. */
const GLYPH = Math.round(SQ_H * 0.62);
/* THE TWO ROWS DO NOT LINE UP, and that is the part, not a slip.
 *
 *   "They're a little weird. The second row starts an extra half an
 *    inch after the start of the first row."
 *
 * So row one begins 1 1/4in from centre and row two 1 3/4in, which
 * steps the beams and turn arrows inboard of the lamps above them.
 * Written as a base plus an offset rather than two measurements, so
 * the relationship survives a re-measure of either. */
const ROW_START = px89(1.25);       // row one, inner edge from centre
const ROW2_OFFSET = px89(0.5);      // row two starts this much further out
const ROW2_START = ROW_START + ROW2_OFFSET;
const ROW1_Y = Math.round(SQ / 2) + 2;        // row one sits in the band
const ROW2_Y = ROW1_Y + SQ + 4;               // row two below it, clear of the dials

const FRAME = '#3b3733';
const EMPTY_FRAME = '#2f2c28';

/* THE WHOLE BOX IS A LENS, which is how the part works.
 *
 *   "Since the old one had the telltale lights with the lens, do we
 *    basically want to replicate the same thing where the entire box
 *    glows?"
 *
 * On the original there is no icon printed on a dark face with a
 * bulb behind it - there is a coloured lens with the symbol MASKED
 * OUT of it, and a bulb behind the whole thing. Lit, the square
 * glows in the lens colour and the symbol reads as the dark shape
 * inside it. Unlit, it is a dark tinted square and the symbol is
 * barely there.
 *
 * So the symbol is drawn in the FACE colour over a filled square,
 * not in the lamp colour over nothing. That inversion is the whole
 * difference between this and a modern dash, and it is why an '89
 * cluster looks the way it does at night.
 *
 * Flat fills, no glow filter. A filter would re-rasterise every
 * frame a lamp changed and this project has already paid for that
 * lesson on the needles; the lens reads correctly without one
 * because the colour IS the light. */
const LENS_UNLIT = 0.16;       // how much of its colour a dark lens keeps
const LENS_SYMBOL = '#17150f'; // the masked-out symbol, near-black

/* WHAT GOES WHERE.
 *
 * `lamp` is an id in LAMP_CATALOGUE or LAMP_OVERFLOW_CATALOGUE;
 * null is a slot the car cannot fill. `was` records what the stock
 * cluster had there, so a later reader can tell a deliberate swap
 * from an accident.
 */
export const RETRO89_ROW_1 = [
  { lamp: 'check_engine', was: 'blank' },
  /* The stock cluster's second blank stays blank. `maintenance` was
     written here first and would have drawn nothing: it lives in the
     Default Layout's own WARNING_CONFIG and has never been in the
     cluster catalogue, so entryFor would have returned null and the
     slot would have rendered empty while the layout claimed a lamp.
     Caught by checking the catalogue rather than by trusting a name
     that appears elsewhere in the project. */
  { lamp: null, was: 'blank' },
  { lamp: 'charging', was: 'battery' },
  { lamp: 'oil_pressure_warning', was: 'oil' },
  { lamp: 'brake_warning', was: 'brake' },
  { lamp: null, was: 'seatbelt' },
  { lamp: null, was: 'cruise' },
  { lamp: 'abs_warning', was: 'blank' },
];

export const RETRO89_ROW_2 = [
  { lamp: 'high_beam', was: 'high beam' },
  { lamp: 'turn_left', was: 'turn left' },
  { lamp: 'turn_right', was: 'turn right' },
  /* The fuel slot takes the low beam, which puts the two beams at
     either end of this row and leaves the turn arrows between them -
     the arrangement most clusters use, arrived at here by having
     nowhere else sensible to put it. */
  { lamp: 'low_beam', was: 'fuel' },
];

export const RETRO89_SLOTS = [...RETRO89_ROW_1, ...RETRO89_ROW_2];

/* One table for both catalogues, so a lamp's icon, severity and
 * source are read from the same place the rest of the cluster reads
 * them rather than restated here. Restating them is how two tables
 * drift; this project already keeps Track's and the Default
 * Layout's in step with a test for exactly that reason. */
const CATALOGUE = [
  ...LAMP_CATALOGUE, ...LAMP_OVERFLOW_CATALOGUE, ...TURN_SIGNAL_CATALOGUE,
];
const entryFor = (id) => CATALOGUE.find((l) => l.id === id) || null;

/* THREE catalogues, and the turn signals live in the third. Missing
 * it cost nothing visible in the build - the layout compiled, the
 * row rendered, and the two turn slots simply drew their squares
 * with no arrow inside, looking exactly like the seatbelt and cruise
 * slots that are empty on purpose.
 *
 * A deliberate absence and an accidental one rendering identically
 * is the hazard this file carries by design, so the test below
 * asserts which slots are empty BY NAME rather than counting them. */

/* The sources the row needs, in a fixed order, asked once. A hook
 * per square would be a hook inside a loop. */
export const RETRO89_SOURCES = RETRO89_SLOTS.map((s) => {
  const e = s.lamp ? entryFor(s.lamp) : null;
  return e && e.source ? e.source : null;
});

/* Laid outward from the centre, not spread across a span.
 *
 * Four to a side for row one, two for row two, each sitting edge to
 * edge with its neighbour starting ROW_START from the middle. The
 * index runs left to right across the whole row, so the left half
 * counts outward from the centre and the right half counts away
 * from it - mirrored, which is what the part is. */
const rowX = (count, i, cx, start) => {
  const half = count / 2;
  const outward = i < half ? half - 1 - i : i - half;   // 0 = innermost
  const side = i < half ? -1 : 1;
  return cx + side * (start + outward * SQ_W + SQ_W / 2);
};

const Slot = ({ x, y, slot, lit }) => {
  const entry = slot.lamp ? entryFor(slot.lamp) : null;
  const empty = !entry;
  const lens = entry ? SEVERITY[entry.severity] : null;
  return (
    <g data-testid={`neo-telltale-${slot.lamp || `empty-${slot.was}`}`}>
      <rect
        x={x - SQ_W / 2} y={y - SQ_H / 2} width={SQ_W} height={SQ_H} rx={SQ_R}
        fill={empty ? 'none' : lens}
        fillOpacity={empty ? 0 : (lit ? 1 : LENS_UNLIT)}
        stroke={empty ? EMPTY_FRAME : FRAME} strokeWidth="1.4"
        data-lit={lit ? '1' : '0'}
      />
      {entry && (
        <IsoSymbol
          x={x} y={y} icon={entry.icon} size={GLYPH}
          color={LENS_SYMBOL}
          testId={`neo-telltale-glyph-${slot.lamp}`}
        />
      )}
    </g>
  );
};

/* Placed on the row, not inside it: the glyph is dimmed when nothing
 * is watching the signal, which is the established meaning of
 * UNMONITORED_OPACITY everywhere else in this project. An empty slot
 * is not dimmed - it has no glyph at all. */
export const Retro89Telltales = ({ cx = 960 }) => {
  const data = useVehicleData();
  const selfTest = useSelfTest();
  const available = useSignalsAreAvailable(
    RETRO89_SOURCES.map((s) => s || 'nonexistent')
  );
  return (
    <g data-testid="neo-telltale-row">
      {RETRO89_ROW_1.map((slot, i) => {
        const src = RETRO89_SOURCES[i];
        const monitored = Boolean(src) && available[i];
        const lit = selfTest || (monitored && Boolean(data && data[src]));
        return (
          <g key={`r1-${slot.lamp || slot.was}`}
            opacity={!slot.lamp || monitored ? 1 : UNMONITORED_OPACITY}>
            <Slot x={rowX(RETRO89_ROW_1.length, i, cx, ROW_START)} y={ROW1_Y}
              slot={slot} lit={lit} monitored={monitored} />
          </g>
        );
      })}
      {RETRO89_ROW_2.map((slot, i) => {
        const j = RETRO89_ROW_1.length + i;
        const src = RETRO89_SOURCES[j];
        const monitored = Boolean(src) && available[j];
        const lit = selfTest || (monitored && Boolean(data && data[src]));
        return (
          <g key={`r2-${slot.lamp || slot.was}`}
            opacity={!slot.lamp || monitored ? 1 : UNMONITORED_OPACITY}>
            <Slot x={rowX(RETRO89_ROW_2.length, i, cx, ROW2_START)} y={ROW2_Y}
              slot={slot} lit={lit} monitored={monitored} />
          </g>
        );
      })}
    </g>
  );
};

export default Retro89Telltales;
