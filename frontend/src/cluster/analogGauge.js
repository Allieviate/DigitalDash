/*
 * The round gauge faces on the Default Layout, in SVG.
 *
 * They were PNGs. `rpm-gauge.png` and `spd-gauge.png` were the same
 * 129 KB file shipped twice under two names, and between them they
 * supplied a chrome rim and a maroon band - no ticks and no numerals,
 * which the component had always drawn in SVG over the top.
 *
 * The weight was the smaller problem. The real one is that a picture
 * of a dial cannot be configured. The baked artwork counts to 8000
 * with its red zone starting at 6950, while `tach_max_rpm` goes to
 * 12000 and `redline_start` defaults to 7000. So neither setting
 * could reach this cluster at all: changing the scale moved the
 * drawn ticks and left the painted face behind them saying something
 * else. That is the same shape as the shift lights in #137 - a
 * control that works on one cluster and silently does nothing on
 * another.
 *
 * Every number below was measured off the original artwork rather
 * than guessed, so the rebuilt face lands where the old one did:
 * sampled on an 800px canvas and divided by 8 for the component's
 * 100-unit viewBox.
 */

/* SVG angles run from 3 o'clock and increase clockwise. The dial's
 * zero is at 7:30 and its top value at 1:30, which is 150 to 390. */
export const GAUGE_START_ANGLE = 150;
export const GAUGE_END_ANGLE = 390;
export const GAUGE_SWEEP = GAUGE_END_ANGLE - GAUGE_START_ANGLE;

/* Measured: rim brightest at r=382/8, the maroon band from r=289/8
 * out to r=368/8 where it darkens into the rim. */
export const GAUGE_FACE = {
  rimR: 47.75,
  rimW: 1.5,
  bandInner: 36.1,
  bandOuter: 46.0,
  /* The maroon is a low-alpha wash over black rather than a solid:
   * sampled at rgb(227,36,43) with alpha climbing 27 to 49 from the
   * inside of the band to the outside. Reproduced as a gradient on
   * the stroke rather than a flat fill, because a flat one reads as
   * a painted ring and the original reads as a glow. */
  tint: '#e3242b',
  tintInner: 0.10,
  tintOuter: 0.20,
  rimDark: '#525252',
  rimLight: '#d8d8d8',
};

export const gaugeBandR = () => (GAUGE_FACE.bandInner + GAUGE_FACE.bandOuter) / 2;
export const gaugeBandW = () => GAUGE_FACE.bandOuter - GAUGE_FACE.bandInner;

const DEG = Math.PI / 180;

export const gaugePolar = (cx, cy, r, angleDeg) => ({
  x: cx + r * Math.cos(angleDeg * DEG),
  y: cy + r * Math.sin(angleDeg * DEG),
});

/* An arc as a path, for stroking.
 *
 * The large-arc flag is computed rather than written as 1. This dial
 * sweeps 240 degrees so it is always 1 today, but a gauge given a
 * shorter sweep would silently draw the 120-degree complement - the
 * wrong two thirds of a circle, which looks deliberate enough that
 * nobody questions it. */
export function gaugeArcPath(cx, cy, r, startDeg, endDeg) {
  const a = gaugePolar(cx, cy, r, startDeg);
  const b = gaugePolar(cx, cy, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M ${a.x.toFixed(3)} ${a.y.toFixed(3)} `
    + `A ${r} ${r} 0 ${large} ${sweep} ${b.x.toFixed(3)} ${b.y.toFixed(3)}`;
}

/** Where a value sits on the dial, as an angle. */
export function gaugeAngle(value, max) {
  const m = Number.isFinite(max) && max > 0 ? max : 1;
  const v = Number.isFinite(value) ? Math.min(Math.max(value, 0), m) : 0;
  return GAUGE_START_ANGLE + (v / m) * GAUGE_SWEEP;
}

/* Where the red band starts, or null for a gauge that has no redline.
 *
 * Null rather than "one degree past the end", which is what the old
 * code used as a sentinel. That worked for comparisons and is wrong
 * the moment anything tries to draw it: an arc from past-the-end to
 * the end is a backwards arc, and SVG draws it the long way round. */
export function gaugeRedlineAngle(redlineStart, max) {
  if (!Number.isFinite(redlineStart) || !Number.isFinite(max) || max <= 0) return null;
  if (redlineStart <= 0 || redlineStart >= max) return null;
  return gaugeAngle(redlineStart, max);
}
