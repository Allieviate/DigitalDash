/*
 * What the edge gauge markers mean, and when.
 *
 * Pure, and imports nothing on purpose - the same reason ecuLink.js
 * imports nothing. chrome.jsx needs these and so will anything else
 * that reports coolant or fuel, and a cycle between them would hand
 * one module an undefined binding at evaluation time, which fails
 * silently and looks exactly like the #137 black screen.
 *
 * Thresholds live here in degrees and fractions rather than in gauge
 * positions. A gauge position is a drawing decision: rescale the
 * gauge and `frac > 0.86` quietly becomes a different temperature,
 * while `>= 110 C` stays 110 C. That had already happened - the edge
 * gauge reddened at frac 0.86, which on its 40-120 scale is 108.8 C,
 * while the backend raised the overheat lamp at 110 C. Two numbers
 * for one fact, disagreeing by a degree and change, is how the
 * coolant thresholds, the shift points and the lamp band's origins
 * all drifted before.
 */

/** Must match COOLANT_WARN_C in backend/signals.py, which is what
 *  actually raises the high_coolant lamp. The marker turning red and
 *  the telltale lighting are then the same event, not two opinions. */
export const COOLANT_WARN_C = 110;

/** Fully cold below this, fully at temperature above it. Between the
 *  two the blue fades out rather than switching off: a thermostat
 *  opens somewhere in that band and the exact degree it happens is
 *  not a thing the driver needs announced. */
export const COOLANT_COLD_C = 50;
export const COOLANT_WARM_C = 80;

/*
 * The amber sliver before the red.
 *
 * NOT a second name for COOLANT_WARM_C above, which is 80 and means
 * something else entirely - the point where the cold blue has
 * finished fading out. "Warm" was already taken by the cold end of
 * this gauge, so the caution point gets its own word.
 *
 * Deliberately narrow. The owner: "I wouldn't make that band too big
 * though. Just make it like one little line for orange." The round
 * gauge has 13 marks over 40-120C, so one mark is 6.67C; 105 to 110
 * is 5C, about three quarters of a single mark. It reads as a sliver
 * at the top of the sweep rather than as a zone.
 *
 * 105C (221F) also sits above where this engine normally runs. A
 * K24's fan holds it under about 100 even in traffic, and this car
 * lives in Phoenix - a summer crawl will legitimately see low 100s.
 * Starting the amber at 100 would light it on hot days when nothing
 * is wrong, and a gauge that cries early teaches its owner to
 * discount it. That was the argument for having no amber at all, and
 * it still applies to where the amber starts.
 *
 * This is a display threshold only. It is NOT pinned to anything in
 * signals.py and raises no lamp: COOLANT_WARN_C remains the single
 * fact that the telltale and the red both come from. Amber says
 * "watch this"; red still means the car is reporting an overheat.
 */
export const COOLANT_CAUTION_C = 105;

/** The edge gauge's own scale. */
export const COOLANT_GAUGE_MIN_C = 40;
export const COOLANT_GAUGE_MAX_C = 120;

/*
 * Fuel, as a fraction of a tank.
 *
 * These were three numbers for two facts: the edge gauge lit its
 * danger marks below 0.15, while the info gauge went amber below 0.30
 * and red below 0.20. Unified upward rather than downward, on purpose.
 * Matching at 0.15 would have moved the info gauge's red tier later -
 * taking warning away from the driver to tidy up a constant - so the
 * pump now lights at the info gauge's existing 0.20 and nothing warns
 * later than it did before.
 *
 * LOW_FUEL_FRAC is the one the pump marker and the danger marks use.
 */
export const LOW_FUEL_FRAC = 0.20;
export const FUEL_WARNING_FRAC = 0.30;

/** Where the coolant needle sits, 0 cold to 1 hot. NaN when there is
 *  no reading - a needle resting at cold is a reading, and an absent
 *  sensor is not one. */
export function coolantGaugeFrac(celsius, available) {
  if (!available || !Number.isFinite(celsius)) return NaN;
  const span = COOLANT_GAUGE_MAX_C - COOLANT_GAUGE_MIN_C;
  return Math.max(0, Math.min(1, (celsius - COOLANT_GAUGE_MIN_C) / span));
}

/**
 * 'hot' | 'ok' | 'unknown'.
 *
 * There is deliberately no 'cold' state. Cold is a matter of degree -
 * see coolantColdness - while hot is a single fact that has to line up
 * with the telltale. Making cold a state would invite a threshold for
 * it, and a threshold invites a second copy of that threshold.
 */
export function coolantMarkerState(celsius, available) {
  if (!available || !Number.isFinite(celsius)) return 'unknown';
  return celsius >= COOLANT_WARN_C ? 'hot' : 'ok';
}

/**
 * How cold the engine still is: 1 at COOLANT_COLD_C and below, 0 at
 * COOLANT_WARM_C and above, straight line between.
 *
 * 0 with no reading, which is the important one. An unknown coolant
 * temperature must not come out blue - blue is a claim that the engine
 * is cold, and not knowing is not that claim.
 */
export function coolantColdness(celsius, available) {
  if (!available || !Number.isFinite(celsius)) return 0;
  if (celsius >= COOLANT_WARM_C) return 0;
  if (celsius <= COOLANT_COLD_C) return 1;
  return (COOLANT_WARM_C - celsius) / (COOLANT_WARM_C - COOLANT_COLD_C);
}

/** 'low' | 'ok' | 'unknown'. */
export function fuelMarkerState(frac, available) {
  if (!available || !Number.isFinite(frac)) return 'unknown';
  return frac < LOW_FUEL_FRAC ? 'low' : 'ok';
}

/* ---------------------------------------------------------------- */

function channels(hex) {
  let h = String(hex).trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/**
 * Blend two hex colours, t=0 giving the first and t=1 the second.
 *
 * Used for the cold fade, so the marker walks from grey to blue as the
 * engine cools rather than snapping at a line. Returns the nearer end
 * if either colour is unparseable: a wrong-looking marker is better
 * than a crash that takes the whole cluster down with it.
 */
export function mixHex(from, to, t) {
  const a = channels(from);
  const b = channels(to);
  const k = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  if (!a || !b) return k < 0.5 ? from : to;
  const out = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The colour of the coolant marker.
 *
 * Red once the overheat lamp is up, otherwise grey fading to blue as
 * the engine is colder, and plain grey when there is no reading.
 */
export function coolantMarkerColor(celsius, available, palette) {
  if (coolantMarkerState(celsius, available) === 'hot') return palette.hot;
  /* The amber sliver before the red, on this cluster too.
   *
   * #231 added it to the Default Layout's round gauge and stopped
   * there, because that gauge computes its own warning state rather
   * than asking this function. Track kept going straight from normal
   * to red at 110 - the gap the owner asked about: "make sure that
   * the things that we're fixing, in regards to the things that are
   * staying across layouts, are actually being fixed across
   * layouts."
   *
   * A coolant threshold is not a layout choice. Where the needle
   * sits and what the dial looks like are; when the engine is
   * getting too hot is the same fact on any screen. */
  if (available && Number.isFinite(celsius) && celsius >= COOLANT_CAUTION_C) {
    return palette.caution || palette.low;
  }
  return mixHex(palette.idle, palette.cold, coolantColdness(celsius, available));
}

/** The colour of the fuel marker: lit when low, otherwise grey. */
export function fuelMarkerColor(frac, available, palette) {
  return fuelMarkerState(frac, available) === 'low' ? palette.low : palette.idle;
}

/**
 * What the VTEC indicator should do.
 *
 * Three states, not two, and the third is the point. The classic
 * cluster derives VTEC from rpm alone - `vtecRange={{ start: 3000 }}`
 * - so it lights at 3000 rpm on a K24 whose cam actually changes at
 * 5800, and it lights whether or not the ECU is connected at all.
 * That is a fabricated claim about the engine, of exactly the kind
 * this project has removed everywhere else.
 *
 * `vtec_active` is a real signal: hondata_can.py reads it from 0x661,
 * origin ECU_CAN. So there is nothing to infer - either the ECU says
 * the cam has changed or we do not know.
 *
 *   'on'      the ECU says VTEC is engaged
 *   'off'     the ECU says it is not - a real, useful negative
 *   'hidden'  no signal, so no claim either way
 *
 * 'hidden' rather than a dark indicator because a dark VTEC wordmark
 * reads as "not engaged", which is a statement. With no ECU link that
 * statement is not ours to make. unavailable is not off.
 */
export function vtecIndicatorState(active, available) {
  if (!available) return 'hidden';
  return active === true ? 'on' : 'off';
}
