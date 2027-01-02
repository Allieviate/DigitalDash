import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { COLORS, FONT_UI, FONT_NUM, SEVERITY, UNMONITORED_OPACITY } from './theme';
import { useSelfTest, useSelfTestSweep } from './selfTest';
import { SCRIM_STOPS } from './notifications';
import { useSettingsSelector } from '../contexts/SettingsContext';
import { useSourceStatus } from '../contexts/VehicleDataContext';
import {
  SHIFT, shiftSegments, edgeGaugeMarks, EDGE_GAUGES,
  LAMP_BAND, lampSlotX, ecuLabelAnchor,
  LAMP_OVERFLOW, lampOverflowSlot,
  TURN_SIGNAL, turnSignalSlots,
} from './geometry';
import { ecuLinkLabel } from './ecuLink';
import { READOUT_CELL } from './readouts';
import { ISO_LAMP_ICONS, ISO_VIEWBOX } from './isoIcons';
import {
  coolantGaugeFrac, coolantMarkerState, coolantMarkerColor,
  fuelMarkerState, fuelMarkerColor,
} from './markerState';

/* Shared across every layout. Nothing here knows which layout it is
 * in, which is the point: a profile rearranges instruments, it does
 * not get to move the warning lamps or restyle the panel. */

export const Defs = () => (
  <defs>
    <radialGradient id="cl-bloom" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor="#ff4a26" stopOpacity="1" />
      <stop offset="16%" stopColor="#ff1e09" stopOpacity="0.97" />
      <stop offset="36%" stopColor="#e81308" stopOpacity="0.80" />
      <stop offset="58%" stopColor="#a80d06" stopOpacity="0.52" />
      <stop offset="78%" stopColor="#5e0703" stopOpacity="0.24" />
      <stop offset="100%" stopColor="#000000" stopOpacity="0" />
    </radialGradient>
    <linearGradient id="cl-swoop" gradientUnits="userSpaceOnUse" x1="262" y1="0" x2="1664" y2="0">
      <stop offset="0%" stopColor={COLORS.red} stopOpacity="0" />
      <stop offset="13%" stopColor={COLORS.red} stopOpacity="1" />
      <stop offset="87%" stopColor={COLORS.red} stopOpacity="1" />
      <stop offset="100%" stopColor={COLORS.red} stopOpacity="0" />
    </linearGradient>
    <linearGradient id="cl-mirror" gradientUnits="userSpaceOnUse" x1="0" y1="342" x2="0" y2="416">
      <stop offset="0%" stopColor="#ffffff" />
      <stop offset="38%" stopColor="#4a4a4a" />
      <stop offset="100%" stopColor="#000000" />
    </linearGradient>
    <mask id="cl-mirrormask" maskUnits="userSpaceOnUse" x="0" y="342" width="1920" height="150">
      <rect x="0" y="342" width="1920" height="150" fill="url(#cl-mirror)" />
    </mask>
    {/* The notification scrim. Darkest in the middle, gone at the
        edges, so a notice dims the band it sits in without flattening
        the readouts either side - and the zone comes back exactly as
        it was when the notice clears. Stops come from
        notifications.js so the component and the gradient cannot
        disagree about the shape of it. */}
    <radialGradient id="cl-noticescrim" gradientUnits="userSpaceOnUse"
      cx="960" cy="578" r="760" gradientTransform="translate(0 414) scale(1 0.28)">
      {SCRIM_STOPS.map((stop) => (
        <stop key={stop.offset} offset={stop.offset}
          stopColor={COLORS.bg} stopOpacity={stop.opacity} />
      ))}
    </radialGradient>
    <pattern id="cl-dots" width="7" height="7" patternUnits="userSpaceOnUse">
      <circle cx="1.6" cy="1.6" r="0.9" fill="#141a2e" />
    </pattern>
    <linearGradient id="cl-hfade" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stopColor="#000000" />
      <stop offset="9%" stopColor="#ffffff" />
      <stop offset="91%" stopColor="#ffffff" />
      <stop offset="100%" stopColor="#000000" />
    </linearGradient>
    <mask id="cl-lowerfade" maskUnits="userSpaceOnUse" x="250" y="470" width="1420" height="216">
      <rect x="250" y="470" width="1420" height="216" fill="url(#cl-hfade)" />
    </mask>
  </defs>
);

/* ---------------------------------------------------------------- */
/* Lamp catalogue                                                     */
/* ---------------------------------------------------------------- */

/**
 * Every lamp the cluster knows how to draw, whether or not this car
 * has the system behind it.
 *
 * `source` names the signal that drives it. A lamp whose source never
 * reports is UNAVAILABLE, which is not the same state as off: a dark
 * TPMS lamp on a car with no TPMS means "no information", not "tyres
 * fine". Keeping the catalogue complete means fitting ABS later is a
 * matter of pointing an entry at a source, not writing a component.
 *
 * Severity comes from here rather than from each icon, so a new lamp
 * inherits the ISO colour convention instead of choosing its own.
 */
export const LAMP_CATALOGUE = [
  { id: 'check_engine', icon: 'mil', severity: 'caution', source: 'check_engine', name: 'Check engine', permanent: false },
  { id: 'oil_pressure_warning', icon: 'oil', severity: 'stop', source: 'oil_pressure_warning', name: 'Oil pressure', permanent: true },
  { id: 'high_coolant', icon: 'temp', severity: 'stop', source: 'high_coolant', name: 'Coolant temperature', permanent: true },
  { id: 'charging', icon: 'batt', severity: 'stop', source: 'battery_voltage', name: 'Charging system', permanent: true },
  { id: 'brake_warning', icon: 'brake', severity: 'stop', source: 'brake_warning', name: 'Brake', permanent: true },
  { id: 'abs_warning', icon: 'abs', severity: 'caution', source: 'abs_warning', name: 'ABS', permanent: false },
  { id: 'airbag_warning', icon: 'airbag', severity: 'stop', source: 'airbag_warning', name: 'Airbag', permanent: true },
  { id: 'ecu_link', icon: 'ecu', severity: 'caution', source: null, name: 'ECU link', permanent: true },
];

/* How many of the catalogue above live in the main band. The halves
 * used to be sliced as (0,4) and (4), open-ended - which was correct
 * only for as long as the catalogue was exactly eight. Appending a
 * ninth lamp would have put five in the right half and drawn the
 * fifth at x=1828, off the end of the panel, with nothing failing.
 * The count is named so the two halves cannot disagree about where
 * the band stops. */
export const MAIN_LAMP_COUNT = 8;

/* Lamps past the main eight.
 *
 * `half` is explicit rather than derived. These are status lamps, not
 * faults, and which side a turn arrow belongs on is a decision about
 * what the driver expects - left on the left - not something a rule
 * about list order can work out. Anything derived would have put the
 * left arrow wherever the list happened to place it.
 *
 * Every one of these is BODY_GPIO and none of it is wired yet, so
 * today all four report unavailable and the band draws exactly what
 * it drew before. That is the intended state, not a gap: the slots
 * appear as the hardware does, one at a time, and a slot that lit
 * before its sender existed would be the dashboard lying.
 */
/* LAMPS THE CAR HAS AND FRAN IS NOT WIRED FOR YET.
 *
 * Seatbelt, door and cruise, all three visible on the owner's
 * photograph of an intact '89 cluster - the first two as a
 * pictogram and printed words, cruise as words.
 *
 * These are NOT the airbag case. That lamp came off this car's row
 * because a 1989 Accord never had airbags, so nothing could ever
 * light it. FRAN has doors, it has seatbelts, and the model line had
 * cruise; the senders simply are not run yet. That is precisely
 * what the faint, unmonitored treatment means - "this exists and
 * nothing is watching it" - and drawing them as empty squares, as
 * this row did, said the opposite.
 *
 * source is null for all three, so nothing lights them today. The
 * row draws them dimmed, which is the honest state, and they come up
 * on their own when a source appears.
 */
export const LAMP_PENDING_CATALOGUE = [
  { id: 'seatbelt', icon: 'seatbelt', severity: 'caution', source: null, name: 'Seatbelt', permanent: true },
  { id: 'door_ajar', icon: null, text: 'DOOR', severity: 'caution', source: null, name: 'Door', permanent: true },
  { id: 'cruise_control', icon: null, text: 'CRUISE\nCONTROL', severity: 'active', source: null, name: 'Cruise control' },
];

export const LAMP_OVERFLOW_CATALOGUE = [
  { id: 'low_beam', icon: 'low_beam', severity: 'active', source: 'headlights', half: 'left', name: 'Headlights' },
  { id: 'high_beam', icon: 'high_beam', severity: 'info', source: 'high_beams', half: 'right', name: 'High beam' },
];

/* The turn arrows, which are not overflow lamps.
 *
 * They were, and it put them in slot 0 of each half - the outermost
 * columns, 1432px apart, one of them tucked under the check-engine
 * lamp. On a real cluster the arrows flank the centre and mirror each
 * other.
 *
 * They have a reserved pair of places now, under the ends of the
 * shift bar. Reserved is the operative word: left in the overflow
 * list and merely moved, they would have been packed over by the next
 * lamp to be wired, because packing counts the lamps that are showing
 * and does not know that two of them were special. A separate list
 * cannot be packed into.
 *
 * `half` here names which arrow, not which group of four. */
export const TURN_SIGNAL_CATALOGUE = [
  { id: 'turn_left', icon: 'turn_left', severity: 'active', source: 'turn_left', half: 'left', name: 'Turn left' },
  { id: 'turn_right', icon: 'turn_right', severity: 'active', source: 'turn_right', half: 'right', name: 'Turn right' },
];

/* Warning lamps, drawn to ISO 2575.
 *
 * These symbols are standardised across every manufacturer - that is
 * the point of them, so a driver reads the same thing in any car. So
 * drawing them accurately is drawing the standard rather than copying
 * anyone's artwork, and accuracy is the whole job: a lamp that does
 * not read instantly as what it is has failed at the one moment it
 * matters.
 *
 * Each entry is a complete drawing. They used to be a path here plus
 * a pile of `icon === 'brake' &&` branches in Lamp, which meant one
 * symbol lived in two places and the branches grew with every lamp.
 *
 * Drawn in a 30x22 box; Lamp translates it into place.
 */
const ICONS = {
  // Engine block: cam cover stepped up top, gear teeth on the left
  // edge, angled snout right. The old drawing had neither teeth nor
  // step and read as a cross with a notch.
  mil: (color) => (
    <>
      <path d="M5 19.5V15.4H2v-3.2h3V9.6h3.8V7h8.4v2.6h3.2l3.8-3.2v4.2h3.4v3.4h-3.4v4.2l-3.8-3.2h-3.2v3.4H8.8v-1.9z" />
      <path d="M9.6 3.4h6.6v2.2H9.6z" fill={color} stroke="none" />
      <path d="M11.9 5.2h2v2.4h-2z" fill={color} stroke="none" />
    </>
  ),

  // Oil can with a spout and - the part that was missing, and the
  // part that makes it an oil can rather than a gravy boat - a drip.
  oil: (color) => (
    <>
      <path d="M2 13c0-2.6 2.2-4.2 5.4-4.2h5.2l6.4-4.3h5.6l-4.6 5.4c2.2 1 3.4 2.4 3.4 4.3 0 3.2-2.8 5.3-6.8 5.3H8.4C4.6 19.5 2 17.3 2 13.6z" />
      <path d="M26.4 13.2c1.6 2.1 2.4 3.4 2.4 4.3a2.4 2.4 0 0 1-4.8 0c0-.9.8-2.2 2.4-4.3z"
        fill={color} stroke="none" />
    </>
  ),

  // Thermometer over water, with an H.
  //
  // The H is Honda's, not ISO's, and it is the one symbol of the
  // eight where Honda genuinely differs from the generic standard:
  // their high-coolant lamp carries an H and their low-coolant lamp
  // the same drawing with a C. A bare thermometer is ambiguous
  // between the two, and this car is a Honda.
  temp: (color) => (
    <>
      <text x="4.5" y="13.5" fontFamily={FONT_UI} fontSize="13" fontWeight="700"
        fill={color} stroke="none" textAnchor="middle">H</text>
      <path d="M18.5 2.6a2.7 2.7 0 0 1 2.7 2.7v7.9a4.5 4.5 0 1 1-5.4 0V5.3a2.7 2.7 0 0 1 2.7-2.7z" />
      <path d="M10.5 20.4q2.3-2.1 4.6 0t4.6 0M24 20.4q2.3-2.1 4.6 0" />
    </>
  ),

  batt: (color) => (
    <>
      <rect x="2" y="6.6" width="26" height="13.4" rx="1.4" />
      <path d="M7.4 3h5.2v3.6H7.4zM19.4 3h5.2v3.6h-5.2z" fill={color} stroke="none" />
      <path d="M7 12.2h6.4v2.4H7z" fill={color} stroke="none" />
      <path d="M18.6 12.2h6.4v2.4h-6.4zM20.6 10.2h2.4v6.4h-2.4z" fill={color} stroke="none" />
    </>
  ),

  // Circle, exclamation, flanking arcs. This one was already right.
  brake: (color) => (
    <>
      <path d="M2.6 3q-3 9 0 18M27.4 3q3 9 0 18" />
      <circle cx="15" cy="12" r="8" />
      <path d="M15 7v6" strokeWidth="3" />
      <circle cx="15" cy="17.6" r="1.4" fill={color} stroke="none" />
    </>
  ),

  // Same arcs, lettered instead. The letters used to be set at 10px
  // inside a radius-8.5 circle, so the circle struck straight through
  // them - it looked broken on the panel rather than merely wrong.
  abs: (color) => (
    <>
      <path d="M2.6 3q-3 9 0 18M27.4 3q3 9 0 18" />
      <circle cx="15" cy="12" r="9.6" />
      <text x="15" y="15.6" fontFamily={FONT_UI} fontSize="8.2" fontWeight="700"
        letterSpacing="-0.3" fill={color} stroke="none" textAnchor="middle">ABS</text>
    </>
  ),

  // A seated person facing the inflated bag, with the seat beneath.
  // The old drawing was a head above an L and read as a lamp post.
  // A seated person facing the inflated bag.
  //
  // Head and bag are solid, the body is thick round-capped strokes.
  // A fully filled figure was tried first, to match Honda, and read
  // as four disconnected blobs at dash size - the shapes have to
  // stay joined to be a person, and strokes join where separate
  // polygons do not.
  airbag: (color) => (
    <>
      <circle cx="7.4" cy="5.2" r="4.2" fill={color} stroke="none" />
      <path d="M7.4 10.4v5.2h5.4l3 4.8" strokeWidth="3.6" />
      <circle cx="21.4" cy="10.6" r="4.6" fill={color} stroke="none" />
      <path d="M3.4 20.4h9.6" strokeWidth="3" />
    </>
  ),

  // Not an ISO symbol - there is none for "the ECU is talking to me" -
  // so this is ours: a chip with its pins.
  ecu: () => (
    <>
      <rect x="7" y="5" width="16" height="13" rx="1.6" />
      <path d="M3 9h4M3 14h4M23 9h4M23 14h4M11.5 11.5h7" />
    </>
  ),
};

/**
 * How wide a lamp is drawn, in panel pixels.
 *
 * The panel is 1920px across 292.5mm, so 6.56px/mm: at the original
 * 30px these were 4.6mm wide, and a production tell-tale is 9-11mm.
 * They were less than half size, which is why they read as scribbles
 * rather than as symbols - the drawings were fine, there just were
 * not enough pixels to resolve them. 56px is 8.5mm.
 *
 * The icons are authored in a 30x22 box, so this is also the scale
 * factor: stroke weight rides along with it, which is what wants to
 * happen. Holding strokes at a fixed width while the symbol grows
 * makes it spindly.
 */
export const LAMP_SIZE = 56;
const LAMP_BOX = 30;

/**
 * One ISO 7000 symbol, centred on (x,y) and drawn `size` units across.
 *
 * This exists so the lamp band and the edge gauges draw their symbols
 * through the same code. They are the same library and the same
 * problems - the fill rule below especially - and the thing this
 * project keeps relearning is that the same constant written in two
 * places becomes two different constants.
 *
 * The symbols are painted in currentColor, so the colour is set once
 * here as a CSS property and every shape inside inherits it.
 *
 * fill="currentColor" has to be set here too, and it is not
 * decoration. Each source symbol declares it on its own root <svg>,
 * and these components are that root's children - so extracting them
 * dropped it, and every shape that relies on fill rather than stroke
 * fell back to SVG's default of black. On a black band that is
 * invisible: the oil-pressure and airbag telltales drew nothing at
 * all, and both are stop-severity. A lamp that cannot light is worse
 * than no lamp, because a dark band is read as "nothing is wrong".
 *
 * Groups inside an icon that declare fill="none" still win over this,
 * so the outlined symbols are untouched. Nothing else is imposed:
 * an ISO symbol already knows which of its parts are filled and which
 * are outlined, and forcing fill="none" over the top is exactly what
 * reduced the old hand-drawn check-engine icon to a blob.
 */
export const IsoSymbol = ({ x, y, icon, color, size, testId, transitionMs = 0 }) => {
  const Sym = ISO_LAMP_ICONS[icon];
  if (!Sym) return null;
  const k = size / ISO_VIEWBOX;
  /* Transitioning `color` carries the whole symbol with it, because
   * every shape inside paints in currentColor - one property animates
   * fills and strokes alike. Off by default: a warning telltale has to
   * snap on, so only a caller that wants a fade asks for one. */
  const style = transitionMs > 0
    ? { color, transition: `color ${transitionMs}ms ease` }
    : { color };
  return (
    <g
      transform={`translate(${x},${y}) scale(${k}) translate(${-ISO_VIEWBOX / 2},${-ISO_VIEWBOX / 2})`}
      fill="currentColor"
      style={style}
      data-testid={testId}
    >
      <Sym />
    </g>
  );
};

export const Lamp = ({ x, y, icon, color, size = LAMP_SIZE }) => {
  /* ISO 7000 first.
   *
   * fill="currentColor" has to be set here too, and it is not
   * decoration. Each source symbol declares it on its own root <svg>,
   * and these components are that root's children - so extracting them
   * dropped it, and every shape that relies on fill rather than stroke
   * fell back to SVG's default of black. On a black band that is
   * invisible: the oil-pressure and airbag telltales drew nothing at
   * all, and both are stop-severity. A lamp that cannot light is worse
   * than no lamp, because a dark band is read as "nothing is wrong".
   *
   * Groups inside an icon that declare fill="none" still win over this,
   * so the outlined symbols are untouched. Nothing else is imposed:
   * an ISO symbol already knows which of its parts are filled and which
   * are outlined, and forcing fill="none" over the top is exactly what
   * reduced the old hand-drawn check-engine icon to a blob.
   *
   * The fallback below is no longer `|| ICONS.mil`. Nothing was
   * relying on it - every catalogue key does resolve - but a fallback
   * that silently swaps one telltale's picture for another's is a bad
   * thing to leave armed. If an icon ever goes missing, a gap on the
   * band is visibly wrong; an engine symbol sitting where the brake
   * warning should be is not. Drawing nothing fails loudly.
   */
  if (ISO_LAMP_ICONS[icon]) {
    return (
      <IsoSymbol
        x={x} y={y} icon={icon} color={color} size={size}
        testId={`lamp-${icon}`}
      />
    );
  }

  const draw = ICONS[icon];
  if (!draw) return null;
  const k = size / LAMP_BOX;
  return (
    <g transform={`translate(${x},${y}) scale(${k}) translate(-15,-11)`}
      stroke={color} fill="none"
      strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round"
      data-testid={`lamp-${icon}`}>
      {draw(color)}
    </g>
  );
};

/**
 * Lamps at the panel's corners with the shift lights between them.
 *
 * Pinned to the panel, never to the layout - so switching profiles
 * cannot move a warning lamp. A lamp you have to hunt for is a lamp
 * that has already failed.
 *
 * Colour is ISO 2575's convention and comes from the lamp's severity
 * rather than from the icon, so red means stop and amber means see
 * to it, consistently, and a lamp added later inherits that instead
 * of picking a colour for itself. An unlit lamp is near-black: dark
 * is healthy, and the only thing on this panel that carries colour
 * is a thing that means something.
 */
/* A lamp plus its optional border. Separate from Lamp so the band is
 * the only thing that knows about the setting, and Lamp stays a pure
 * icon that other layouts can use without inheriting a border. */
/* Slot size and spacing come from geometry.js, so the label's position
 * and the lamps' positions are derived from one set of numbers. The
 * one thing this project keeps relearning is that a number written
 * down twice drifts: the coolant threshold, the shift points and the
 * telltale borders each disagreed with themselves before anyone
 * noticed. */
const { slotW: LAMP_SLOT_W, slotH: LAMP_SLOT_H } = LAMP_BAND;

/* The ECU link label's tone, in the band's own palette. STALE takes
 * the same amber as the lamp rather than a red of its own: a label
 * shouting louder than the telltale above it would be two different
 * answers to one question. */
export const TONE_COLOR = {
  live: SEVERITY.active,
  sim: SEVERITY.caution,
  warn: SEVERITY.caution,
};

/* Whether an overflow lamp is drawn at all.
 *
 * Not the same rule as the main eight, and the difference is the
 * point. Those eight are fixed furniture: a dark slot there says "I
 * am watching this and it is fine", which is worth the space even
 * when nothing is wrong. An overflow lamp with no sender behind it
 * says nothing of the kind - it would be a dark box claiming to watch
 * something that is not connected, which is the same lie #164 took
 * out of the VTEC indicator.
 *
 * So: available and off still draws, dark, because knowing where the
 * high beam telltale lives is useful before you switch it on.
 * Unavailable draws nothing. */
export const overflowVisible = (st) => Boolean(st) && st !== 'unavailable';

const LampSlot = ({
  x, y, icon, color, border,
  w = LAMP_SLOT_W, h = LAMP_SLOT_H, size = LAMP_SIZE, testId,
  monitored = true,
}) => (
  <g
    data-testid={testId}
    data-monitored={monitored}
    opacity={monitored ? 1 : UNMONITORED_OPACITY}
  >
    {border && (
      <rect
        x={x - w / 2} y={y - h / 2}
        width={w} height={h} rx="8"
        fill="none" stroke={color} strokeWidth="1.5" opacity="0.28"
      />
    )}
    <Lamp x={x} y={y} icon={icon} color={color} size={size} />
  </g>
);

/* Whether a lamp is currently saying something.
 *
 * Named once because two places need the same answer: what colour to
 * draw a lamp, and whether a hidden lamp has to come back. Those two
 * used to be the same expression written out twice over, which is the
 * shape that has bitten this project three times - a constant written
 * down twice drifts the day one copy is edited. */
export const lampActive = (st) => Boolean(st) && st !== 'off' && st !== 'unavailable';

/* Whether anything is watching this lamp at all.
 *
 * `unavailable` is not `off`. Off means a source reported and is not
 * complaining; unavailable means nothing reported, so a dark lamp
 * would be claiming "checked, and fine" about hardware that may not
 * exist. On this car that is not hypothetical - airbag, brake and ABS
 * are body-electrical entries nobody has wired, and FRAN has no SRS
 * to wire the first one to.
 *
 * The band drew both states in the same flat dark colour, so the two
 * were indistinguishable on the cluster that ships. The Default
 * Layout has drawn unmonitored lamps faint since it was written; this
 * is Track adopting the same treatment, at the same opacity, from the
 * same constant. */
export const lampMonitored = (st) => Boolean(st) && st !== 'unavailable';

/* Whether a main-band lamp is drawn at all.
 *
 * The same rule WarningPanel applies on the Default Layout, in the
 * terms this band has: permanence comes off the catalogue entry
 * rather than a separate set.
 *
 * Hiding governs the NORMAL state and never the alarm state. A lamp
 * the driver has hidden still appears the moment it fires, which is
 * the whole reason hiding is safe to offer - the point is a clean
 * band when all is well, not being left uninformed when it is not. */
export const lampBandVisible = (lamp, st, hidden = {}) => {
  if (lamp.permanent) return true;
  if (lampActive(st)) return true;
  return hidden[lamp.id] !== false;
};

export const LampBand = ({ y = 34, states }) => {
  // "Show borders around tell-tales" was read only by WarningPanel,
  // which belongs to the classic cluster. This band ignored it
  // entirely, so the checkbox did nothing on the cluster that ships as
  // default - the same shape as the shift points in #137.
  //
  // The border is deliberately quiet: a rounded outline in the lamp's
  // own colour at low opacity. An unlit lamp gets an unlit border, so
  // the band still reads as a row of dark slots rather than becoming a
  // row of boxes competing with the lamps that are actually lit.
  const showBorders = useSettingsSelector((st) => Boolean(st.mil_borders));
  const ecuLabel = ecuLinkLabel(useSourceStatus());
  /* `lamp_visibility` was read only by WarningPanel too, so hiding a
     telltale did nothing on the cluster that ships - the gauge
     toggles in #183 and the borders above are the same bug, and this
     is the third instance of it. The setting is one object shared by
     both clusters; see LAMP_TOGGLES in SettingsTab for which of its
     keys reach which cluster, because the two lamp sets are not
     identical and a toggle that silently does nothing is worse than
     no toggle. */
  const hidden = useSettingsSelector((st) => st.lamp_visibility) || {};
  const perHalf = MAIN_LAMP_COUNT / 2;
  /* Sliced into halves BEFORE hiding, then packed within each half.
     Filtering first would rebalance the halves, so hiding a lamp on
     the left would pull one across from the right and a driver would
     watch unrelated telltales change sides. Packing within the half
     closes the gap where the lamp was and leaves every other lamp on
     the side it has always been on.

     The ECU label's anchor is derived from ecu_link's index in this
     same array, so it follows the lamp when the packing moves it. */
  const visible = (l) => lampBandVisible(l, states[l.id], hidden);
  const left = LAMP_CATALOGUE.slice(0, perHalf).filter(visible);
  const right = LAMP_CATALOGUE.slice(perHalf, MAIN_LAMP_COUNT).filter(visible);
  /* Overflow lamps pack from the first slot of their half, counting
   * only the ones that are actually showing. So the area fills in as
   * senders are wired rather than reserving gaps for hardware that
   * does not exist, and nothing moves once a lamp is in place unless
   * one before it in the list arrives later. */
  const overflow = ['left', 'right'].flatMap((h) => LAMP_OVERFLOW_CATALOGUE
    .filter((l) => l.half === h && overflowVisible(states[l.id]))
    .map((l, i) => ({ lamp: l, at: lampOverflowSlot(h, i, y) }))
    .filter((e) => e.at));

  /* The overflow and turn slots take no `monitored` prop on purpose:
     overflowVisible() already excludes 'unavailable', so one of those
     is only ever drawn when something is reporting it. The main eight
     are different - they hold their slot either way, which is exactly
     why they need the faint treatment. */
  /* Reserved places, so these never collide with the packing above. */
  const turnAt = turnSignalSlots();
  const turns = TURN_SIGNAL_CATALOGUE
    .filter((l) => overflowVisible(states[l.id]))
    .map((l) => ({ lamp: l, at: turnAt[l.half] }));
  /* Derived from the lamp's own position in the band, so the label
   * cannot drift away from the lamp it describes. null if the ECU
   * link lamp is not in this half, in which case nothing is drawn -
   * a label floating under some other lamp would be worse than none. */
  const ecuIdx = right.findIndex((l) => l.id === 'ecu_link');
  const ecuAnchor = ecuIdx >= 0 ? ecuLabelAnchor(y, ecuIdx) : null;
  /* Every lamp lit during the startup self-test, in its own severity
     colour.
     
     One place, because this band draws its lamps itself rather than
     through WarningLight - so the context that lights the Default
     Layout's telltales reaches nothing here on its own. That is why
     Track had no bulb check at all: the self-test shipped in #233
     wired to one cluster, and switching layouts skipped it entirely.
     
     Overrides `lampActive` for the same reason WarningLight
     overrides `monitored`: a bulb check claims the lamp can light,
     not that anything is wrong, and that is true whether or not a
     sender is wired to it yet. */
  const selfTest = useSelfTest();
  const colorFor = (lamp) => (
    selfTest || lampActive(states[lamp.id])
      ? (SEVERITY[lamp.severity] || COLORS.amber)
      : COLORS.lampOff
  );
  return (
    <g>
      {/* Identified by lamp id, not by position. The turn and overflow
          slots have carried a testid since #180 and #175; the main
          eight never did, so the only way to ask "is the brake lamp on
          screen" was to work backwards from an x coordinate - which
          stops being true the moment hiding packs the band. */}
      {left.map((l, i) => (
        <LampSlot key={l.id} x={lampSlotX('left', i)} y={y} icon={l.icon}
          color={colorFor(l)} border={showBorders} testId={`band-lamp-${l.id}`}
          monitored={lampMonitored(states[l.id])} />
      ))}
      {right.map((l, i) => (
        <LampSlot key={l.id} x={lampSlotX('right', i)} y={y} icon={l.icon}
          color={colorFor(l)} border={showBorders} testId={`band-lamp-${l.id}`}
          monitored={lampMonitored(states[l.id])} />
      ))}
      {turns.map(({ lamp, at }) => (
        <LampSlot
          key={lamp.id} x={at.x} y={at.y} icon={lamp.icon}
          color={colorFor(lamp)} border={showBorders}
          w={TURN_SIGNAL.slotW} h={TURN_SIGNAL.slotH}
          testId={`turn-${lamp.id}`}
        />
      ))}
      {overflow.map(({ lamp, at }) => (
        <LampSlot
          key={lamp.id} x={at.x} y={at.y} icon={lamp.icon}
          color={colorFor(lamp)} border={showBorders}
          w={LAMP_OVERFLOW.slotW} h={LAMP_OVERFLOW.slotH}
          size={LAMP_OVERFLOW.iconSize}
          testId={`overflow-${lamp.id}`}
        />
      ))}
      {/* What the ECU link is actually doing, in words, under its own
          lamp.

          It used to be the word SIM alone, anchored at x=1790 - just
          right of this lamp's slot, which ends at 1772, and straight
          on top of the Android Auto button whose mark spans 1784 to
          1824. The two overlapped by about forty pixels. Nothing
          caught it because it needs simulated data AND Android Auto
          holding the screen at the same time: a bench state, never a
          driving one.

          Centred under the lamp instead, derived from the lamp's own
          index rather than a second hardcoded 1740, so reordering the
          catalogue moves the label with the lamp it belongs to. This
          project has been bitten three times by a constant written
          down twice.

          And it says LIVE now, not just SIM. A dark lamp means
          healthy, so a live link and a lamp nobody wired looked
          identical; naming the live case is the other half of the
          same honesty. */}
      {ecuLabel && ecuAnchor && (
        <text
          x={ecuAnchor.x}
          y={ecuAnchor.y}
          textAnchor="middle"
          fontFamily={FONT_UI}
          fontSize="14"
          fontWeight="500"
          letterSpacing="1.5"
          fill={TONE_COLOR[ecuLabel.tone] || COLORS.amber}
          data-testid="ecu-link-label"
        >
          {ecuLabel.text}
        </text>
      )}
    </g>
  );
};

/* ---------------------------------------------------------------- */

/* ShiftLights used to live here: an unused export that called
 * shiftSegments(rpm) with no options, so it would have ignored
 * yellow_shift, red_shift and redline entirely. Nothing imported it -
 * Hybrid draws its own bar and the classic cluster uses
 * DashWidgets/ShiftLightsBar - so it was a landmine rather than a bug:
 * the next layout to reach for it would have silently reintroduced
 * exactly the problem #137 fixed. Removed. */

/* The marker at the foot of each edge gauge, in the same ISO symbols
 * the band uses - ref 0246 for coolant, ref 0245 for fuel.
 *
 * The hand-drawn pair these replace were a bare thermometer and a
 * rough pump. The thermometer was the weaker of the two: on its own it
 * says "a temperature", which on this car could as easily be intake or
 * oil. 0246 draws the same thermometer standing in coolant, and the
 * waves are the whole difference between a temperature and the
 * coolant temperature.
 *
 * Slightly larger than the 26 units they replace. The ISO symbols
 * carry more detail, and 26 was tight for the waves; 32 still clears
 * the C/E label above and the filler arrow beside it. */
export const GAUGE_ICON_SIZE = 32;

/* How long a marker takes to change colour.
 *
 * Only the markers fade. A telltale on the band must not: a warning
 * easing itself in over most of a second is a warning you can miss
 * the start of, and the band's job is to be abrupt. The markers are
 * reporting a condition rather than raising an alarm, and the coolant
 * one in particular spends every warm-up walking from blue to grey,
 * which should look like warming up and not like a flickering fault.
 *
 * It also absorbs sampling jitter. Coolant sitting within a hair of a
 * threshold would otherwise twitch between two colours at whatever
 * rate the signal updates. */
export const MARKER_FADE_MS = 700;

const GaugeIcon = ({ x, y, kind, color }) => (
  <IsoSymbol
    x={x} y={y} icon={kind} color={color} size={GAUGE_ICON_SIZE}
    transitionMs={MARKER_FADE_MS}
    testId={`gauge-icon-${kind}`}
  />
);

/* The marker palette, named once so the two gauges and the tests all
 * read the same colours. `idle` is the resting grey - not an off
 * state, just nothing worth saying. */
const MARKER_PALETTE = {
  idle: COLORS.dim,
  cold: COLORS.coolantCold,
  hot: COLORS.redHot,
  low: COLORS.amber,
  /* The coolant caution band, same amber the low-fuel marker uses.
     Named separately from `low` because the two are different facts
     that happen to share a colour, and one of them could change. */
  caution: COLORS.amber,
};

/**
 * Coolant left, fuel right, curved to follow the panel.
 *
 * Takes the coolant temperature itself rather than a gauge fraction,
 * so the needle position and the marker colour come from one number
 * through one function. Passing both separately is how they would
 * eventually disagree.
 */
/* Which of the two edge gauges is drawn.
 *
 * `gauge_visibility` was read by InfoGauges alone - the Default
 * Layout - while the settings screen offered Coolant / Battery / Fuel
 * / Oil pressure under the words "Switch a gauge off and it is gone".
 * Coolant and fuel ARE on this cluster, as the edge gauges, so
 * switching one off and watching it stay put is a control that lies,
 * on the cluster that actually ships. That is the #137 shape again,
 * and it was left alone deliberately until the Default Layout became
 * the work.
 *
 * Battery and oil pressure have no gauge here at all: battery is the
 * charging telltale and oil pressure is one of the middle readouts,
 * which the driver now picks for themselves. Those two toggles still
 * mean something only on the Default Layout, and the settings screen
 * says so rather than leaving it to be discovered.
 */
export const EdgeGauges = ({
  coolantC, coolantAvailable = true, fuelFrac, fuelAvailable = true,
  fillerSide = 'left',
}) => {
  const showCoolant = useSettingsSelector((st) => st.gauge_visibility?.coolant !== false);
  const showFuel = useSettingsSelector((st) => st.gauge_visibility?.fuel !== false);
  const coolantFrac = coolantGaugeFrac(coolantC, coolantAvailable);
  /* The startup sweep. These gauges are rows of marks rather than
     needles, so they sweep by running their fill up and back - which
     is both what a bar can do and what the real thing does at
     key-on. null the rest of the time, which leaves the real
     readings alone. */
  /* The sweep is driven onto the marks directly, not through state.
   
     #245 drove it with setSweepFrac at 20 steps a second, arguing
     that the standing no-setState-in-an-animation rule was written
     for a gauge pod redrawn 120 times a second and that "a dozen
     short <line>s is a different shape". That counted the elements
     that CHANGE. React re-renders the component, and this one is
     370 SVG elements - so the sweep asked for roughly 7,400 element
     reconciliations a second, during the busiest moment of the Pi's
     boot. It measured fine in a warm x86 container and the owner saw
     no animation at all on the real panel.
   
     So the marks carry refs and the sweep writes their stroke, the
     same way the needles are driven. No re-render, and the cost is
     28 attribute writes a step instead of a tree. */
  const sweepNodes = useRef({ left: [], right: [] });
  useSelfTestSweep(sweepNodes);

  const render = (which, realFrac) => {
    const frac = realFrac;
    const marks = edgeGaugeMarks(which);
    const isTemp = which === 'left';
    /* Both ends of the scale now alarm on the same thresholds the
     * markers use. The coolant end in particular used to redden at
     * frac > 0.86, which is 108.8 C on this scale, while the overheat
     * telltale came up at 110 C - the gauge and the lamp disagreeing
     * about the same fact by a degree and change. */
    const alarm = isTemp
      ? coolantMarkerState(coolantC, coolantAvailable) === 'hot'
      : fuelMarkerState(frac, fuelAvailable) === 'low';
    const g = EDGE_GAUGES[which];
    const known = Number.isFinite(frac);
    const markerColor = isTemp
      ? coolantMarkerColor(coolantC, coolantAvailable, MARKER_PALETTE)
      : fuelMarkerColor(frac, fuelAvailable, MARKER_PALETTE);
    return (
      <g key={which}>
        {marks.map((m, i) => {
          let col;
          if (m.danger) col = alarm ? COLORS.redHot : '#5a1a20';
          else if (!known) col = '#1e1e26';
          else col = m.fillAt <= frac + 1e-9 ? COLORS.white : '#1e1e26';
          return (
            <line key={i} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2}
              ref={(el) => { if (el) sweepNodes.current[which][i] = el; }}
              data-fill-at={m.fillAt} data-danger={m.danger ? '1' : '0'}
              data-rest={col}
              stroke={col} strokeWidth="6.5" strokeLinecap="round" />
          );
        })}
        <text x={g.p0.x + 24 * g.side} y={g.p0.y - 14} fontFamily={FONT_UI} fontSize="18"
          fontWeight="500" textAnchor="middle" fill={isTemp ? COLORS.redHot : COLORS.dim}>
          {isTemp ? 'H' : 'F'}
        </text>
        <text x={g.p2.x + 24 * g.side} y={g.p2.y + 24} fontFamily={FONT_UI} fontSize="18"
          fontWeight="500" textAnchor="middle" fill={isTemp ? COLORS.dim : COLORS.redHot}>
          {isTemp ? 'C' : 'E'}
        </text>
        <GaugeIcon
          x={g.p2.x + 40 * g.side} y={g.p2.y + 50}
          kind={isTemp ? 'temp' : 'fuel'} color={markerColor}
        />
        {!isTemp && (
          /* Which side the filler is on - read at exactly the moment
           * you need to know. Wrong is worse than absent. */
          <path d={fillerSide === 'left'
            ? `M ${g.p2.x + 40 * g.side - 24} ${g.p2.y + 43} l -10 7 l 10 7 z`
            : `M ${g.p2.x + 40 * g.side + 24} ${g.p2.y + 43} l 10 7 l -10 7 z`}
          fill={COLORS.dim} />
        )}
      </g>
    );
  };
  return (
    <g>
      {showCoolant && render('left', coolantFrac)}
      {showFuel && render('right', fuelFrac)}
    </g>
  );
};

/* ---------------------------------------------------------------- */

const DASH = '- - - -';

export const TripBlock = ({ cx, cy, w = 300, range, avg, odo }) => (
  <g data-testid="trip-block">
    {[['Range', range], ['Avg. fuel', avg]].map(([k, v], i) => (
      <g key={k}>
        <text x={cx - w / 2} y={cy - 30 + i * 26} fontFamily={FONT_UI} fontSize="17" fill={COLORS.label}>{k}</text>
        <text x={cx + w / 2} y={cy - 30 + i * 26} fontFamily={FONT_NUM} fontSize="19"
          textAnchor="end" fill={COLORS.value}>{v || DASH}</text>
      </g>
    ))}
    <rect x={cx - w / 2} y={cy + 14} width={w} height="9" rx="4" fill="#15161d" />
    <text x={cx - w / 2} y={cy + 44} fontFamily={FONT_UI} fontSize="13" fill={COLORS.dim}>0</text>
    <text x={cx} y={cy + 44} fontFamily={FONT_UI} fontSize="13" textAnchor="middle" fill={COLORS.dim}>45</text>
    <text x={cx + w / 2} y={cy + 44} fontFamily={FONT_UI} fontSize="13" textAnchor="end" fill={COLORS.dim}>90</text>
    <text x={cx - w / 2} y={cy + 68} fontFamily={FONT_UI} fontSize="17" fill={COLORS.label}>Odometer</text>
    <text x={cx + w / 2} y={cy + 68} fontFamily={FONT_NUM} fontSize="19" textAnchor="end" fill={COLORS.value}>{odo || DASH}</text>
  </g>
);

/* How wide a track name may be before it is cut.
 *
 * The slot is centred at x=452 and the engine grid's divider stands
 * at x=702, so half of this plus the centre has to clear it. A title
 * like "Everything In Its Right Place (Remastered 2016 Deluxe)" is
 * ordinary, not a corner case, and an SVG <text> neither wraps nor
 * clips - the first version of this ran clean across the temperature
 * readouts and off both edges of the screen. */
const MEDIA_MAX_WIDTH = 380;

/**
 * A <text> that cuts itself to fit, with an ellipsis.
 *
 * Measured against the real rendered glyphs rather than estimated
 * from a character count, because the two fonts here are not
 * monospaced and a count that fits "Addison Rae" does not fit
 * "WWWWWWWWWWW".
 *
 * No state. The node's text is trimmed in place after each render,
 * and React puts the full string back on the next one - which is
 * exactly what should happen when the track changes, and means this
 * cannot oscillate.
 */
/* How fast a title that does not fit travels, in px per second.
 *
 * Constant SPEED, not constant duration. A fixed duration is the
 * obvious way to write this and it is wrong: a title twice as long
 * then travels twice as fast, so the one you most need time to read
 * is the one that whips past. What the eye judges is the speed, so
 * the speed is what is held still and the duration is derived.
 *
 * 40px/s is a little over a word a second at 19px. */
export const MEDIA_SCROLL_PX_PER_SEC = 40;

/* The share of one cycle spent gliding - 30% out, 30% back, leaving
 * 40% split between the pause at each end. The pauses matter: the
 * start of a title is the part most worth reading, and it should sit
 * still to be read rather than arriving mid-glide. */
const MEDIA_GLIDE_FRACTION = 0.30;

/* Below this much overflow, do not scroll at all - let the ellipsis
 * have it.
 *
 * A title four pixels too wide would otherwise twitch back and forth
 * forever, which reads as a rendering bug rather than a feature, and
 * costs a driver a moving object in the corner of their eye to save
 * them half a character. */
export const MEDIA_SCROLL_MIN_PX = 12;

/**
 * How long one out-and-back cycle takes, from how far it has to go.
 *
 * Exported because it is the only part of the marquee that can be
 * tested: jsdom implements neither getComputedTextLength nor CSS
 * animations, so the measuring and the motion are both invisible to
 * the suite. This is the arithmetic between them.
 */
export const marqueeDurationMs = (overflowPx) => {
  if (!Number.isFinite(overflowPx) || overflowPx <= 0) return 0;
  const glideSeconds = overflowPx / MEDIA_SCROLL_PX_PER_SEC;
  return Math.round((glideSeconds / MEDIA_GLIDE_FRACTION) * 1000);
};

/**
 * A <text> that slides to show its end when it does not fit, and
 * sits still when it does.
 *
 * Ping-pong, not a continuous loop. A loop needs a second copy of the
 * string trailing the first and there is always a visible seam where
 * they meet; out-and-back needs one copy and no seam, and it returns
 * the title's start to the same place every cycle.
 *
 * The motion is a CSS keyframe animation, deliberately, not a
 * requestAnimationFrame loop driving React state. This runs on a Pi 5
 * that is also drawing a tachometer, and sixty re-renders a second of
 * the media slot to move some text sideways would be paid for out of
 * the gauges. A keyframe animation is handed to the compositor and
 * costs the React tree nothing after the first paint.
 */
export const ScrollingText = ({ maxWidth, x, y, fontSize, children, ...rest }) => {
  const ref = useRef(null);
  const [overflow, setOverflow] = useState(0);

  /* Per-instance, because two media slots can be on screen at once
   * and two clipPaths sharing an id is one of them clipping to the
   * wrong window.
   *
   * The filter is belt-and-braces, and the comment first written here
   * claimed more than that: it said useId returns ':r7:' and that the
   * colon breaks url(#...). That was React 18. Measured on the React
   * actually installed - 19.2.4 - useId returns '_r_0_', which is
   * already valid in a selector, so the filter currently removes
   * nothing. It stays because React has changed this format once
   * before and an unresolvable clipPath fails open: the text renders
   * UNCLIPPED, straight across the gauges, which is the exact thing
   * MEDIA_MAX_WIDTH exists to prevent. The test alongside cannot tell
   * the filtered version from the unfiltered one for the same reason,
   * and says so. */
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !maxWidth || typeof node.getComputedTextLength !== 'function') {
      setOverflow(0);
      return;
    }
    const full = node.getComputedTextLength();
    const over = full - maxWidth;
    setOverflow(over >= MEDIA_SCROLL_MIN_PX ? over : 0);
  }, [children, maxWidth, fontSize]);

  const size = Number(fontSize) || 16;

  /* Static: centred, exactly as before. The common case by far, and
   * it must not move or reposition just because the scrolling code
   * exists. */
  if (!overflow) {
    return (
      <text ref={ref} x={x} y={y} fontSize={fontSize} {...rest}>{children}</text>
    );
  }

  /* Scrolling: anchored to the window's left edge instead of its
   * centre, because the translate below is measured from there. */
  const left = x - maxWidth / 2;
  return (
    <g>
      <defs>
        <clipPath id={`marquee-${uid}`}>
          <rect x={left} y={y - size} width={maxWidth} height={size * 1.6} />
        </clipPath>
      </defs>
      <g clipPath={`url(#marquee-${uid})`}>
        <g
          className="media-marquee"
          style={{
            '--marquee-dx': `${-overflow}px`,
            animationDuration: `${marqueeDurationMs(overflow)}ms`,
          }}
        >
          <text
            ref={ref}
            x={left}
            y={y}
            fontSize={fontSize}
            {...rest}
            textAnchor="start"
          >
            {children}
          </text>
        </g>
      </g>
    </g>
  );
};

export const FittedText = ({ maxWidth, children, ...rest }) => {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const node = ref.current;
    const full = String(children ?? '');
    /* jsdom implements neither, and a cluster that throws in the
     * test suite helps nobody. */
    if (!node || !maxWidth || typeof node.getComputedTextLength !== 'function') {
      return;
    }
    node.textContent = full;
    if (node.getComputedTextLength() <= maxWidth) return;

    // Longest prefix that still fits once the ellipsis is on it.
    let lo = 0;
    let hi = full.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      node.textContent = `${full.slice(0, mid).trimEnd()}\u2026`;
      if (node.getComputedTextLength() <= maxWidth) lo = mid; else hi = mid - 1;
    }
    node.textContent = lo > 0 ? `${full.slice(0, lo).trimEnd()}\u2026` : '\u2026';
  }, [children, maxWidth]);

  return <text ref={ref} {...rest}>{children}</text>;
};

/* How long "No device connected" stays up before it fades.
 *
 * The owner: "I'm fine with it saying no device connected, for a
 * bit, but then it should fade away." He is right - it is a state,
 * not a warning, and a permanent sentence about a phone that is not
 * there eventually just reads as clutter. It comes straight back
 * the moment something connects, and the slot itself never moves,
 * so nothing jumps around.
 *
 * In the shared component rather than one cluster's copy, so Track
 * behaves the same way. */
export const MEDIA_IDLE_MS = 8000;
export const MEDIA_IDLE_FADE_MS = 900;

export const MediaSlot = ({ cx, cy, track }) => {
  const empty = !track;
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    /* One reset, covering both directions. It was written with a
       reset in each branch, and break-testing showed neither could
       be removed without the other covering for it - two paths that
       cannot both be wrong is two paths nobody is testing. The
       clock starts again whenever the phone's state changes, which
       is the whole rule. */
    setIdle(false);
    if (!empty) return undefined;
    const t = setTimeout(() => setIdle(true), MEDIA_IDLE_MS);
    return () => clearTimeout(t);
  }, [empty]);

  return (
  <g
    style={{
      opacity: empty && idle ? 0 : 1,
      transition: `opacity ${MEDIA_IDLE_FADE_MS}ms ease`,
    }}
    data-testid="media-slot"
    data-idle={empty && idle ? 'true' : 'false'}
  >
    {track ? (
      <>
        {/* The title scrolls; the artist keeps the ellipsis.
            One moving object in the corner of a driver's eye, not
            two - and the title is the line that was asked about. If
            the artist needs it too it is a one-word change. */}
        <ScrollingText x={cx} y={cy} maxWidth={MEDIA_MAX_WIDTH}
          fontFamily={FONT_UI} fontSize="19" fontWeight="500"
          textAnchor="middle" fill={COLORS.value}>{track.title}</ScrollingText>
        <FittedText x={cx} y={cy + 24} maxWidth={MEDIA_MAX_WIDTH}
          fontFamily={FONT_UI} fontSize="16" textAnchor="middle"
          fill={COLORS.label}>{track.artist}</FittedText>
      </>
    ) : (
      <>
        <rect x={cx - 15} y={cy - 40} width="30" height="46" rx="4" fill="none"
          stroke={COLORS.dim} strokeWidth="2.2" />
        <line x1={cx - 6} y1={cy - 1} x2={cx + 6} y2={cy - 1} stroke={COLORS.dim} strokeWidth="2.2" />
        <text x={cx} y={cy + 32} fontFamily={FONT_UI} fontSize="18" textAnchor="middle" fill={COLORS.label}>
          No device connected
        </text>
      </>
    )}
  </g>
  );
};

/** Engine data, two columns by three. Dashes where no sender exists. */
/* The grid no longer knows how many columns it has.
 *
 * It used to: `i % 2` and `Math.floor(i / 2)`, with the anchor and
 * the 260px column pitch written here. That made the number of
 * readouts a property of the drawing code, so showing seven of them
 * meant editing this function.
 *
 * Positions come from readouts.js now, which centres whatever count
 * it is given. This draws what it is handed and nothing else. */
export const DataGrid = ({ items, positions }) => (
  <g>
    {items.map((it, i) => {
      const at = positions[i];
      if (!at) return null;
      const gx = at.x;
      const gy = at.y;
      return (
        <g key={it.key} data-testid={`readout-${it.key}`}>
          {/* A pill, not a circle.
            *
            * These were single letters in rings: C, I, OT, T, OP, B.
            * Two problems. C is coolant or Celsius depending on who is
            * reading, and OT and OP are one glyph apart for oil
            * temperature and oil pressure - which are not quantities
            * to confuse at a glance.
            *
            * The names used now are the ones KPro prints against these
            * same channels in a datalog, which is where they will have
            * been read a hundred times before they are read here. They
            * were already the grid's internal keys; only the display
            * was abbreviating them away.
            *
            * Three letters do not fit inside an 11px ring, hence the
            * pill. */}
          <rect
            x={gx + READOUT_CELL.badgeX} y={gy - 18}
            width={READOUT_CELL.badgeW} height={READOUT_CELL.badgeH} rx="5"
            fill="none" stroke={COLORS.label} strokeWidth="1.4"
          />
          <text x={gx + READOUT_CELL.badgeTextX} y={gy - 2} fontFamily={FONT_UI} fontSize="12"
            letterSpacing="0.5" textAnchor="middle" fill={COLORS.label}>
            {it.badge}
          </text>
          <text x={gx + READOUT_CELL.valueEndX} y={gy} fontFamily={FONT_NUM} fontSize="26"
            fontWeight="900" textAnchor="end" fill={COLORS.value}>{it.value}</text>
          <text x={gx + READOUT_CELL.unitX} y={gy} fontFamily={FONT_UI} fontSize="15"
            fill={COLORS.label}>{it.unit}</text>
        </g>
      );
    })}
  </g>
);

/**
 * A notification laid over the lower zone.
 *
 * The owner's description: "gradient the background, like basically
 * how we did the settings... it basically is kind of blurs it out,
 * shows the notification, and then when it goes away, it returns back
 * to the way it was."
 *
 * Done with a gradient scrim rather than a blur. The Pi's V3D GPU is
 * poor at filters and backdrop-filter is the worst of them - it has to
 * read back everything behind the element every frame - which the
 * stylesheet already says and this follows. The scrim fades to
 * nothing at the edges so the readouts either side stay put rather
 * than the whole band going flat.
 *
 * The SIMULATED tag is the honest part and the arguable one. With no
 * door switches wired to anything FRANK can read, every one of these
 * is invented, and an unmarked fabricated warning is the one thing
 * this project has consistently refused to ship. It is small and dim
 * so it costs as little of the look as it can while still being
 * there. When real switches feed this slot the tag comes off, because
 * then it is a measurement.
 */
/* Where the car will go, once there is one.
 *
 * The owner's reference is a photograph of a factory cluster: a
 * small car seen from directly above, the open door swung out from
 * the body and filled red, and the message in plain words beside
 * it.
 *
 * The plan view is the part worth recording, because it quietly
 * solves the problem that sank the first attempt. Drawn in three
 * quarter view the far doors are hidden by the roof at every angle
 * worth using - that was measured, sweeping the camera from 30 to
 * 75 degrees - which forced the far side to be drawn through the
 * body. From directly above, all four doors, the hood and the trunk
 * are visible at once and nothing occludes anything. Whatever ends
 * up in this slot should be a plan view.
 *
 * Nothing is drawn here today. There is no asset, and there is no
 * door switch wired to FRANK either, so a car in this slot would
 * have nothing to report. The text is centred on its own and will
 * re-centre as a pair when a car joins it, so nothing is reserved
 * and standing empty in the meantime. */
export const NotificationSlot = ({ cx = 960, cy = 568, note, simulated = true }) => {
  if (!note) return null;
  const colour = note.tone === 'alert' ? COLORS.red : COLORS.amber;
  return (
    <g data-testid="notification-slot" data-note={note.id}>
      <rect
        x="250" y="470" width="1420" height="216"
        fill="url(#cl-noticescrim)"
        data-testid="notification-scrim"
      />
      {/* Letter spacing is for capitals. Title case does not need
          it, and at six words it was the difference between a line
          that fits the band and one that crowds its own edges. */}
      <text
        x={cx} y={cy} fontFamily={FONT_UI} fontSize="38" fontWeight="600"
        letterSpacing="0.5" textAnchor="middle" fill={colour}
        data-testid="notification-text"
      >
        {note.text}
      </text>
      {simulated && (
        <text
          x={cx} y={cy + 30} fontFamily={FONT_UI} fontSize="13"
          letterSpacing="4" textAnchor="middle" fill={COLORS.dim}
          data-testid="notification-simulated"
        >
          SIMULATED
        </text>
      )}
    </g>
  );
};

/**
 * `topTrim` pulls the dot pattern's top edge down.
 *
 * cl-lowerfade is a horizontal fade only, so the pattern starts
 * hard at y=470 with nothing softening it vertically. That is fine
 * on Track, where nothing sits at that height. On the Default
 * Layout the dial faces end at y=494 and their unit labels -
 * "x1000r/min" and "mph" - sit right in the band's first few
 * pixels, so the dots ran straight through the lettering. The owner
 * spotted it: "little dots interfering with the miles per hour
 * text, on both gauges."
 *
 * Trimming the decorative rect costs nothing, because every piece
 * of content in the band sits well below it. The band is not made
 * shorter - only the pattern starts lower.
 */
export const LowerZone = ({ children, topTrim = 0 }) => {
  const dividers = useMemo(() => [660, 1270], []);
  return (
    <g>
      <rect
        x="250" y={470 + topTrim} width="1420" height={216 - topTrim}
        fill="url(#cl-dots)" mask="url(#cl-lowerfade)"
        data-testid="lower-zone-pattern"
      />
      {dividers.map((x) => (
        <line key={x} x1={x} y1="492" x2={x} y2="648" stroke="#20212b" strokeWidth="2" />
      ))}
      {children}
    </g>
  );
};

/* ---------------------------------------------------------------- */

/**
 * The settings cog. Fixed slot, every layout draws it.
 *
 * Same guarantee as the lamp band and for the same reason: it is
 * pinned to the panel, not to the layout. A cluster that forgot to
 * draw it would be one you could switch *to* and not out of, short of
 * editing the URL - which is exactly the trap this exists to close.
 *
 * Mirrors the lamp band's left margin (44px from the edge), so it sits
 * where the band would continue rather than looking dropped in.
 *
 * The visible icon is small; the touch target is not. 64px on this
 * panel is about 9.7mm, which is a finger. The drawn cog is roughly
 * 4mm, which is not - a hit area that matches the artwork would be
 * missable from a driving position, and that is the one place a miss
 * costs attention.
 */
/* How big the two panel controls are drawn.
 *
 * They were 25px, which is about 3.8mm - deliberately small artwork
 * inside a large hit area. Sitting in line with the lamp band at 56px
 * they read as an afterthought rather than as controls, so they are
 * closer to the band's weight now without matching it: a lamp is
 * something the car is telling you, these are things you press.
 *
 * The hit area does not change. It was never tied to the artwork -
 * 64px is about 9.7mm, which is a finger, and that was already right.
 */
export const PANEL_ICON_SIZE = 40;

/* The touch target for both panel controls: 64px is about 9.7mm on
 * this panel, which is a finger. Named once because it was written
 * out four times across the two buttons, and because the ECU link
 * label's placement test needs to prove it clears these boxes. */
export const PANEL_HIT = 64;
const COG_BOX = 25;          // the cog as originally drawn, corner to corner

/* The Android Auto mark, from the asset Mashumxro supplied.
 *
 * Three paths out of the original twelve. The rest are gradient and
 * opacity overlays that carry the logo's shading - invisible at 26px
 * and not free: this sits on the cluster, and opacity on an SVG
 * element is paint time in a 60fps loop. The mark is the blue wedge
 * and the white chevron; everything dropped was decoration at this
 * size.
 *
 * Drawn rather than described because it labels the thing it opens -
 * the same use OpenAuto already makes of its own copy on the waiting
 * screen.
 */
const AA_VIEW_W = 2751;
const AA_VIEW_H = 2813.6;

const AndroidAutoMark = ({ size }) => {
  const k = size / AA_VIEW_H;
  const w = AA_VIEW_W * k;
  return (
    <g transform={`translate(${-w / 2},${-size / 2}) scale(${k})`}
      pointerEvents="none">
      <path fill="#03A9F4" d="M187.6,2438.4C84,2438.4,0,2354.4,0,2250.8c0-34.1,9.1-66.1,25.1-93.6L1213,94c32.2-56.1,92.9-94,162.4-94s130.2,37.9,162.5,94l1188,2063.2c16,27.5,25.1,59.5,25.1,93.6c0,103.6-84,187.6-187.6,187.6H187.6z" />
      <path fill="#039BE5" d="M1212.9,94L25.1,2157.1c-16,27.5-25.1,59.5-25.1,93.6c0,103.6,84,187.6,187.6,187.6h1188V0C1305.9,0,1245.2,37.9,1212.9,94L1212.9,94z" />
      <path fill="#F1F1F1" d="M1375.4,875.3L2438.2,2751l-62.6,62.6l-1000.4-375.1l-1000.2,375l-62.6-62.6L1375.4,875.3z" />
    </g>
  );
};

/**
 * Back to Android Auto.
 *
 * Only drawn while a phone is connected and has handed the screen
 * over - its own Exit button. The rest of the time there is nothing
 * to go back to, and a dead control on a cluster is worse than no
 * control.
 *
 * Sits one slot left of the cog, same fixed-panel treatment and the
 * same 64px hit area: about 9.7mm on this panel, which is a finger.
 * The mark is roughly 4mm, which is not.
 */
/* Enter and Space activate a focused panel control, the way a real
 * button would.
 *
 * preventDefault on Space because the default is to scroll, and the
 * kiosk has nowhere to scroll to - it would do nothing visible here
 * and be wrong the moment anything did overflow. Shared by both panel
 * controls rather than written twice, so they cannot drift apart.
 */
export const panelKeyActivate = (onOpen) => (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  if (onOpen) onOpen();
};

export const AndroidAutoButton = ({ x = 1804, y = 28, size = PANEL_ICON_SIZE,
  visible, onOpen }) => {
  if (!visible) return null;
  return (
    <g>
      <g transform={`translate(${x},${y})`}>
        <AndroidAutoMark size={size} />
      </g>
      <rect
        x={x - PANEL_HIT / 2}
        y={y - PANEL_HIT / 2}
        width={PANEL_HIT}
        height={PANEL_HIT}
        fill="transparent"
        style={{ cursor: 'pointer' }}
        onClick={onOpen}
        onKeyDown={panelKeyActivate(onOpen)}
        tabIndex={0}
        role="button"
        aria-label="Back to Android Auto"
        data-testid="android-auto-button"
      />
    </g>
  );
};

export const SettingsCog = ({ x = 1876, y = 28, size = PANEL_ICON_SIZE, onOpen }) => {
  const r = 9;
  const tooth = 3.5;
  const teeth = [0, 45, 90, 135, 180, 225, 270, 315];
  /* Scaled rather than re-dimensioned, so the stroke weight grows with
   * it. Thickening the ring by hand would have meant guessing at a
   * number the original already encodes. */
  const k = size / COG_BOX;
  return (
    <g>
      <g transform={`translate(${x},${y}) scale(${k})`} opacity="0.8" pointerEvents="none">
        {teeth.map((a) => (
          <rect
            key={a}
            x={-1.8}
            y={-(r + tooth)}
            width={3.6}
            height={tooth}
            rx={1}
            fill={COLORS.white}
            transform={`rotate(${a})`}
          />
        ))}
        <circle r={r} fill="none" stroke={COLORS.white} strokeWidth="2.4" />
        <circle r={3} fill={COLORS.white} />
      </g>

      {/* Hit area last, so it sits above the artwork. fill="transparent"
        * rather than "none" - none is invisible to pointer events.
        *
        * Focusable, because this is the only way into the settings
        * panel and until now the only way to reach it was a pointer.
        * There was not one tabIndex or key handler in the app: a dead
        * digitizer in the car meant locked out of settings entirely,
        * with no URL to get in either - ?cluster= rescues you from a
        * broken layout, nothing rescued you from a broken touchscreen.
        * A keyboard is already plugged into the Pi for exactly this
        * kind of situation, so it may as well reach the one control
        * that matters. */}
      <rect
        x={x - PANEL_HIT / 2}
        y={y - PANEL_HIT / 2}
        width={PANEL_HIT}
        height={PANEL_HIT}
        fill="transparent"
        style={{ cursor: 'pointer' }}
        onClick={onOpen}
        onKeyDown={panelKeyActivate(onOpen)}
        tabIndex={0}
        role="button"
        aria-label="Open settings"
        data-testid="settings-cog"
      />
    </g>
  );
};
