import React from 'react';
import { COLORS, FONT_UI, FONT_NUM } from './theme';
import { ARROWS, ARROW_BOX } from './arrows';
import { arrowFor, formatDistance } from './navFormat';

/* Orbitron at 20px runs about 13px a character. The left zone has
 * roughly 360px before it reaches the data grid, so this is where a
 * street name has to stop. Long names are common - "West Indian
 * School Road" is twenty-four - so the cut has to be tidy rather than
 * rare. */
const STREET_MAX = 26;

const ARROW_SIZE = 76;

const trim = (s) => {
  if (!s) return '';
  if (s.length <= STREET_MAX) return s;
  return `${s.slice(0, STREET_MAX - 1).trimEnd()}…`;
};

/**
 * Turn-by-turn, in the lower left where the media slot lives.
 *
 * Renders nothing at all when there is no guidance - not a frame, not
 * a placeholder, not a grey arrow. The absence is the message: if
 * this is on screen, there is a turn coming, and if there is a turn
 * coming it is on screen. Anything in between teaches the driver to
 * distrust it.
 *
 * `imminent` is the only state change: the whole group goes green and
 * the numerals grow. That is a deliberate single channel - at a
 * glance, from a driving position, a colour change reads and a layout
 * change does not.
 */
export const NavGuidance = ({ cx = 452, cy = 532, nav }) => {
  const guidance = nav && nav.guidance;
  if (!guidance) return null;

  const arrow = arrowFor(guidance.maneuver, guidance.direction);
  const distance = formatDistance(guidance.meters, guidance.unit);
  const street = trim(guidance.street);

  // Nothing worth drawing. Possible in principle - an unknown
  // maneuver, no side, no distance yet and no street name - and the
  // honest response to knowing nothing is to show nothing.
  if (!arrow && !distance && !street) return null;

  const hot = !!guidance.imminent;
  const colour = hot ? COLORS.green : COLORS.value;
  const k = ARROW_SIZE / ARROW_BOX;

  // The arrow sits left, the distance reads from just right of it -
  // and when there is no arrow the distance slides over to take the
  // space rather than leaving a hole where one would have been.
  const arrowX = cx - 118;
  const arrowY = cy - 34;
  const textX = arrow ? arrowX + ARROW_SIZE + 18 : arrowX;

  return (
    <g>
      {arrow && (
        <g transform={`translate(${arrowX},${arrowY}) scale(${k.toFixed(4)})`}
          fill="none">
          {ARROWS[arrow](colour)}
        </g>
      )}

      {distance && (
        // One <text> with a tspan, not two positioned separately.
        // The unit used to be placed by multiplying the digit count
        // by a guessed character width, which put "mi" a visible gap
        // away from "2.2" - Eurostar's digits are wide and its
        // decimal point is not. The browser can measure; we cannot.
        <text x={textX} y={cy + 14} fontFamily={FONT_NUM}
          fontSize={hot ? 46 : 40} fontWeight="900" fill={colour}>
          {distance.value}
          <tspan dx="7" fontFamily={FONT_UI} fontSize="19" fontWeight="500"
            fill={COLORS.label}>{distance.unit}</tspan>
        </text>
      )}

      {street && (
        <text x={arrowX} y={cy + 56} fontFamily={FONT_UI} fontSize="20"
          fontWeight="500" fill={COLORS.label}>
          {street}
        </text>
      )}
    </g>
  );
};

export default NavGuidance;
