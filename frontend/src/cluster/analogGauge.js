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
  /* Band edges, re-measured off the original artwork after the owner
   * reported the band no longer looked like the one he drew.
   *
   * The first pass put bandInner at 36.1, which was wrong twice over:
   * too far out, and treated as a hard edge. Sampling rpm-gauge.png
   * along nine angles, with the scale fixed by the rim at 384px =
   * 47.75 units, the red reaches full hue at 30.3 and runs to 44.5 -
   * and below 30.3 it does not stop, it FADES, from near-background
   * at 28.1 up into the band.
   *
   * That soft inner edge is the whole character of it. With a hard
   * start the thing reads as a painted ring; with the fade it reads
   * as a glow coming off the dial, which is the 10th-gen Civic look
   * the owner was after. */
  bandFade: 28.1,
  bandInner: 30.3,
  bandOuter: 44.5,
  /* Alpha measured at those radii: 20/255 inside, 48/255 outside. */
  tint: '#e3242b',
  tintInner: 0.078,
  tintOuter: 0.188,
  rimDark: '#525252',
  rimLight: '#d8d8d8',
};

/* The band's gradient stops, as fractions of the rim radius.
 *
 * Exported so the component and its test share one definition rather
 * than each computing offsets from GAUGE_FACE and agreeing by luck.
 *
 * These are RADIAL offsets. The first version of this was a
 * linearGradient running y1="1" to y2="0", which varies the tint by
 * height on screen - so on a 240-degree arc the band came out dark at
 * the bottom of the dial and bright at the top, instead of faint
 * inside and strong outward all the way round. Measuring the geometry
 * against the original and never looking at the result is how that
 * shipped. */
export const gaugeBandStops = () => {
  const r = GAUGE_FACE.rimR;
  return [
    { offset: GAUGE_FACE.bandFade / r, opacity: 0 },
    { offset: GAUGE_FACE.bandInner / r, opacity: GAUGE_FACE.tintInner },
    { offset: GAUGE_FACE.bandOuter / r, opacity: GAUGE_FACE.tintOuter },
  ];
};

/* The stroke spans the FADE edge to the outer edge, not bandInner to
 * bandOuter - otherwise the soft part has nothing to be drawn on and
 * the band starts hard again at 30.3 with the gradient's first stop
 * clipped off. */
export const gaugeBandR = () => (GAUGE_FACE.bandFade + GAUGE_FACE.bandOuter) / 2;
export const gaugeBandW = () => GAUGE_FACE.bandOuter - GAUGE_FACE.bandFade;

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
