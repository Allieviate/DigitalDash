import React from 'react';
import {
  IsoSymbol, LAMP_CATALOGUE, LAMP_OVERFLOW_CATALOGUE, TURN_SIGNAL_CATALOGUE,
  LAMP_PENDING_CATALOGUE,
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
/* The symbol FILLS the lens - "the telltale light needs to fit that
   box". At 0.62 it sat small inside a box nearly twice as wide as it
   was tall and read as an icon floating in a window rather than a
   lens with a shape cut out of it.

   0.88 of the height, which is where it stopped after the owner asked
   for more. Two superseded comments sat stacked above this line,
   asserting 0.62 and 0.82 over code that said 0.88 - both written
   when they were true and neither updated with the number. Left long
   enough, a reader believes the prose over the code, which is how the
   eighth-of-an-inch tick weight survived a whole evening. One
   comment, matching what is there. */
const GLYPH = Math.round(SQ_H * 0.88);
/* Smaller than it was: CRUISE CONTROL over two lines was touching
   the lens edges even after being squeezed to fit. */
const TEXT_SIZE = Math.round(SQ_H * 0.24);
/* THE TWO ROWS DO NOT LINE UP, and that is the part, not a slip.
 *
 *   "They're a little weird. The second row starts an extra half an
 *    inch after the start of the first row."
 *
 * So row one begins 1 1/4in from centre and row two 1 3/4in, which
 * steps the beams and turn arrows inboard of the lamps above them.
 * Written as a base plus an offset rather than two measurements, so
 * the relationship survives a re-measure of either. */
/* THE LENSES DO NOT TOUCH. "There's a gap between that and the box
   next to it." They were laid edge to edge because the 1/2in width
   arrived with no gap alongside it, and a row of touching windows
   reads as one long strip rather than as separate lamps.
 
   ESTIMATED, not measured - about a sixth of a lens, which is what
   the photograph looks like at the scale it can be read. One of two
   numbers on this row that are not his tape, the other being
   TELLTALE_RATIO. */
const LENS_GAP = Math.round(px89(0.5) * 0.17);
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
/* How much of its colour an UNLIT lens keeps.
 
   Was 0.16, and on the panel: "the telltale lights, their tints
   that are covering them need to be a lot darker ... they're pretty
   bright right now. But when they do activate, the light that they
   have is fine."
 
   That last clause is the useful half. Lit is right, unlit is
   wrong, so this is the only number to move - dimming the lamp
   itself would have fixed the complaint and broken what works. An
   unlit telltale is a coloured filter over a dead bulb on a dark
   face, which is nearly black; the colour should be a hint of what
   is about to light up, not a preview of it. */
const LENS_UNLIT = 0.07;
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
  /* DOOR, which the photograph shows as a printed word in this row
     rather than a blank. `maintenance` was written here first and
     would have drawn nothing - it lives in the Default Layout's own
     WARNING_CONFIG and has never been in the cluster catalogue. */
  { lamp: 'door_ajar', was: 'blank' },
  { lamp: 'charging', was: 'battery' },
  { lamp: 'oil_pressure_warning', was: 'oil' },
  { lamp: 'brake_warning', was: 'brake' },
  { lamp: 'seatbelt', was: 'seatbelt' },
  { lamp: 'cruise_control', was: 'cruise' },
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
  ...LAMP_PENDING_CATALOGUE,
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
  return cx + side * (start + outward * (SQ_W + LENS_GAP) + SQ_W / 2);
};

/* THE TURN SIGNAL LENSES ARE ARROWS, which is a detail of the part
 * rather than a decoration.
 *
 *   "The turn signals are pretty unique too. The box for them isn't
 *    a box - it's like a box mixed with a triangle, to indicate an
 *    arrow."
 *
 * So the APERTURE is the arrow, not just the symbol inside it. On
 * the real lens the window itself comes to a point in the direction
 * of travel, which means a lit indicator reads as a moving arrow
 * even at the edge of vision, where a pictogram inside a rectangle
 * would not. That is the whole reason the part is made that way and
 * it is worth copying exactly.
 *
 * Drawn as a path rather than a rect: the flat end keeps the
 * rounded corners the other lenses have, the point does not.
 */
const NOSE = 0.34;            // how much of the width the point takes

const arrowLens = (x, y, w, h, dir) => {
  const hw = w / 2, hh = h / 2;
  const tip = x + dir * hw;
  const shoulder = x + dir * (hw - w * NOSE);
  const back = x - dir * hw;
  const r = SQ_R;
  return `M ${back + dir * r} ${y - hh}`
    + ` L ${shoulder} ${y - hh}`
    + ` L ${tip} ${y}`
    + ` L ${shoulder} ${y + hh}`
    + ` L ${back + dir * r} ${y + hh}`
    + ` Q ${back} ${y + hh} ${back} ${y + hh - r}`
    + ` L ${back} ${y - hh + r}`
    + ` Q ${back} ${y - hh} ${back + dir * r} ${y - hh}`
    + ' Z';
};

const Slot = ({ x, y, slot, lit, monitored }) => {
  const entry = slot.lamp ? entryFor(slot.lamp) : null;
  const empty = !entry;
  const lens = entry ? SEVERITY[entry.severity] : null;
  const arrow = slot.lamp === 'turn_left' ? -1
    : slot.lamp === 'turn_right' ? 1 : 0;
  const lensFill = empty ? 'none' : lens;
  const lensOpacity = empty ? 0 : (lit ? 1 : LENS_UNLIT);
  const lensStroke = empty ? EMPTY_FRAME : FRAME;
  /* THE WINDOW IS NOT DIMMED WHEN THE SIGNAL IS UNWATCHED - only what
   * is printed inside it.
   *
   *   "So the door bulb, seatbelt bulb, and cruise control bulb are
   *    pretty dark in comparison to the other ones."
   *
   * Those three are exactly the unmonitored ones, and the dimming was
   * being applied to the whole slot from the row above: lens, frame,
   * lettering and all. With the lens already at LENS_UNLIT the fill
   * came out at 0.07 x 0.35 = 0.025, and the FRAME - the thing that
   * makes a window read as a window - went to 35% with it. Three
   * lamps looked like holes where lamps should be.
   *
   * The comment over the row said "the GLYPH is dimmed", which is the
   * right rule and was not what the code did.
   *
   * Keeping the window at full strength is also the more honest
   * claim. The lens is moulded into the real part whether or not we
   * have a wire behind it; what is unknown is the SIGNAL, so the
   * symbol is what should read as unwatched. Dimming the window says
   * the window is not there, which is false. */
  const inkOpacity = monitored === false ? UNMONITORED_OPACITY : 1;
  return (
    <g data-testid={`neo-telltale-${slot.lamp || `empty-${slot.was}`}`}>
      {arrow !== 0 ? (
        <path
          d={arrowLens(x, y, SQ_W, SQ_H, arrow)}
          fill={lensFill} fillOpacity={lensOpacity}
          stroke={lensStroke} strokeWidth="1.4"
          data-lit={lit ? '1' : '0'} data-arrow={arrow > 0 ? 'right' : 'left'}
        />
      ) : (
      <rect
        x={x - SQ_W / 2} y={y - SQ_H / 2} width={SQ_W} height={SQ_H} rx={SQ_R}
        fill={lensFill}
        fillOpacity={lensOpacity}
        stroke={lensStroke} strokeWidth="1.4"
        data-lit={lit ? '1' : '0'}
      />
      )}
      {/* WORDS, not pictograms, for the lamps the part prints as
          words. BRAKE, DOOR and CRUISE CONTROL are lettering in the
          real lens - which is why those windows are wider and
          uneven on the photograph rather than a uniform row. Drawing
          a pictogram for them would be inventing a symbol the car
          does not use. */}
      {entry && entry.text && (
        <text
          x={x} y={y} textAnchor="middle"
          fill={LENS_SYMBOL} opacity={inkOpacity} fontSize={TEXT_SIZE}
          fontWeight="700" letterSpacing="0.5"
          data-testid={`neo-telltale-text-${slot.lamp}`}
        >
          {entry.text.split('\n').map((line, n, all) => (
            /* textLength holds the longest word inside the lens
               instead of letting it spill. CRUISE CONTROL ran past
               its window by a third before this - on the real
               cluster that lens is simply wider to suit the word,
               and since this row draws uniform windows the lettering
               has to give instead. */
            <tspan key={line} x={x}
              textLength={Math.min(SQ_W - 16, line.length * TEXT_SIZE * 0.78)}
              lengthAdjust="spacingAndGlyphs"
              dy={n === 0 ? (all.length > 1 ? -TEXT_SIZE * 0.1 : TEXT_SIZE * 0.35)
                : TEXT_SIZE * 1.0}>
              {line}
            </tspan>
          ))}
        </text>
      )}
      {/* NO GLYPH IN THE TURN LENSES. The aperture is already the
          arrow - see arrowLens above, and the owner's description of
          the part: "it's like a box mixed with a triangle, to
          indicate an arrow."

          An arrow drawn inside an arrow-shaped window is a second
          arrow inside the first, and TURN_GLYPH_RATIO existed only to
          manage that duplication. Every value of it was a compromise
          between two faults: at full size the glyph merged with the
          aperture and the lamp stopped reading as a symbol in a
          window, and shrunk far enough to separate it read as too
          small. Raising it 0.72 -> 0.86 moved along that trade rather
          than off it, which is why the arrows still looked wrong
          after the change - they were, and are, smaller than every
          other telltale on the row, because the multiplier is under
          one and always was.

          Removing the glyph ends the trade instead of splitting it,
          and it is the only way to satisfy the actual brief - "see
          how close you can get without touching the border" - since
          the arrow now IS the lens and reaches the border exactly.
          A lit indicator is then a solid arrow of light, which is
          what the real part does and the reason it is shaped that
          way. */}
      {entry && !entry.text && arrow === 0 && (
        /* Wrapped rather than given an opacity prop: IsoSymbol takes
           x, y, icon, color, size, testId and transitionMs, and
           nothing else. An opacity prop passed to it would be dropped
           without complaint - which is the same dead-prop fault as
           the `monitored` this Slot was handed and never destructured,
           and it was nearly repeated here one edit later. */
        <g opacity={inkOpacity}>
          <IsoSymbol
            x={x} y={y} icon={entry.icon}
            size={GLYPH}
            color={LENS_SYMBOL}
            testId={`neo-telltale-glyph-${slot.lamp}`}
          />
        </g>
      )}
    </g>
  );
};

/* The unmonitored dimming lives in Slot, on the symbol, NOT here on
 * the group.
 *
 * It was here, and it took the lens and its frame down with the
 * symbol - see the note beside inkOpacity. This comment used to say
 * "the glyph is dimmed", which was the correct rule and a plain
 * description of something the code was not doing. A rule stated in
 * prose beside code that contradicts it is the most expensive kind of
 * comment, because it stops the next reader looking. */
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
          <g key={`r1-${slot.lamp || slot.was}`}>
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
          <g key={`r2-${slot.lamp || slot.was}`}>
            <Slot x={rowX(RETRO89_ROW_2.length, i, cx, ROW2_START)} y={ROW2_Y}
              slot={slot} lit={lit} monitored={monitored} />
          </g>
        );
      })}
    </g>
  );
};

export default Retro89Telltales;
