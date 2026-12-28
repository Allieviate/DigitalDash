/*
 * Cluster geometry.
 *
 * Pure functions, no React, no DOM. Every number that decides where
 * something sits on the panel lives here so it can be tested, rather
 * than being buried in JSX where the only way to check it is to look
 * at a screenshot and squint.
 *
 * The panel is 1920 x 720 - a 12.3" 8:3 automotive display, which
 * works out to a 292.5 x 109.7 mm active area. Anything expressed in
 * millimetres below is converted at that scale.
 */

export const PANEL_W = 1920;
export const PANEL_H = 720;

/** mm per pixel across the panel's active area. */
export const MM_PER_PX = 292.5 / PANEL_W;

/** Degrees measured from 12 o'clock, clockwise. */
export const point = (cx, cy, r, deg) => {
  const t = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(t), y: cy - r * Math.cos(t) };
};

export const arcPath = (cx, cy, r, from, to) => {
  const a = point(cx, cy, r, from);
  const b = point(cx, cy, r, to);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  const sweep = to > from ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
};

/* ------------------------------------------------------------------ *
 * The crescent tachometer
 *
 * Fitted to the composite by solving a circle through the apex and
 * both horns, not by eye. The span is then set so the horns clear the
 * red line: a segment's innermost corner is what reaches lowest, and
 * at 56 degrees that corner sat 22px BELOW the line.
 * ------------------------------------------------------------------ */
import { tachFraction, redlineFraction } from './tachScale';

export const CRESCENT = {
  cx: 960,
  cy: 677,
  r: 576,
  span: 52,          // degrees either side of vertical
  cells: 80,         // 100 rpm each, the count the S2000 uses
  maxRpm: 8000,
  redlineRpm: 7000,
  gapFraction: 0.18,
};

/** Red line that the crescent sits above and the speed sits in. */
export const SWOOP_Y = 342;

/**
 * Thickness of the crescent at a given angle.
 *
 * A crescent, not a band: thickest at the crown, tapering to the
 * horns. Uniform width reads as a progress bar someone bent into an
 * arc.
 */
export const crescentThickness = (deg) => {
  const u = Math.abs(deg) / CRESCENT.span;
  return 32 - 5 * u * u;
};

/** Angle of a cell boundary, as a fraction along the scale. */
export const crescentAngle = (fraction) =>
  -CRESCENT.span + 2 * CRESCENT.span * fraction;

/** Path for one cell of the crescent. */
export const crescentCell = (i) => {
  const { cx, cy, r, cells, gapFraction } = CRESCENT;
  let a0 = crescentAngle(i / cells);
  let a1 = crescentAngle((i + 1) / cells);
  const gap = (a1 - a0) * gapFraction;
  a0 += gap / 2;
  a1 -= gap / 2;
  const h = crescentThickness((a0 + a1) / 2) / 2;
  const ro = r + h;
  const ri = r - h;
  const p0 = point(cx, cy, ro, a0);
  const p1 = point(cx, cy, ro, a1);
  const p2 = point(cx, cy, ri, a1);
  const p3 = point(cx, cy, ri, a0);
  return (
    `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} ` +
    `A ${ro.toFixed(1)} ${ro.toFixed(1)} 0 0 1 ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} ` +
    `L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)} ` +
    `A ${ri.toFixed(1)} ${ri.toFixed(1)} 0 0 0 ${p3.x.toFixed(1)} ${p3.y.toFixed(1)} Z`
  );
};

/** How many cells are lit at a given rpm. Fractional, so it can be eased. */
export const cellsLit = (rpm, maxRpm = CRESCENT.maxRpm) => {
  const f = tachFraction(rpm, maxRpm);
  return f * CRESCENT.cells;
};

/**
 * First cell index that belongs to the redline band.
 *
 * The clamp that used to live here was load-bearing for the wrong
 * reason: the dial's scale was a hardcoded 8000 and the redline was a
 * setting defaulting to 8500, so this asked for cell 85 of 80 and the
 * band had to be pinned to the top to appear at all. Every redline at
 * or above 8000 therefore drew identically.
 *
 * The scale is now a setting too, and the redline is measured against
 * it rather than against a constant, so "past the end" is no longer
 * reachable - redlineStart keeps it inside the dial. The clamp stays
 * as a floor and ceiling only, which is cheap insurance rather than a
 * workaround.
 */
export const redlineFromCell = (redlineRpm, maxRpm = CRESCENT.maxRpm) => {
  const frac = redlineFraction(redlineRpm, maxRpm);
  const cell = Math.floor(CRESCENT.cells * frac);
  return Math.max(0, Math.min(CRESCENT.cells - 1, cell));
};

/**
 * Where a scale numeral sits, outboard of the crescent.
 *
 * Takes the FRACTION along the dial, not an index. It was `n / top`,
 * which equals the rpm fraction only when the maximum is a whole
 * multiple of 1000 - so an 8500 scale drew its numeral 8 at the end of
 * the arc as though 8 were the top. Before that it was a hardcoded 8
 * here and a hardcoded `length: 9` in the layout: two literals in two
 * files both meaning "this dial counts to 8".
 */
export const crescentNumeral = (frac) => {
  const deg = crescentAngle(Math.max(0, Math.min(1, frac || 0)));
  const r = CRESCENT.r + crescentThickness(deg) / 2 + 27;
  const p = point(CRESCENT.cx, CRESCENT.cy, r, deg);
  return { ...p, deg };
};

/** Lowest ink of the crescent - the innermost corner at a horn. */
export const crescentLowestY = () => {
  const h = crescentThickness(CRESCENT.span) / 2;
  return CRESCENT.cy - (CRESCENT.r - h) * Math.cos((CRESCENT.span * Math.PI) / 180);
};

/* ------------------------------------------------------------------ *
 * Edge gauges - coolant left, fuel right
 * ------------------------------------------------------------------ */
const bez = (p0, p1, p2, t) => ({
  x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t ** 2 * p2.x,
  y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t ** 2 * p2.y,
});

const bezTangent = (p0, p1, p2, t) => {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  const n = Math.hypot(dx, dy) || 1;
  return { x: dx / n, y: dy / n };
};

export const EDGE_GAUGES = {
  left: { p0: { x: 64, y: 196 }, p1: { x: 64, y: 398 }, p2: { x: 88, y: 512 }, side: -1 },
  right: { p0: { x: 1856, y: 196 }, p1: { x: 1856, y: 398 }, p2: { x: 1832, y: 512 }, side: 1 },
  marks: 14,
};

/**
 * The marks of one edge gauge, bottom (empty/cold) to top (full/hot).
 *
 * `danger` marks the two at the business end. It is a marking of the
 * scale, not part of the reading: filling a bar upward from E lights
 * those marks whenever there is any fuel at all, which looks exactly
 * like a low-fuel warning when nothing is wrong.
 */
export const edgeGaugeMarks = (which) => {
  const g = EDGE_GAUGES[which];
  const n = EDGE_GAUGES.marks;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const c = bez(g.p0, g.p1, g.p2, t);
    const tan = bezTangent(g.p0, g.p1, g.p2, t);
    const px = -tan.y * g.side;
    const py = tan.x * g.side;
    const half = i === 0 || i === n - 1 ? 16 : 12;
    out.push({
      x1: c.x - px * half,
      y1: c.y - py * half,
      x2: c.x + px * half,
      y2: c.y + py * half,
      fillAt: 1 - t,                     // fraction of the gauge at this mark
      danger: which === 'left' ? i <= 1 : i >= n - 2,
    });
  }
  return out;
};

/* ------------------------------------------------------------------ *
 * Shift lights - fill from both ends inward, red meeting in the middle
 * ------------------------------------------------------------------ */
export const SHIFT = { count: 14, fromRpm: 4200, redlineRpm: 7000, x0: 530, span: 860, y: 14 };

/**
 * The shift light bar.
 *
 * fromRpm and redlineRpm are arguments rather than constants because
 * they are settings. They were hardcoded here at 4200 and 7000 while
 * the settings screen offered yellow_shift, red_shift and redline -
 * which only DashWidgets read. So the shift light settings changed
 * the classic cluster and did nothing at all on the hybrid one, which
 * is the cluster that actually ships as default.
 *
 * Defaults preserved so existing callers and tests behave as before.
 */
export const shiftSegments = (rpm, options = {}) => {
  const { count, x0, span } = SHIFT;
  const fromRpm = Number.isFinite(options.fromRpm) ? options.fromRpm : SHIFT.fromRpm;
  const rawRedline = Number.isFinite(options.redlineRpm) ? options.redlineRpm : SHIFT.redlineRpm;
  // A redline at or below the first lamp would divide by zero or go
  // negative, lighting the whole bar at idle.
  const redlineRpm = Math.max(rawRedline, fromRpm + 1);
  const w = span / count - 6;
  const frac = Math.max(0, Math.min(1, ((rpm || 0) - fromRpm) / (redlineRpm - fromRpm)));
  const litPairs = Math.round(frac * (count / 2));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const pair = Math.min(i, count - 1 - i);     // 0 = outermost
    out.push({
      x: x0 + i * (w + 6),
      w,
      lit: pair < litPairs,
      tier: pair <= 2 ? 'green' : pair <= 4 ? 'amber' : 'red',
    });
  }
  return out;
};

/* ------------------------------------------------------------------ *
 * Economy
 * ------------------------------------------------------------------ */
export const ECO_LOAD_MAX = 150000;

/**
 * rpm x MAP is proportional to mass airflow, and in closed loop the
 * ECU holds stoichiometric, so airflow is proportional to fuel flow.
 * A load proxy, not a driving-style guess.
 *
 * It under-reads at wide-open throttle, where the ECU goes open loop
 * and enriches - but nothing is being saved there either, so the
 * answer is the same.
 */
export const isEconomical = (rpm, mapKpa) =>
  Number.isFinite(rpm) && Number.isFinite(mapKpa) && rpm * mapKpa < ECO_LOAD_MAX;

/**
 * Below this load the rail is fully green. Between here and
 * ECO_LOAD_MAX it fades.
 *
 * The rail used to be binary - green under 150000, rim over - which
 * made it flick between two colours as load wandered across the line,
 * and told you nothing about how close you were to crossing it. A
 * fade carries the same claim with more in it.
 *
 * 60% of the threshold, so there is a real band to fade across rather
 * than a sliver, and so that "clearly economical" still reads as
 * unambiguously green rather than as a pale wash.
 */
export const ECO_FULL_LOAD = ECO_LOAD_MAX * 0.6;

/**
 * How green the rail should be: 1 fully green, 0 not at all.
 *
 * Returns 0 rather than null for a missing reading, and the caller is
 * expected to have checked availability first - the rail says "you
 * are using little fuel", which is a claim, and a stale MAP would
 * make it green on no evidence. Returning 0 means the honest default
 * is the unlit colour.
 */
export const economyMix = (rpm, mapKpa) => {
  if (!Number.isFinite(rpm) || !Number.isFinite(mapKpa)) return 0;
  const load = rpm * mapKpa;
  if (load <= ECO_FULL_LOAD) return 1;
  if (load >= ECO_LOAD_MAX) return 0;
  return (ECO_LOAD_MAX - load) / (ECO_LOAD_MAX - ECO_FULL_LOAD);
};

/* ---------------------------------------------------------------- */

/* The warning lamp band, and the row beneath it.
 *
 * Here rather than in chrome.jsx because these numbers have to be
 * checkable without rendering anything. The ECU link label used to sit
 * at a hardcoded x=1790, immediately right of its lamp - and straight
 * on top of the Android Auto button, whose mark spans 1784 to 1824.
 * They overlapped by about forty pixels and nothing caught it, because
 * the collision needs simulated data and Android Auto holding the
 * screen at once: a state you only reach on the bench.
 *
 * labelDy puts the label on its own row, clear of the lamp slot AND
 * clear of the panel buttons' hit boxes. That is the property worth
 * pinning: not that the label is at some particular x, but that it
 * shares no row with the controls it used to collide with.
 */
export const LAMP_BAND = {
  leftX0: 44,
  rightX0: 1476,
  pitch: 88,
  slotW: 64,
  slotH: 44,
  labelDy: 38,
};

/* Where lamps past the main eight go.
 *
 * Two rows of four under each group, in the same columns, so an
 * overflow lamp sits directly below the group it belongs to rather
 * than floating somewhere with no relationship to anything.
 *
 * Smaller than the main eight on purpose. The eight above are the
 * ones that stop a drive; these are status. Same size would say they
 * carry the same weight, and the band would become sixteen equal
 * things to scan instead of eight important ones with detail beneath.
 *
 * row0Dy clears the ECU link label, NOT just the lamp slot. The label
 * sits at labelDy (38) below the band on the right-hand side, so a
 * row placed to clear only the 44-tall slot would have been drawn
 * straight through the word LIVE. Measured rather than guessed: the
 * label's baseline is at bandY+38, so its descenders reach about
 * bandY+42, and row 0's slot top at bandY+49 clears it by seven.
 *
 * The same reasoning is why rowDy is 42 and not the main band's
 * pitch: these rows carry no labels, so they only have to clear each
 * other.
 */
export const LAMP_OVERFLOW = {
  slotW: 48,
  slotH: 34,
  iconSize: 42,
  perRow: 4,
  rows: 2,
  row0Dy: 66,
  rowDy: 42,
};

/** Centre x of the i-th slot in a half of the band. */
export const lampSlotX = (half, i) =>
  (half === 'left' ? LAMP_BAND.leftX0 : LAMP_BAND.rightX0) + i * LAMP_BAND.pitch;

/* Where the turn arrows live: their own reserved pair of places, not
 * overflow slots.
 *
 * They were slot 0 of each overflow half, which put them at x=44 and
 * x=1476 - the outermost columns, under the check-engine lamp on one
 * side and six hundred pixels away on the other. The owner's words:
 * one way over yonder and the other kind of offset. On a real cluster
 * the turn arrows flank the centre and mirror each other, and the
 * band's outer corners are the opposite of that.
 *
 * Reserved rather than packed, which is the part that matters. If
 * they stayed in the overflow list and merely moved, the next lamp to
 * be wired would pack into slot 0 and land on top of them. A fixed
 * place cannot be taken.
 *
 * Derived from the shift bar rather than written as 558 and 1356,
 * because the owner described the position in terms of the bar - the
 * last segment on each side. If the bar is ever re-spanned the arrows
 * follow it, instead of drifting off the end of something they were
 * measured against once. The two readings of his description agree to
 * within ten pixels: segment 0 centres at 557.7 and the tach's 1 sits
 * at 568; segment 13 centres at 1356.3 and the 7 sits at 1352.
 */
export const TURN_SIGNAL = {
  /* Below the bar's 11px body with room to read as its own row, and
   * measured clear: nothing else occupies these columns between the
   * bar and the tach numerals at y=193. */
  y: 56,
  /* Full size - the same box as the main eight, taken from them
   * rather than copied as 64 and 44.
   *
   * They arrived at the smaller overflow size because they started
   * as overflow lamps, and "a bit smaller" was the owner's call for
   * that row: those are secondary status and should not compete with
   * the eight that stop a drive. A turn arrow in its own place in the
   * middle of the cluster is not that, and on a real car it is one of
   * the most prominent things on the panel.
   *
   * No iconSize here on purpose. LampSlot already defaults to the
   * main lamps' size, so leaving it out is what makes "the same as
   * the main eight" true by construction instead of by a number that
   * has to be kept in step. */
  slotW: LAMP_BAND.slotW,
  slotH: LAMP_BAND.slotH,
};

export const turnSignalSlots = () => {
  const segs = shiftSegments(0);
  const first = segs[0];
  const last = segs[segs.length - 1];
  return {
    left: { x: first.x + first.w / 2, y: TURN_SIGNAL.y },
    right: { x: last.x + last.w / 2, y: TURN_SIGNAL.y },
  };
};

/* Centre of the i-th overflow slot in a half, counting across each row
 * before moving down - so the first overflow lamp lands under the
 * first main lamp, and a half that gains a fifth fills left to right
 * rather than starting a new column.
 *
 * Returns null past the last slot instead of running off the panel.
 * Sixteen is the honest capacity of this area; a seventeenth lamp
 * wants a decision about what it displaces, not a quiet overlap with
 * the gear readout. */
export const lampOverflowSlot = (half, i, bandY = 34) => {
  const { perRow, rows, row0Dy, rowDy } = LAMP_OVERFLOW;
  if (!Number.isInteger(i) || i < 0 || i >= perRow * rows) return null;
  const row = Math.floor(i / perRow);
  return {
    x: lampSlotX(half, i % perRow),
    y: bandY + row0Dy + row * rowDy,
  };
};

/** Where the ECU link label sits: centred under its own lamp. */
export const ecuLabelAnchor = (bandY, rightIndex) => ({
  x: lampSlotX('right', rightIndex),
  y: bandY + LAMP_BAND.labelDy,
});
